/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {database,env}=require('./helpers.cjs');
const lib=require('../lib/inverter-settings.ts');
const currents=['002','010','020','030','040','050','060','070'].map(key=>({key,val:`${Number(key)}.0`}));
const fields=()=>[
 {id:'work_modle',name:'WorkModel',item:[{key:'48',val:'SUB'},{key:'49',val:'SBU'}]},
 {id:'main_maximum_charging',name:'Max. AC Charging Current',unit:'A',item:currents},
 {id:'maximum_total_charging',name:'Max. Charging Current',unit:'A',item:currents},
 {id:'battery_type',name:'Battery type',item:[{key:'48',val:'AGM'},{key:'50',val:'USER'}]},
 {id:'strong_charge_voltage',name:'Strong charge voltage',unit:'V'},
 {id:'mystery',name:'Unknown field'},
];
// A fake inverter: values apply after `lag` reads, or never when `ignore` is set.
function fake(values,{lag=0,ignore=false,status=0,fail=false}={}){
 const state={...values,writes:[]},pending=new Map();
 return{state,
  async getControlFields(){return fields();},
  async getControlValue(id){const p=pending.get(id);if(p){if(p.left--<=0){state[id]=p.val;pending.delete(id);}}return state[id]??null;},
  async setControlValue(id,val){state.writes.push([id,val]);if(fail)throw new Error('offline');if(!ignore){if(lag)pending.set(id,{val,left:lag});else state[id]=val;}return{status,reply:null};}};
}
const noWait={sleep:async()=>{},waits:[1,1,1]};
lib.timing.sleep=async()=>{};lib.timing.waits=[1,1,1];
const setup=()=>{database();lib.resetInverterCache();env.INVERTER_WRITES_ENABLED='true';env.INVERTER_MAX_CHARGE_A='60';};

test('reads only listed settings and hides unknown ones, with plain-English names',async()=>{
 setup();
 const read=await lib.readInverterSettings(fake({work_modle:'SBU',main_maximum_charging:'20.0',maximum_total_charging:'060',battery_type:'USER',strong_charge_voltage:'56.4'}));
 assert.deepEqual(read.unlisted,['mystery']);
 const by=Object.fromEntries(read.settings.map(s=>[s.id,s]));
 assert.equal(by.work_modle.display,'Battery first');assert.equal(by.work_modle.key,'49');assert.equal(by.work_modle.editable,true);
 assert.equal(by.main_maximum_charging.display,'20 A');assert.equal(by.main_maximum_charging.key,'020');
 assert.equal(by.maximum_total_charging.display,'60 A');
 assert.equal(by.battery_type.display,'Custom');assert.equal(by.battery_type.editable,false);
 assert.equal(by.strong_charge_voltage.display,'56.4 V');assert.equal(by.strong_charge_voltage.editable,false);
 assert.deepEqual(by.main_maximum_charging.options.filter(o=>o.allowed).map(o=>o.key),['002','010','020','030','040','050','060']); // 70 A is above the 60 A battery limit
});

test('charging speed stays view-only until a battery limit is set',async()=>{
 setup();delete env.INVERTER_MAX_CHARGE_A;
 const read=await lib.readInverterSettings(fake({main_maximum_charging:'020'}));
 const s=read.settings.find(x=>x.id==='main_maximum_charging');
 assert.equal(s.editable,false);assert.match(s.reason,/battery limit/i);
 await assert.rejects(()=>lib.changeInverterSetting({id:'main_maximum_charging',key:'010',...noWait},fake({main_maximum_charging:'020'})),{code:'not_editable'});
});

test('changes are refused unless writes are switched on, and for installer settings',async()=>{
 setup();env.INVERTER_WRITES_ENABLED='false';
 const inverter=fake({work_modle:'SBU'});
 await assert.rejects(()=>lib.changeInverterSetting({id:'work_modle',key:'48',...noWait},inverter),{code:'writes_disabled'});
 assert.equal(inverter.state.writes.length,0);
 env.INVERTER_WRITES_ENABLED='true';
 await assert.rejects(()=>lib.changeInverterSetting({id:'battery_type',key:'48',...noWait},inverter),{code:'not_editable'});
 await assert.rejects(()=>lib.changeInverterSetting({id:'work_modle',key:'99',...noWait},inverter),{code:'invalid'});
 await assert.rejects(()=>lib.changeInverterSetting({id:'maximum_total_charging',key:'070',...noWait},inverter),{code:'not_editable'}); // above battery limit
 assert.equal(inverter.state.writes.length,0);
});

test('a change is sent as the option key, read back, and logged',async()=>{
 const {sqlite}=database();lib.resetInverterCache();env.INVERTER_WRITES_ENABLED='true';env.INVERTER_MAX_CHARGE_A='60';
 const inverter=fake({work_modle:'SBU'},{lag:1});
 const result=await lib.changeInverterSetting({id:'work_modle',key:'48',expected:'49',...noWait},inverter);
 assert.equal(result.status,'confirmed');assert.equal(result.display,'Grid first');
 assert.deepEqual(inverter.state.writes,[['work_modle','48']]);
 const log=await lib.recentInverterChanges();
 assert.equal(log[0].status,'confirmed');assert.equal(log[0].from_text,'Battery first');assert.equal(log[0].to_text,'Grid first');
 sqlite.close();
});

test('an unconfirmed or failed delivery is reported, not hidden',async()=>{
 setup();
 const ignored=await lib.changeInverterSetting({id:'work_modle',key:'48',...noWait},fake({work_modle:'SBU'},{ignore:true}));
 assert.equal(ignored.status,'unconfirmed');
 const failed=await lib.changeInverterSetting({id:'work_modle',key:'48',...noWait},fake({work_modle:'SBU'},{fail:true}));
 assert.equal(failed.status,'failed');
 const rejected=await lib.changeInverterSetting({id:'work_modle',key:'48',...noWait},fake({work_modle:'SBU'},{status:1}));
 assert.equal(rejected.status,'failed');
});

test('a stale page cannot overwrite a setting changed on the inverter',async()=>{
 setup();
 const inverter=fake({work_modle:'SUB'});
 await assert.rejects(()=>lib.changeInverterSetting({id:'work_modle',key:'48',expected:'49',...noWait},inverter),{code:'conflict'});
 assert.equal(inverter.state.writes.length,0);
});

test('user changes are limited to 10 an hour',async()=>{
 setup();
 const inverter=fake({work_modle:'SBU'});
 for(let i=0;i<10;i++)await lib.changeInverterSetting({id:'work_modle',key:i%2?'49':'48',...noWait},inverter);
 await assert.rejects(()=>lib.changeInverterSetting({id:'work_modle',key:'48',...noWait},inverter),{code:'rate_limited'});
});

test('Run home on grid switches to Grid first and the timer switches back with an alert',async()=>{
 const {sqlite}=database();lib.resetInverterCache();env.INVERTER_WRITES_ENABLED='true';env.INVERTER_MAX_CHARGE_A='60';
 const inverter=fake({work_modle:'SBU'}),start=await lib.startGridMode('alice',60,inverter);
 assert.equal(start.status,'confirmed');assert.equal(inverter.state.work_modle,'48');
 assert.equal(start.mode.active,true);
 assert.deepEqual(await lib.processGridTimer(new Date(),inverter),{status:'idle'}); // not due yet
 assert.equal(inverter.state.work_modle,'48');
 const later=new Date(Date.now()+61*60000),done=await lib.processGridTimer(later,inverter);
 assert.equal(done.status,'confirmed');assert.equal(inverter.state.work_modle,'49');
 assert.equal((await lib.gridModeStatus()).active,false);
 const alert=sqlite.prepare('SELECT title,user_id FROM app_alerts').get();
 assert.equal(alert.title,'Back on battery');assert.equal(alert.user_id,'alice');
 sqlite.close();
});

test('Run home on grid with no timer waits for the owner, and a failed switch-back keeps the override and retries',async()=>{
 setup();
 const inverter=fake({work_modle:'SBU'});
 await lib.startGridMode('alice',null,inverter);
 assert.equal((await lib.processGridTimer(new Date(Date.now()+99*3600000),inverter)).status,'idle'); // no end time
 await lib.startGridMode('alice',30,inverter); // extends
 const failing=fake({work_modle:'SUB'},{fail:true});
 const result=await lib.processGridTimer(new Date(Date.now()+31*60000),failing);
 assert.equal(result.status,'failed');assert.equal((await lib.gridModeStatus()).active,true);
 assert.equal((await lib.stopGridMode(inverter)).status,'confirmed');assert.equal(inverter.state.work_modle,'49');
 await assert.rejects(()=>lib.startGridMode('alice',3,inverter),{code:'invalid'});
});
