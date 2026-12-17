// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.27;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {GameAccount, NpcController, IRankedV7} from "./GameFactory.sol";

/// @notice Ranked v8 factory supporting mixed multiplayer rooms with wallet players,
/// one or more isolated browser guest seats, and NPCs on the shared RankArenaV7 model.
contract GameFactoryV8 {
    address public immutable keeper;
    address public immutable model;
    address public immutable human;
    address public immutable bot;
    mapping(address => address) public wallet;
    mapping(bytes32 => address) public matches;

    event Created(bytes32 indexed id, address indexed game, uint8 guestMask);

    constructor(address implementation) {
        require(implementation.code.length > 0, "Invalid implementation");
        keeper = msg.sender;
        model = implementation;
        human = address(new GameAccount());
        bot = address(new NpcController());
    }

    function createV8(
        bytes32 id,
        address[] calldata users,
        uint8 guestMask,
        address[] calldata readers,
        address observer,
        bytes calldata coords,
        bytes calldata bases,
        uint8 rounds,
        uint8 mode
    ) external {
        require(
            msg.sender == keeper &&
            matches[id] == address(0) &&
            readers.length >= users.length &&
            users.length <= 8 &&
            mode >= 1 &&
            mode <= 3,
            "Invalid v8 create parameters"
        );
        // Player-funded mode collects personal deposits from each human wallet seat.
        if (mode == 2) require(users.length > 0 && guestMask == 0, "Player-funded requires wallet seats");
        // Maker-funded mode requires at least one human/guest seat.
        if (mode == 3) require(users.length > 0, "Maker-funded requires human or guest seats");

        address arena = Clones.clone(model);
        matches[id] = arena;
        address[] memory accounts = new address[](readers.length);

        for (uint8 i; i < readers.length; i++) {
            if (i < users.length) {
                bool isGuest = (guestMask & uint8(1 << i)) != 0;
                if (isGuest) {
                    require(users[i] == keeper, "Guest seat must bind to keeper");
                    // Each guest seat gets its own isolated GameAccount clone so multiple
                    // browser guests can play independently in the same multiplayer match.
                    address guestAccount = Clones.clone(human);
                    GameAccount(guestAccount).init(keeper);
                    accounts[i] = guestAccount;
                } else {
                    address user = users[i];
                    require(user != address(0) && user != keeper, "Invalid wallet seat");
                    for (uint8 j; j < i; j++) {
                        if ((guestMask & uint8(1 << j)) == 0) {
                            require(users[j] != user, "Duplicate wallet seat");
                        }
                    }
                    if (wallet[user] == address(0)) {
                        address w = Clones.clone(human);
                        GameAccount(w).init(user);
                        wallet[user] = w;
                    }
                    accounts[i] = wallet[user];
                }
            } else {
                address npc = Clones.clone(bot);
                NpcController(npc).init(arena, i);
                accounts[i] = npc;
            }
        }

        IRankedV7(arena).setupV7(accounts, readers, observer, coords, bases, rounds, mode);
        emit Created(id, arena, guestMask);
    }
}
