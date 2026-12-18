const { ethers: e, fhevm } = require("hardhat");
const { FhevmType } = require("@fhevm/hardhat-plugin");
const { expect } = require("chai");

describe("cipheX Ranked v9 Hangar Defense, 1:1 Absorption & Checkout Compatibility", function () {
  let keeper, observer, alice, bob, carol, readers;
  let backing, wrapper, boardLib, secretsLib, combatLib, settlementLib, awardsLib, entryLib;
  let arenaModel, factoryV8, checkoutV8;
  let rules, openings;

  async function deploy(name, libraries = {}, ...args) {
    const f = await e.getContractFactory(name, { libraries });
    const c = await f.deploy(...args);
    await c.waitForDeployment();
    return c;
  }

  before(async function () {
    [keeper, observer, alice, bob, carol, ...readers] = await e.getSigners();
    rules = await import("../public/rules.mjs");
    openings = await import("../public/openings.mjs");

    boardLib = await deploy("RankBoardV9");
    secretsLib = await deploy("RankSecretsV9");
    combatLib = await deploy("RankCombatV9", {
      RankBoardV9: boardLib.target,
      RankSecretsV9: secretsLib.target,
    });
    settlementLib = await deploy("SettlementV9", {
      RankBoardV9: boardLib.target,
      RankSecretsV9: secretsLib.target,
    });
    awardsLib = await deploy("RankAwardsV9", {
      RankSecretsV9: secretsLib.target,
    });
    entryLib = await deploy("RankEntry");

    backing = await deploy("TestBackingToken", {}, 18);
    wrapper = await deploy("ShieldUnshieldProbe", {}, backing.target);

    arenaModel = await deploy(
      "RankArenaV9",
      {
        RankBoardV9: boardLib.target,
        RankSecretsV9: secretsLib.target,
        RankCombatV9: combatLib.target,
        SettlementV9: settlementLib.target,
        RankAwardsV9: awardsLib.target,
        RankEntry: entryLib.target,
      },
      keeper.address,
      wrapper.target
    );
    factoryV8 = await deploy("GameFactoryV8", {}, arenaModel.target);
    checkoutV8 = await deploy("MatchCheckoutV8", {}, backing.target, wrapper.target, keeper.address);
  });

  async function shield(user, units, recipient = user.address) {
    const amt = BigInt(units) * 10n ** 12n;
    await backing.mint(user.address, amt);
    await backing.connect(user).approve(wrapper.target, amt);
    await wrapper.connect(user).wrap(recipient, amt);
  }

  async function cBalance(user) {
    const h = await wrapper.confidentialBalanceOf(user.address);
    if (h === e.ZeroHash) return 0n;
    return fhevm.userDecryptEuint(FhevmType.euint64, h, wrapper.target, user);
  }

  async function read16(game, handle, seat) {
    return Number(
      await fhevm.userDecryptEuint(FhevmType.euint16, handle, game.target, readers[seat])
    );
  }

  async function read64(game, handle, signer = observer) {
    return fhevm.userDecryptEuint(FhevmType.euint64, handle, game.target, signer);
  }

  async function actAs(game, seat, signer, kind, target = 0, sources = "0x", amounts = []) {
    const controllerAddr = await game.accounts(seat);
    const controller = await e.getContractAt("GameAccount", controllerAddr);
    const expiry = (await e.provider.getBlock("latest")).timestamp + 3600;
    const epoch = await controller.epoch();
    const types = {
      Play: [
        { name: "game", type: "address" },
        { name: "seat", type: "uint8" },
        { name: "session", type: "address" },
        { name: "expiry", type: "uint256" },
        { name: "epoch", type: "uint256" },
      ],
    };
    const auth = await signer.signTypedData(
      { name: "HexOrion Ranked", version: "1", chainId: 31337, verifyingContract: controller.target },
      types,
      { game: game.target, seat, session: signer.address, expiry, epoch }
    );
    let enc = { handles: [], inputProof: "0x" };
    if (amounts.length > 0) {
      const builder = fhevm.createEncryptedInput(game.target, controller.target);
      for (const a of amounts) builder.add16(a);
      enc = await builder.encrypt();
    }
    const step = await game.step();
    const data = game.interface.encodeFunctionData("act", [
      step,
      [seat, kind, target, sources],
      enc.handles,
      enc.inputProof,
    ]);
    const hash = e.keccak256(
      e.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "address", "address", "uint8", "uint256", "bytes32"],
        [31337, controller.target, game.target, seat, epoch, e.keccak256(data)]
      )
    );
    await controller.execute(
      game.target,
      seat,
      signer.address,
      expiry,
      auth,
      data,
      await signer.signMessage(e.getBytes(hash))
    );
    if (kind === 0 || kind === 4) return 0;
    const pending = await game.pending();
    const dec = await fhevm.publicDecrypt([pending]);
    const result = Number(dec.clearValues[pending]);
    await game.connect(keeper).publish(step, result, dec.decryptionProof);
    return result;
  }

  async function passUntil(game, targetSeat, signers) {
    while (Number(await game.slot()) % signers.length !== targetSeat) {
      const s = Number(await game.slot()) % signers.length;
      await actAs(game, s, signers[s], 0);
    }
  }

  async function createAndOpen(id, n, users, guestMask, rounds, mode) {
    const m = openings.boardFor({ version: 7, humans: users.length, npcs: n - users.length, rounds, seed: 42 });
    const room = e.id(id);
    await factoryV8.connect(keeper).createV8(
      room,
      users.map(u => u.address),
      guestMask,
      readers.slice(0, n).map(r => r.address),
      observer.address,
      Uint8Array.from(m.cells.flat(), v => v + 32),
      Uint8Array.from(m.homes),
      rounds,
      mode
    );
    const game = arenaModel.attach(await factoryV8.matches(room));
    const stake = await game.stake();
    await shield(keeper, stake, game.target);
    for (const { size } of openings.seedPlan(m)) await game.connect(keeper).seed(size);
    await game.connect(keeper).open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
    return { game, m, room, stake };
  }

  function bfsPath(m, start, goal) {
    const prev = new Map([[start, -1]]);
    const q = [start];
    while (q.length) {
      const cur = q.shift();
      if (cur === goal) break;
      for (const nxt of m.links[cur]) {
        if (nxt >= 0 && !prev.has(nxt)) {
          prev.set(nxt, cur);
          q.push(nxt);
        }
      }
    }
    const path = [];
    for (let cur = goal; cur !== -1; cur = prev.get(cur)) path.push(cur);
    return path.reverse();
  }

  it("verifies deployed V9 bytecode sizes (< 24,576 B) and deployment gas (< 16.77M)", async function () {
    const contracts = [
      ["RankBoardV9", {}],
      ["RankSecretsV9", {}],
      ["RankCombatV9", { RankBoardV9: boardLib.target, RankSecretsV9: secretsLib.target }],
      ["SettlementV9", { RankBoardV9: boardLib.target, RankSecretsV9: secretsLib.target }],
      ["RankAwardsV9", { RankSecretsV9: secretsLib.target }],
      [
        "RankArenaV9",
        {
          RankBoardV9: boardLib.target,
          RankSecretsV9: secretsLib.target,
          RankCombatV9: combatLib.target,
          SettlementV9: settlementLib.target,
          RankAwardsV9: awardsLib.target,
          RankEntry: entryLib.target,
        },
        keeper.address,
        wrapper.target,
      ],
    ];
    for (const [name, libs, ...args] of contracts) {
      const f = await e.getContractFactory(name, { libraries: libs });
      const c = await f.deploy(...args);
      const rc = await c.deploymentTransaction().wait();
      const code = await e.provider.getCode(c.target);
      const byteLen = (code.length - 2) / 2;
      expect(byteLen).to.be.lessThan(24576, `${name} exceeds EIP-170 24576 bytes`);
      expect(rc.gasUsed).to.be.lessThan(16777216n, `${name} exceeds EIP-7825 16.77M gas`);
    }
  });

  it("Q4:B capital defense uses capital + reserve + d (fails at tie, wins at +1) and absorbs victim reserve 1:1 on capture", async function () {
    // 2 players on Gemini (25 cells), 30 rounds -> initialReserve = 20, home = 10.
    const signers = [alice, bob];
    const { game, m } = await createAndOpen("hangar-q4b", 2, signers, 0, 30, 1);

    const home0 = m.homes[0];
    const home1 = m.homes[1];
    // On Gemini (homes=[4, 20]), home0=4 borders [3, 9], both border cell 8 -> build a 20+ spearhead at cell 8,
    // then march along shortest path to home1!
    const nbrs0 = m.links[home0].filter(x => x >= 0); // [3, 9]
    const nA = nbrs0[0];
    const nB = nbrs0[1];
    const common = m.links[nA].find(x => x >= 0 && x !== home0 && m.links[nB].includes(x));

    // Step 1: 4 -> nA (9), reinforce 4 (+9), 4 -> nB (9), reinforce 4 (+9)
    await passUntil(game, 0, signers);
    expect((await actAs(game, 0, alice, 1, nA, Uint8Array.of(home0), [9])) & 3).equal(3);
    await passUntil(game, 0, signers);
    expect(await actAs(game, 0, alice, 3, home0, Uint8Array.of(255), [9])).equal(1);
    await passUntil(game, 0, signers);
    expect((await actAs(game, 0, alice, 1, nB, Uint8Array.of(home0), [9])) & 3).equal(3);
    await passUntil(game, 0, signers);
    expect(await actAs(game, 0, alice, 3, home0, Uint8Array.of(255), [9])).equal(1);

    // Step 2: 2-source attack nA + nB -> common (16+ troops), and reinforce nA (+9? reserve left = 2 -> +2)
    await passUntil(game, 0, signers);
    const avA = await read16(game, (await game.cells())[0][nA], 0);
    const avB = await read16(game, (await game.cells())[0][nB], 0);
    const srcPair = m.links[common].filter(x => x === nA || x === nB);
    const amtPair = srcPair.map(s => (s === nA ? avA - 1 : avB - 1));
    expect((await actAs(game, 0, alice, 1, common, Uint8Array.from(srcPair), amtPair)) & 3).equal(3);

    // Also march home0 (10 troops) to a second neighbor of finalFrontier and combine into finalFrontier
    // so finalFrontier is guaranteed >= 22 troops!
    const path = bfsPath(m, common, home1);
    for (let k = 1; k < path.length - 2; k++) {
      await passUntil(game, 0, signers);
      const src = path[k - 1];
      const dst = path[k];
      const avail = await read16(game, (await game.cells())[0][src], 0);
      const res = await actAs(game, 0, alice, 1, dst, Uint8Array.of(src), [avail - 1]);
      expect(res & 3).equal(3);
    }

    const preFront = path[path.length - 3];
    const finalFrontier = path[path.length - 2];
    const boardMid = (await game.board()).map(Number);
    const extraPre = m.links[finalFrontier].find(
      x => x >= 0 && x !== home1 && x !== preFront && boardMid[x] === 2
    );
    if (extraPre !== undefined) {
      const pExtra = bfsPath(m, home0, extraPre, new Set([home1, finalFrontier, preFront]));
      if (pExtra) {
        for (let k = 1; k < pExtra.length; k++) {
          const dst = pExtra[k];
          const src = pExtra[k - 1];
          const bNow = (await game.board()).map(Number);
          if (bNow[dst] === 0) continue;
          if (bNow[src] !== 0) break;
          await passUntil(game, 0, signers);
          const av = await read16(game, (await game.cells())[0][src], 0);
          if (av > 1) await actAs(game, 0, alice, 1, dst, Uint8Array.of(src), [av - 1]);
          else break;
        }
      }
    }

    // Attack finalFrontier using all owned neighbors (preFront + extraPre if captured)
    const boardPreFF = (await game.board()).map(Number);
    const ffSrcs = m.links[finalFrontier].filter(x => x >= 0 && boardPreFF[x] === 0);
    const ffAmts = [];
    const usedFfSrcs = [];
    for (const s of ffSrcs) {
      const av = await read16(game, (await game.cells())[0][s], 0);
      if (av > 1) {
        usedFfSrcs.push(s);
        ffAmts.push(av - 1);
      }
    }
    await passUntil(game, 0, signers);
    expect((await actAs(game, 0, alice, 1, finalFrontier, Uint8Array.from(usedFfSrcs), ffAmts)) & 3).equal(3);

    // Seat 1 captures bobNbr (home1 drops 10 -> 1), captures bobNbr2, reinforces bobNbr (+9) & bobNbr2 (+7)
    // leaving home1 = 1 and reserve[1] = 4 > 0 so Alice can cleanly test underV7, exact tie, and tie+1!
    const boardPreBob = await game.board();
    const bobNbr = m.links[home1].find(x => x >= 0 && boardPreBob[x] === 2n);
    await passUntil(game, 1, signers);
    expect((await actAs(game, 1, bob, 1, bobNbr, Uint8Array.of(home1), [9])) & 3).equal(3);

    const owners0 = (await game.board()).map(Number);
    const bobNbr2 = m.links[bobNbr].find(x => x >= 0 && owners0[x] === 2 && x !== home1);
    if (bobNbr2 !== undefined) {
      await passUntil(game, 1, signers);
      const avBN = await read16(game, (await game.cells())[0][bobNbr], 1);
      await actAs(game, 1, bob, 1, bobNbr2, Uint8Array.of(bobNbr), [Math.min(avBN - 1, 8)]);
      await passUntil(game, 1, signers);
      const curBN = await read16(game, (await game.cells())[0][bobNbr], 1);
      const addBN = Math.min(10 - curBN, 9);
      if (addBN > 0) await actAs(game, 1, bob, 3, bobNbr, Uint8Array.of(255), [addBN]);
      const remR = await read16(game, (await game.stateOf(1))[0], 1);
      const curBN2 = await read16(game, (await game.cells())[0][bobNbr2], 1);
      const addBN2 = Math.min(10 - curBN2, Math.max(0, remR - 2));
      if (addBN2 > 0) {
        await passUntil(game, 1, signers);
        await actAs(game, 1, bob, 3, bobNbr2, Uint8Array.of(255), [addBN2]);
      }
      // If reserve[1] is still > 3 (because bobNbr2 was nearly full), capture one more neutral from bobNbr2 and reinforce it!
      let remR2 = await read16(game, (await game.stateOf(1))[0], 1);
      if (remR2 > 3) {
        const b2 = (await game.board()).map(Number);
        const bobNbr3 = m.links[bobNbr2].find(x => x >= 0 && b2[x] === 2 && x !== home1 && x !== bobNbr && x !== finalFrontier);
        if (bobNbr3 !== undefined) {
          await passUntil(game, 1, signers);
          const av2 = await read16(game, (await game.cells())[0][bobNbr2], 1);
          await actAs(game, 1, bob, 1, bobNbr3, Uint8Array.of(bobNbr2), [Math.min(av2 - 1, 7)]);
          await passUntil(game, 1, signers);
          const cur2 = await read16(game, (await game.cells())[0][bobNbr2], 1);
          const add2 = Math.min(10 - cur2, remR2 - 2);
          if (add2 > 0) await actAs(game, 1, bob, 3, bobNbr2, Uint8Array.of(255), [add2]);
        }
      }
    }

    const ownersPreAtk = (await game.board()).map(Number);
    const dBefore = rules.defence(m, ownersPreAtk, home1);
    const frontTroops = await read16(game, (await game.cells())[0][finalFrontier], 0);
    const cap1Before = await read16(game, (await game.cells())[0][home1], 1);
    const res1Before = await read16(game, (await game.stateOf(1))[0], 1);
    expect(res1Before).to.be.greaterThan(0);

    // 1) Attack with total == cap1Before + dBefore (would win in v7, MUST fail in v9 because reserve[1] > 0!):
    await passUntil(game, 0, signers);
    const underV7Win = cap1Before + dBefore;
    expect(frontTroops - 1).to.be.greaterThanOrEqual(underV7Win);
    const failRes1 = await actAs(game, 0, alice, 1, home1, Uint8Array.of(finalFrontier), [underV7Win]);
    expect(failRes1).equal(1); // valid=1, win=0!
    expect(await read16(game, (await game.stateOf(1))[0], 1)).equal(res1Before);
    expect(await read16(game, (await game.cells())[0][home1], 1)).equal(cap1Before + 1);

    // Read updated exact values on home1 + reserve[1] + d
    const ownersCheck = (await game.board()).map(Number);
    const dTie = rules.defence(m, ownersCheck, home1);
    const cap1 = await read16(game, (await game.cells())[0][home1], 1);
    const res1 = await read16(game, (await game.stateOf(1))[0], 1);
    expect(res1).to.be.greaterThan(0);
    const defTotal = cap1 + res1 + dTie;

    const srcs = m.links[home1].filter(x => x >= 0 && ownersCheck[x] === 0);
    const srcAvail = [];
    for (const s of srcs) srcAvail.push(await read16(game, (await game.cells())[0][s], 0));

    function splitAmount(targetSum, avails) {
      let rem = targetSum;
      const out = [];
      for (const a of avails) {
        const take = Math.min(rem, a - 1);
        out.push(take);
        rem -= take;
      }
      const usedSrcs = [];
      const usedAmts = [];
      for (let i = 0; i < out.length; i++) {
        if (out[i] > 0) {
          usedSrcs.push(srcs[i]);
          usedAmts.push(out[i]);
        }
      }
      return { usedSrcs, usedAmts, rem };
    }

    // Test exact TIE (`total == cap1 + res1 + dTie`) -> MUST FAIL!
    const tieAlloc = splitAmount(defTotal, srcAvail);
    expect(tieAlloc.rem).equal(0, "Need enough troops for tie+1");
    await passUntil(game, 0, signers);
    const tieRes = await actAs(
      game,
      0,
      alice,
      1,
      home1,
      Uint8Array.from(tieAlloc.usedSrcs),
      tieAlloc.usedAmts
    );
    expect(tieRes).equal(1); // valid=1, win=0 on exact tie!
    expect(await read16(game, (await game.stateOf(1))[0], 1)).equal(res1);

    // Now cap1 increased by 1 (`cap1 + 1`), send `cap1 + 1 + res1 + dTie + 1` -> MUST WIN!
    const capAfterTie = await read16(game, (await game.cells())[0][home1], 1);
    expect(capAfterTie).equal(cap1 + 1);
    const srcAvailAfter = [];
    for (const s of srcs) srcAvailAfter.push(await read16(game, (await game.cells())[0][s], 0));
    const winTarget = capAfterTie + res1 + dTie + 1;
    const winAlloc = splitAmount(winTarget, srcAvailAfter);
    expect(winAlloc.rem).equal(0, "Need enough troops for winTarget");

    await passUntil(game, 0, signers);
    const winRes = await actAs(
      game,
      0,
      alice,
      1,
      home1,
      Uint8Array.from(winAlloc.usedSrcs),
      winAlloc.usedAmts
    );
    expect(winRes & 3).equal(3); // valid=1, win=1!

    // Verify 1:1 Hangar Absorption:
    // 1) capital[home1] == capAfterTie + res1 + winTarget!
    const capturedCapital = await read16(game, (await game.cells())[0][home1], 0);
    expect(capturedCapital).equal(capAfterTie + res1 + winTarget);

    // 2) reserve[1] == 0!
    expect(await read16(game, (await game.stateOf(1))[0], 1)).equal(0);

    // 3) seat 1 eliminated: alive == 1, linkedMask(1) == 0, seat 1's other cells became neutral!
    expect(await game.alive()).equal(1n);
    expect(await game.linkedMask(1)).equal(0n);
    const finalBoard = (await game.board()).map(Number);
    expect(finalBoard[home1]).equal(0);
    expect(finalBoard.includes(1)).equal(false);
  });

  it("works end-to-end with MatchCheckoutV8 (payWithBacking + payWithCredits) and GameFactoryV8(RankArenaV9)", async function () {
    const m = openings.boardFor({ version: 7, humans: 2, npcs: 2, rounds: 15, seed: 321 });
    // Stake for 4 players, 15 rounds on Crux (49 cells, 45 neutral):
    // (4*(45+10) + 45*2) * 500_000 = (220 + 90) * 500_000 = 155_000_000
    const expectedStake = 155_000_000n;
    const gasWei = e.parseEther("0.001");

    // 1) payWithBacking + mixed room (alice wallet + bob wallet + 1 guest + 1 NPC)
    const room1 = e.id("v9-checkout-backing");
    await backing.mint(alice.address, expectedStake * 10n ** 12n);
    await backing.connect(alice).approve(checkoutV8.target, e.MaxUint256);
    await checkoutV8.connect(alice).payWithBacking(room1, expectedStake, { value: gasWei });

    await factoryV8.connect(keeper).createV8(
      room1,
      [alice.address, bob.address, keeper.address],
      1 << 2,
      readers.slice(0, 4).map(r => r.address),
      observer.address,
      Uint8Array.from(m.cells.flat(), v => v + 32),
      Uint8Array.from(m.homes),
      15,
      3 // Maker-funded
    );
    const g1 = arenaModel.attach(await factoryV8.matches(room1));
    expect(await g1.stake()).equal(expectedStake);
    await checkoutV8.connect(keeper).forwardToArena(room1, g1.target);
    for (const { size } of openings.seedPlan(m)) await g1.connect(keeper).seed(size);
    await g1.connect(keeper).open((await fhevm.publicDecrypt([await g1.backing()])).decryptionProof);
    expect(await g1.ready()).equal(true);

    // Verify maker cancel works cleanly on RankArenaV9
    const deadline = (await e.provider.getBlock("latest")).timestamp + 600;
    const domain = { name: "HexOrion Ranked", version: "3", chainId: 31337, verifyingContract: g1.target };
    const types = { CancelMatch: [{ name: "refundTo", type: "address" }, { name: "deadline", type: "uint64" }] };
    const sigs = await Promise.all(
      [alice, bob, keeper].map(w => w.signTypedData(domain, types, { refundTo: keeper.address, deadline }))
    );
    const keeperBalBefore = await cBalance(keeper);
    await g1.connect(keeper).cancel(0, deadline, e.concat(sigs));
    expect(await g1.released()).equal(true);
    expect(await g1.cancelled()).equal(true);
    expect((await cBalance(keeper)) - keeperBalBefore).equal(expectedStake);

    // 2) payWithCredits (shielded ERC-7984) -> forwardToArena
    const room2 = e.id("v9-checkout-credits");
    await shield(carol, expectedStake);
    await wrapper.connect(carol).setOperator(checkoutV8.target, (1n << 48n) - 1n);
    const enc = await fhevm.createEncryptedInput(checkoutV8.target, carol.address).add64(expectedStake).encrypt();
    await checkoutV8.connect(carol).payWithCredits(room2, enc.handles[0], enc.inputProof, expectedStake, { value: gasWei });

    await factoryV8.connect(keeper).createV8(
      room2,
      [carol.address, keeper.address],
      1 << 1,
      readers.slice(0, 4).map(r => r.address),
      observer.address,
      Uint8Array.from(m.cells.flat(), v => v + 32),
      Uint8Array.from(m.homes),
      15,
      3
    );
    const g2 = arenaModel.attach(await factoryV8.matches(room2));
    await checkoutV8.connect(keeper).forwardToArena(room2, g2.target);
    for (const { size } of openings.seedPlan(m)) await g2.connect(keeper).seed(size);
    await g2.connect(keeper).open((await fhevm.publicDecrypt([await g2.backing()])).decryptionProof);
    expect(await g2.ready()).equal(true);
  });
});
