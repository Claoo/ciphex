const base = require('../arena/hardhat.config.cjs');
// Link against the original via-IR libraries. Only the match template uses
// the smaller legacy-codegen output so deployment fits the gas ceiling.
const arena = {
  ...base.solidity,
  settings: { ...base.solidity.settings, viaIR: false, metadata: { bytecodeHash: 'none' } }
};
module.exports = {
  ...base,
  solidity: { compilers: [base.solidity], overrides: { 'contracts/RankArena.sol': arena } }
};

// Hardhat normally requests bytecode for every import, including RankBoard
// which requires viaIR. Its own compilation job already provides that artifact.
const { subtask } = require('hardhat/config');
const { TASK_COMPILE_SOLIDITY_GET_COMPILER_INPUT } = require('hardhat/builtin-tasks/task-names');
subtask(TASK_COMPILE_SOLIDITY_GET_COMPILER_INPUT).setAction(async (args, hre, runSuper) => {
  const input = await runSuper(args);
  if (input.settings.viaIR === false && input.sources['contracts/RankArena.sol']) {
    input.settings.outputSelection = { 'contracts/RankArena.sol': input.settings.outputSelection['*'] };
  }
  return input;
});

// Hardhat EDR needs ASTs and contract definitions for every import. Populate
// the imported entries with the normal via-IR build of the exact same sources.
// Only RankArena.sol is emitted from this override.
const { TASK_COMPILE_SOLIDITY_COMPILE_SOLC } = require('hardhat/builtin-tasks/task-names');
subtask(TASK_COMPILE_SOLIDITY_COMPILE_SOLC).setAction(async (args, hre, runSuper) => {
  const result = await runSuper(args);
  const { input } = args;
  if (input.settings.viaIR === false && input.sources['contracts/RankArena.sol']) {
    const settings = { ...input.settings, viaIR: true, outputSelection: { '*': input.settings.outputSelection['contracts/RankArena.sol'] } };
    const ast = await runSuper({ ...args, input: { ...input, settings } });
    result.output.sources = ast.output.sources;
    result.output.contracts = { ...ast.output.contracts, ...result.output.contracts };
  }
  return result;
});
