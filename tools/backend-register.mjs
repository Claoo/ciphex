// Reuse the isolated, pinned local toolchain; no global installation or network.
import {registerHooks,createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(new URL('../artifacts/optimization-bench-20261218/package.json',import.meta.url));
registerHooks({resolve(specifier,context,next){
 try{return next(specifier,context);}catch(error){
  if(error.code!=='ERR_MODULE_NOT_FOUND'||specifier.startsWith('.')||specifier.startsWith('/')||specifier.includes(':'))throw error;
  return {url:pathToFileURL(require.resolve(specifier)).href,shortCircuit:true};
 }
}});
