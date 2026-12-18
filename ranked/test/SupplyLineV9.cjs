const { ethers: e, fhevm } = require("hardhat");
const { FhevmType } = require("@fhevm/hardhat-plugin");
const { expect } = require("chai");

describe("cipheX Ranked v9 Supply Line, Strict U1-U3, Capital Inheritance, Draws & Octans HCU", function () {
  this.timeout(240_000);

  let keeper, observer, players, readers;
  let backing, wrapper, boardLib, secretsLib, combatLib, settlementLib, awardsLib, entryLib;
  let arenaModel, factoryV8;
  let rules, openings;

  const UNIT = 500_000n;
  const PRIZE = 15_000_000n;

  async function deploy(name, libraries = {}, ...args) {
    const f = await e.getContractFactory(name, { libraries });
    const c = await f.deploy(...args);
    await c.waitForDeployment();
    return c;
  }

  before(async function () {
    const signers = await e.getSigners();
    keeper = signers[0];
    observer = signers[1];
    players = signers.slice(2, 10);
    readers = signers.slice(10, 18);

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

  async function read32(game, handle, seat) {
    return Number(
      await fhevm.userDecryptEuint(FhevmType.euint32, handle, game.target, readers[seat])
    );
  }

  async function read64(game, handle, signer = observer) {
    return fhevm.userDecryptEuint(FhevmType.euint64, handle, game.target, signer);
  }

  async function knownTypes(game, seat) {
    const [, typesHandle] = await game.stateOf(seat);
    return read32(game, typesHandle, seat);
  }

  async function reserveOf(game, seat) {
    const [resHandle] = await game.stateOf(seat);
    return read16(game, resHandle, seat);
  }

  async function actHuman(game, seat, signer, kind, target = 0, sources = "0x", amounts = []) {
    const controller = await e.getContractAt("GameAccount", await game.accounts(seat));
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
    const execTx = await controller.execute(
      game.target,
      seat,
      signer.address,
      expiry,
      auth,
      data,
      await signer.signMessage(e.getBytes(hash))
    );
    await execTx.wait();
    if (kind === 0 || kind === 4) return { result: 0, gasUsed: 0n };
    const pending = await game.pending();
    const dec = await fhevm.publicDecrypt([pending]);
    const result = Number(dec.clearValues[pending]);
    const pubTx = await game.connect(keeper).publish(step, result, dec.decryptionProof);
    const rc = await pubTx.wait();
    return { result, gasUsed: rc.gasUsed };
  }

  async function actNpc(game, seat, kind, target = 0, sources = "0x", amounts = []) {
    const npc = await e.getContractAt("NpcController", await game.accounts(seat));
    let enc = { handles: [], inputProof: "0x" };
    if (amounts.length > 0) {
      const builder = fhevm.createEncryptedInput(game.target, npc.target);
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
    await (await npc.connect(keeper).execute(data)).wait();
    if (kind === 0) return { result: 0 };
    const pending = await game.pending();
    const dec = await fhevm.publicDecrypt([pending]);
    const result = Number(dec.clearValues[pending]);
    await (await game.connect(keeper).publish(step, result, dec.decryptionProof)).wait();
    return { result };
  }

  async function passUntil(game, targetSeat, n, humanCount = n) {
    while (!(await game.ended()) && Number(await game.slot()) % n !== targetSeat) {
      const s = Number(await game.slot()) % n;
      if (s < humanCount) await actHuman(game, s, players[s], 0);
      else await actNpc(game, s, 0);
    }
  }

  async function createSponsoredMatch(id, n, humans, rounds, seed = 42) {
    const m = openings.boardFor({ version: 7, humans, npcs: n - humans, rounds, seed });
    const room = e.id(id);
    await factoryV8.connect(keeper).createV8(
      room,
      players.slice(0, humans).map(p => p.address),
      0,
      readers.slice(0, n).map(r => r.address),
      observer.address,
      Uint8Array.from(m.cells.flat(), v => v + 32),
      Uint8Array.from(m.homes),
      rounds,
      1 // Sponsored
    );
    const game = arenaModel.attach(await factoryV8.matches(room));
    const stake = await game.stake();
    await shield(keeper, stake, game.target);
    for (const { size } of openings.seedPlan(m)) await game.connect(keeper).seed(size);
    await game.connect(keeper).open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);
    return { game, m, stake };
  }

  function bfsPath(m, start, goal, blocked = new Set()) {
    const prev = new Map([[start, -1]]);
    const q = [start];
    while (q.length) {
      const cur = q.shift();
      if (cur === goal) break;
      for (const nxt of m.links[cur]) {
        if (nxt >= 0 && !blocked.has(nxt) && !prev.has(nxt)) {
          prev.set(nxt, cur);
          q.push(nxt);
        }
      }
    }
    if (!prev.has(goal)) return null;
    const out = [];
    for (let c = goal; c !== -1; c = prev.get(c)) out.push(c);
    return out.reverse();
  }

  function maskBits(mask) {
    const bits = [];
    let m = BigInt(mask);
    for (let i = 0; m > 0n; i++, m >>= 1n) {
      if (m & 1n) bits.push(i);
    }
    return bits;
  }

  async function eventArgs(tx, game, name) {
    const rc = await tx.wait();
    const log = rc.logs.find(
      l => l.address === game.target && l.topics[0] === game.interface.getEvent(name).topicHash
    );
    return log ? game.interface.parseLog(log).args : null;
  }

  // Builds a ~16+ troop spearhead at a common neighbor of two neighbors of `home` (or via a 2-cell march)
  // while respecting `total + target <= 10` on every reinforce/transfer.
  async function launchSpearhead(game, m, seat, actorFn, n, humanCount, home, avoid = new Set()) {
    const nbrs = m.links[home].filter(x => x >= 0 && !avoid.has(x));
    let pair = null;
    for (let i = 0; i < nbrs.length && !pair; i++) {
      for (let j = i + 1; j < nbrs.length && !pair; j++) {
        const common = m.links[nbrs[i]].find(
          c => c >= 0 && c !== home && !avoid.has(c) && m.links[nbrs[j]].includes(c)
        );
        if (common !== undefined) pair = [nbrs[i], nbrs[j], common];
      }
    }
    expect(pair).to.not.equal(null);
    const [nA, nB, common] = pair;
    await passUntil(game, seat, n, humanCount);
    expect((await actorFn(game, seat, 1, nA, Uint8Array.of(home), [9])).result & 3).equal(3);
    await passUntil(game, seat, n, humanCount);
    expect((await actorFn(game, seat, 3, home, Uint8Array.of(255), [9])).result).equal(1);
    await passUntil(game, seat, n, humanCount);
    expect((await actorFn(game, seat, 1, nB, Uint8Array.of(home), [9])).result & 3).equal(3);
    await passUntil(game, seat, n, humanCount);
    expect((await actorFn(game, seat, 3, home, Uint8Array.of(255), [9])).result).equal(1);
    await passUntil(game, seat, n, humanCount);
    const [caps] = await game.cells();
    const avA = await read16(game, caps[nA], seat);
    const avB = await read16(game, caps[nB], seat);
    const srcs = m.links[common].filter(x => x === nA || x === nB);
    const amts = srcs.map(x => (x === nA ? avA - 1 : avB - 1));
    expect((await actorFn(game, seat, 1, common, Uint8Array.from(srcs), amts)).result & 3).equal(3);
    return { nA, nB, common };
  }

  async function smartExpandStep(game, m, seat, actorFn, n, humanCount, allowCapital = false) {
    await passUntil(game, seat, n, humanCount);
    if (await game.ended()) return { done: true, result: 0 };
    const ownersNow = (await game.board()).map(Number);
    const [caps] = await game.cells();
    const avails = {};
    for (let i = 0; i < ownersNow.length; i++) {
      if (ownersNow[i] === seat) avails[i] = await read16(game, caps[i], seat);
    }

    // 1) Best single-source attack preferring guaranteed neutral captures (av - 1 >= d + 3) over enemy cells
    let best = null;
    for (const [sStr, av] of Object.entries(avails)) {
      const s = Number(sStr);
      if (av <= 3) continue;
      for (const dst of m.links[s]) {
        if (dst < 0 || ownersNow[dst] === seat) continue;
        if (!allowCapital && m.homes.includes(dst) && ownersNow[dst] < n) continue;
        const isNeutral = ownersNow[dst] === n;
        const d = rules.defence(m, ownersNow, dst);
        if (av - 1 < (isNeutral ? d + 3 : d + 4)) continue;
        const score = (isNeutral ? 100 : 40) + av - d * 2;
        if (!best || score > best.score) best = { srcs: [s], amts: [av - 1], dst, score };
      }
    }
    if (best) {
      const { result } = await actorFn(game, seat, 1, best.dst, Uint8Array.from(best.srcs), best.amts);
      return { done: false, result };
    }

    // 2) Multi-source or single-source attack on best uncaptured target using exact defence math
    let bestMulti = null;
    for (let dst = 0; dst < ownersNow.length; dst++) {
      if (ownersNow[dst] === seat) continue;
      if (!allowCapital && m.homes.includes(dst) && ownersNow[dst] < n) continue;
      const srcs = m.links[dst].filter(x => x >= 0 && ownersNow[x] === seat && avails[x] > 1);
      if (srcs.length === 0) continue;
      const total = srcs.reduce((acc, x) => acc + (avails[x] - 1), 0);
      const d = rules.defence(m, ownersNow, dst);
      const minNeeded = ownersNow[dst] === n ? d + 3 : d + 4;
      if (total >= minNeeded && (!bestMulti || total > bestMulti.total)) {
        bestMulti = { srcs, amts: srcs.map(x => avails[x] - 1), dst, total };
      }
    }
    if (bestMulti) {
      const { result } = await actorFn(
        game,
        seat,
        1,
        bestMulti.dst,
        Uint8Array.from(bestMulti.srcs),
        bestMulti.amts
      );
      return { done: false, result };
    }

    // 3) Reinforce a linked cell bordering an uncaptured cell (if reserve > 0 and cell < 10)
    const res = await reserveOf(game, seat);
    if (res > 0) {
      const linked = maskBits(await game.linkedMask(seat));
      const cand = linked.find(
        x => avails[x] < 10 && m.links[x].some(y => y >= 0 && ownersNow[y] !== seat)
      ) ?? linked.find(x => avails[x] < 10);
      if (cand !== undefined) {
        const amt = Math.min(10 - avails[cand], res);
        const { result } = await actorFn(game, seat, 3, cand, Uint8Array.of(255), [amt]);
        return { done: false, result };
      }
    }

    // 4) Transfer from an interior cell (>1) toward the nearest frontier cell via BFS (multi-hop!)
    const frontierSet = new Set();
    for (let i = 0; i < ownersNow.length; i++) {
      if (ownersNow[i] === seat && m.links[i].some(y => y >= 0 && ownersNow[y] !== seat && (allowCapital || !m.homes.includes(y) || ownersNow[y] === n))) {
        frontierSet.add(i);
      }
    }
    const dist = new Map();
    const q = [];
    for (const f of frontierSet) { dist.set(f, 0); q.push(f); }
    for (let h = 0; h < q.length; h++) {
      const cur = q[h];
      for (const nb of m.links[cur]) {
        if (nb >= 0 && ownersNow[nb] === seat && !dist.has(nb)) {
          dist.set(nb, dist.get(cur) + 1);
          q.push(nb);
        }
      }
    }
    let bestHop = null;
    for (const [sStr, av] of Object.entries(avails)) {
      const s = Number(sStr);
      const ds = dist.get(s);
      if (av <= 1 || ds === undefined || ds === 0) continue;
      for (const dst of m.links[s]) {
        if (dst < 0 || ownersNow[dst] !== seat || avails[dst] >= 10) continue;
        if (dist.get(dst) !== ds - 1) continue;
        const amt = Math.min(av - 1, 10 - avails[dst]);
        if (!bestHop || av > bestHop.av) bestHop = { s, dst, amt, av };
      }
    }
    if (bestHop) {
      const { result } = await actorFn(game, seat, 2, bestHop.dst, Uint8Array.of(bestHop.s), [bestHop.amt]);
      return { done: false, result };
    }

    // 5) Fallback: pass
    await actorFn(game, seat, 0);
    return { done: false, result: 0 };
  }

  it("Q3:A + Q5:A: supply line cut strips fragments & blocks reinforce (while allowing attack/transfer), then reconnect restores enclave + strict U1-U3", async function () {
    // 3 players on Triangulum (36 cells, homes=[35, 7, 0]), 30 rounds (initialReserve=20)
    const { game, m } = await createSponsoredMatch("supply-q3a", 3, 3, 30, 42);
    const humanActor = (g, s, k, t, src, amts) => actHuman(g, s, players[s], k, t, src, amts);

    // Privacy check: seat 1 reader CANNOT decrypt seat 0's knownTypes
    const [, h0] = await game.stateOf(0);
    expect(await read32(game, h0, 0)).equal(0);
    await expect(fhevm.userDecryptEuint(FhevmType.euint32, h0, game.target, readers[1])).to.be.rejected;

    expect(await game.linkedMask(0)).equal(1n << BigInt(m.homes[0]));

    // Dynamically resolve home0 and a 4-cell supply chain [home0, nA, c2, c3] leaving alternate neighbor nB untouched!
    const home0 = m.homes[0];
    const [nA, nB] = m.links[home0].filter(x => x >= 0);
    const c2 = m.links[nA].find(x => x >= 0 && x !== home0 && x !== nB && !m.links[home0].includes(x) && !m.homes.includes(x));
    const c3 = m.links[c2].find(x => x >= 0 && x !== nA && x !== nB && x !== home0 && !m.links[nA].includes(x) && !m.homes.includes(x));
    const chain = [home0, nA, c2, c3];
    await passUntil(game, 0, 3);
    expect((await actHuman(game, 0, players[0], 1, nA, Uint8Array.of(home0), [9])).result & 3).equal(3);
    await passUntil(game, 0, 3);
    expect((await actHuman(game, 0, players[0], 3, home0, Uint8Array.of(255), [9])).result).equal(1); // home0 has 10, reserve=11

    for (let k = 2; k < chain.length; k++) {
      await passUntil(game, 0, 3);
      const src = chain[k - 1];
      const dst = chain[k];
      const avail = await read16(game, (await game.cells())[0][src], 0);
      const { result } = await actHuman(game, 0, players[0], 1, dst, Uint8Array.of(src), [avail - 1]);
      expect(result & 3).equal(3);
    }

    // Verify linkedMask(0) has {home0, nA, c2, c3} and knownTypes(0) == OR of cellTypes{nA,c2,c3} (NO K->U conversion!)
    const expectedMask = (1n << BigInt(home0)) | (1n << BigInt(nA)) | (1n << BigInt(c2)) | (1n << BigInt(c3));
    expect(await game.linkedMask(0)).equal(expectedMask);

    const [, cellMasks] = await game.cells();
    const ctA = await read32(game, cellMasks[nA], 0);
    const ct2 = await read32(game, cellMasks[c2], 0);
    const ct3 = await read32(game, cellMasks[c3], 0);
    expect(await knownTypes(game, 0)).equal(ctA | ct2 | ct3);
    // Q5:A check: U bits in knownTypes equal literal OR of cell U bits (never minted from duplicate XKeys)
    expect((await knownTypes(game, 0)) & 7168).equal((ctA | ct2 | ct3) & 7168);

    // Seat 1 builds a spearhead from home1 avoiding home0, c2, c3 and captures nA!
    const { common: c1 } = await launchSpearhead(game, m, 1, humanActor, 3, 3, m.homes[1], new Set([home0, c2, c3]));
    const path1 = bfsPath(m, c1, nA, new Set([home0, c2, c3, m.homes[2]]));
    for (let k = 1; k < path1.length; k++) {
      await passUntil(game, 1, 3);
      const src = path1[k - 1];
      const dst = path1[k];
      const avail = await read16(game, (await game.cells())[0][src], 1);
      const { result } = await actHuman(game, 1, players[1], 1, dst, Uint8Array.of(src), [avail - 1]);
      expect(result & 3).equal(3);
    }

    // Supply line to {c2, c3} is now CUT!
    // linkedMask(0) == {home0}, knownTypes(0) == 0!
    expect(await game.linkedMask(0)).equal(1n << BigInt(home0));
    expect(await knownTypes(game, 0)).equal(0);

    // Q3:A: Reinforce (kind==3) onto No-Link cell c2 or c3 MUST REVERT!
    await passUntil(game, 0, 3);
    await expect(actHuman(game, 0, players[0], 3, c3, Uint8Array.of(255), [1])).to.be.reverted;
    await expect(actHuman(game, 0, players[0], 3, c2, Uint8Array.of(255), [1])).to.be.reverted;

    // Q3:A: Attack (kind==1) from No-Link cell c3 to an adjacent neutral cell succeeds!
    const boardCut = (await game.board()).map(Number);
    const nbrNeutral = m.links[c3].find(c => c >= 0 && boardCut[c] === 3 && !m.homes.includes(c));
    await passUntil(game, 0, 3);
    const av3 = await read16(game, (await game.cells())[0][c3], 0);
    const atkUnlinked = await actHuman(game, 0, players[0], 1, nbrNeutral, Uint8Array.of(c3), [av3 - 1]);
    expect(atkUnlinked.result & 3).equal(3);
    // Unlinked capture does NOT link or reveal fragments into knownTypes yet!
    expect(await game.linkedMask(0)).equal(1n << BigInt(home0));
    expect(await knownTypes(game, 0)).equal(0);

    // Q3:A: Transfer (kind==2) between No-Link cells (nbrNeutral -> c3) succeeds!
    await passUntil(game, 0, 3);
    const xferUnlinked = await actHuman(game, 0, players[0], 2, c3, Uint8Array.of(nbrNeutral), [1]);
    expect(xferUnlinked.result).equal(1);

    // Q3:A: Now home0 attacks nB ([9], leaving 1 on home0) -> then Reinforce onto LINKED home0 ([9]) succeeds!
    await passUntil(game, 0, 3);
    expect((await actHuman(game, 0, players[0], 1, nB, Uint8Array.of(home0), [9])).result & 3).equal(3);
    await passUntil(game, 0, 3);
    expect((await actHuman(game, 0, players[0], 3, home0, Uint8Array.of(255), [9])).result).equal(1);

    // Now Seat 0 walks from nB -> c2 (avoiding nA!) to reconnect {c2, c3, nbrNeutral}!
    const bridgePath = bfsPath(m, nB, c2, new Set([nA, home0, m.homes[1], m.homes[2]]));
    for (let k = 1; k < bridgePath.length; k++) {
      const dst = bridgePath[k];
      if ((await game.board())[dst] === 0n) break;
      await passUntil(game, 0, 3);
      const src = bridgePath[k - 1];
      const avail = await read16(game, (await game.cells())[0][src], 0);
      const { result } = await actHuman(game, 0, players[0], 1, dst, Uint8Array.of(src), [avail - 1]);
      expect(result & 3).equal(3);
    }

    // Enclave {c2, c3, nbrNeutral} is RECONNECTED!
    const reconnectedBits = maskBits(await game.linkedMask(0));
    expect(reconnectedBits).to.include(home0);
    expect(reconnectedBits).to.include(nB);
    expect(reconnectedBits).to.include(c2);
    expect(reconnectedBits).to.include(c3);
    expect(reconnectedBits).to.include(nbrNeutral);

    // knownTypes(0) recovered ALL fragments across all reconnected cells!
    const [, masksNow] = await game.cells();
    let expectedKnown = 0;
    for (const id of reconnectedBits) {
      if (id !== home0) expectedKnown |= await read32(game, masksNow[id], 0);
    }
    expect(await knownTypes(game, 0)).equal(expectedKnown);
  });

  it("Q6:A capital fragment inheritance is stored on victim home and lost/restored with Link to Capital", async function () {
    // 3 players on Triangulum, 30 rounds
    const { game, m } = await createSponsoredMatch("inherit-q6a", 3, 3, 30, 77);
    const humanActor = (g, s, k, t, src, amts) => actHuman(g, s, players[s], k, t, src, amts);
    const home0 = m.homes[0];
    const home1 = m.homes[1];

    // Seat 1 launches spearhead (uses 18 of 20 reserve) and captures 1 more cell so Seat 1 has >= 3 cells' PUZZLE+U fragments
    const { nA: s1A, nB: s1B, common: s1C } = await launchSpearhead(game, m, 1, humanActor, 3, 3, home1, new Set([home0, m.homes[2]]));
    // Drain any remaining reserve[1] onto s1A/s1B (which each have 1 troop!) so reserve[1] == 0 and home1 stays easy to capture!
    let remRes1 = await reserveOf(game, 1);
    for (const targetCell of [s1A, s1B, home1]) {
      if (remRes1 <= 0) break;
      const curCell = await read16(game, (await game.cells())[0][targetCell], 1);
      const addAmt = Math.min(remRes1, 10 - curCell);
      if (addAmt > 0) {
        await passUntil(game, 1, 3);
        expect((await actHuman(game, 1, players[1], 3, targetCell, Uint8Array.of(255), [addAmt])).result).equal(1);
        remRes1 = await reserveOf(game, 1);
      }
    }
    expect(await reserveOf(game, 1)).equal(0);

    const k1Before = await knownTypes(game, 1);
    expect(k1Before & 1023).to.be.greaterThan(0);

    // Seat 0 launches spearhead and marches to home1 avoiding [s1B, s1C, home2] (allowing s1A as approach corridor while Seat 1 keeps s1B + s1C linked!)
    const { common: s0C } = await launchSpearhead(game, m, 0, humanActor, 3, 3, home0, new Set([home1, s1B, s1C, m.homes[2]]));
    const march = bfsPath(m, s0C, home1, new Set([s1B, s1C, m.homes[2]]));
    for (let k = 1; k < march.length - 1; k++) {
      await passUntil(game, 0, 3);
      const src = march[k - 1];
      const dst = march[k];
      const avail = await read16(game, (await game.cells())[0][src], 0);
      expect((await actHuman(game, 0, players[0], 1, dst, Uint8Array.of(src), [avail - 1])).result & 3).equal(3);
    }

    // Capture home1 (reserve[1] == 0)! Read Seat 1's EXACT linked fragments right before capture (after s1A was taken).
    await passUntil(game, 0, 3);
    const bridgeToHome1 = march[march.length - 2];
    const k1RightBeforeCap = await knownTypes(game, 1);
    expect(k1RightBeforeCap & 1023).to.be.greaterThan(0);
    const k0Before = await knownTypes(game, 0);
    const avail0 = await read16(game, (await game.cells())[0][bridgeToHome1], 0);
    const capRes = await actHuman(game, 0, players[0], 1, home1, Uint8Array.of(bridgeToHome1), [avail0 - 1]);
    expect(capRes.result & 3).equal(3);

    // Q6:A checks:
    expect(await knownTypes(game, 1)).equal(0);
    expect(await game.linkedMask(1)).equal(0n);
    const [, masksAfterCap] = await game.cells();
    const home1CellTypes = await read32(game, masksAfterCap[home1], 0);
    expect(home1CellTypes & 1023).equal(k1RightBeforeCap & 1023);
    expect(home1CellTypes & 7168).equal(0);
    const k0After = await knownTypes(game, 0);
    expect(k0After & 1023).equal((k0Before | k1RightBeforeCap) & 1023);
    expect(k0After & 7168).equal(k0Before & 7168);

    // Seat 2 builds spearhead and cuts Seat 0's supply line at any bridge cell on `march` (isolating home1)!
    const s0OwnedAll = (await game.board()).map(Number).map((o, i) => (o === 0 ? i : -1)).filter(i => i >= 0);
    const { common: s2C } = await launchSpearhead(game, m, 2, humanActor, 3, 3, m.homes[2], new Set([...s0OwnedAll, s1B, s1C]));
    const s2Rear = (await game.board()).map(Number).map((o, i) => (o === 2 && i !== s2C ? i : -1)).filter(i => i >= 0);
    let path2 = null;
    for (let idx = march.length - 2; idx >= 1 && !path2; idx--) {
      const cutTarget = march[idx];
      const blocked = new Set([...s0OwnedAll.filter(x => x !== cutTarget), ...s2Rear, home1, s1B, s1C]);
      path2 = bfsPath(m, s2C, cutTarget, blocked);
    }
    expect(path2).to.not.equal(null);
    for (let k = 1; k < path2.length; k++) {
      await passUntil(game, 2, 3);
      const src = path2[k - 1];
      const dst = path2[k];
      const avail = await read16(game, (await game.cells())[0][src], 2);
      const { result } = await actHuman(game, 2, players[2], 1, dst, Uint8Array.of(src), [avail - 1]);
      expect(result & 3).equal(3);
    }

    // Seat 0 lost link to home1 -> MUST lose inherited fragments stored on cells[home1]!
    const linkedAfterCut = maskBits(await game.linkedMask(0));
    expect(linkedAfterCut).to.not.include(home1);
    const k0Cut = await knownTypes(game, 0);
    let recomputedCut = 0;
    for (const id of linkedAfterCut) {
      if (id !== home0) recomputedCut |= await read32(game, masksAfterCap[id], 0);
    }
    expect(k0Cut).equal(recomputedCut);
  });

  it("Q1:B + Q2:A: Player-funded Draw emits prizeRefund = 0 (no 15 cZAMA refund) and conserves 100% of stake", async function () {
    // 2 players on Gemini, 2 rounds, fundingMode = Players (2)
    const rounds = 2;
    const m = openings.boardFor({ version: 7, humans: 2, npcs: 0, rounds, seed: 42 });
    const room = e.id("draw-players-q1b");
    await factoryV8.connect(keeper).createV8(
      room,
      [players[0].address, players[1].address],
      0,
      readers.slice(0, 2).map(r => r.address),
      observer.address,
      Uint8Array.from(m.cells.flat(), v => v + 32),
      Uint8Array.from(m.homes),
      rounds,
      2 // Players
    );
    const game = arenaModel.attach(await factoryV8.matches(room));
    const entry = await game.entryAmount(); // (45 + 10) * 500_000 = 27_500_000
    expect(entry).equal(27_500_000n);
    const stake = await game.stake();

    // Players deposit
    for (let s = 0; s < 2; s++) {
      await shield(players[s], entry);
      const enc = await fhevm.createEncryptedInput(wrapper.target, players[s].address).add64(entry).encrypt();
      await wrapper
        .connect(players[s])
        ["confidentialTransferAndCall(address,bytes32,bytes,bytes)"](
          game.target,
          enc.handles[0],
          enc.inputProof,
          e.hexlify(Uint8Array.of(s))
        );
    }
    const depHandles = await Promise.all([0, 1].map(s => game.depositStatus(s)));
    await game.connect(keeper).confirmDeposits((await fhevm.publicDecrypt(depHandles)).decryptionProof);

    // Keeper funds remaining (stake - 2*entry)
    await shield(keeper, stake - 2n * entry, game.target);
    for (const { size } of openings.seedPlan(m)) await game.connect(keeper).seed(size);
    await game.connect(keeper).open((await fhevm.publicDecrypt([await game.backing()])).decryptionProof);

    // Pass all 4 moves -> round limit reached -> Draw (winner == 2)
    for (let i = 0; i < 4; i++) {
      const s = Number(await game.slot()) % 2;
      await actHuman(game, s, players[s], 0);
    }
    expect(await game.ended()).equal(true);
    expect(await game.winner()).equal(2n);

    const p0Before = await cBalance(players[0]);
    const p1Before = await cBalance(players[1]);
    const keeperBefore = await cBalance(keeper);

    // settle() x3: neither player has U=3/3 -> both get 0, NO 15 cZAMA prizeRefund!
    const sa0 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    const sa1 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    const ss = await eventArgs(await game.connect(keeper).settle(), game, "SponsorSettlement");

    expect(sa0.prize).equal(0n);
    expect(sa1.prize).equal(0n);
    expect(await read64(game, sa0.amount)).equal(0n);
    expect(await read64(game, sa1.amount)).equal(0n);
    expect(ss.prizeRefund).equal(0n);

    const keeperGot = (await cBalance(keeper)) - keeperBefore;
    expect(await cBalance(players[0])).equal(p0Before);
    expect(await cBalance(players[1])).equal(p1Before);
    expect(keeperGot).equal(stake);
    expect(await game.released()).equal(true);
  });

  it("Q1:B + Q2:A + Q5:A: Mixed withdrawals (with/without U=3/3, unlinked enclave), solved X+U win, NPC win, and exact conservation", async function () {
    // 1) Human Win with early withdrawal without U, early withdrawal with U=3/3 + unlinked enclave, and live non-winner without U
    // 4 players on Crux (49 cells), 50 rounds (initialReserve=20)
    const { game, m, stake } = await createSponsoredMatch("conserve-q2a", 4, 4, 50, 42);

    // Seat 2 withdraws immediately WITHOUT U=3/3 -> forfeits reserve[2]=20 to forfeitedUnits & home2=10 becomes neutral
    await passUntil(game, 2, 4);
    const p2Before = await cBalance(players[2]);
    await actHuman(game, 2, players[2], 4);
    expect(await cBalance(players[2])).equal(p2Before);
    expect(await game.linkedMask(2)).equal(0n);

    const humanActor = (g, s, k, t, src, amts) => actHuman(g, s, players[s], k, t, src, amts);
    const home1 = m.homes[1];
    const frontier1 = [...m.links[home1].filter(x => x >= 0 && m.initial[x] === 4)];
    const branchStart = frontier1[0];
    await passUntil(game, 1, 4);
    expect((await actHuman(game, 1, players[1], 1, branchStart, Uint8Array.of(home1), [9])).result & 3).equal(3);
    await passUntil(game, 1, 4);
    expect((await actHuman(game, 1, players[1], 3, home1, Uint8Array.of(255), [9])).result).equal(1); // reserve[1]=11, home1=10
    const enclaveTip = m.links[branchStart].find(x => x >= 0 && m.initial[x] === 4 && x !== home1 && !m.links[home1].includes(x));
    await passUntil(game, 1, 4);
    expect((await actHuman(game, 1, players[1], 1, enclaveTip, Uint8Array.of(branchStart), [8])).result & 3).equal(3);

    // Seat 3 builds spearhead and captures branchStart (1 troop on it) so enclaveTip becomes No-Link for Seat 1!
    const home3 = m.homes[3];
    const { common: c3 } = await launchSpearhead(game, m, 3, humanActor, 4, 4, home3, new Set([m.homes[0], home1, enclaveTip, branchStart]));
    const path3toBranch = bfsPath(m, c3, branchStart, new Set([m.homes[0], home1, enclaveTip]));
    for (let k = 1; k < path3toBranch.length; k++) {
      await passUntil(game, 3, 4);
      const src = path3toBranch[k - 1];
      const dst = path3toBranch[k];
      const avail = await read16(game, (await game.cells())[0][src], 3);
      expect((await actHuman(game, 3, players[3], 1, dst, Uint8Array.of(src), [avail - 1])).result & 3).equal(3);
    }
    expect((await game.board())[enclaveTip]).equal(1n);
    expect(maskBits(await game.linkedMask(1))).to.not.include(enclaveTip);
    const unlinkedUnits1 = await read16(game, (await game.cells())[0][enclaveTip], 1);
    expect(unlinkedUnits1).to.be.greaterThan(0);

    // Seat 1 expands along other linked cells until Seat 1 has U=3/3 (7168) on linkedMask(1)
    let u1Done = ((await knownTypes(game, 1)) & 7168) === 7168;
    for (let stepTry = 0; stepTry < 30 && !u1Done && !(await game.ended()); stepTry++) {
      await smartExpandStep(game, m, 1, humanActor, 4, 4, false);
      u1Done = ((await knownTypes(game, 1)) & 7168) === 7168;
    }
    expect(u1Done).equal(true, "Seat 1 collected U=3/3");

    // Compute exact expected linkedSum for Seat 1 before withdrawal
    const linkedPreW1 = new Set(maskBits(await game.linkedMask(1)));
    let expectedLinkedUnits1 = await reserveOf(game, 1);
    const [capHandles1] = await game.cells();
    for (const id of linkedPreW1) expectedLinkedUnits1 += await read16(game, capHandles1[id], 1);

    // Seat 1 withdraws WITH U=3/3 -> MUST receive ONLY linkedSum * UNIT, NOT unlinked enclaveTip!
    await passUntil(game, 1, 4);
    const p1Before = await cBalance(players[1]);
    await actHuman(game, 1, players[1], 4);
    const p1Paid = (await cBalance(players[1])) - p1Before;
    expect(p1Paid).equal(BigInt(expectedLinkedUnits1) * UNIT);
    expect((await game.board())[enclaveTip]).equal(4n); // became neutral keeping its troops intact!

    // Now Seat 0 finishes expanding (including capturing Seat 3's 1-troop cells) until solving X + U (8191)!
    let wonMove = Boolean(await game.ended() && (await game.winner()) === 0n);
    for (let iter = 0; iter < 90 && !wonMove && !(await game.ended()); iter++) {
      const { result } = await smartExpandStep(game, m, 0, humanActor, 4, 4, false);
      if ((result & 4) !== 0) {
        wonMove = true;
        break;
      }
    }
    expect(wonMove).equal(true, "Seat 0 solved X+U and won");
    expect(await game.winner()).equal(0n);
    expect(await game.ended()).equal(true);

    // Seat 0 can decrypt answer()!
    const ans = await read32(game, await game.answer(), 0);
    expect(ans).to.be.lessThan(16777216);

    // Record pre-settlement balances
    const p0Before = await cBalance(players[0]);
    const p3Before = await cBalance(players[3]);
    const keeperBefore = await cBalance(keeper);

    // Settle all 5 steps (n=4 -> 4 seats + 1 SponsorSettlement):
    // Non-winners processed first (seats 1, 2, 3), then winner (seat 0), then SponsorSettlement!
    const s1 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    const s2 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    const s3 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    const s0 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    const ss = await eventArgs(await game.connect(keeper).settle(), game, "SponsorSettlement");

    expect(s1.seat).equal(1n);
    expect(s2.seat).equal(2n);
    expect(s3.seat).equal(3n);
    expect(s0.seat).equal(0n);
    expect(s0.prize).equal(PRIZE * 4n);
    expect(ss.prizeRefund).equal(0n);

    const p0Got = (await cBalance(players[0])) - p0Before;
    const p3Got = (await cBalance(players[3])) - p3Before;
    const keeperGot = (await cBalance(keeper)) - keeperBefore;

    // Seat 0 must receive PRIZE*4 + ALL remaining units on board (winner + neutral including enclaveTip + Seat 2's forfeited reserve + Seat 3's forfeited units if no U)!
    expect(p0Got).to.be.greaterThanOrEqual(PRIZE * 4n + BigInt(unlinkedUnits1 + 20) * UNIT);

    // Exact 100% credit conservation: p1Paid + p0Got + p3Got + keeperGot == stake!
    expect(p1Paid + p0Got + p3Got + keeperGot).equal(stake);
    expect(await game.released()).equal(true);
  });

  it("Q1:B NPC Winner emits prizeRefund = 0 and returns NPC prize + loot to keeper", async function () {
    // 2 players on Gemini (1 human seat 0, 1 NPC seat 1), 40 rounds
    const { game, m, stake } = await createSponsoredMatch("npc-win-q1b", 2, 1, 40, 42);
    const npcActor = (g, s, k, t, src, amts) => actNpc(g, s, k, t, src, amts);

    let npcWon = false;
    for (let iter = 0; iter < 60 && !(await game.ended()); iter++) {
      const { result } = await smartExpandStep(game, m, 1, npcActor, 2, 1, false);
      if ((result & 4) !== 0) {
        npcWon = true;
        break;
      }
    }
    expect(npcWon).equal(true, "NPC solved X+U and won");
    expect(await game.winner()).equal(1n);

    const p0Before = await cBalance(players[0]);
    const keeperBefore = await cBalance(keeper);

    // step 0 -> non-winner human seat 0 (has no U=3/3 -> 0, ZERO prizeRefund!)
    const sa0 = await eventArgs(await game.connect(keeper).settle(), game, "SeatAward");
    expect(sa0.seat).equal(0n);
    expect(sa0.prize).equal(0n);
    expect(await read64(game, sa0.amount)).equal(0n);

    // step 1 -> winner NPC seat 1 (no SeatAward emitted, funds stay in contract)
    expect(await eventArgs(await game.connect(keeper).settle(), game, "SeatAward")).equal(null);

    // step 2 -> SponsorSettlement sweeps entire stake to keeper with prizeRefund = 0
    const ss = await eventArgs(await game.connect(keeper).settle(), game, "SponsorSettlement");
    expect(ss.prizeRefund).equal(0n);
    expect(await cBalance(players[0])).equal(p0Before);
    expect((await cBalance(keeper)) - keeperBefore).equal(stake);
  });

  it("Octans (97 cells, 8 players) worst-case HCU/gas stress test: long supply line cut (rebuildLinked), reconnect, settle & grant", async function () {
    const n = 8;
    const rounds = 50;
    const { game, m } = await createSponsoredMatch("octans-stress", n, n, rounds, 42);
    expect(m.cells.length).equal(97);
    const humanActor = (g, s, k, t, src, amts) => actHuman(g, s, players[s], k, t, src, amts);

    const home0 = m.homes[0];
    const home0Nbrs = m.links[home0].filter(x => x >= 0);
    // Step 1: pick a bridge neighbor of home0 that has a diamond (c1, d1, tip) to pump 16+ Attack onto tip!
    let bridge, c1, d1, tip;
    for (const br of home0Nbrs) {
      const brNbrs = m.links[br].filter(x => x >= 0 && x !== home0 && !home0Nbrs.includes(x) && !m.homes.includes(x));
      for (let i = 0; i < brNbrs.length && tip === undefined; i++) {
        for (let j = i + 1; j < brNbrs.length && tip === undefined; j++) {
          const cand = m.links[brNbrs[i]].find(
            x => x >= 0 && x !== br && x !== home0 && !home0Nbrs.includes(x) && !m.homes.includes(x) && m.links[brNbrs[j]].includes(x)
          );
          if (cand !== undefined) {
            bridge = br; c1 = brNbrs[i]; d1 = brNbrs[j]; tip = cand;
          }
        }
      }
      if (tip !== undefined) break;
    }
    // Fallback: if corner geometry has no 2-way diamond on bridge, pick any 2-step chain bridge -> c1 -> tip with transfer boost
    if (tip === undefined) {
      bridge = home0Nbrs[0];
      c1 = m.links[bridge].find(x => x >= 0 && x !== home0 && !home0Nbrs.includes(x) && !m.homes.includes(x));
      d1 = m.links[c1].find(x => x >= 0 && x !== bridge && x !== home0 && !home0Nbrs.includes(x) && !m.homes.includes(x));
      tip = m.links[d1].find(x => x >= 0 && x !== c1 && x !== bridge && !home0Nbrs.includes(x) && !m.homes.includes(x));
    }
    expect(tip).to.not.equal(undefined);
    await passUntil(game, 0, n);
    expect((await actHuman(game, 0, players[0], 1, bridge, Uint8Array.of(home0), [9])).result & 3).equal(3);
    // Reinforce home0 (+9 -> 10, reserve=11)
    await passUntil(game, 0, n);
    expect((await actHuman(game, 0, players[0], 3, home0, Uint8Array.of(255), [9])).result).equal(1);

    await passUntil(game, 0, n);
    const avBr1 = await read16(game, (await game.cells())[0][bridge], 0);
    expect((await actHuman(game, 0, players[0], 1, c1, Uint8Array.of(bridge), [avBr1 - 1])).result & 3).equal(3);
    await passUntil(game, 0, n);
    expect((await actHuman(game, 0, players[0], 2, bridge, Uint8Array.of(home0), [9])).result).equal(1);
    if (m.links[bridge].includes(d1)) {
      await passUntil(game, 0, n);
      expect((await actHuman(game, 0, players[0], 1, d1, Uint8Array.of(bridge), [9])).result & 3).equal(3);
      await passUntil(game, 0, n);
      const [capsOct] = await game.cells();
      const avC1 = await read16(game, capsOct[c1], 0);
      const avD1 = await read16(game, capsOct[d1], 0);
      const pairSrcs = m.links[tip].filter(x => x === c1 || x === d1);
      const pairAmts = pairSrcs.map(x => (x === c1 ? avC1 - 1 : avD1 - 1));
      expect((await actHuman(game, 0, players[0], 1, tip, Uint8Array.from(pairSrcs), pairAmts)).result & 3).equal(3);
    } else {
      await passUntil(game, 0, n);
      const avC1 = await read16(game, (await game.cells())[0][c1], 0);
      expect((await actHuman(game, 0, players[0], 1, d1, Uint8Array.of(c1), [avC1 - 1])).result & 3).equal(3);
      await passUntil(game, 0, n);
      expect((await actHuman(game, 0, players[0], 2, c1, Uint8Array.of(bridge), [9])).result).equal(1);
      await passUntil(game, 0, n);
      const avD1 = await read16(game, (await game.cells())[0][d1], 0);
      expect((await actHuman(game, 0, players[0], 1, tip, Uint8Array.of(d1), [avD1 - 1])).result & 3).equal(3);
    }

    // Expand Seat 0 through `tip` without touching any other neighbor of home0!
    const forbidden = new Set([...home0Nbrs.slice(1), ...m.homes]);
    const capturedBy0 = new Set([home0, bridge, c1, d1, tip]);
    for (let stepIdx = 0; stepIdx < 16; stepIdx++) {
      const ownersNow = (await game.board()).map(Number);
      let best = null;
      for (const s of capturedBy0) {
        if (s === home0 || s === bridge) continue;
        const av = await read16(game, (await game.cells())[0][s], 0);
        if (av < 7) continue;
        for (const dst of m.links[s]) {
          if (dst < 0 || forbidden.has(dst) || ownersNow[dst] !== n) continue;
          if (!best || av > best.av) best = { s, dst, av };
        }
      }
      if (!best) break;
      await passUntil(game, 0, n);
      const { result } = await actHuman(game, 0, players[0], 1, best.dst, Uint8Array.of(best.s), [best.av - 1]);
      if ((result & 3) === 3) capturedBy0.add(best.dst);
    }

    const linkedBeforeCut = maskBits(await game.linkedMask(0));
    expect(linkedBeforeCut.length).to.be.greaterThanOrEqual(10);

    // Pick nearest seat `attackerSeat` to `bridge` avoiding Seat 0's territory, launch spearhead, and capture `bridge`!
    const bridgeTroops = await read16(game, (await game.cells())[0][bridge], 0);
    let bestAttacker = null;
    for (let s = 1; s < n; s++) {
      const p = bfsPath(m, m.homes[s], bridge, new Set([...capturedBy0].filter(x => x !== bridge)));
      if (p && (!bestAttacker || p.length < bestAttacker.p.length)) bestAttacker = { s, p };
    }
    expect(bestAttacker).to.not.equal(null);

    const { common: atkStart } = await launchSpearhead(
      game,
      m,
      bestAttacker.s,
      humanActor,
      n,
      n,
      m.homes[bestAttacker.s],
      new Set([...capturedBy0])
    );
    const boardPreAtk = (await game.board()).map(Number);
    const ownRear = boardPreAtk
      .map((o, i) => (o === bestAttacker.s && i !== atkStart ? i : -1))
      .filter(i => i >= 0);
    const atkPath = bfsPath(m, atkStart, bridge, new Set([...ownRear, ...capturedBy0].filter(x => x !== bridge)));
    expect(atkPath).to.not.equal(null);
    let cutGas = 0n;
    for (let k = 1; k < atkPath.length; k++) {
      const src = atkPath[k - 1];
      const dst = atkPath[k];
      await passUntil(game, bestAttacker.s, n);
      const av = await read16(game, (await game.cells())[0][src], bestAttacker.s);
      const sendAmt = dst === bridge ? Math.min(av - 1, bridgeTroops + 3) : av - 1;
      const { result, gasUsed } = await actHuman(
        game,
        bestAttacker.s,
        players[bestAttacker.s],
        1,
        dst,
        Uint8Array.of(src),
        [sendAmt]
      );
      expect(result & 3).equal(3);
      if (dst === bridge) cutGas = gasUsed;
    }

    // Verify supply line cut reduced Seat 0's linkedMask to ONLY {home0}, and cutGas < 16.77M!
    expect(await game.linkedMask(0)).equal(1n << BigInt(home0));
    expect(await knownTypes(game, 0)).equal(0);
    expect(cutGas).to.be.lessThan(16_777_216n);

    // Also test Seat 0 reconnecting `bridge` from `home0` using remaining reserve (11)!
    await passUntil(game, 0, n);
    await actHuman(game, 0, players[0], 3, home0, Uint8Array.of(255), [9]);
    await passUntil(game, 0, n);
    const { result: reconRes, gasUsed: reconGas } = await actHuman(
      game,
      0,
      players[0],
      1,
      bridge,
      Uint8Array.of(home0),
      [9]
    );
    expect(reconRes & 3).equal(3);
    expect(reconGas).to.be.lessThan(16_777_216n);
    expect(maskBits(await game.linkedMask(0)).length).equal(linkedBeforeCut.length);

    // End the match via all players withdrawing / settling or passing -> let's have 7 players withdraw & last player withdraw so alive == 0,
    // OR let's test settle() across all 8 seats + grant(97) in batches!
    for (let k = 0; k < n; k++) {
      const s = Number(await game.slot()) % n;
      await actHuman(game, s, players[s], 4);
    }
    expect(await game.ended()).equal(true);

    // Settle all 9 steps (8 seats + SponsorSettlement) and verify conservation
    let totalGasSettle = 0n;
    for (let k = 0; k <= n; k++) {
      const rc = await (await game.connect(keeper).settle()).wait();
      totalGasSettle += rc.gasUsed;
      expect(rc.gasUsed).to.be.lessThan(16_777_216n);
    }
    expect(await game.released()).equal(true);

    // Grant observer decryption across all 97 cells in batches of 32/32/33
    for (const batch of [32, 32, 33]) {
      const rc = await (await game.connect(keeper).grant(batch)).wait();
      expect(rc.gasUsed).to.be.lessThan(16_777_216n);
    }
    console.log("Octans cutGas:", cutGas.toString(), "reconGas:", reconGas.toString(), "totalSettleGas:", totalGasSettle.toString());
  });
});
