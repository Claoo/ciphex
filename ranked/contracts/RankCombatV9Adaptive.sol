// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint32, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {IMatchCredit} from "./RankSecrets.sol";
import {RankSecretsV9} from "./RankSecretsV9.sol";
import {RankBoardV9Adaptive} from "./RankBoardV9Adaptive.sol";

library RankCombatV9Adaptive {
    struct Plan {
        uint8 seat;
        uint8 kind;
        uint8 dst;
        bytes sources;
    }

    function seed(
        RankSecretsV9.Map storage m,
        RankBoardV9Adaptive.Board storage b,
        IMatchCredit token,
        uint64 stake,
        uint8 offset,
        uint8 count
    ) public returns (ebool funding) {
        if (offset == 0) {
            funding = RankSecretsV9.start(m, token, b.readers, b.homes, stake, b.initialReserve);
        }
        for (uint8 j; j < count; j++) {
            RankSecretsV9.seedPair(m, offset + j, b.neutralUnits == 2);
        }
    }

    function resolveV9(
        RankSecretsV9.Map storage m,
        RankBoardV9Adaptive.Board storage b,
        Plan calldata p,
        externalEuint16[] calldata inputs,
        bytes calldata proof,
        uint8 alive
    ) public returns (euint32 result) {
        uint16 d = RankBoardV9Adaptive.validate(b, p.seat, p.kind, p.sources, p.dst);
        require(inputs.length == p.sources.length);

        euint16[] memory a = new euint16[](inputs.length);
        euint16[] memory v = new euint16[](inputs.length);
        euint16[] memory sums = new euint16[](inputs.length);
        ebool[] memory checks = new ebool[](inputs.length);
        address reader = b.readers[p.seat];

        for (uint8 i; i < inputs.length; i++) {
            a[i] = FHE.fromExternal(inputs[i], proof);
            v[i] = p.kind == 3 ? m.reserve[p.seat] : m.capital[uint8(p.sources[i])];
            checks[i] = FHE.and(FHE.gt(a[i], 0), p.kind == 3 ? FHE.le(a[i], v[i]) : FHE.lt(a[i], v[i]));
            sums[i] = a[i];
        }
        // Associative reduction; avoid add(0,a) and and(true,condition).
        for (uint256 width=1; width<inputs.length; width*=2) {
            for (uint256 i=0; i+width<inputs.length; i+=2*width) {
                sums[i] = FHE.add(sums[i],sums[i+width]);
                checks[i] = FHE.and(checks[i],checks[i+width]);
            }
        }
        euint16 total = sums[0];
        ebool valid = checks[0];

        // Total funded troops across all boards are below 1,500. An invalid sum is discarded.
        euint16 target = m.capital[p.dst];
        ebool win = FHE.asEbool(false);
        ebool solved = FHE.asEbool(false);
        uint8 victim = 8;

        if (p.kind == 1) {
            victim = RankBoardV9Adaptive.victim(b, p.dst, alive);
            euint16 defBase = victim < 8 ? FHE.add(target, m.reserve[victim]) : target;
            win = FHE.and(valid, FHE.gt(total, FHE.add(defBase, d)));
            uint128 newMask = RankBoardV9Adaptive.previewLinkedAfterCapture(b, p.seat, p.dst, alive);
            uint128 delta = newMask & ~b.linkedMask[p.seat];
            solved = RankSecretsV9.discoverV9(m, p.seat, delta, victim, win, reader);
        } else {
            valid = FHE.and(valid, FHE.le(FHE.add(total, target), 10));
        }

        euint16 zero = FHE.asEuint16(0);
        euint16 one = FHE.asEuint16(1);
        for (uint8 i; i < v.length; i++) {
            euint16 cost = p.kind == 1 ? FHE.select(win, a[i], i == 0 ? one : zero) : a[i];
            euint16 left = FHE.sub(v[i], FHE.select(valid, cost, zero));
            FHE.allowThis(left);
            FHE.allow(left, reader);
            if (p.kind == 3) m.reserve[p.seat] = left;
            else m.capital[uint8(p.sources[i])] = left;
        }

        euint16 gain = p.kind == 1 ? FHE.select(win, total, one) : total;
        if (p.kind == 1 && victim < 8) {
            euint16 absorbed = FHE.select(win, m.reserve[victim], zero);
            m.capital[p.dst] = FHE.add(FHE.add(target, absorbed), FHE.select(valid, gain, zero));
            m.reserve[victim] = FHE.select(win, zero, m.reserve[victim]);
            FHE.allowThis(m.reserve[victim]);
            FHE.allow(m.reserve[victim], b.readers[victim]);
        } else {
            m.capital[p.dst] = FHE.add(target, FHE.select(valid, gain, zero));
        }
        FHE.allowThis(m.capital[p.dst]);

        result = FHE.or(
            FHE.asEuint32(valid),
            FHE.or(FHE.shl(FHE.asEuint32(win), 1), FHE.shl(FHE.asEuint32(solved), 2))
        );
        FHE.allowThis(result);
        FHE.makePubliclyDecryptable(result);
    }

    function commit(
        RankSecretsV9.Map storage m,
        RankBoardV9Adaptive.Board storage b,
        uint8 seat,
        uint8 dst,
        uint8 result
    ) public {
        address reader = b.readers[seat];
        if (result & 2 != 0) {
            euint32 types = m.cellTypes[dst];
            if (euint32.unwrap(types) != 0) FHE.allow(types, reader);
        }
        if (b.owners[dst] < b.readers.length) {
            FHE.allow(m.capital[dst], b.readers[b.owners[dst]]);
        }
        if (result & 4 != 0) FHE.allow(m.answer, reader);
    }
}
