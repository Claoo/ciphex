import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalService} from './service.mjs';
import {ADAPTIVE} from '../../ranked/public/profiles.mjs';
test('local lobby → quote → idempotent creation/launch → authorized replay projection',async()=>{
 const api=createLocalService(),config={humans:1,npcs:7,rounds:60,visibility:'private',funding:'maker',rulesetId:ADAPTIVE};
 const q=await api({op:'creationQuote',config});assert.equal(q.economy.entry,37.5);
 const room=await api({op:'room',key:q.key});assert.equal((await api({op:'room',key:q.key})).id,room.id);
 await assert.rejects(api({op:'launch',id:room.id,actor:'wrong'}));
 const run=await api({op:'launch',id:room.id});assert(run.moves>0);await api({op:'launch',id:room.id});
 const first=await api({op:'replay',id:room.id,index:0,filters:{neutralUnits:true,fragments:true}});
 assert.equal(first.context.index,0);assert(first.units.every(Number.isInteger));assert.equal(first.event,null);
 const publicView=await api({op:'replay',id:room.id,index:1,perspective:-1,filters:{neutralUnits:true,fragments:true}});
 assert(publicView.units.every(x=>x===null));assert(publicView.fragments.every(x=>x===null));
});
