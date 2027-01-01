/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {env,auth,database}=require('./helpers.cjs');
const {saveSnapshot}=require('../lib/solar-store.ts');
const {localDate}=require('../lib/measurements.ts');
const route=require('../app/api/display/solar/route.ts');
const ask=(key,url='http://localhost/api/display/solar')=>route.GET(new Request(url,{headers:key?{'x-display-key':key}:{}}));
const reading=(metric,value,time)=>({entityId:'inv',metric,value,unit:'',sourceTimestamp:time,quality:value===null?'missing':'good'});
const snapshot=(values,time,series=[])=>({device:{serial:'inv',name:'Inverter',collector:'fixture',mode:null},updatedAt:time,readings:Object.entries(values).map(([m,v])=>reading(m,v,time)),series});
const values={solar_power:1500,home_power:900,grid_power:0,battery_soc:64,battery_voltage:52,battery_charge_current:10,battery_discharge_current:0,grid_voltage:230,solar_today:6.4};
async function withKey(run){const {sqlite}=database(),before={user:auth.user,owner:env.OWNER_USER_ID};auth.user=null;env.DISPLAY_KEY='display-key';env.OWNER_USER_ID='alice';try{await run(sqlite);}finally{delete env.DISPLAY_KEY;if(before.owner===undefined)delete env.OWNER_USER_ID;else env.OWNER_USER_ID=before.owner;auth.user=before.user;sqlite.close();}}

test('the display address is closed without the right key, and when no key is set',()=>withKey(async()=>{
 await saveSnapshot(snapshot(values,new Date().toISOString()));
 assert.equal((await ask()).status,401);
 assert.equal((await ask('display-kez')).status,401);
 assert.equal((await ask(undefined,'http://localhost/api/display/solar?key=display-key')).status,401);
 delete env.DISPLAY_KEY;
 assert.equal((await ask('display-key')).status,401);
 assert.equal((await ask('undefined')).status,401);
 env.DISPLAY_KEY='';
 assert.equal((await ask('')).status,401);
}));

test('the display key opens no owner address',()=>withKey(async()=>{
 const request=path=>new Request('http://localhost/api/'+path,{headers:{'x-display-key':'display-key'}});
 assert.equal((await require('../app/api/solar/latest/route.ts').GET(request('solar/latest'))).status,401);
 assert.equal((await require('../app/api/settings/route.ts').GET(request('settings'))).status,401);
 assert.deepEqual(Object.keys(route).filter(k=>/^[A-Z]+$/.test(k)),['GET']);
}));

test('a good key returns the numbers the display draws and nothing else',()=>withKey(async sqlite=>{
 const now=new Date().toISOString();
 sqlite.prepare("INSERT INTO user_settings(user_id,battery_capacity,battery_threshold) VALUES ('alice',10.4,25)").run();
 await saveSnapshot(snapshot(values,now));
 const response=await ask('display-key'),data=await response.json();
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(Object.keys(data).sort(),['batteryKwh','batterySoc','batteryW','gridDown','homeW','reservePercent','solarW','stale','today','updatedAt']);
 assert.deepEqual([data.solarW,data.homeW,data.batteryW,data.batterySoc,data.gridDown,data.stale],[1500,900,520,64,false,false]);
 assert.deepEqual([data.batteryKwh,data.reservePercent,data.today.solarKwh],[10.4,25,6.4]);
}));

test('day totals and the peak come from the stored readings',()=>withKey(async()=>{
 // Midday of the local day, so the readings stay inside one day whenever the test runs.
 const noon=Date.parse(`${localDate()}T12:00:00+05:00`),series=[1000,2390,1000].map((solar,i)=>({time:'',sourceTimestamp:new Date(noon+i*300000).toISOString(),solar,home:600,grid:120,battery:60,batteryVoltage:50,chargeCurrent:0,dischargeCurrent:0,solarToday:null}));
 await saveSnapshot(snapshot(values,series[2].sourceTimestamp,series));
 const {today}=await (await ask('display-key')).json();
 assert.equal(today.peakW,2390);assert.equal(today.peakAt,'12:05');
 assert.ok(Math.abs(today.homeKwh-0.1)<1e-6);assert.ok(Math.abs(today.gridKwh-0.02)<1e-6);
}));

test('old readings are marked, missing ones stay missing, and no readings is an error',()=>withKey(async()=>{
 assert.equal((await ask('display-key')).status,503);
 await saveSnapshot(snapshot({solar_power:null,home_power:400,battery_soc:null,grid_voltage:0},new Date(Date.now()-20*60000).toISOString()));
 const data=await (await ask('display-key')).json();
 assert.deepEqual([data.stale,data.solarW,data.homeW,data.batteryW,data.batterySoc,data.gridDown],[true,null,400,null,null,true]);
}));
