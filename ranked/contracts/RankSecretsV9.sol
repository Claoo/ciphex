// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint32, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IMatchCredit} from "./RankSecrets.sol";

// Private 24-bit game puzzle packed into a single euint64:
//   bits [0..23]  = pad (24-bit key fragments)
//   bits [24..47] = payload (24-bit sealedWord fragments)
//   bits [48..60] = types (13 bits: 6 XKey [0..5], 4 X [6..9], 3 Safe Retreat [10..12])
// Never grant FHE.allow on packed euint64s to any reader; expose only euint32 types.
library RankSecretsV9 {
    uint32 private constant X_KEY = 63;
    uint32 private constant PUZZLE = 1023;
    uint32 private constant RETREAT = 7168;
    uint32 private constant ALL_TYPES = 8191;
    uint64 private constant PACKED_PUZZLE_MASK = 0x03FFFFFFFFFFFFFF;

    struct Map {
        euint16[128] capital;
        euint16[8] reserve;
        euint64[128] cells;
        euint32[128] cellTypes;
        euint64[8] known;
        euint32[8] knownTypes;
        bytes tiles;
        euint32 secret;
        euint32 key;
        euint32 sealedWord;
        euint32 answer;
        bytes troopTiles;
        uint64 openingPairs;
        euint16 forfeitedUnits;
    }

    function release(IMatchCredit token, address keeper, uint64 stake) public {
        euint64 amount = FHE.asEuint64(stake);
        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(keeper, amount);
    }

    function extractTypes(euint64 packed) internal returns (euint32) {
        return FHE.asEuint32(FHE.shr(packed, 48));
    }

    function merge(euint64 a, euint64 b) internal returns (euint64) {
        return FHE.or(a, b);
    }

    function start(
        Map storage m,
        IMatchCredit token,
        address[] memory readers,
        bytes memory homes,
        uint64 stake,
        uint8 initialReserve
    ) public returns (ebool backing) {
        backing = FHE.ge(token.confidentialBalanceOf(address(this)), stake);
        FHE.allowThis(backing);
        FHE.makePubliclyDecryptable(backing);
        for (uint8 i; i < readers.length; i++) {
            // Identical trivial encryptions share a handle and therefore an ACL.
            euint16 salt = FHE.randEuint16();
            euint16 zero = FHE.sub(salt, salt);
            euint16 value = FHE.add(zero, 10);
            m.reserve[i] = FHE.add(zero, uint16(initialReserve));
            FHE.allowThis(m.reserve[i]);
            FHE.allow(m.reserve[i], readers[i]);
            m.capital[uint8(homes[i])] = value;
            FHE.allowThis(value);
            FHE.allow(value, readers[i]);
            m.known[i] = FHE.asEuint64(zero);
            FHE.allowThis(m.known[i]);
            euint32 zTypes = FHE.asEuint32(zero);
            m.knownTypes[i] = zTypes;
            FHE.allowThis(zTypes);
            FHE.allow(zTypes, readers[i]);
        }
        m.secret = FHE.randEuint32(16777216);
        m.key = FHE.randEuint32(16777216);
        m.sealedWord = FHE.xor(m.secret, m.key);
        FHE.allowThis(m.secret);
        FHE.allowThis(m.key);
        FHE.allowThis(m.sealedWord);
        m.forfeitedUnits = FHE.asEuint16(0);
        FHE.allowThis(m.forfeitedUnits);
    }

    function piece(Map storage m, uint8 k) private returns (euint64) {
        if (k < 6) {
            return FHE.or(
                FHE.asEuint64(FHE.and(m.key, uint32(15) << (4 * k))),
                uint64(1) << (48 + k)
            );
        }
        return FHE.or(
            FHE.shl(FHE.asEuint64(FHE.and(m.sealedWord, uint32(63) << (6 * (k - 6)))), 24),
            uint64(1) << (48 + k)
        );
    }

    function storeCell(Map storage m, uint8 id, euint64 packed) private {
        m.cells[id] = packed;
        FHE.allowThis(packed);
        euint32 types = extractTypes(packed);
        m.cellTypes[id] = types;
        FHE.allowThis(types);
    }

    function seedTroops(Map storage m, uint8 i) private {
        bytes storage troopOrder = m.troopTiles.length == 0 ? m.tiles : m.troopTiles;
        uint8 x = uint8(troopOrder[2 * i]);
        uint8 y = uint8(troopOrder[2 * i + 1]);
        euint16 value = FHE.add(FHE.randEuint16(8), 1);
        // Skip five without exposing the orientation of the 1..4 / 6..9 split.
        if (m.openingPairs & (uint64(1) << i) != 0) {
            value = FHE.select(FHE.gt(value, 4), FHE.add(value, 1), value);
        }
        m.capital[x] = value;
        m.capital[y] = FHE.sub(FHE.asEuint16(10), value);
        FHE.allowThis(value);
        FHE.allowThis(m.capital[y]);
        if (i == 0 && troopOrder.length % 2 == 1) {
            uint8 last = uint8(troopOrder[troopOrder.length - 1]);
            m.capital[last] = FHE.asEuint16(5);
            FHE.allowThis(m.capital[last]);
        }
    }

    function seedNeutral(Map storage m, uint8 id) private {
        // Two independent bits give 0/1/2 with probabilities 1/4, 1/2, 1/4.
        euint16 amount = FHE.add(FHE.randEuint16(2), FHE.randEuint16(2));
        m.capital[id] = amount;
        FHE.allowThis(amount);
    }

    function seedPair(Map storage m, uint8 i, bool independent) public {
        uint8 x = uint8(m.tiles[2 * i]);
        uint8 y = uint8(m.tiles[2 * i + 1]);
        if (independent) {
            seedNeutral(m, x);
            seedNeutral(m, y);
            if (i == 0 && m.tiles.length % 2 == 1) seedNeutral(m, uint8(m.tiles[m.tiles.length - 1]));
        } else {
            seedTroops(m, i);
        }
        uint8 k = i % 5;
        euint64 a = piece(m, k);
        euint64 b = piece(m, k + 5);
        ebool bit = FHE.randEbool();
        euint64 first = FHE.select(bit, a, b);
        euint64 second = FHE.select(bit, b, a);
        ebool u = FHE.randEbool();
        euint64 left = FHE.asEuint64(uint64(1) << (58 + (i % 3)));
        euint64 right = FHE.asEuint64(uint64(1) << (58 + ((i + 1) % 3)));
        first = merge(first, FHE.select(u, left, right));
        second = merge(second, FHE.select(u, right, left));
        storeCell(m, x, first);
        storeCell(m, y, second);
        if (i == 0 && m.tiles.length % 2 == 1) {
            uint8 last = uint8(m.tiles[m.tiles.length - 1]);
            euint64 extra = FHE.select(FHE.randEbool(), piece(m, 2), piece(m, 8));
            extra = merge(extra, FHE.select(FHE.randEbool(), left, right));
            storeCell(m, last, extra);
        }
    }

    function discoverV9(
        Map storage m,
        uint8 seat,
        uint128 newlyLinkedMask,
        uint8 victim,
        ebool won,
        address reader
    ) public returns (ebool solved) {
        if (newlyLinkedMask == 0) {
            return FHE.asEbool(false);
        }
        euint64[] memory items = new euint64[](129);
        uint256 len;
        uint128 rem = newlyLinkedMask;
        while (rem != 0) {
            uint8 idx = _ctz128(rem);
            rem &= rem - 1;
            euint64 c = m.cells[idx];
            if (euint64.unwrap(c) != 0) items[len++] = c;
        }
        if (victim < 8 && euint64.unwrap(m.known[victim]) != 0) {
            items[len++] = FHE.and(m.known[victim], PACKED_PUZZLE_MASK);
        }

        euint64 prior = m.known[seat];
        euint64 collected = prior;
        if (len > 0) {
            euint64 found = _orTree64(items, len);
            collected = euint64.unwrap(prior) == 0 ? found : merge(prior, found);
        }

        euint64 next = FHE.select(won, collected, prior);
        m.known[seat] = next;
        FHE.allowThis(next);
        euint32 nextTypes = extractTypes(next);
        m.knownTypes[seat] = nextTypes;
        FHE.allowThis(nextTypes);
        FHE.allow(nextTypes, reader);

        euint32 pad = FHE.and(FHE.asEuint32(next), uint32(0xFFFFFF));
        euint32 payload = FHE.and(FHE.asEuint32(FHE.shr(next, 24)), uint32(0xFFFFFF));
        euint32 answer = FHE.xor(pad, payload);
        m.answer = answer;
        FHE.allowThis(answer);

        solved = FHE.and(
            FHE.eq(FHE.and(nextTypes, ALL_TYPES), ALL_TYPES),
            FHE.eq(answer, m.secret)
        );
    }

    function inheritOnCapitalCapture(
        Map storage m,
        uint8 victim,
        uint8 homeCell,
        address victimReader
    ) public {
        euint64 inherited = FHE.and(m.known[victim], PACKED_PUZZLE_MASK);
        euint64 existing = m.cells[homeCell];
        euint64 updated = euint64.unwrap(existing) == 0 ? inherited : merge(existing, inherited);
        storeCell(m, homeCell, updated);

        euint64 zero64 = FHE.asEuint64(0);
        m.known[victim] = zero64;
        FHE.allowThis(zero64);
        euint32 zero32 = FHE.asEuint32(0);
        m.knownTypes[victim] = zero32;
        FHE.allowThis(zero32);
        FHE.allow(zero32, victimReader);
    }

    function rebuildLinked(
        Map storage m,
        uint8 seat,
        uint128 linkedMask,
        address reader
    ) public {
        euint64[] memory items = new euint64[](128);
        uint256 len;
        uint128 rem = linkedMask;
        while (rem != 0) {
            uint8 idx = _ctz128(rem);
            rem &= rem - 1;
            euint64 c = m.cells[idx];
            if (euint64.unwrap(c) != 0) items[len++] = c;
        }

        if (len == 0) {
            euint64 zero64 = FHE.asEuint64(0);
            m.known[seat] = zero64;
            FHE.allowThis(zero64);
            euint32 zero32 = FHE.asEuint32(0);
            m.knownTypes[seat] = zero32;
            FHE.allowThis(zero32);
            FHE.allow(zero32, reader);
            return;
        }

        euint64 rebuilt = _orTree64(items, len);
        m.known[seat] = rebuilt;
        FHE.allowThis(rebuilt);
        euint32 types = extractTypes(rebuilt);
        m.knownTypes[seat] = types;
        FHE.allowThis(types);
        FHE.allow(types, reader);
    }

    function sumTree16(euint16[] memory items, uint256 len) public returns (euint16) {
        if (len == 0) return FHE.asEuint16(0);
        while (len > 1) {
            uint256 half = len >> 1;
            for (uint256 j; j < half; j++) {
                items[j] = FHE.add(items[2 * j], items[2 * j + 1]);
            }
            if ((len & 1) != 0) {
                items[half] = items[len - 1];
                len = half + 1;
            } else {
                len = half;
            }
        }
        return items[0];
    }

    function _orTree64(euint64[] memory items, uint256 len) private returns (euint64) {
        while (len > 1) {
            uint256 half = len >> 1;
            for (uint256 j; j < half; j++) {
                items[j] = merge(items[2 * j], items[2 * j + 1]);
            }
            if ((len & 1) != 0) {
                items[half] = items[len - 1];
                len = half + 1;
            } else {
                len = half;
            }
        }
        return items[0];
    }

    function _ctz128(uint128 x) private pure returns (uint8 r) {
        if (uint64(x) == 0) { r += 64; x >>= 64; }
        if (uint32(x) == 0) { r += 32; x >>= 32; }
        if (uint16(x) == 0) { r += 16; x >>= 16; }
        if (uint8(x) == 0) { r += 8; x >>= 8; }
        if ((uint8(x) & 0x0F) == 0) { r += 4; x >>= 4; }
        if ((uint8(x) & 0x03) == 0) { r += 2; x >>= 2; }
        if ((uint8(x) & 0x01) == 0) { r += 1; }
    }
}
