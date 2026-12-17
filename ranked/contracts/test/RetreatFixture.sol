// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {RankArenaV5} from "../RankArena.sol";
import {IMatchCredit} from "../RankSecrets.sol";
import {FHE,euint32} from "@fhevm/solidity/lib/FHE.sol";

contract RetreatArenaFixture is RankArenaV5 {
    constructor(address sponsor,IMatchCredit asset) RankArenaV5(sponsor,asset) {}

    function setPuzzle(uint8 player,uint32 types,uint32 pad,uint32 sealedPiece) external operational {
        require(ready&&!ended);
        puzzle.secret=save(0x123456);
        puzzle.known[player].types=save(types);
        puzzle.known[player].pad=save(pad);
        puzzle.known[player].payload=save(sealedPiece);
    }

    function setTarget(uint8 source,uint8 target,uint32 types,uint16 troops) external operational {
        require(ready&&!ended);
        boardData.owners[target]=players;
        puzzle.cells[target].types=save(types);
        puzzle.cells[target].pad=save(0);
        puzzle.cells[target].payload=save(0);
        puzzle.capital[source]=FHE.asEuint16(10);
        puzzle.capital[target]=FHE.asEuint16(troops);
        FHE.allowThis(puzzle.capital[source]);
        FHE.allowThis(puzzle.capital[target]);
        FHE.allow(puzzle.capital[source],boardData.readers[boardData.owners[source]]);
    }

    function save(uint32 value) private returns(euint32 encrypted) {
        encrypted=FHE.asEuint32(value);
        FHE.allowThis(encrypted);
    }
}
