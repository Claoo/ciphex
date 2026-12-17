// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

interface ISeatGame {
    function accounts(uint256 seat) external view returns(address);
    function keeper() external view returns(address);
}
abstract contract Control {
    bytes4 internal constant ACT=bytes4(keccak256("act(uint16,(uint8,uint8,uint8,bytes),bytes32[],bytes)"));
    function forward(address game,bytes calldata data) internal {
        require(bytes4(data[:4])==ACT);
        (bool ok,bytes memory err)=game.call(data);
        if(!ok)assembly ("memory-safe"){ revert(add(err,32),mload(err)) }
    }
}
contract GameAccount is Control {
    address public owner;
    uint256 public epoch;
    bytes32 private constant DOMAIN=keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant SESSION=keccak256("Play(address game,uint8 seat,address session,uint256 expiry,uint256 epoch)");
    function init(address user) external{require(owner==address(0)&&user!=address(0));owner=user;}
    function revoke() external{require(msg.sender==owner);++epoch;}
    function execute(address game,uint8 seat,address session,uint256 expiry,bytes calldata auth,bytes calldata data,bytes calldata signature) external {
        require(msg.sender==ISeatGame(game).keeper()&&ISeatGame(game).accounts(seat)==address(this));
        require(block.timestamp<=expiry&&expiry<=block.timestamp+7 days&&session!=address(0));
        bytes32 domain=keccak256(abi.encode(DOMAIN,keccak256("HexOrion Ranked"),keccak256("1"),block.chainid,address(this)));
        bytes32 play=keccak256(abi.encode(SESSION,game,seat,session,expiry,epoch));
        require(ECDSA.recover(MessageHashUtils.toTypedDataHash(domain,play),auth)==owner);
        bytes32 order=keccak256(abi.encode(block.chainid,address(this),game,seat,epoch,keccak256(data)));
        require(ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(order),signature)==session);
        // Voluntary withdrawal requires a fresh owner signature, never an ambient session.
        uint256 offset=36+uint256(bytes32(data[36:68]));
        if(uint256(bytes32(data[offset:offset+32]))==4)require(session==owner);
        forward(game,data);
    }
}
contract NpcController is Control {
    function owner() external pure returns(address){return address(0);}
    address public game;
    uint8 public seat;
    function init(address arena,uint8 slot) external{require(game==address(0));game=arena;seat=slot;}
    function execute(bytes calldata data) external{
        require(msg.sender==ISeatGame(game).keeper()&&ISeatGame(game).accounts(seat)==address(this));
        forward(game,data);
    }
}
contract GameFactory {
    address public immutable keeper;
    address public immutable model;
    address public immutable human;
    address public immutable bot;
    mapping(address=>address) public wallet;
    mapping(bytes32=>address) public matches;
    event Created(bytes32 indexed id,address indexed game);
    constructor(address implementation){
        keeper=msg.sender;model=implementation;human=address(new GameAccount());bot=address(new NpcController());
    }
    function create(bytes32 id,address[] calldata users,address[] calldata readers,address observer,bytes calldata coords,bytes calldata bases,uint8 rounds) external{
        (address arena,address[] memory accounts)=allocate(id,users,readers.length);
        IRanked(arena).setup(accounts,readers,observer,coords,bases,rounds);
        emit Created(id,arena);
    }

    function createV7(bytes32 id,address[] calldata users,address[] calldata readers,address observer,
        bytes calldata coords,bytes calldata bases,uint8 rounds,uint8 mode) external {
        // Maker-paid links have one guest seat controlled by the game treasury.
        if(mode==3)require(users.length==1 && users[0]==keeper);
        (address arena,address[] memory accounts)=allocate(id,users,readers.length);
        IRankedV7(arena).setupV7(accounts,readers,observer,coords,bases,rounds,mode);
        emit Created(id,arena);
    }

    function allocate(bytes32 id,address[] calldata users,uint256 count)
        private returns(address arena,address[] memory accounts) {
        require(msg.sender==keeper&&matches[id]==address(0)&&count>=users.length);
        arena=Clones.clone(model);matches[id]=arena;
        accounts=new address[](count);
        for(uint8 i;i<accounts.length;i++){
            if(i<users.length){
                address user=users[i];
                require(user!=address(0));
                for(uint8 j;j<i;j++)require(users[j]!=user);
                if(wallet[user]==address(0)){
                    address w=Clones.clone(human);GameAccount(w).init(user);wallet[user]=w;
                }
                accounts[i]=wallet[user];
            }else{
                accounts[i]=Clones.clone(bot);NpcController(accounts[i]).init(arena,i);
            }
        }
    }
}
interface IRankedV7 {
    function setupV7(address[] calldata wallets,address[] calldata readers,address spectator,
        bytes calldata coords,bytes calldata bases,uint8 rounds,uint8 mode) external;
}
interface IRanked{
    function setup(address[] calldata wallets,address[] calldata readers,address spectator,bytes calldata coords,bytes calldata bases,uint8 rounds) external;
}
