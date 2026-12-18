// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {TopologyCatalog} from "./TopologyCatalog.sol";
library RankBoardV9Adaptive {
    struct Board {
        address[] readers;
        bytes coords;
        bytes homes;
        uint8[] owners;
        uint8 initialReserve;
        uint8 neutralUnits;
        uint128[128] adjMask;
        uint128[8] linkedMask;
    }

    function configure(
        Board storage b,
        bytes storage tiles,
        address[] calldata identities,
        address spectator,
        bytes calldata positions,
        bytes calldata bases,
        uint8 rounds
    ) public returns (uint64 stake) {
        require(identities.length >= 2 && identities.length <= 8 && bases.length == identities.length);
        require(positions.length % 2 == 0 && positions.length <= 256 && positions.length / 2 >= bases.length + 10);
        require(rounds > 0 && rounds <= 60);

        uint8 players = uint8(bases.length);
        uint8 size = uint8(positions.length / 2);
        uint64 units = uint64(players) * (15 + uint64(b.initialReserve) + uint64(rounds))
            + uint64(size - players) * b.neutralUnits;
        stake = units * (units <= 1450 ? 500000 : 250000);

        b.coords = positions;
        b.homes = bases;
        b.owners = new uint8[](size);

        bytes memory p = positions;
        for (uint8 i; i < size; i++) {
            require(uint8(p[2 * uint16(i)]) < 64 && uint8(p[2 * uint16(i) + 1]) < 64);
            b.owners[i] = players;
        }
        bytes memory index = new bytes(4096);
        for (uint8 i; i < size; i++) {
            uint16 key = uint16(uint8(p[2 * uint16(i)])) * 64 + uint8(p[2 * uint16(i) + 1]);
            require(index[key] == 0);
            index[key] = bytes1(i + 1);
        }
        bytes memory canonical = TopologyCatalog.data(players);
        require(canonical.length == uint256(size) * 8);
        uint8[128] memory inverse;
        for (uint8 c; c < size; c++) {
            uint256 offset = uint256(c) * 8;
            uint16 key = uint16(uint8(canonical[offset])) * 64 + uint8(canonical[offset+1]);
            uint8 encoded = uint8(index[key]);
            require(encoded != 0);
            inverse[c] = encoded - 1;
        }
        for (uint8 c; c < size; c++) {
            uint8 id = inverse[c];
            uint128 mask;
            for (uint8 d; d < 6; d++) {
                uint8 neighbour = uint8(canonical[uint256(c)*8+2+d]);
                if (neighbour != 255) mask |= uint128(1) << inverse[neighbour];
            }
            if (mask != 0) b.adjMask[id] = mask;
        }

        bytes memory homeIds = TopologyCatalog.homes(players);
        uint128 homeMask;
        for (uint8 i; i < players; i++) homeMask |= uint128(1) << inverse[uint8(homeIds[i])];
        for (uint8 i; i < players; i++) {
            require(uint8(bases[i]) < size && homeMask & (uint128(1) << uint8(bases[i])) != 0);
            require(identities[i] != spectator && identities[i] != address(0) && identities[i] != msg.sender);
            for (uint8 j; j < i; j++) require(identities[i] != identities[j]);
            b.readers.push(identities[i]);
            uint8 base = uint8(bases[i]);
            require(base < size && b.owners[base] == players);
            b.owners[base] = i;
            b.linkedMask[i] = uint128(1) << base;
        }
        for (uint8 i; i < size; i++) if (b.owners[i] == players) tiles.push(bytes1(i));
    }

    function direction(bytes memory p, uint16 a, uint16 b) private pure returns (uint8) {
        int8 x = int8(uint8(p[2 * a])) - int8(uint8(p[2 * b]));
        int8 y = int8(uint8(p[2 * a + 1])) - int8(uint8(p[2 * b + 1]));
        if (x == 1 && y == -1) return 0;
        if (x == 1 && y == 0) return 1;
        if (x == 0 && y == 1) return 2;
        if (x == -1 && y == 1) return 3;
        if (x == -1 && y == 0) return 4;
        if (x == 0 && y == -1) return 5;
        return 6;
    }

    // Reserve two disjoint neutral neighbors per capital. The public schedule does
    // not encode which of them is weak. Preserve all unaffected troop pairs.
    function openingPlan(bytes memory p, bytes memory homes, bytes memory tiles)
        public pure returns (bytes memory order, uint64 openingPairs)
    {
        require(tiles.length >= 2 * homes.length && tiles.length <= 128);
        bytes memory replacements = new bytes(tiles.length);
        uint256 selected;
        uint256 used;
        for (uint256 h; h < homes.length; h++) {
            uint256 start = used;
            for (uint256 j; j < tiles.length && used < start + 2; j++) {
                uint8 id = uint8(tiles[j]);
                if (direction(p, id, uint8(homes[h])) >= 6) continue;
                for (uint256 k; k < homes.length; k++) {
                    if (k != h) require(direction(p, id, uint8(homes[k])) >= 6);
                }
                selected |= uint256(1) << id;
                replacements[used++] = tiles[j];
            }
            require(used == start + 2);
        }
        order = new bytes(tiles.length);
        uint256 cursor;
        for (uint256 j; j < tiles.length; j += 2) {
            bool single = j + 1 == tiles.length;
            bool left = selected & (uint256(1) << uint8(tiles[j])) != 0;
            bool right = !single && selected & (uint256(1) << uint8(tiles[j + 1])) != 0;
            if (!single && !left && !right) {
                order[j] = tiles[j];
                order[j + 1] = tiles[j + 1];
                continue;
            }
            if (!left) replacements[used++] = tiles[j];
            if (!single && !right) replacements[used++] = tiles[j + 1];
            if (cursor < 2 * homes.length) openingPairs |= uint64(1) << uint8(j / 2);
            order[j] = replacements[cursor++];
            if (!single) order[j + 1] = replacements[cursor++];
        }
        require(cursor == used);
    }

    function victim(Board storage b, uint8 id, uint8 alive) public view returns (uint8) {
        uint8 owner = b.owners[id];
        return owner < b.homes.length && uint8(b.homes[owner]) == id && alive & (1 << owner) != 0 ? owner : 8;
    }

    function computeLinked(Board storage b, uint8 seat, uint8 alive) public view returns (uint128) {
        uint8 players = uint8(b.homes.length);
        if (seat >= players || (alive & (uint8(1) << seat)) == 0) return 0;
        uint8 home = uint8(b.homes[seat]);
        uint8[] memory owners = b.owners;
        if (home >= owners.length || owners[home] != seat) return 0;
        uint128 owned;
        for (uint8 i; i < owners.length; i++) {
            if (owners[i] == seat) owned |= uint128(1) << i;
        }
        return _bfs(b, home, owned);
    }

    function previewLinkedAfterCapture(Board storage b, uint8 seat, uint8 dst, uint8 alive)
        public view returns (uint128)
    {
        uint8 players = uint8(b.homes.length);
        if (seat >= players || (alive & (uint8(1) << seat)) == 0) return 0;
        uint8 home = uint8(b.homes[seat]);
        uint8[] memory owners = b.owners;
        if (home >= owners.length) return 0;
        uint128 owned = uint128(1) << dst;
        for (uint8 i; i < owners.length; i++) {
            if (owners[i] == seat) owned |= uint128(1) << i;
        }
        if ((owned & (uint128(1) << home)) == 0) return 0;
        return _bfs(b, home, owned);
    }

    function validate(Board storage b, uint8 seat, uint8 action, bytes calldata sources, uint8 dst)
        public view returns (uint16 support)
    {
        require(action > 0 && action <= 3 && dst < b.owners.length && sources.length > 0 && sources.length <= 6);
        if (action == 3) {
            require(b.owners[dst] == seat && sources.length == 1 && uint8(sources[0]) == 255);
            require((b.linkedMask[seat] & (uint128(1) << dst)) != 0);
            return 0;
        }
        require((b.owners[dst] == seat) == (action == 2));
        bytes memory p = b.coords;
        uint8 last;
        for (uint8 j; j < sources.length; j++) {
            uint8 i = uint8(sources[j]);
            require(b.owners[i] == seat);
            uint8 d = direction(p, i, dst);
            require(d < 6 && (j == 0 || d > last));
            last = d;
        }
        if (action == 1) {
            uint8 blocked;
            uint8 defender = b.owners[dst];
            uint128 nbrs = b.adjMask[dst];
            while (nbrs != 0) {
                uint8 i = _ctz128(nbrs);
                nbrs &= nbrs - 1;
                if (b.owners[i] != defender) {
                    uint8 k = direction(p, i, dst);
                    blocked |= uint8(1 << k) | uint8(1 << ((k + 1) % 6));
                }
            }
            for (uint8 i; i < 6; i++) if (blocked & (1 << i) == 0) ++support;
        }
    }

    function capture(Board storage b, uint8 seat, uint8 dst, uint8 alive)
        public returns (uint8 newAlive, uint8 lostLinkMask)
    {
        uint8 players = uint8(b.homes.length);
        uint8 oldOwner = b.owners[dst];
        uint8 defeated = victim(b, dst, alive);
        if (defeated < players) {
            alive &= ~uint8(1 << defeated);
            for (uint8 i; i < b.owners.length; i++) {
                if (b.owners[i] == defeated) b.owners[i] = players;
            }
        }
        b.owners[dst] = seat;

        uint128[8] memory ownedBySeat;
        uint8[] memory owners = b.owners;
        for (uint8 i; i < owners.length; i++) {
            uint8 o = owners[i];
            if (o < players) ownedBySeat[o] |= uint128(1) << i;
        }

        for (uint8 s; s < players; s++) {
            if (s != seat && s != oldOwner && (alive & (uint8(1) << s)) != 0) continue;
            uint128 oldM = b.linkedMask[s];
            uint128 newM;
            if ((alive & (uint8(1) << s)) != 0) {
                uint8 home = uint8(b.homes[s]);
                if ((ownedBySeat[s] & (uint128(1) << home)) != 0) {
                    newM = _bfs(b, home, ownedBySeat[s]);
                }
            }
            if (newM != oldM) {
                b.linkedMask[s] = newM;
                if ((oldM & ~newM) != 0) lostLinkMask |= uint8(1) << s;
            }
        }
        newAlive = alive;
    }

    function _bfs(Board storage b, uint8 home, uint128 owned) private view returns (uint128 visited) {
        visited = uint128(1) << home;
        uint128 frontier = visited;
        while (frontier != 0) {
            uint128 next;
            uint128 f = frontier;
            while (f != 0) {
                uint8 idx = _ctz128(f);
                f &= f - 1;
                next |= b.adjMask[idx];
            }
            next &= owned & ~visited;
            visited |= next;
            frontier = next;
        }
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
