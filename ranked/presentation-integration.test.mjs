import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {boardFor} from './public/openings.mjs';
import {defence,validate} from './public/rules.mjs';
import {graphicModel,LocalBoard} from './public/presentation/board.mjs';
import {overviewMarkup} from './public/presentation/combat/overview-view.mjs';
import {presentationTransitions,RankedView} from './public/presentation/ranked-view.mjs';
import {WorldEffects,operationPlan} from './public/presentation/world-effects.mjs';
import {lifecyclePhase,lifecycleMarkup} from './public/presentation/lifecycle.mjs';

test('Draft keeps source contributions and routes without a total badge covering combat',()=>{
 const map=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42});
 const board=new LocalBoard(()=>{});board.model=graphicModel(map,map.initial);
 const source=map.homes[0],target=map.links[source].find(id=>id>=0);let html='',removed=0;
 const svg={querySelector:()=>({remove(){removed++;}}),insertAdjacentHTML:(_,value)=>{html=value;}};
 board.host={querySelector:()=>svg};board.preview([[source,9]],target);
 assert.match(html,/data-draft/);assert.match(html,/<path /);assert.match(html,/>\+9<\/text>/);
 assert.doesNotMatch(html,/data-draft-total|data-attack-total|[Σ∑]|<rect/);
 board.preview([],target);assert.equal(removed,2);
});

test('Public renderer uses the real rules and complete topology on every historical and current board',()=>{
 for(const version of [1,4,7,8,9])for(let n=2;n<=8;n++){
  const map=boardFor({version,humans:1,npcs:n-1,rounds:30,seed:42});const model=graphicModel(map,map.initial);
  for(const cell of model.scene.cells)assert.equal(cell.defence,defence(map,map.initial,cell.id));
  const html=overviewMarkup(model,{detail:true});assert.equal((html.match(/data-system=/g)??[]).length,map.cells.length);
  assert.doesNotMatch(html,/undefined|NaN|design\/|material-lab/);
 }
});

test('Fast replay processes each authorized transition, retaining gain then loss and withholding private views',()=>{
 const map=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42}),owners=map.initial;
 const frame=(types,index)=>({owners,alive:3,slot:index,step:index,private:{types,balances:{[map.homes[0]]:4},found:{},reserve:9},views:[{types,balances:{[map.homes[0]]:4},found:{},reserve:9},null],move:index?{seat:0,kind:1,target:map.links[map.homes[0]].find(id=>id>=0),sources:[map.homes[0]],result:3}:null});
 const game={id:'authorized',seat:0,complete:false,frames:[frame(0,0),frame(1024,1),frame(0,2)]},options={perspective:0,filters:{units:true,fragments:true}};
 const transitions=presentationTransitions(game,map,0,2,options);assert.equal(transitions.length,2);
 assert.equal(transitions[0].fragments[0].gained,1);assert.equal(transitions[1].fragments[0].lost,1);
 for(const perspective of [-1,1,map.n])for(const t of presentationTransitions(game,map,0,2,{...options,perspective})){
  assert.equal(t.fragments.length,0);assert(t.after.units.every(x=>x===null));assert.equal(t.after.collectionMasks,null);
 }
 assert.equal(presentationTransitions(game,map,1,1,options).length,0);
 assert.equal(presentationTransitions(game,map,2,0,options).length,0);
});

test('Lifecycle scenes follow authoritative setup/settlement state and respect skip without fabricating outcomes',()=>{
 const setup={frames:[],stage:'seed 0'},pending={frames:[{ended:false}],stage:'kms'},settling={frames:[{ended:true}],stage:'award 0'},complete={...settling,complete:true};
 assert.equal(lifecyclePhase(setup),'setup');assert.equal(lifecyclePhase(pending),null);assert.equal(lifecyclePhase(settling),'settlement');assert.equal(lifecyclePhase(complete),null);
 assert.equal(lifecycleMarkup(setup,'Preparing',{skipped:true}),'');
 const html=lifecycleMarkup(settling,'Checking <status>');assert.match(html,/Checking &lt;status&gt;/);assert.match(html,/Skip animation/);assert.doesNotMatch(html,/wins|Winner|payout/i);
});

test('Published runtime module graph stays within ranked/public and every static dependency exists',async()=>{
 const root=fileURLToPath(new URL('./public/',import.meta.url)),seen=new Set();
 async function visit(file){if(seen.has(file))return;seen.add(file);assert(file.startsWith(root));const source=await readFile(file,'utf8');
  for(const match of source.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)){
   const specifier=match[1];if(!specifier.startsWith('.'))continue;const dep=path.resolve(path.dirname(file),specifier);assert(dep.startsWith(root),specifier);assert((await stat(dep)).isFile());await visit(dep);
  }
 }
 await visit(path.join(root,'presentation/ranked-view.mjs'));assert(seen.size>15);
 const local=await readFile(new URL('../design/local-app/board.mjs',import.meta.url),'utf8');assert.match(local,/export \* from '..\/..\/ranked\/public\/presentation\/board.mjs'/);
});

test('Own pending attack has an actor before encryption, without submitting a transaction',async()=>{
 const source=await readFile(new URL('./public/game.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('async function act(kind){'),source.indexOf('async function task('));
 const m=boardFor({version:9,humans:1,npcs:1,rounds:20,seed:42}),home=m.homes[0],target=m.links[home].find(id=>id>=0&&m.initial[id]!==0);
 const frame={step:0,owners:m.initial,private:{balances:{[home]:10},reserve:20,types:0}};
 const stop=Error('Stop before encryption');let pending;
 const context=vm.createContext({m,validate,g:{seat:0,accounts:['account'],match:'match'},session:{},pickFrame:()=>frame,mySeatIsGuest:()=>true,sel:target,parts:{[home]:2},render:()=>{pending=context.draftOrder;throw stop;}});
 vm.runInContext(body,context);
 await assert.rejects(context.act(1),err=>err===stop);
 assert.equal(pending.seat,0);assert.equal(pending.amount,2);
 assert.equal(operationPlan(graphicModel(m,m.initial),pending)?.view.actor,0);
});

test('Switching to simple mode resolves active playback and discards queued effects without changing replay state',async t=>{
 const old=globalThis.document;globalThis.document={hidden:false,getElementById:()=>null};t.after(()=>{globalThis.document=old;});
 const view=new RankedView(()=>{}),played=[];let finish;
 view.game={id:'mode-switch'};view.options={filters:{paths:true}};
 view.board.play=move=>{played.push(move.id);return new Promise(resolve=>{finish=resolve;});};
 view.board.fx.clear=()=>{finish?.();finish=null;};
 const transition=id=>({index:id,move:{id},before:{},fragments:[]});
 view.enqueue([transition(1),transition(2),transition(3)],10);
 assert.deepEqual(played,[1]);assert.equal(view.queue.length,2);
 view.setMode('strategy');await Promise.resolve();
 assert.equal(view.running,false);assert.equal(view.queue.length,0);
 view.enqueue([transition(4)],10);assert.deepEqual(played,[1]);
 view.setMode('board');view.enqueue([transition(5)],10);assert.deepEqual(played,[1,5]);
 view.cancel();await Promise.resolve();
});

test('Detaching world effects in 2D completes the awaiting animation promise',()=>{
 let completed=0,removed=0;const svg={querySelectorAll:()=>[]};
 const fx=new WorldEffects({mode:'strategy',host:{querySelector:()=>svg}});
 fx.active={done:()=>completed++,layer:{remove:()=>removed++}};
 fx.attach();assert.equal(fx.active,null);assert.equal(completed,1);assert.equal(removed,1);
});

test('Legacy matches retain their historical reserve defence and withdrawal explanations',async()=>{
 const source=await readFile(new URL('./public/game.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('function withdrawControl(){'),source.indexOf('function neutralHint('));
 for(const version of [7,9]){
  const m=boardFor({version,humans:1,npcs:1,rounds:20,seed:42});
  const html=overviewMarkup(graphicModel(m,m.initial),{selected:m.homes[0],detail:true});
  assert.equal(html.includes('class="outer-guard"'),!!m.hangarDefense);
  const context=vm.createContext({m,location:{hash:''},btn:()=>'<button>Withdraw</button>'});
  const text=vm.runInContext(body+'\nwithdrawControl()',context);
  assert.equal(text.includes('Disconnected units are not protected.'),!!m.linkedSupply);
  assert.equal(text.includes('units linked to the capital'),!!m.linkedSupply);
  if(!m.linkedSupply)assert.match(text,/units across your systems/);
 }
});
