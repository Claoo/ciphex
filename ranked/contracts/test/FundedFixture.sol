// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {RankArenaV6,RankArenaV7} from "../RankArena.sol";
import {IMatchCredit} from "../RankSecrets.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";

contract FundedArenaFixture is RankArenaV6 {
    constructor(address sponsor,IMatchCredit asset) RankArenaV6(sponsor,asset) {}

    function setProtectedReserve(uint8 seat,uint16 reserve) external operational {
        require(ready&&!ended);
        puzzle.reserve[seat]=FHE.asEuint16(reserve);
        puzzle.known[seat].types=FHE.asEuint32(7168);
        FHE.allowThis(puzzle.reserve[seat]);
        FHE.allowThis(puzzle.known[seat].types);
    }

    function endWithoutWinner() external operational {
        require(ready&&!ended);
        ended=true;
    }
}

contract UnifiedArenaFixture is RankArenaV7 {
    constructor(address sponsor,IMatchCredit asset) RankArenaV7(sponsor,asset) {}

    function setProtectedReserve(uint8 seat,uint16 reserve) external operational {
        require(ready&&!ended);
        puzzle.reserve[seat]=FHE.asEuint16(reserve);
        puzzle.known[seat].types=FHE.asEuint32(7168);
        FHE.allowThis(puzzle.reserve[seat]);
        FHE.allowThis(puzzle.known[seat].types);
    }

    function endWithoutWinner() external operational {
        require(ready&&!ended);
        ended=true;
    }
}
