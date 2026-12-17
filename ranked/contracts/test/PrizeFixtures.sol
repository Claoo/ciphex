// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {RankArenaV4} from "../RankArena.sol";
import {IMatchCredit} from "../RankSecrets.sol";
import {FHE,euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract PrizeTokenMock is ZamaEthereumConfig {
    mapping(address=>euint64) private balances;
    event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount);

    function fund(address to,uint64 value) external {
        require(euint64.unwrap(balances[to])==0);
        save(to,FHE.asEuint64(value));
    }

    function confidentialBalanceOf(address account) external view returns(euint64){return balances[account];}

    function confidentialTransfer(address to,euint64 requested) external returns(euint64){
        euint64 old=balances[msg.sender];
        euint64 actual=FHE.select(FHE.le(requested,old),requested,FHE.asEuint64(0));
        save(msg.sender,FHE.sub(old,actual));
        save(to,FHE.add(balances[to],actual));
        FHE.allowThis(actual);
        FHE.allow(actual,msg.sender);
        FHE.allow(actual,to);
        emit ConfidentialTransfer(msg.sender,to,euint64.unwrap(actual));
        return actual;
    }

    function save(address account,euint64 value) private {
        balances[account]=value;
        FHE.allowThis(value);
        FHE.allow(value,account);
    }
}

contract PrizeArenaFixture is RankArenaV4 {
    constructor(address sponsor,IMatchCredit asset) RankArenaV4(sponsor,asset) {}

    // Controlled terminal state for payout tests. The production factory uses RankArenaV4.
    function finishFixture(uint8 objectiveWinner,uint8 activeSeats,uint8 unlockedSeats) external operational {
        require(ready&&!ended);
        for(uint8 seat;seat<players;seat++){
            if(unlockedSeats&(1<<seat)!=0){
                puzzle.known[seat].types=FHE.asEuint32(7168);
                FHE.allowThis(puzzle.known[seat].types);
            }
        }
        for(uint256 i;i<boardData.owners.length;i++){
            uint8 seat=boardData.owners[i];
            if(seat<players&&activeSeats&(1<<seat)==0)boardData.owners[i]=players;
        }
        winner=objectiveWinner;
        alive=activeSeats;
        ended=true;
    }
}
