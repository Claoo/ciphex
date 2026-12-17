// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;
import {FHE,ebool,euint16,euint32,euint64,externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {RankBoard} from "./RankBoard.sol";
import {RankSecrets,IMatchCredit} from "./RankSecrets.sol";
import {RankCombat} from "./RankCombat.sol";

import {Settlement} from "./Settlement.sol";
import {RankAwards} from "./RankAwards.sol";
import {RankEntry} from "./RankEntry.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
contract RankArena {
    address public immutable keeper;
    IMatchCredit public immutable token;
    address internal observer;
    address[] public accounts;
    RankBoard.Board internal boardData;
    RankSecrets.Map internal puzzle;
    uint8 private dst;
    uint8 private kind;
    uint64 public stake;
    uint8 internal players;
    uint8 public alive;
    uint8 public winner;
    uint8 private initialized;
    uint8 private granted;
    uint16 public slot;
    uint16 public step;
    uint16 private limit;
    bool public ready;
    bool public ended;
    bool public released;
    bool public cancelled;
    ebool public backing;
    euint32 public pending;
    mapping(uint8=>euint64) public payouts;
    event Played(uint16 indexed index,uint16 slot,uint8 player,uint8 kind,uint8 target,uint8 result);
    modifier operational(){require(msg.sender==keeper);_;}
    constructor(address sponsor,IMatchCredit asset){
        require((block.chainid==31337||block.chainid==11155111)&&address(asset)!=address(0));
        keeper=sponsor;token=asset;players=255;
    }
    function startingReserve(uint8) public pure virtual returns(uint8){return 90;}
    function neutralUnits() internal pure virtual returns(uint8){return 5;}
    function matchStake(uint64 standard,uint8) internal view virtual returns(uint64){return standard;}
    function withdrawalRecipient(address account) internal view virtual returns(address){return account;}
    function retreatRequired() internal pure virtual returns(bool){return false;}
    function prepareFunding() internal virtual {}
    function setup(address[] calldata wallets,address[] calldata readers,address spectator,bytes calldata coords,bytes calldata bases,uint8 rounds) public {
        require(players==0&&wallets.length==readers.length&&spectator!=address(0));
        boardData.initialReserve=startingReserve(rounds);
        boardData.neutralUnits=neutralUnits();
        stake=matchStake(Settlement.configure(boardData,puzzle,readers,spectator,coords,bases,rounds),uint8(wallets.length));
        observer=spectator;accounts=wallets;players=uint8(readers.length);winner=players;
        prepareFunding();
        // Select one starting seat for the entire match. Preserve full rounds and v1 order.
        if(boardData.initialReserve!=90)slot=uint16(uint256(keccak256(abi.encode(block.prevrandao,address(this))))%players);
        // configure bounds rounds to 50 and players to 2..8.
        unchecked {
            limit=slot+uint16(rounds)*players;
            alive=uint8((uint16(1)<<players)-1);
        }
    }
    function seed(uint8 count) public virtual operational {
        require(!ended&&!ready&&count>0&&initialized+count<=puzzle.tiles.length/2);
        ebool h=RankCombat.seed(puzzle,boardData,token,stake,initialized,count);
        if(initialized==0)backing=h;
        initialized+=count;
    }
    function open(bytes calldata proof) external operational {
        require(!ended&&!ready&&initialized==puzzle.tiles.length/2);
        Settlement.verify(ebool.unwrap(backing),1,proof);ready=true;
    }
    function act(uint16 expected,RankCombat.Plan calldata p,externalEuint16[] calldata inputs,bytes calldata proof) external{
        require(ready&&!ended&&step==expected&&euint32.unwrap(pending)==0);
        require(msg.sender==accounts[p.seat]&&slot%players==p.seat);
        if(p.kind==0||p.kind==4){
            require(p.sources.length==0&&inputs.length==0&&p.dst==0&&proof.length==0);
            if(p.kind==4){
                payouts[p.seat]=Settlement.payout(puzzle,boardData,p.seat,token,withdrawalRecipient(msg.sender),unitRate());
                alive&=~uint8(1<<p.seat);
            }
            finish(p.seat,p.kind,p.dst,0);return;
        }
        dst=p.dst;kind=p.kind;
        pending=retreatRequired()?RankCombat.resolveWithRetreat(puzzle,boardData,p,inputs,proof,alive):
            RankCombat.resolve(puzzle,boardData,p,inputs,proof,alive);
    }
    function publish(uint16 expected,uint32 result,bytes calldata proof) external operational {
        require(!ended&&expected==step&&euint32.unwrap(pending)!=0);
        Settlement.verify(euint32.unwrap(pending),result,proof);
        uint8 seat=uint8(slot%players);
        if(result&2!=0){
            alive=RankBoard.capture(boardData,seat,dst,alive);
            if(retreatRequired())puzzle.captured[seat]|=uint128(1)<<dst;
        }
        RankCombat.commit(puzzle,boardData,seat,dst,uint8(result));
        if(result&4!=0){winner=seat;ended=true;}
        pending=euint32.wrap(0);finish(seat,kind,dst,uint8(result));
    }
    function finish(uint8 actor,uint8 action,uint8 target,uint8 result) private{
        // A match has at most 400 moves and at most seven initial slot offsets.
        unchecked {
            emit Played(step++,slot,actor,action,target,result);
            if(alive==0){ended=true;return;}
            do{++slot;}while(slot<limit&&alive&(1<<(slot%players))==0);
            if(slot>=limit)ended=true;
        }
    }
    function unitRate() internal view virtual returns(uint64){
        // configure bounds players to 2..8, rounds to 50 and tiles to 128.
        unchecked {
            return stake/(uint64(players)*(15+uint64(boardData.initialReserve)+limit/players)+neutralUnits()*uint64(puzzle.tiles.length));
        }
    }
    function settle() external virtual operational{
        require(ended&&!released);released=true;Settlement.release(token,keeper);
    }
    function grant(uint8 count) external operational{
        require(released&&!cancelled&&count>0&&granted+count<=boardData.owners.length);
        Settlement.grant(puzzle,observer,granted,granted+count);granted+=count;
    }
    function board() external view returns(uint8[] memory){return boardData.owners;}
    function stateOf(uint8 i) external view returns(euint16,euint32){return (puzzle.reserve[i],puzzle.known[i].types);}
    function cells() external view returns(euint16[] memory values,euint32[] memory masks){
        uint256 n=boardData.owners.length;values=new euint16[](n);masks=new euint32[](n);
        for(uint8 i;i<n;i++){values[i]=puzzle.capital[i];masks[i]=puzzle.cells[i].types;}
    }
    function answer() external view returns(euint32){require(winner<players);return puzzle.answer;}
}

// Separate implementation for a future factory. Existing clones retain their rules.
contract RankArenaOpen is RankArena {
    constructor(address sponsor,IMatchCredit asset) RankArena(sponsor,asset) {}
    function startingReserve(uint8 rounds) public pure override returns(uint8){
        return rounds<=15?10:20;
    }
}

// Independently drawn neutral balances are backed up to their initial maximum.
contract RankArenaV3 is RankArenaOpen {
    constructor(address sponsor,IMatchCredit asset) RankArenaOpen(sponsor,asset) {}
    function neutralUnits() internal pure override returns(uint8){return 2;}
    event Cancelled(uint16 step,address indexed refundTo);
    function cancel(uint16 expected,uint64 deadline,bytes calldata signatures) public virtual operational {
        require(stake!=0&&!ended&&!released&&step==expected&&euint32.unwrap(pending)==0);
        ended=true;released=true;cancelled=true;
        Settlement.cancel(accounts,token,deadline,signatures);
        emit Cancelled(step,keeper);
    }
}

// Each v4 match is fully sponsored. The wallet recorded at seat assignment is
// the sole recipient of its protected wealth and any earned prize.
contract RankArenaV4 is RankArenaV3 {
    constructor(address sponsor,IMatchCredit asset) RankArenaV3(sponsor,asset) {}
    RankAwards.Progress internal awards;
    // Linked-library events are declared here for clients following this arena.
    event SeatAward(uint8 indexed seat, address indexed recipient, bytes32 amount, uint64 prize);
    event SponsorSettlement(bytes32 amount, uint64 prizeRefund);

    function matchStake(uint64,uint8 n) internal view override returns(uint64){
        // Per-seat units include ten capital troops, thirty prize units and a five-unit fee.
        // The configured 128-system and eight-seat bounds keep the arithmetic below 1,000 units.
        unchecked {
            return (uint64(n)*(45+uint64(boardData.initialReserve))+uint64(puzzle.tiles.length)*2)*500_000;
        }
    }
    function unitRate() internal pure override returns(uint64){return 500_000;}
    function withdrawalRecipient(address account) internal view override returns(address){
        address human=RankAwards.owner(account);
        return human==address(0)?keeper:human;
    }
    function settle() external virtual override operational {
        require(ended&&!released);
        released=RankAwards.advance(puzzle,boardData,accounts,awards,token,observer,winner);
    }
}

contract RankArenaV5 is RankArenaV4 {
    constructor(address sponsor,IMatchCredit asset) RankArenaV4(sponsor,asset) {}
    function retreatRequired() internal pure override returns(bool){return true;}
}

contract RankArenaV6 is RankArenaV5,IERC7984Receiver {
    RankEntry.Deposits internal deposits;
    euint64 private cancelBalance;
    uint64[8] private cancelAmounts;
    uint8 private refundSeat;
    bool private refundsPriced;
    event EntryRefund(uint8 indexed seat,address indexed recipient,bytes32 amount);

    constructor(address sponsor,IMatchCredit asset) RankArenaV5(sponsor,asset) {}

    function prepareFunding() internal virtual override {
        for(uint8 seat;seat<players;seat++){
            if(RankAwards.owner(accounts[seat])!=address(0))deposits.humans++;
        }
        require(deposits.humans>0);
        deposits.deadline=uint64(block.timestamp+1 hours);
    }

    function entryAmount() public view virtual returns(uint64){
        return (45+uint64(boardData.initialReserve))*500_000;
    }

    function fundingDeadline() external view returns(uint64){return deposits.deadline;}
    function entriesConfirmed() external view returns(bool){return deposits.confirmed;}
    function depositStatus(uint8 seat) external view returns(ebool){return deposits.paid[seat];}

    function onConfidentialTransferReceived(address operator,address from,euint64 amount,bytes calldata data)
        external returns(ebool)
    {
        require(msg.sender==address(token)&&operator==from&&data.length==1&&!ended&&!deposits.confirmed&&block.timestamp<=deposits.deadline);
        uint8 seat=uint8(data[0]);
        require(seat<deposits.humans&&RankAwards.owner(accounts[seat])==from);
        return RankEntry.accept(deposits,seat,amount,entryAmount());
    }

    function confirmDeposits(bytes calldata proof) external operational{
        require(!ended&&!deposits.confirmed&&block.timestamp<=deposits.deadline);
        RankEntry.confirm(deposits,proof);
    }

    function seed(uint8 count) public override {
        require(deposits.confirmed);
        super.seed(count);
    }

    function settle() external override operational {
        require(ended&&!cancelled&&!released);
        released=RankAwards.advancePlayerFunded(puzzle,boardData,accounts,awards,token,observer,winner,deposits.humans);
    }

    function cancel(uint16 expected,uint64 deadline,bytes calldata signatures) public virtual override operational {
        require(stake!=0&&!ended&&!released&&step==expected&&euint32.unwrap(pending)==0);
        if(ready||block.timestamp<=deposits.deadline)Settlement.verifyCancellation(accounts,deadline,signatures);
        ended=true;cancelled=true;
        if(ready){
            cancelBalance=token.confidentialBalanceOf(address(this));
            FHE.makePubliclyDecryptable(cancelBalance);
            for(uint8 seat;seat<deposits.humans;seat++){
                euint64 paid=payouts[seat];
                if(euint64.unwrap(paid)!=0)FHE.makePubliclyDecryptable(paid);
            }
        }
        emit Cancelled(step,keeper);
    }

    function cancellationBalance() external view returns(euint64){return cancelBalance;}
    function confirmRefunds(uint64 balance,uint64[] calldata paid,bytes calldata proof) external operational {
        require(cancelled&&!released&&ready&&!refundsPriced&&paid.length==deposits.humans);
        bytes32[] memory handles=new bytes32[](deposits.humans+1);
        handles[0]=euint64.unwrap(cancelBalance);
        bytes memory values=abi.encode(balance);
        uint256 count=1;
        uint64 entry=entryAmount();
        uint64 owed;
        for(uint8 seat;seat<deposits.humans;seat++){
            bytes32 handle=euint64.unwrap(payouts[seat]);
            if(handle==bytes32(0))require(paid[seat]==0);
            else{
                handles[count++]=handle;
                values=bytes.concat(values,abi.encode(paid[seat]));
            }
            uint64 due=entry>paid[seat]?entry-paid[seat]:0;
            cancelAmounts[seat]=due;
            owed+=due;
        }
        assembly ("memory-safe"){mstore(handles,count)}
        FHE.checkSignatures(handles,values,proof);
        if(balance<owed)for(uint8 seat;seat<deposits.humans;seat++){
            cancelAmounts[seat]=uint64(uint128(cancelAmounts[seat])*balance/owed);
        }
        refundsPriced=true;
    }

    function settleCancelled() external operational {
        require(cancelled&&!released&&(!ready||refundsPriced));
        if(refundSeat==deposits.humans){
            released=true;
            Settlement.release(token,keeper);
            return;
        }
        uint8 seat=refundSeat++;
        address recipient=RankAwards.owner(accounts[seat]);
        euint64 requested=ready?FHE.asEuint64(cancelAmounts[seat]):RankEntry.unopenedRefund(deposits,seat,entryAmount());
        euint64 actual=RankEntry.pay(token,recipient,observer,requested);
        emit EntryRefund(seat,recipient,euint64.unwrap(actual));
    }
}

// Funding is fixed in the same factory transaction that creates the clone.
// Sponsored and maker-paid games use the v5 prize and cancellation rules.
// Only individual entries participate in deposit confirmation and refunds.
contract RankArenaV7 is RankArenaV6 {
    enum Funding {Unset, Sponsored, Players, Maker}
    Funding public fundingMode;

    constructor(address sponsor,IMatchCredit asset) RankArenaV6(sponsor,asset) {}

    function setupV7(address[] calldata wallets,address[] calldata readers,address spectator,
        bytes calldata coords,bytes calldata bases,uint8 rounds,Funding mode) external {
        require(players==0 && mode!=Funding.Unset);
        fundingMode=mode;
        setup(wallets,readers,spectator,coords,bases,rounds);
    }

    function prepareFunding() internal override {
        require(fundingMode!=Funding.Unset);
        if(fundingMode==Funding.Players) {
            super.prepareFunding();
        } else {
            // No personal deposits or prize-contribution refunds in these modes.
            deposits.confirmed=true;
        }
    }

    function entryAmount() public view override returns(uint64) {
        return fundingMode==Funding.Players ? super.entryAmount() : 0;
    }

    function cancel(uint16 expected,uint64 deadline,bytes calldata signatures) public override {
        if(fundingMode==Funding.Players) super.cancel(expected,deadline,signatures);
        else RankArenaV3.cancel(expected,deadline,signatures);
    }
}
