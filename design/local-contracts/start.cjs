// Dedicated local EVM. Does not read ranked production configuration or keys.
const path = require('node:path');
const {createRequire} = require('node:module');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '../..');
const project = path.join(root, 'artifacts/backend-implementation/hardhat');
process.env.NODE_PATH = path.join(root, 'artifacts/optimization-bench-20261218/node_modules');
require('node:module').Module._initPaths();
const localRequire = createRequire(path.join(project, 'package.json'));
const ep = localRequire.resolve('env-paths');
localRequire(ep);
require.cache[ep].exports = name => Object.fromEntries(['data','config','cache','log','temp'].map(k => [k,path.join(project,'local-tool-state',name,k)]));
process.env.HARDHAT_CONFIG = path.join(project, 'hardhat.config.cjs');
process.env.HARDHAT_NETWORK = 'hardhat';
process.env.HARDHAT_DISABLE_TELEMETRY_PROMPT = 'true';
process.env.DO_NOT_TRACK = '1';
process.chdir(project);
(async () => {
  const hre = localRequire('hardhat');
  if(hre.network.name !== 'hardhat') throw Error('Only the in-process Hardhat network is allowed');
  const plugin = path.dirname(localRequire.resolve('@fhevm/hardhat-plugin'));
  const {fhevmContext} = localRequire(path.join(plugin,'internal/EnvironmentExtender.js'));
  // Same isolated mock deployment lifecycle as the tested Hardhat test task.
  fhevmContext.get().setRunningInHHTest();
  await fhevmContext.get().deploy();
  await hre.run('compile', {quiet:true});
  const {createContractService} = await import(pathToFileURL(path.join(__dirname,'service.mjs')));
  const service = await createContractService(hre,{root,...(process.argv.includes('--smoke')&&{archiveDirectory:path.join(root,'artifacts/local-contracts-smoke/archives')})});
  if(process.argv.includes('--smoke')) {
    const {smoke} = await import(pathToFileURL(path.join(__dirname,'smoke.mjs')));
    await smoke(service,{root});
    return;
  }
  const {serve} = await import(pathToFileURL(path.join(__dirname,'server.mjs')));
  await serve(service,{root,port:Number(process.argv[2]||8820)});
})().catch(error => { console.error(error); process.exitCode = 1; });
