import test from 'node:test';
import assert from 'node:assert/strict';
import {matchState,readPreferences,togglePreference,filterMatches,personalSummary,localMatchSummary} from './public/match-library.mjs';
const actor='0xAbC',config={humans:1,npcs:1,rounds:30,seed:42,funding:'maker'},base={id:'a',users:[actor,null],names:['You','Ares'],config,mapName:'Gemini',stage:'playing',turn:0,canAct:true};
test('Match statuses distinguish own turn, pending, result and joinable seats without inventing unknown outcomes',()=>{
 assert.equal(matchState(base,actor.toLowerCase()),'turn');assert.equal(matchState({...base,busy:true},actor),'waiting');assert.equal(matchState({...base,turn:1},actor),'waiting');
 assert.equal(matchState({...base,stage:'complete',winner:0},actor),'won');assert.equal(matchState({...base,stage:'complete',winner:1},actor),'lost');assert.equal(matchState({...base,stage:'complete',winner:null},actor),'draw');assert.equal(matchState({...base,stage:'complete'},actor),'complete');assert.equal(matchState({...base,stage:'lobby',joinable:true},actor),'open');assert.equal(matchState({...base,pause:'No funds'},actor),'paused');
});
test('Preferences isolate identities; archive hides without changing state; filters support wallet, settings and winner',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 togglePreference(storage,actor,'test','favorites','a');togglePreference(storage,actor,'test','archives','a');
 const prefs=readPreferences(storage,actor.toLowerCase(),'test');assert.deepEqual(prefs,{favorites:['a'],archives:['a']});assert.deepEqual(readPreferences(storage,'0xDef','test'),{favorites:[],archives:[]});
 assert.equal(filterMatches([base],actor,prefs).length,0);assert.equal(base.stage,'playing');assert.equal(filterMatches([base],actor,prefs,{archived:true,query:'gemini 42',participant:'0xabc',favorites:true}).length,1);
 const complete={...base,stage:'complete',winner:1};assert.equal(filterMatches([complete],actor,prefs,{archived:true,winner:'Ares'}).length,1);assert.equal(filterMatches([complete],actor,prefs,{archived:true,winner:'0xabc'}).length,0);
});
test('P/L sums actual settled cash flows only, ignores unknowns and does not exclude archived records',()=>{
 const rows=[{...base,stage:'complete',winner:0,personal:{invested:83,received:100}},{...base,id:'b',stage:'complete',winner:1,personal:{invested:83,received:0}},{...base,id:'c',personal:{invested:83,received:0}},{...base,id:'d',stage:'complete',winner:null}];
 const s=personalSummary(rows,actor);assert.equal(s.profit,-66);assert.equal(s.active,1);assert.equal(s.settled,2);assert.equal(s.wins,1);assert.equal(s.losses,1);assert.equal(s.draws,1);
 const dto={...base,map:{n:2,name:'Gemini'},game:{frames:[{at:100},{at:200,ended:true,alive:3}]},results:{winner:0,playerInvested:83,playerReceived:100}};
 const summary=localMatchSummary(dto,actor);assert.equal(summary.startedAt,100);assert.equal(summary.endedAt,200);assert.equal(summary.game,undefined);assert.equal(summary.users[1],null);
});
