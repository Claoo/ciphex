// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint32, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IMatchCredit} from "./RankSecrets.sol";
import {RankSecretsV9} from "./RankSecretsV9.sol";
import {RankBoardV9Adaptive} from "./RankBoardV9Adaptive.sol";
import {IParticipant} from "./Settlement.sol";

library SettlementV9Adaptive {
    // The factory pins seat accounts. Human owners must consent in seat order.
    // The sponsor operates bot-only matches. No wallet session can vote.
    function cancel(
        address[] storage seats,
        IMatchCredit token,
        uint64 deadline,
        bytes calldata signatures
    ) public {
        verifyCancellation(seats, deadline, signatures);
        release(token, msg.sender);
    }

    function verifyCancellation(
        address[] storage seats,
        uint64 deadline,
        bytes calldata signatures
    ) public view {
        require(block.timestamp <= deadline);
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("HexOrion Ranked"),
                keccak256("3"),
                block.chainid,
                address(this)
            )
        );
        bytes32 vote = keccak256(
            abi.encode(keccak256("CancelMatch(address refundTo,uint64 deadline)"), msg.sender, deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked(hex"1901", domain, vote));
        uint256 cursor;
        for (uint256 i; i < seats.length; i++) {
            address owner = IParticipant(seats[i]).owner();
            if (owner == address(0)) continue;
            require(ECDSA.recover(digest, signatures[cursor:cursor + 65]) == owner);
            cursor += 65;
        }
        require(cursor == signatures.length);
    }

    function configure(
        RankBoardV9Adaptive.Board storage b,
        RankSecretsV9.Map storage puzzle,
        address[] calldata readers,
        address spectator,
        bytes calldata coords,
        bytes calldata bases,
        uint8 rounds
    ) public returns (uint64) {
        FHE.setCoprocessor(ZamaConfig.getEthereumCoprocessorConfig());
        uint64 stake = RankBoardV9Adaptive.configure(b, puzzle.tiles, readers, spectator, coords, bases, rounds);
        if (b.initialReserve != 90 && b.neutralUnits == 5) {
            (puzzle.troopTiles, puzzle.openingPairs) = RankBoardV9Adaptive.openingPlan(coords, bases, puzzle.tiles);
        }
        return stake;
    }

    function verify(bytes32 handle, uint32 result, bytes calldata proof) public {
        bytes32[] memory a = new bytes32[](1);
        a[0] = handle;
        FHE.checkSignatures(a, abi.encode(result), proof);
    }

    function grant(RankSecretsV9.Map storage m, address reader, uint8 start, uint8 end) public {
        for (uint8 i = start; i < end; i++) {
            FHE.allow(m.capital[i], reader);
            if (euint32.unwrap(m.cellTypes[i]) != 0) FHE.allow(m.cellTypes[i], reader);
        }
    }

    function payout(
        RankSecretsV9.Map storage m,
        RankBoardV9Adaptive.Board storage b,
        uint8 seat,
        IMatchCredit token,
        address wallet,
        uint64 rate
    ) public returns (euint64 paid) {
        ebool unlocked = FHE.eq(FHE.and(m.knownTypes[seat], 7168), 7168);
        euint16 zero = FHE.asEuint16(0);

        uint128 linked = b.linkedMask[seat];
        uint8 players = uint8(b.readers.length);
        euint16[] memory linkedItems = new euint16[](b.owners.length + 1);
        uint256 len;
        linkedItems[len++] = m.reserve[seat];

        for (uint8 i; i < b.owners.length; i++) {
            if (b.owners[i] == seat) {
                if ((linked & (uint128(1) << i)) != 0) {
                    linkedItems[len++] = m.capital[i];
                    m.capital[i] = FHE.select(unlocked, zero, m.capital[i]);
                    FHE.allowThis(m.capital[i]);
                }
                b.owners[i] = players;
            }
        }
        euint16 linkedSum = RankSecretsV9.sumTree16(linkedItems, len);

        euint16 forfeitedReserve = FHE.select(unlocked, zero, m.reserve[seat]);
        m.forfeitedUnits = euint16.unwrap(m.forfeitedUnits) == 0
            ? forfeitedReserve
            : FHE.add(m.forfeitedUnits, forfeitedReserve);
        FHE.allowThis(m.forfeitedUnits);

        m.reserve[seat] = zero;
        FHE.allowThis(zero);
        FHE.allow(zero, b.readers[seat]);
        b.linkedMask[seat] = 0;

        euint64 zero64 = FHE.asEuint64(0);
        m.known[seat] = zero64;
        FHE.allowThis(zero64);
        euint32 zero32 = FHE.asEuint32(0);
        m.knownTypes[seat] = zero32;
        FHE.allowThis(zero32);
        FHE.allow(zero32, b.readers[seat]);

        paid = FHE.mul(FHE.asEuint64(FHE.select(unlocked, linkedSum, zero)), rate);
        FHE.allowTransient(paid, address(token));
        paid = token.confidentialTransfer(wallet, paid);
        FHE.allowThis(paid);
        FHE.allow(paid, b.readers[seat]);
    }

    function release(IMatchCredit token, address treasury) public {
        euint64 amount = token.confidentialBalanceOf(address(this));
        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(treasury, amount);
    }
}
