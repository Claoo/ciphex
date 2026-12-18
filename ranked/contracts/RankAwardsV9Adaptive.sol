// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IMatchCredit} from "./RankSecrets.sol";
import {RankSecretsV9} from "./RankSecretsV9.sol";
import {RankBoardV9Adaptive} from "./RankBoardV9Adaptive.sol";
import {IParticipant} from "./Settlement.sol";

library RankAwardsV9Adaptive {
    uint64 internal constant UNIT = 500_000;
    uint64 internal constant PRIZE = 15_000_000;

    struct Progress {
        uint8 step;
        euint16 forfeitedPool;
    }

    event SeatAward(uint8 indexed seat, address indexed recipient, bytes32 amount, uint64 prize);
    event SponsorSettlement(bytes32 amount, uint64 prizeRefund);

    function owner(address account) public view returns (address) {
        return IParticipant(account).owner();
    }

    function advanceV9(
        RankSecretsV9.Map storage puzzle,
        RankBoardV9Adaptive.Board storage board,
        address[] storage seats,
        Progress storage progress,
        IMatchCredit token,
        address reader,
        uint8 winner,
        uint8 alive
    ) public returns (bool) {
        uint8 n = uint8(seats.length);
        uint8 stepIdx = progress.step;
        if (stepIdx == n) {
            euint64 rem = token.confidentialBalanceOf(address(this));
            emit SponsorSettlement(euint64.unwrap(transfer(token, msg.sender, reader, rem)), 0);
            return true;
        }
        progress.step = stepIdx + 1;

        bool isWinner = winner < n && stepIdx == n - 1;
        uint8 seat = winner < n ? (isWinner ? winner : (stepIdx < winner ? stepIdx : stepIdx + 1)) : stepIdx;
        address human = owner(seats[seat]);

        if (!isWinner) {
            bool isAlive = (alive & (uint8(1) << seat)) != 0;
            if (!isAlive) {
                if (human != address(0)) {
                    euint64 actual = transfer(token, human, reader, FHE.asEuint64(0));
                    emit SeatAward(seat, human, euint64.unwrap(actual), 0);
                }
                return false;
            }

            uint8 size = uint8(board.owners.length);
            uint128 linked = board.linkedMask[seat];
            euint16[] memory linkedItems = new euint16[](size + 1);
            euint16[] memory unlinkedItems = new euint16[](size);
            uint256 linkedLen;
            uint256 unlinkedLen;
            linkedItems[linkedLen++] = puzzle.reserve[seat];

            for (uint8 i; i < size; i++) {
                if (board.owners[i] == seat) {
                    if ((linked & (uint128(1) << i)) != 0) {
                        linkedItems[linkedLen++] = puzzle.capital[i];
                    } else {
                        unlinkedItems[unlinkedLen++] = puzzle.capital[i];
                    }
                }
            }

            euint16 linkedSum = RankSecretsV9.sumTree16(linkedItems, linkedLen);
            euint16 zero = FHE.asEuint16(0);
            ebool hasU = FHE.eq(FHE.and(puzzle.knownTypes[seat], 7168), 7168);
            euint16 protectedUnits = FHE.select(hasU, linkedSum, zero);
            euint16 forfeitedFromSeat = FHE.select(hasU, zero, linkedSum);
            if (unlinkedLen > 0) {
                euint16 unlinkedSum = RankSecretsV9.sumTree16(unlinkedItems, unlinkedLen);
                forfeitedFromSeat = FHE.add(unlinkedSum, forfeitedFromSeat);
            }

            progress.forfeitedPool = euint16.unwrap(progress.forfeitedPool) == 0
                ? forfeitedFromSeat
                : FHE.add(progress.forfeitedPool, forfeitedFromSeat);
            FHE.allowThis(progress.forfeitedPool);

            if (human != address(0)) {
                euint64 amount = FHE.mul(FHE.asEuint64(protectedUnits), UNIT);
                euint64 actual = transfer(token, human, reader, amount);
                emit SeatAward(seat, human, euint64.unwrap(actual), 0);
            }
            return false;
        }

        if (human == address(0)) {
            return false;
        }

        uint256 totalSize = board.owners.length;
        euint16[] memory lootItems = new euint16[](totalSize + 3);
        uint256 len;
        lootItems[len++] = puzzle.reserve[winner];
        for (uint256 i; i < totalSize; i++) {
            uint8 o = board.owners[i];
            if (o == winner || o == n) {
                lootItems[len++] = puzzle.capital[i];
            }
        }
        if (euint16.unwrap(progress.forfeitedPool) != 0) {
            lootItems[len++] = progress.forfeitedPool;
        }
        if (euint16.unwrap(puzzle.forfeitedUnits) != 0) {
            lootItems[len++] = puzzle.forfeitedUnits;
        }

        euint16 totalUnits = RankSecretsV9.sumTree16(lootItems, len);
        uint64 prize = PRIZE * n;
        euint64 winAmount = FHE.add(FHE.asEuint64(prize), FHE.mul(FHE.asEuint64(totalUnits), UNIT));
        euint64 winActual = transfer(token, human, reader, winAmount);
        emit SeatAward(winner, human, euint64.unwrap(winActual), prize);
        return false;
    }

    function transfer(IMatchCredit token, address recipient, address reader, euint64 amount)
        private returns (euint64 actual)
    {
        FHE.allowTransient(amount, address(token));
        actual = token.confidentialTransfer(recipient, amount);
        FHE.allowThis(actual);
        FHE.allow(actual, reader);
    }
}
