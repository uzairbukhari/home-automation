/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {database,env}=require('./helpers.cjs');
const sc=require('../lib/scenarios.ts');
const heavy={kind:'heavy_load',loadW:1500,solarBelowW:300},r=(o={})=>({solarW:100,homeW:3000,soc:60,gridV:230,...o});
const t=(h,m=0)=>new Date(Date.UTC(2026,11,5,h-5,m)); // Karachi is UTC+5
const sample=(then,extra={})=>({id:'a',name:'A',enabled:true,when:heavy,do:{kind:'grid'},then,notify:true,...extra});
const devices=[{id:'d1',name:'Geyser',capabilities:[{code:'switch_1',type:'Boolean',writable:true}]}];

test('heavy load starts only with weak solar, and holds until the load drops',()=>{
 assert.equal(sc.whenMatches(heavy,r(),false,false,t(16)),true);
 assert.equal(sc.whenMatches(heavy,r({solarW:2000}),false,false,t(16)),false);
 assert.equal(sc.whenMatches(heavy,r({homeW:1000}),false,false,t(16)),false);
 assert.equal(sc.whenMatches(heavy,r({homeW:1200}),true,false,t(16)),true);   // 1200 >= 70% of 1500, still on
 assert.equal(sc.whenMatches(heavy,r({homeW:900}),true,false,t(16)),false);
 assert.equal(sc.whenMatches(heavy,r({homeW:null}),false,false,t(16)),null);
});
test('spare solar needs surplus, a charged battery and the window, and holds through a passing cloud',()=>{
 const spare={kind:'surplus',surplusW:1500,socAbove:90,from:'10:00',to:'16:00'};
 assert.equal(sc.whenMatches(spare,r({solarW:3200,homeW:1500,soc:95}),false,false,t(12)),true);
 assert.equal(sc.whenMatches(spare,r({solarW:3200,homeW:1500,soc:80}),false,false,t(12)),false);
 assert.equal(sc.whenMatches(spare,r({solarW:2000,homeW:1500,soc:95}),false,false,t(12)),false);
 assert.equal(sc.whenMatches(spare,r({solarW:3200,homeW:1500,soc:95}),false,false,t(18)),false);
 assert.equal(sc.whenMatches(spare,r({solarW:2400,homeW:1500,soc:95}),true,false,t(12)),true);  // spare 900 >= half of 1500
 assert.equal(sc.whenMatches(spare,r({solarW:2000,homeW:1500,soc:95}),true,false,t(12)),false);
 assert.equal(sc.whenMatches(spare,r({solarW:null,homeW:1500,soc:95}),false,false,t(12)),null);
 assert.match(sc.surplusNote(spare,r({solarW:3200,homeW:1500,soc:95})),/1\.7 kW of spare solar.*95%/);
 assert.equal(sc.surplusNote({kind:'away'},r({solarW:3200,homeW:1500,soc:95})),undefined);
 assert.equal(sc.validateScenario({id:'a',name:'Run it now',enabled:true,when:spare,do:{kind:'notify'},then:{kind:'leave'},notify:true},[]).when.kind,'surplus');
 assert.throws(()=>sc.validateScenario({id:'a',name:'x',enabled:true,when:{...spare,surplusW:10},do:{kind:'notify'},then:{kind:'leave'},notify:true},[]));
});
test('battery low uses a resume level, grid fail uses voltage, time and cloudy use the window',()=>{
 const low={kind:'battery_low',soc:40,resumeSoc:60};
 assert.equal(sc.whenMatches(low,r({soc:40}),false,false,t(12)),true);
 assert.equal(sc.whenMatches(low,r({soc:50}),true,false,t(12)),true);
 assert.equal(sc.whenMatches(low,r({soc:60}),true,false,t(12)),false);
 assert.equal(sc.whenMatches({kind:'grid_fail'},r({gridV:0}),false,false,t(12)),true);
 assert.equal(sc.whenMatches({kind:'grid_fail'},r({gridV:231}),false,false,t(12)),false);
 const night={kind:'time',start:'23:00',end:'05:00',days:[0,1,2,3,4,5,6]};
 assert.equal(sc.whenMatches(night,r(),false,false,t(2)),true);
 assert.equal(sc.whenMatches(night,r(),false,false,t(12)),false);
 const cloudy={kind:'cloudy',solarBelowW:500,socBelow:50,from:'11:00',to:'15:00'};
 assert.equal(sc.whenMatches(cloudy,r({solarW:200,soc:30}),false,false,t(12)),true);
 assert.equal(sc.whenMatches(cloudy,r({solarW:200,soc:30}),false,false,t(17)),false);
 assert.equal(sc.whenMatches({kind:'away'},r(),false,true,t(12)),true);
});
test('release waits for the hold time, or the set duration',()=>{
 const s=sample({kind:'clear',holdMinutes:10}),st={...sc.NEW_STATE,active:true,since:t(15).toISOString()};
 let d=sc.releaseDecision(s,st,false,t(16));assert.equal(d.release,false);assert.ok(d.clearSince);
 st.clearSince=t(16).toISOString();
 assert.equal(sc.releaseDecision(s,st,false,t(16,11)).release,true);
 assert.equal(sc.releaseDecision(s,st,true,t(16,30)).release,false);
 assert.equal(sc.releaseDecision(s,st,null,t(16,30)).release,false);
 const after=sample({kind:'after',minutes:60});
 assert.equal(sc.releaseDecision(after,st,true,t(16)).release,true);
 assert.equal(sc.releaseDecision(after,{...st,since:t(15,30).toISOString()},true,t(16)).release,false);
 assert.equal(sc.releaseDecision(sample({kind:'leave'}),st,false,t(16)).release,true);
});
test('validation accepts good scenarios and rejects bad ones',()=>{
 const ok=sc.validateScenario(sample({kind:'clear',holdMinutes:10}),devices);assert.equal(ok.do.kind,'grid');
 assert.throws(()=>sc.validateScenario(sample({kind:'clear',holdMinutes:10},{when:{kind:'heavy_load',loadW:10,solarBelowW:0}}),devices));
 assert.throws(()=>sc.validateScenario(sample({kind:'clear',holdMinutes:10},{do:{kind:'plugs_off',plugs:[{deviceId:'nope',code:'switch_1'}]}}),devices));
 const plug=sc.validateScenario(sample({kind:'clear',holdMinutes:0},{do:{kind:'plugs_off',plugs:[{deviceId:'d1',code:'switch_1'}]}}),devices);assert.equal(plug.do.plugs.length,1);
 assert.equal(sc.validateScenario(sample({kind:'after',minutes:30},{do:{kind:'notify'}}),devices).then.kind,'leave');
});

const inverterLib=require('../lib/inverter-settings.ts');
const fields=()=>[{id:'work_modle',name:'WorkModel',item:[{key:'48',val:'SUB'},{key:'49',val:'SBU'}]}];
function fake(values){const state={...values,writes:[]};return{state,async getControlFields(){return fields();},async getControlValue(id){return state[id]??null;},async setControlValue(id,val){state.writes.push([id,val]);state[id]=val;return{status:0,reply:null};}};}
inverterLib.timing.sleep=async()=>{};inverterLib.timing.waits=[1,1,1];
const seed=(sqlite,now,v)=>{const mk=(metric,value)=>({metric,value,quality:'good',sourceTimestamp:now.toISOString()});sqlite.prepare("DELETE FROM device_catalog").run();sqlite.prepare("INSERT INTO device_catalog(id,source,name,category,capabilities,updated_at) VALUES ('s','dessmonitor','Inverter','solar',?,?)").run(JSON.stringify({device:{serial:'s'},readings:[mk('solar_power',v.solar),mk('home_power',v.home),mk('battery_soc',v.soc??60),mk('grid_voltage',v.gridV??230)],series:[]}),now.toISOString());};

test('engine: no scenarios means no work',async()=>{
 database();env.INVERTER_WRITES_ENABLED='true';
 assert.equal((await sc.processScenarios(t(16))).status,'none');
 const snap=await sc.scenarioSnapshot();assert.equal(snap.scenarios.length,0);assert.equal(snap.manual,'auto');
});

test('engine: heavy load goes to grid, stays while heavy, returns after the quiet hold, and ends cleanly',async()=>{
 const {sqlite}=database();env.INVERTER_WRITES_ENABLED='true';inverterLib.resetInverterCache();
 const inv=fake({work_modle:'SBU'});
 await sc.saveScenario('alice',sc.validateScenario(sample({kind:'clear',holdMinutes:10}),devices));
 seed(sqlite,t(16),{solar:100,home:3000});
 let r=await sc.processScenarios(t(16),inv);assert.equal(r.acted,1);
 assert.equal(inv.state.work_modle,'48');                         // Grid first (SUB)
 let snap=await sc.scenarioSnapshot();assert.equal(snap.mode,'grid');assert.equal(snap.scenarios[0].status,'acting');assert.equal(snap.gridBy,'A');
 seed(sqlite,t(16,5),{solar:100,home:2500});                         // still heavy
 await sc.processScenarios(t(16,5),inv);assert.equal(inv.state.work_modle,'48');
 seed(sqlite,t(16,10),{solar:100,home:500});                         // quiet starts
 await sc.processScenarios(t(16,10),inv);assert.equal(inv.state.work_modle,'48');
 seed(sqlite,t(16,15),{solar:100,home:500});                         // 5 min quiet: not yet
 await sc.processScenarios(t(16,15),inv);assert.equal(inv.state.work_modle,'48');
 seed(sqlite,t(16,21),{solar:100,home:500});                         // 11 min quiet: back to battery
 r=await sc.processScenarios(t(16,21),inv);assert.equal(r.acted,1);assert.equal(inv.state.work_modle,'49');
 snap=await sc.scenarioSnapshot();assert.equal(snap.scenarios[0].status,'watching');assert.equal(snap.mode,'battery');
 const events=sqlite.prepare('SELECT kind FROM scenario_events ORDER BY id').all().map(e=>e.kind);assert.deepEqual(events,['started','finished']);
});

test('engine: stale readings do nothing, a manual grid mode is left alone, manual Battery pauses scenarios',async()=>{
 const {sqlite}=database();env.INVERTER_WRITES_ENABLED='true';inverterLib.resetInverterCache();
 const inv=fake({work_modle:'SBU'});
 await sc.saveScenario('alice',sc.validateScenario(sample({kind:'clear',holdMinutes:10}),devices));
 seed(sqlite,t(10),{solar:100,home:3000});
 let r=await sc.processScenarios(t(16),inv);assert.equal(inv.state.writes.length,0);       // 6 hours old
 seed(sqlite,t(16),{solar:100,home:3000});
 await inverterLib.startGridMode('alice',null,inv);const writes=inv.state.writes.length;
 await sc.processScenarios(t(16),inv);assert.equal(inv.state.writes.length,writes);          // owner's grid mode untouched
 assert.equal((await sc.scenarioSnapshot()).scenarios[0].state.active,false);
 await inverterLib.stopGridMode(inv,'user');
 await sc.setManualMode('alice','battery',inv);
 await sc.processScenarios(t(16,1),inv);assert.equal((await sc.scenarioSnapshot()).scenarios[0].status,'paused');
 assert.equal(inv.state.work_modle,'49');
 await sc.setManualMode('alice','auto',inv);
 await sc.processScenarios(t(16,2),inv);assert.equal(inv.state.work_modle,'48');
});

test('engine: writes switched off means no source change',async()=>{
 const {sqlite}=database();env.INVERTER_WRITES_ENABLED='false';
 const inv=fake({work_modle:'SBU'});
 await sc.saveScenario('alice',sc.validateScenario(sample({kind:'clear',holdMinutes:10}),devices));
 seed(sqlite,t(16),{solar:100,home:3000});
 await sc.processScenarios(t(16),inv);assert.equal(inv.state.writes.length,0);
});

test('activity feed hides routine checks and flags problems',async()=>{
 const {sqlite}=database();const feed=require('../lib/activity-feed.ts');await sc.scenarioSnapshot();
 sqlite.exec("CREATE TABLE IF NOT EXISTS automation_activity_x(id INTEGER)");
 const now=new Date().toISOString();
 sqlite.prepare("INSERT INTO scenario_events(at,scenario_id,name,kind,message) VALUES (?,?,?,?,?)").run(now,'a','Heavy-load guard','started','Switched to Grid first');
 sqlite.prepare("INSERT INTO scenario_events(at,scenario_id,name,kind,message) VALUES (?,?,?,?,?)").run(new Date(Date.now()-1000).toISOString(),'a','Outage plan','failed','Could not switch: Geyser');
 const f=await feed.activityFeed('alice');
 assert.equal(f.items.length,2);assert.equal(f.attention,1);
 assert.equal(f.items.find(i=>i.severity==='attention').title,'Outage plan could not act');
 assert.equal(f.items.find(i=>i.severity==='action').title,'Heavy-load guard started');
});

test('clear activity removes the log and hides what came before',async()=>{
 const {sqlite}=database();const feed=require('../lib/activity-feed.ts');await sc.scenarioSnapshot();
 sqlite.prepare("INSERT INTO scenario_events(at,scenario_id,name,kind,message) VALUES (?,?,?,?,?)").run(new Date().toISOString(),'a','Guard','started','x');
 assert.equal((await feed.activityFeed('alice')).items.length,1);
 await feed.clearActivity('alice');
 assert.equal((await feed.activityFeed('alice')).items.length,0);
 await new Promise(r=>setTimeout(r,5));
 sqlite.prepare("INSERT INTO scenario_events(at,scenario_id,name,kind,message) VALUES (?,?,?,?,?)").run(new Date().toISOString(),'a','Guard','started','y');
 assert.equal((await feed.activityFeed('alice')).items.length,1);
});
