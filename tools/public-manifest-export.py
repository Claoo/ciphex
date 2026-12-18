#!/usr/bin/env python3
"""Read only the fixed public production manifest; emit its validated allowlist."""
import json
from pathlib import Path
import re
import sys
SOURCE=Path('/var/lib/ciphex/secrets/adaptive-release/manifest.json')
IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf'
CONTRACT_BUILD_IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d'
DEPLOYMENT='adaptive-live-20261218'
KEEPER='0xF8bEc33eA7CA978E1790427f7f082593098af18f'
TOKEN='0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB'
BACKING='0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4'
TOPOLOGY='334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71'
LIBRARIES=('RankEntry','TopologyCatalog','RankBoardV9Adaptive','RankSecretsV9','SettlementV9Adaptive','RankCombatV9Adaptive','RankAwardsV9Adaptive')
FIELDS=('schema','rulesetId','chainId','deploymentId','topologyHash','image','bundleHash','keeper','token','backing','model','factory','checkout','libraries','codeHashes')
MAX_BYTES=65536
class Rejected(ValueError):pass

def require(value):
 if not value:raise Rejected('Invalid public manifest')
def unique_object(pairs):
 value={}
 for key,item in pairs:
  require(key not in value);value[key]=item
 return value
def forbidden_constant(value):raise Rejected('Invalid JSON constant')
def address(value):return type(value) is str and re.fullmatch(r'0x[0-9a-fA-F]{40}',value) and value.lower()!='0x'+'0'*40

def public_manifest(value):
 require(type(value) is dict and set(FIELDS)<=set(value) and set(value)<=set(FIELDS)|{'contractBuildImage'})
 require(type(value['schema']) is int and value['schema']==1 and type(value['chainId']) is int and value['chainId']==11155111)
 require(value['rulesetId']=='ranked-v9-adaptive-1' and value['deploymentId']==DEPLOYMENT and value['image']==IMAGE and value['topologyHash']==TOPOLOGY)
 require(type(value['bundleHash']) is str and re.fullmatch(r'[0-9a-f]{64}',value['bundleHash']) and value['bundleHash']!='0'*64)
 for key,expected in [('keeper',KEEPER),('token',TOKEN),('backing',BACKING)]:require(address(value[key]) and value[key].lower()==expected.lower())
 for key in ('model','factory','checkout'):require(address(value[key]))
 libraries=value['libraries'];hashes=value['codeHashes'];require(type(libraries) is dict and set(libraries)==set(LIBRARIES));require(all(address(v) for v in libraries.values()))
 require(type(hashes) is dict and set(hashes)==set(LIBRARIES)|{'model','factory','checkout'})
 require(all(type(v) is str and re.fullmatch(r'0x[0-9a-fA-F]{64}',v) and v.lower()!='0x'+'0'*64 for v in hashes.values()))
 deployed=[value[k].lower() for k in ('model','factory','checkout')]+[libraries[k].lower() for k in LIBRARIES];require(len(set(deployed))==10)
 require(not set(deployed)&{KEEPER.lower(),TOKEN.lower(),BACKING.lower()})
 if 'contractBuildImage' in value:require(value['contractBuildImage']==CONTRACT_BUILD_IMAGE)
 # Construct the public output afresh; never dump a source dict or error value.
 result={key:value[key] for key in FIELDS if key not in ('libraries','codeHashes')}
 result['libraries']={name:libraries[name] for name in LIBRARIES};result['codeHashes']={name:hashes[name] for name in (*LIBRARIES,'model','factory','checkout')}
 if 'contractBuildImage' in value:result['contractBuildImage']=CONTRACT_BUILD_IMAGE
 return result

def read_public(path):
 require(path==SOURCE and path.is_absolute());require(not any(p.is_symlink() for p in (path,*path.parents)));require(path.is_file() and path.stat().st_size<=MAX_BYTES)
 with path.open('rb') as stream:data=stream.read(MAX_BYTES+1)
 require(len(data)<=MAX_BYTES)
 return public_manifest(json.loads(data.decode('utf-8'),object_pairs_hook=unique_object,parse_constant=forbidden_constant))

def main():
 try:
  require(len(sys.argv)==1)
  value=read_public(SOURCE);sys.stdout.write(json.dumps(value,separators=(',',':'))+'\n');return 0
 except Exception:
  sys.stderr.write('{"error":"PUBLIC_MANIFEST_EXPORT_REJECTED"}\n');return 1
if __name__=='__main__':raise SystemExit(main())
