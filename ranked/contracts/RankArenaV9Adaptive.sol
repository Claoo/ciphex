// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {FHE, ebool, euint16, euint32, euint64, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";
import {IMatchCredit} from "./RankSecrets.sol";
import {RankBoardV9Adaptive} from "./RankBoardV9Adaptive.sol";
import {RankSecretsV9} from "./RankSecretsV9.sol";
import {RankCombatV9Adaptive} from "./RankCombatV9Adaptive.sol";
import {SettlementV9Adaptive} from "./SettlementV9Adaptive.sol";
import {RankAwardsV9Adaptive} from "./RankAwardsV9Adaptive.sol";
import {RankEntry} from "./RankEntry.sol";

contract RankArenaV9Adaptive is IERC7984Receiver {
    enum Funding { Unset, Sponsored, Players, Maker }

    address public immutable keeper;
    IMatchCredit public immutable token;
    address internal observer;
    address[] public accounts;
    RankBoardV9Adaptive.Board internal boardData;
    RankSecretsV9.Map internal puzzle;
    uint8 private dst;
    uint8 private kind;
    uint64 public stake;
    uint8 internal players;
    uint8 public alive;
    uint8 public winner;
    uint8 private initialized;
    uint8 private granted;
    uint16 public slot;
    uint16 public step;
    uint16 private limit;
    bool public ready;
    bool public ended;
    bool public released;
    bool public cancelled;
    ebool public backing;
    euint32 public pending;
    mapping(uint8 => euint64) public payouts;

    RankAwardsV9Adaptive.Progress internal awards;
    RankEntry.Deposits internal deposits;
    euint64 private cancelBalance;
    uint64[8] private cancelAmounts;
    uint8 private refundSeat;
    bool private refundsPriced;
    Funding public fundingMode;

    event Played(uint16 indexed index, uint16 slot, uint8 player, uint8 kind, uint8 target, uint8 result);
    event Cancelled(uint16 step, address indexed refundTo);
    event SeatAward(uint8 indexed seat, address indexed recipient, bytes32 amount, uint64 prize);
    event SponsorSettlement(bytes32 amount, uint64 prizeRefund);
    event EntryRefund(uint8 indexed seat, address indexed recipient, bytes32 amount);

    modifier operational() {
        require(msg.sender == keeper);
        _;
    }

    constructor(address sponsor, IMatchCredit asset) {
        require((block.chainid == 31337 || block.chainid == 11155111) && address(asset) != address(0));
        keeper = sponsor;
        token = asset;
        players = 255;
    }

    function setupV7(
        address[] calldata wallets,
        address[] calldata readers,
        address spectator,
        bytes calldata coords,
        bytes calldata bases,
        uint8 rounds,
        Funding mode
    ) external {
        require(players == 0 && mode != Funding.Unset);
        require(wallets.length == readers.length && spectator != address(0));
        fundingMode = mode;
        boardData.initialReserve = initialReserveFor(uint8(readers.length), rounds);
        boardData.neutralUnits = 2;
        SettlementV9Adaptive.configure(boardData, puzzle, readers, spectator, coords, bases, rounds);
        uint8 n = uint8(readers.length);
        unchecked {
            stake = (uint64(n) * (45 + uint64(boardData.initialReserve)) + uint64(puzzle.tiles.length) * 2) * 500_000;
        }
        observer = spectator;
        accounts = wallets;
        players = n;
        winner = n;

        if (mode == Funding.Players) {
            for (uint8 s; s < n; s++) {
                if (RankAwardsV9Adaptive.owner(wallets[s]) != address(0)) deposits.humans++;
            }
            require(deposits.humans > 0);
            deposits.deadline = uint64(block.timestamp + 1 hours);
        } else {
            deposits.confirmed = true;
        }

        slot = uint16(uint256(keccak256(abi.encode(block.prevrandao, address(this)))) % n);
        unchecked {
            limit = slot + uint16(rounds) * n;
            alive = uint8((uint16(1) << n) - 1);
        }
    }

    function rulesetId() external pure returns (string memory) { return "ranked-v9-adaptive-1"; }
    function initialReserveFor(uint8 n, uint8 rounds) public pure returns (uint8) {
        require(n >= 2 && n <= 8 && rounds > 0 && rounds <= 60);
        return (rounds <= 15 ? 10 : rounds <= 25 ? 15 : rounds <= 40 ? 20 : 25) + (n >= 6 && rounds >= 20 ? 5 : 0);
    }

    function entryAmount() public view returns (uint64) {
        return fundingMode == Funding.Players ? (45 + uint64(boardData.initialReserve)) * 500_000 : 0;
    }

    function fundingDeadline() external view returns (uint64) {
        return deposits.deadline;
    }

    function entriesConfirmed() external view returns (bool) {
        return deposits.confirmed;
    }

    function depositStatus(uint8 seat) external view returns (ebool) {
        return deposits.paid[seat];
    }

    function onConfidentialTransferReceived(
        address operator,
        address from,
        euint64 amount,
        bytes calldata data
    ) external returns (ebool) {
        require(
            msg.sender == address(token) &&
            operator == from &&
            data.length == 1 &&
            !ended &&
            !deposits.confirmed &&
            block.timestamp <= deposits.deadline
        );
        uint8 seat = uint8(data[0]);
        require(seat < deposits.humans && RankAwardsV9Adaptive.owner(accounts[seat]) == from);
        return RankEntry.accept(deposits, seat, amount, entryAmount());
    }

    function confirmDeposits(bytes calldata proof) external operational {
        require(!ended && !deposits.confirmed && block.timestamp <= deposits.deadline);
        RankEntry.confirm(deposits, proof);
    }

    function seed(uint8 count) external operational {
        require(deposits.confirmed && !ended && !ready && count > 0 && initialized + count <= puzzle.tiles.length / 2);
        ebool h = RankCombatV9Adaptive.seed(puzzle, boardData, token, stake, initialized, count);
        if (initialized == 0) backing = h;
        initialized += count;
    }

    function open(bytes calldata proof) external operational {
        require(!ended && !ready && initialized == puzzle.tiles.length / 2);
        SettlementV9Adaptive.verify(ebool.unwrap(backing), 1, proof);
        ready = true;
    }

    function act(
        uint16 expected,
        RankCombatV9Adaptive.Plan calldata p,
        externalEuint16[] calldata inputs,
        bytes calldata proof
    ) external {
        require(ready && !ended && step == expected && euint32.unwrap(pending) == 0);
        require(msg.sender == accounts[p.seat] && slot % players == p.seat);
        if (p.kind == 0 || p.kind == 4) {
            require(p.sources.length == 0 && inputs.length == 0 && p.dst == 0 && proof.length == 0);
            if (p.kind == 4) {
                address human = RankAwardsV9Adaptive.owner(msg.sender);
                address recipient = human == address(0) ? keeper : human;
                payouts[p.seat] = SettlementV9Adaptive.payout(
                    puzzle, boardData, p.seat, token, recipient, RankAwardsV9Adaptive.UNIT
                );
                alive &= ~uint8(1 << p.seat);
            }
            finish(p.seat, p.kind, p.dst, 0);
            return;
        }
        dst = p.dst;
        kind = p.kind;
        pending = RankCombatV9Adaptive.resolveV9(puzzle, boardData, p, inputs, proof, alive);
    }

    function publish(uint16 expected, uint32 result, bytes calldata proof) external operational {
        require(!ended && expected == step && euint32.unwrap(pending) != 0);
        SettlementV9Adaptive.verify(euint32.unwrap(pending), result, proof);
        uint8 seat = uint8(slot % players);
        if (result & 2 != 0) {
            uint8 defeated = RankBoardV9Adaptive.victim(boardData, dst, alive);
            if (defeated < players) {
                RankSecretsV9.inheritOnCapitalCapture(
                    puzzle, defeated, uint8(boardData.homes[defeated]), boardData.readers[defeated]
                );
            }
            uint8 lostMask;
            (alive, lostMask) = RankBoardV9Adaptive.capture(boardData, seat, dst, alive);
            for (uint8 s; s < players; s++) {
                if ((lostMask & (uint8(1) << s)) != 0 && (alive & (uint8(1) << s)) != 0) {
                    RankSecretsV9.rebuildLinked(puzzle, s, boardData.linkedMask[s], boardData.readers[s]);
                }
            }
        }
        RankCombatV9Adaptive.commit(puzzle, boardData, seat, dst, uint8(result));
        if (result & 4 != 0) {
            winner = seat;
            ended = true;
        }
        pending = euint32.wrap(0);
        finish(seat, kind, dst, uint8(result));
    }

    function finish(uint8 actor, uint8 action, uint8 target, uint8 result) private {
        unchecked {
            emit Played(step++, slot, actor, action, target, result);
            if (alive == 0) {
                ended = true;
                return;
            }
            do {
                ++slot;
            } while (slot < limit && alive & (1 << (slot % players)) == 0);
            if (slot >= limit) ended = true;
        }
    }

    function settle() external operational {
        require(ended && !cancelled && !released);
        released = RankAwardsV9Adaptive.advanceV9(
            puzzle, boardData, accounts, awards, token, observer, winner, alive
        );
    }

    function cancel(uint16 expected, uint64 deadline, bytes calldata signatures) external operational {
        require(stake != 0 && !ended && !released && step == expected && euint32.unwrap(pending) == 0);
        if (fundingMode == Funding.Players) {
            if (ready || block.timestamp <= deposits.deadline) {
                SettlementV9Adaptive.verifyCancellation(accounts, deadline, signatures);
            }
            ended = true;
            cancelled = true;
            if (ready) {
                cancelBalance = token.confidentialBalanceOf(address(this));
                FHE.makePubliclyDecryptable(cancelBalance);
                for (uint8 s; s < deposits.humans; s++) {
                    euint64 paid = payouts[s];
                    if (euint64.unwrap(paid) != 0) FHE.makePubliclyDecryptable(paid);
                }
            }
            emit Cancelled(step, keeper);
        } else {
            ended = true;
            released = true;
            cancelled = true;
            SettlementV9Adaptive.cancel(accounts, token, deadline, signatures);
            emit Cancelled(step, keeper);
        }
    }

    function cancellationBalance() external view returns (euint64) {
        return cancelBalance;
    }

    function confirmRefunds(uint64 balance, uint64[] calldata paid, bytes calldata proof) external operational {
        require(
            fundingMode == Funding.Players &&
            cancelled &&
            !released &&
            ready &&
            !refundsPriced &&
            paid.length == deposits.humans
        );
        bytes32[] memory handles = new bytes32[](deposits.humans + 1);
        handles[0] = euint64.unwrap(cancelBalance);
        bytes memory values = abi.encode(balance);
        uint256 count = 1;
        uint64 entry = entryAmount();
        uint64 owed;
        for (uint8 s; s < deposits.humans; s++) {
            bytes32 handle = euint64.unwrap(payouts[s]);
            if (handle == bytes32(0)) {
                require(paid[s] == 0);
            } else {
                handles[count++] = handle;
                values = bytes.concat(values, abi.encode(paid[s]));
            }
            uint64 due = entry > paid[s] ? entry - paid[s] : 0;
            cancelAmounts[s] = due;
            owed += due;
        }
        assembly ("memory-safe") {
            mstore(handles, count)
        }
        FHE.checkSignatures(handles, values, proof);
        if (balance < owed) {
            for (uint8 s; s < deposits.humans; s++) {
                cancelAmounts[s] = uint64(uint128(cancelAmounts[s]) * balance / owed);
            }
        }
        refundsPriced = true;
    }

    function settleCancelled() external operational {
        require(fundingMode == Funding.Players && cancelled && !released && (!ready || refundsPriced));
        if (refundSeat == deposits.humans) {
            released = true;
            SettlementV9Adaptive.release(token, keeper);
            return;
        }
        uint8 s = refundSeat++;
        address recipient = RankAwardsV9Adaptive.owner(accounts[s]);
        euint64 requested = ready
            ? FHE.asEuint64(cancelAmounts[s])
            : RankEntry.unopenedRefund(deposits, s, entryAmount());
        euint64 actual = RankEntry.pay(token, recipient, observer, requested);
        emit EntryRefund(s, recipient, euint64.unwrap(actual));
    }

    function grant(uint8 count) external operational {
        require(released && !cancelled && count > 0 && granted + count <= boardData.owners.length);
        SettlementV9Adaptive.grant(puzzle, observer, granted, granted + count);
        granted += count;
    }

    function board() external view returns (uint8[] memory) {
        return boardData.owners;
    }

    function stateOf(uint8 i) external view returns (euint16, euint32) {
        return (puzzle.reserve[i], puzzle.knownTypes[i]);
    }

    function cells() external view returns (euint16[] memory values, euint32[] memory masks) {
        uint256 n = boardData.owners.length;
        values = new euint16[](n);
        masks = new euint32[](n);
        for (uint8 i; i < n; i++) {
            values[i] = puzzle.capital[i];
            masks[i] = puzzle.cellTypes[i];
        }
    }

    function answer() external view returns (euint32) {
        require(winner < players);
        return puzzle.answer;
    }

    function linkedMask(uint8 seat) external view returns (uint128) {
        require(seat < players && players <= 8);
        return boardData.linkedMask[seat];
    }
}
