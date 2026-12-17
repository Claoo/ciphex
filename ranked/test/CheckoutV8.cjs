const { ethers: e, fhevm } = require("hardhat");
const { FhevmType } = require("@fhevm/hardhat-plugin");
const { expect } = require("chai");

describe("Ranked v8 mixed multiplayer and atomic one-click checkout", function () {
  let keeper, observer, maker, player2, other, readers, token, wrapper, model, factoryV8, checkout, m, seedPlan;
  const stake = 175000000n; // Crux 30-round stake (175 cZAMAMock in 6-dec units)
  const gasWei = e.parseEther("0.0015");

  async function deploy(name, libraries, ...args) {
    const c = await (await e.getContractFactory(name, { libraries })).deploy(...args);
    await c.waitForDeployment();
    return c;
  }

  before(async function () {
    [keeper, observer, maker, player2, other, ...readers] = await e.getSigners();
    const maps = await import("../public/openings.mjs");
    seedPlan = maps.seedPlan;
    m = maps.boardFor({ humans: 1, npcs: 3, seed: 321, version: 7, rounds: 30 });

    const board = await deploy("RankBoard", {});
    const puzzle = await deploy("RankSecrets", {});
    const combat = await deploy("RankCombat", { RankBoard: board.target, RankSecrets: puzzle.target });
    const settlement = await deploy("Settlement", { RankBoard: board.target });
    const awards = await deploy("RankAwards", {});
    const entry = await deploy("RankEntry", {});
    token = await deploy("TestBackingToken", {}, 18);
    wrapper = await deploy("ShieldUnshieldProbe", {}, token.target);
    const links = {
      RankBoard: board.target,
      RankCombat: combat.target,
      Settlement: settlement.target,
      RankAwards: awards.target,
      RankEntry: entry.target,
    };
    model = await deploy("RankArenaV7", links, keeper.address, wrapper.target);
    factoryV8 = await deploy("GameFactoryV8", {}, model.target);
    checkout = await deploy("MatchCheckoutV8", {}, token.target, wrapper.target, keeper.address);
  });

  async function shield(user, units) {
    await token.mint(user.address, units * 10n ** 12n);
    await token.connect(user).approve(wrapper.target, units * 10n ** 12n);
    await wrapper.connect(user).wrap(user.address, units * 10n ** 12n);
  }

  async function cBalance(user) {
    return fhevm.userDecryptEuint(
      FhevmType.euint64,
      await wrapper.confidentialBalanceOf(user.address),
      wrapper.target,
      user
    );
  }

  async function createMixed(id, users, guestMask, mode = 3) {
    const room = e.id(id);
    await factoryV8.createV8(
      room,
      users,
      guestMask,
      readers.slice(0, 4).map(x => x.address),
      observer.address,
      Uint8Array.from(m.cells.flat(), v => v + 32),
      Uint8Array.from(m.homes),
      30,
      mode
    );
    const arenaAddr = await factoryV8.matches(room);
    return { room, game: model.attach(arenaAddr) };
  }

  it("clones mixed wallet + multiple isolated guest GameAccounts + NPCs on RankArenaV7", async function () {
    // Seat 0: wallet (maker), Seat 1: guest (keeper), Seat 2: guest (keeper), Seat 3: NPC
    const guestMask = (1 << 1) | (1 << 2);
    const { game } = await createMixed("mixed-seats", [maker.address, keeper.address, keeper.address], guestMask, 3);

    const a0 = await game.accounts(0);
    const a1 = await game.accounts(1);
    const a2 = await game.accounts(2);
    const a3 = await game.accounts(3);

    expect(a0).equal(await factoryV8.wallet(maker.address));
    expect(a1).not.equal(a2); // Each guest seat gets its own isolated GameAccount clone
    expect(a1).not.equal(a0);

    const acc = await e.getContractFactory("GameAccount");
    const npc = await e.getContractFactory("NpcController");
    expect(await acc.attach(a0).owner()).equal(maker.address);
    expect(await acc.attach(a1).owner()).equal(keeper.address);
    expect(await acc.attach(a2).owner()).equal(keeper.address);
    expect(await npc.attach(a3).owner()).equal(e.ZeroAddress);

    // Rejects duplicate wallet seats and player-funded with guestMask != 0
    await expect(createMixed("dup-wallet", [maker.address, maker.address], 0, 3)).to.be.reverted;
    await expect(createMixed("bad-players", [maker.address, keeper.address], 1 << 1, 2)).to.be.reverted;
  });

  it("completes atomic 1-tx checkout with ZAMAMock + SepETH and opens a mixed arena", async function () {
    const roomId = e.id("checkout-backing-1");
    await token.mint(maker.address, stake * 10n ** 12n);
    await token.connect(maker).approve(checkout.target, e.MaxUint256);

    const keeperBefore = await e.provider.getBalance(keeper.address);
    const tx = await checkout.connect(maker).payWithBacking(roomId, stake, { value: gasWei });
    const receipt = await tx.wait();
    const keeperAfter = await e.provider.getBalance(keeper.address);
    expect(keeperAfter - keeperBefore).equal(gasWei);

    const ev = receipt.logs.filter(l => l.address === checkout.target).map(l => checkout.interface.parseLog(l))[0];
    expect(ev.name).equal("CheckoutSubmitted");
    expect(ev.args.isBacking).equal(true);
    expect(ev.args.credits).equal(stake);

    // Keeper creates mixed arena (maker + player2 + 1 guest + 1 NPC) and forwards escrowed cZAMAMock
    const { game } = await createMixed("checkout-backing-1", [maker.address, player2.address, keeper.address], 1 << 2, 3);
    await checkout.connect(keeper).forwardToArena(roomId, game.target);

    for (const { size } of seedPlan(m)) await game.seed(size);
    await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
    expect(await game.ready()).equal(true);

    // Replay forward/checkout must revert
    await expect(checkout.connect(keeper).forwardToArena(roomId, game.target)).to.be.reverted;
    await expect(checkout.connect(maker).payWithBacking(roomId, stake, { value: gasWei })).to.be.reverted;
  });

  it("completes atomic 1-tx checkout with shielded cZAMAMock (setOperator) + SepETH", async function () {
    const roomId = e.id("checkout-credits-1");
    await shield(maker, 300000000n); // 300 cZAMAMock
    await wrapper.connect(maker).setOperator(checkout.target, (1n << 48n) - 1n);

    const enc = await fhevm.createEncryptedInput(checkout.target, maker.address).add64(stake).encrypt();
    const keeperBefore = await e.provider.getBalance(keeper.address);
    const tx = await checkout
      .connect(maker)
      .payWithCredits(roomId, enc.handles[0], enc.inputProof, stake, { value: gasWei });
    const receipt = await tx.wait();
    const keeperAfter = await e.provider.getBalance(keeper.address);
    expect(keeperAfter - keeperBefore).equal(gasWei);

    const ev = receipt.logs.filter(l => l.address === checkout.target).map(l => checkout.interface.parseLog(l))[0];
    expect(ev.name).equal("CheckoutSubmitted");
    expect(ev.args.isBacking).equal(false);
    const accepted = !!(await fhevm.publicDecrypt([ev.args.acceptedHandle])).clearValues[ev.args.acceptedHandle];
    expect(accepted).equal(true);
    expect(await cBalance(maker)).equal(125000000n); // 300 - 175 = 125 remaining

    // Keeper creates mixed arena and forwards escrowed cZAMAMock
    const { game } = await createMixed("checkout-credits-1", [maker.address, keeper.address], 1 << 1, 3);
    await checkout.connect(keeper).forwardToArena(roomId, game.target);
    for (const { size } of seedPlan(m)) await game.seed(size);
    await game.open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
    expect(await game.ready()).equal(true);
  });

  it("detects insufficient shielded cZAMAMock and refunds cleanly", async function () {
    const roomId = e.id("checkout-insufficient");
    await shield(other, 50000000n); // only 50 cZAMAMock (< 175)
    await wrapper.connect(other).setOperator(checkout.target, (1n << 48n) - 1n);

    const enc = await fhevm.createEncryptedInput(checkout.target, other.address).add64(stake).encrypt();
    const tx = await checkout
      .connect(other)
      .payWithCredits(roomId, enc.handles[0], enc.inputProof, stake, { value: gasWei });
    const receipt = await tx.wait();
    const ev = receipt.logs.filter(l => l.address === checkout.target).map(l => checkout.interface.parseLog(l))[0];
    const accepted = !!(await fhevm.publicDecrypt([ev.args.acceptedHandle])).clearValues[ev.args.acceptedHandle];
    expect(accepted).equal(false);

    await checkout.connect(keeper).refund(roomId);
    expect(await cBalance(other)).equal(50000000n);
    // Order slot is cleared on refund so payer can retry on the same roomId if needed
    expect((await checkout.orders(roomId)).payer).equal(e.ZeroAddress);
  });

  it("allows payer trustless self-refund after 10 minutes if order was never forwarded", async function () {
    const roomId = e.id("checkout-timeout");
    await token.mint(player2.address, stake * 10n ** 12n);
    await token.connect(player2).approve(checkout.target, e.MaxUint256);
    await checkout.connect(player2).payWithBacking(roomId, stake, { value: gasWei });

    // Too early for payer self-refund
    await expect(checkout.connect(player2).refund(roomId)).to.be.revertedWith("Unauthorized");

    // Advance 10 minutes -> payer can self-refund escrowed cZAMAMock
    await e.provider.send("evm_increaseTime", [601]);
    await e.provider.send("evm_mine", []);
    await checkout.connect(player2).refund(roomId);
    expect(await cBalance(player2)).equal(stake);
    expect((await checkout.orders(roomId)).payer).equal(e.ZeroAddress);
  });
});
