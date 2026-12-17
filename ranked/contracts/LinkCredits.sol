// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE,ebool,euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

interface ILinkToken {
    function confidentialTransfer(address to,euint64 amount) external returns(euint64);
}
interface ILinkFactory {
    function matches(bytes32 room) external view returns(address);
    function keeper() external view returns(address);
    function wallet(address owner) external view returns(address);
}
interface ILinkArena {
    function token() external view returns(address);
    function accounts(uint256 seat) external view returns(address);
    function fundingMode() external view returns(uint8);
    function stake() external view returns(uint64);
    function ready() external view returns(bool);
    function ended() external view returns(bool);
    function backing() external view returns(bytes32);
}

/// @notice Pay a maker-funded guest game using an existing ERC-7984 balance.
/// Only the funding result becomes public. The server verifies the room maker
/// against the receipt before it starts the game.
contract LinkCredits is IERC7984Receiver, ZamaEthereumConfig {
    ILinkToken public immutable token;
    ILinkFactory public immutable factory;
    ILinkFactory public immutable legacy;
    mapping(address arena=>mapping(address maker=>ebool)) public paid;
    mapping(address arena=>mapping(address maker=>uint256)) public lastBlock;
    event FundingChecked(address indexed arena,address indexed maker,bytes32 indexed room,bytes32 result);

    constructor(ILinkToken asset,ILinkFactory current,ILinkFactory previous) {
        require(address(asset).code.length>0&&address(current).code.length>0);
        require(address(previous)==address(0)||previous.keeper()==current.keeper());
        token=asset;
        factory=current;
        legacy=previous;
    }

    function onConfidentialTransferReceived(address operator,address from,euint64 sent,bytes calldata data)
        external returns(ebool accepted)
    {
        require(msg.sender==address(token)&&operator==from&&data.length==64);
        (bytes32 room,address arena)=abi.decode(data,(bytes32,address));
        ILinkArena game=ILinkArena(arena);
        require(arena!=address(0));
        if(factory.matches(room)==arena){
            require(game.fundingMode()==3);
        }else{
            require(address(legacy)!=address(0)&&legacy.matches(room)==arena);
            require(game.accounts(0)==legacy.wallet(legacy.keeper()));
        }
        require(game.token()==address(token)&&!game.ready()&&!game.ended()&&game.backing()==0);
        uint64 stake=game.stake();
        require(stake>0);
        ebool previous=paid[arena][from];
        if(ebool.unwrap(previous)==0)previous=FHE.asEbool(false);
        ebool eligible=FHE.and(FHE.not(previous),FHE.eq(sent,stake));
        euint64 amount=FHE.select(eligible,sent,FHE.asEuint64(0));
        FHE.allowTransient(amount,address(token));
        euint64 actual=token.confidentialTransfer(arena,amount);
        // ERC-7984 can report success while transferring encrypted zero.
        // On rejection the calling token refunds the original transfer.
        accepted=FHE.and(eligible,FHE.eq(actual,stake));
        ebool result=FHE.or(previous,accepted);
        FHE.allowThis(result);
        FHE.makePubliclyDecryptable(result);
        paid[arena][from]=result;
        lastBlock[arena][from]=block.number;
        emit FundingChecked(arena,from,room,ebool.unwrap(result));
        FHE.allowTransient(accepted,msg.sender);
    }
}
