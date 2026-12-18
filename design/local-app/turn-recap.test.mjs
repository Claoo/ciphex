import test from 'node:test';
import assert from 'node:assert/strict';
import {recentActivity,TurnRecapGate,activityMarkup,recapMarkup} from './turn-recap.mjs';
import {boardFor} from '../../ranked/public/openings.mjs';
import {graphicModel} from './board.mjs';

const map=boardFor({version:9,humans:1,npcs:3,rounds:20,seed:42});
const frames=[{move:null},
 {move:{seat:2,kind:1,target:3,sources:[4],result:3}},
 {move:{seat:0,kind:1,target:1,sources:[0],result:3}},
 {move:{seat:1,kind:1,target:2,sources:[3,4],result:1,amount:999}},
 {move:{seat:2,kind:3,target:5,sources:[255],result:1}},
 {move:{seat:3,kind:0,target:0,sources:[],result:1}}];

test('Turn recap selects all public orders since the latest own move, without private quantities',()=>{
 const events=recentActivity(frames,0,map);
 assert.deepEqual(events.map(e=>e.index),[3,4,5]);
 assert.deepEqual(events[0].sources,[3,4]);
 assert.deepEqual(events[1].sources,[]);assert.equal(events[2].target,null);
 assert.doesNotMatch(JSON.stringify(events),/amount|999/);
 const markup=activityMarkup(graphicModel(map,map.initial),events);
 for(const id of [2,3,4,5])assert.match(markup,new RegExp(`data-recent-system="${id}"`));
 assert.doesNotMatch(markup,/data-recent-system="(?:0|255)"/);
 assert.match(recapMarkup(events,map),/Repelled/);
 assert.deepEqual(recentActivity(frames,0,map,2),[]);
 assert.deepEqual(recentActivity(frames,0,map,1).map(e=>e.index),[1]);
 const altered=structuredClone(frames);for(const frame of altered){frame.private={units:[9999],types:8191};if(frame.move)frame.move.amount=1;}
 assert.deepEqual(recentActivity(altered,0,map),events);
});

test('Turn recap waits for a visible actionable live turn and can repeat on window return',()=>{
 const gate=new TurnRecapGate(),state={id:'match-a',index:5,canAct:true,live:true,visible:true,busy:false};
 for(const override of [{canAct:false},{live:false},{visible:false},{busy:true}])assert.equal(gate.ready({...state,...override},false,1000),false);
 assert.equal(gate.ready(state,false,1000),true);
 assert.equal(gate.ready(state,false,2000),false,'A rerender must not replay the recap');
 assert.equal(gate.ready(state,true,1200),false,'Focus and visibility events are coalesced');
 assert.equal(gate.ready(state,true,3000),true,'Returning to the window repeats the same turn');
 assert.equal(gate.ready({...state,index:9},false,3100),true,'A new turn triggers without leaving the window');
 assert.equal(gate.ready({...state,id:'match-b'},false,3200),true,'Matches do not share recap state');
});
