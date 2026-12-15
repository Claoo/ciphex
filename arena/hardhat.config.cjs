require('@nomicfoundation/hardhat-ethers');
require('@nomicfoundation/hardhat-chai-matchers');
require('@fhevm/hardhat-plugin');

module.exports = {
  defaultNetwork: 'hardhat',
  networks: { hardhat: { chainId: 31337, hardfork: 'cancun' } },
  solidity: { version: '0.8.27', settings: { evmVersion: 'cancun', viaIR: true, optimizer: { enabled: true, runs: 1 } } },
  mocha: { timeout: 240_000 },
};
