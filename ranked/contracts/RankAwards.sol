// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE,euint16,euint64} from "@fhevm/solidity/lib/FHE.sol";
import {RankSecrets,IMatchCredit} from "./RankSecrets.sol";
import {RankBoard} from "./RankBoard.sol";
import {IParticipant} from "./Settlement.sol";

library RankAwards {
    uint64 internal constant UNIT = 500_000;
    uint64 internal constant PRIZE = 15_000_000;
    struct Progress {uint8 nextSeat;}

    event SeatAward(uint8 indexed seat, address indexed recipient, bytes32 amount, uint64 prize);
    event SponsorSettlement(bytes32 amount, uint64 prizeRefund);

    function owner(address account) public view returns(address){
        return IParticipant(account).owner();
    }

    function advance(
        RankSecrets.Map storage puzzle,RankBoard.Board storage board,address[] storage seats,
        Progress storage progress,IMatchCredit token,address reader,uint8 winner
    ) public returns(bool){
        return advanceAwards(puzzle,board,seats,progress,token,reader,winner,0);
    }
    function advancePlayerFunded(
        RankSecrets.Map storage puzzle,RankBoard.Board storage board,address[] storage seats,
        Progress storage progress,IMatchCredit token,address reader,uint8 winner,uint8 humanCount
    ) public returns(bool){
        return advanceAwards(puzzle,board,seats,progress,token,reader,winner,humanCount);
    }
    function advanceAwards(
        RankSecrets.Map storage puzzle,RankBoard.Board storage board,address[] storage seats,
        Progress storage progress,IMatchCredit token,address reader,uint8 winner,uint8 humanCount
    ) private returns(bool){
        uint8 n=uint8(seats.length);
        uint8 seat=progress.nextSeat;
        uint64 pool=PRIZE*n;
        bool refundPrize=winner>=n||owner(seats[winner])==address(0);
        if(seat==n){
            uint64 refund=refundPrize?pool-PRIZE*humanCount:0;
            emit SponsorSettlement(euint64.unwrap(transfer(token,msg.sender,reader,token.confidentialBalanceOf(address(this)))),refund);
            return true;
        }
        progress.nextSeat=seat+1;
        address human=owner(seats[seat]);
        if(human!=address(0))paySeat(puzzle,board,token,seat,human,reader,seat==winner?pool:0,refundPrize&&humanCount!=0?PRIZE:0);
        return false;
    }

    function paySeat(
        RankSecrets.Map storage puzzle,RankBoard.Board storage board,IMatchCredit token,
        uint8 seat,address recipient,address reader,uint64 prize,uint64 prizeRefund
    ) private {
        // The terminal U claim is based on current ownership even without a capital.
        // A prior withdrawal already cleared the reserve and changed territory ownership.
        euint16 owned=puzzle.reserve[seat];
        for(uint256 i;i<board.owners.length;i++){
            if(board.owners[i]==seat)owned=FHE.add(owned,puzzle.capital[i]);
        }
        euint64 protectedValue=FHE.mul(FHE.asEuint64(owned),UNIT);
        euint64 amount=FHE.add(FHE.asEuint64(prize+prizeRefund),FHE.select(FHE.eq(FHE.and(puzzle.known[seat].types,7168),7168),
            protectedValue,FHE.asEuint64(0)));
        emit SeatAward(seat,recipient,euint64.unwrap(transfer(token,recipient,reader,amount)),prize);
    }

    function transfer(IMatchCredit token,address recipient,address reader,euint64 amount) private returns(euint64 actual){
        FHE.allowTransient(amount,address(token));
        actual=token.confidentialTransfer(recipient,amount);
        FHE.allowThis(actual);
        FHE.allow(actual,reader);
    }
}
