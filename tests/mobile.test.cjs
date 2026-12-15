/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {database,env,auth}=require('./helpers.cjs');
const {getOwnerUser}=require('../lib/owner-auth.ts');
const {transition,validateRules}=require('../lib/notification-types.ts');
const {observe,evaluateAlerts,saveRules,subscribe,validateSubscription}=require('../lib/notifications.ts');
const {generateKeyPairSync}=require('node:crypto');
const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=keys.privateKey.export({format:'jwk'});
const publicKey=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url');
const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/test',expirationTime:null,keys:{p256dh:publicKey,auth:Buffer.alloc(16,4).toString('base64url')}};
Object.assign(env,{VAPID_SUBJECT:'mailto:owner@example.com',VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:jwk.d});
const rule={id:'low',kind:'low_battery',enabled:true,recovery:true,threshold:null};
const now=new Date('2026-10-03T10:00:00Z');
const snapshot=soc=>({device:{serial:'solar'},updatedAt:now.toISOString(),readings:[{metric:'battery_soc',value:soc,sourceTimestamp:now.toISOString(),quality:'good'}]});
test('Owner access fails closed and rejects other signed-in accounts',async()=>{
  const old=auth.user;try{auth.user=null;assert.equal(await getOwnerUser(),null);auth.user={userId:'outsider',email:'other@example.com'};assert.equal(await getOwnerUser(),null);auth.user={userId:'alice',email:'OWNER@example.com'};assert.equal((await getOwnerUser()).userId,'alice');delete env.DASHBOARD_OWNER_EMAIL;assert.equal(await getOwnerUser(),null);}finally{env.DASHBOARD_OWNER_EMAIL='owner@example.com';auth.user=old;}
});
test('All data APIs require owner access; scheduler endpoints reject anonymous calls',async()=>{
  const routes=['connection-status','favorites','provider-credentials','settings','solar/latest','solar/history','solar/reports','tuya/devices','tuya/rooms','tuya/[id]','tuya/[id]/history','mobile/session','notifications/preferences'];
  const old=auth.user;auth.user={userId:'outsider',email:'other@example.com'};
  try{for(const route of routes){const api=require(`../app/api/${route}/route.ts`);assert.equal((await api.GET(new Request('http://localhost/api/'+route),{params:Promise.resolve({id:'plug'})})).status,401,route);}for(const route of ['solar/collect','tuya/collect','notifications/evaluate','mobile/collect','mobile/test-alert']){assert.equal((await require(`../app/api/${route}/route.ts`).POST(new Request('http://localhost/api/'+route,{method:'POST'}))).status,401);}}
  finally{auth.user=old;}
});
test('Battery transitions deduplicate, recover and rearm; switches establish a baseline',()=>{
  const first=transition(null,{value:20,active:true,timestamp:now.toISOString()},rule);assert.equal(first.event,true);
  assert.equal(transition(first.state,{value:20,active:true,timestamp:now.toISOString()},rule),null);
  const repeat=transition(first.state,{value:19,active:true,timestamp:'2026-10-03T10:05:00Z'},rule);assert.equal(repeat.event,false);
  const recovery=transition(repeat.state,{value:50,active:false,timestamp:'2026-10-03T10:10:00Z'},rule);assert.equal(recovery.recovered,true);
  assert.equal(transition(recovery.state,{value:10,active:true,timestamp:'2026-10-03T10:15:00Z'},rule).event,true);
  const change={...rule,kind:'switch_change'},baseline=transition(null,{value:false,active:false,timestamp:now.toISOString()},change);assert.equal(baseline.event,false);assert.equal(transition(baseline.state,{value:true,active:false,timestamp:'2026-10-03T10:05:00Z'},change).event,true);
});
test('Provider watchdog stays quiet on a blip, fires when a provider has failed for long, and reports which one',()=>{
  const { failingProviders } = require('../lib/notifications.ts');
  const down={...rule,kind:'provider_down',threshold:30};
  const ok={provider:'dessmonitor',status:'connected',last_success_at:'2026-10-03T09:59:00Z',last_error_code:null};
  const blip={provider:'tuya',status:'degraded',last_success_at:'2026-10-03T09:50:00Z',last_error_code:'28841002'};
  const long={...blip,last_success_at:'2026-10-03T09:00:00Z'};
  assert.equal(observe(down,null,[],39,now,[ok,blip]).active,false);
  assert.equal(failingProviders([ok,long],30,now).length,1);
  const hit=observe(down,null,[],39,now,[ok,long]);
  assert.equal(hit.active,true);assert.match(hit.value,/Tuya \(28841002\)/);
  assert.equal(observe(down,null,[],39,now,[{...long,last_success_at:null}]).active,true);
  assert.equal(validateRules([down],[])[0].kind,'provider_down');
});
test('Bill guard projects units on the protected tariff and warns before the 100 and 200 unit steps',()=>{
  const { protectedForecast, protectedVerdict } = require('../lib/costs.ts');
  // Day 10 of a 31-day cycle starting on the 1st.
  const calm=protectedForecast(20,'2026-03-01','2026-03-10');
  assert.equal(calm.limit,100);assert.equal(calm.nearLimit,false);assert.equal(Math.round(calm.projectedKwh),62);
  const close=protectedForecast(32,'2026-03-01','2026-03-10');
  assert.equal(close.willCross,false);assert.equal(close.nearLimit,true);
  const near=protectedForecast(40,'2026-03-01','2026-03-10');
  assert.equal(near.willCross,true);assert.equal(near.nearLimit,true);
  assert.ok(Math.abs(near.perDayLeft-(100-40)/21)<1e-9);
  assert.match(protectedVerdict(near),/100-unit step/);
  const passed=protectedForecast(120,'2026-03-01','2026-03-10');
  assert.equal(passed.limit,200);
  assert.equal(protectedForecast(250,'2026-03-01','2026-03-10').limit,null);
  assert.equal(protectedForecast(null,'2026-03-01','2026-03-10'),null);
  const down={...rule,kind:'bill_guard'};
  assert.equal(observe(down,null,[],39,now,[],protectedForecast(150,'2026-03-01','2026-03-10')).active,true);
  assert.equal(observe(down,null,[],39,now,[],near).active,false);
  assert.equal(observe(down,null,[],39,now,[],null),null);
  assert.equal(validateRules([down],[])[0].kind,'bill_guard');
});
test('Tomorrow plan scales sunshine by your array, grades the day, and the alert speaks only on poor evenings',()=>{
  const { buildPlan, calibrate } = require('../lib/solar-forecast.ts');
  const days=Array.from({length:14},(_,i)=>`2026-03-${String(i+1).padStart(2,'0')}`);
  const radiation=[...days.map(date=>({date,mj:20})),{date:'2026-03-15',mj:20},{date:'2026-03-16',mj:6}];
  const solar=days.map(date=>({date,kwh:16}));
  const fit=calibrate(radiation.slice(0,14),solar);
  assert.equal(fit.calibrated,true);assert.ok(Math.abs(fit.kwhPerMj-0.8)<1e-9);
  const poor=buildPlan(radiation,solar,'2026-03-16');
  assert.equal(poor.level,'poor');assert.ok(Math.abs(poor.forecastKwh-4.8)<1e-9);assert.match(poor.verdict,/poor/);
  assert.equal(buildPlan(radiation,solar,'2026-03-15').level,'good');
  assert.equal(buildPlan(radiation,solar,'2026-04-01'),null);
  assert.equal(buildPlan(radiation,[],'2026-03-16').calibrated,false);
  const out={...rule,kind:'solar_outlook'};
  const evening=new Date('2026-03-15T14:00:00Z'),noon=new Date('2026-03-15T07:00:00Z');// 19:00 and 12:00 in Karachi
  assert.equal(observe(out,null,[],39,evening,[],null,poor).active,true);
  assert.equal(observe(out,null,[],39,noon,[],null,poor).active,false);
  assert.equal(observe(out,null,[],39,evening,[],null,null),null);
  assert.equal(validateRules([out],[])[0].kind,'solar_outlook');
});
test('Alert capabilities and values are validated; stale measurements cannot trigger battery events',()=>{
  assert.equal(observe(rule,snapshot(20),[],39,now).active,true);
  assert.equal(observe(rule,snapshot(20),[],39,new Date('2026-10-03T11:00:00Z')),null);
  assert.equal(observe({...rule,kind:'stale_solar'},null,[],39,now).active,true);
  assert.throws(()=>validateRules([{...rule,kind:'device_offline',deviceId:'foreign'}],[]));
  const device={id:'plug',capabilities:[{code:'cur_power',type:'Integer',metadataVerified:false}]};
  assert.throws(()=>validateRules([{...rule,kind:'sensor',deviceId:'plug',code:'cur_power',operator:'above',threshold:5}],[device]));
  assert.throws(()=>validateSubscription({...subscription,endpoint:'https://localhost/private'}));
});
test('Evaluation persists transitions, retries transient delivery and removes expired subscriptions',async()=>{
  const {sqlite}=database(),original=global.fetch;let status=503;
  global.fetch=async()=>new Response('',{status});
  try{
    await subscribe('alice',subscription);await saveRules('alice',[{...rule,kind:'stale_solar',threshold:15}],[]);
    await evaluateAlerts(now);
    let delivery=sqlite.prepare('SELECT * FROM notification_deliveries WHERE rule_id=\'low\'').get();assert.equal(delivery.attempts,1);assert.equal(delivery.status,'pending');
    await evaluateAlerts(new Date(now.getTime()+60000));assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM notification_deliveries WHERE rule_id=\'low\'').get().n,1);assert.equal(sqlite.prepare('SELECT attempts FROM notification_deliveries WHERE rule_id=\'low\'').get().attempts,1);
    status=410;await evaluateAlerts(new Date(now.getTime()+300000));assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM push_subscriptions').get().n,0);assert.equal(sqlite.prepare('SELECT status FROM notification_deliveries WHERE rule_id=\'low\'').get().status,'expired');
    assert.equal(sqlite.prepare('SELECT lease_token FROM notification_health').get().lease_token,null);
  }finally{global.fetch=original;sqlite.close();}
});
test('Unavailable push configuration records health and releases durable evaluator lease',async()=>{
  const {sqlite}=database(),key=env.VAPID_PRIVATE_KEY;delete env.VAPID_PRIVATE_KEY;
  try{await assert.rejects(evaluateAlerts(now));const health=sqlite.prepare('SELECT * FROM notification_health').get();assert.match(health.error,/not configured/);assert.equal(health.lease_token,null);}finally{env.VAPID_PRIVATE_KEY=key;sqlite.close();}
});
function worker(){
  const stores=new Map(),handlers={},origin='https://photon.test';
  const normalize=input=>new URL(typeof input==='string'?input:input.url,origin).href;
  const caches={async open(name){if(!stores.has(name))stores.set(name,new Map());const map=stores.get(name);return {async put(k,v){map.set(normalize(k),v.clone());},async match(k){return map.get(normalize(k))?.clone();},async delete(k){return map.delete(normalize(k));},async keys(){return [...map.keys()].map(k=>new Request(k));}};},async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);}};
  let network=async()=>new Response('{}',{headers:{'content-type':'application/json'}});
  const context=vm.createContext({URL,Request,Response,Headers,Date,console,caches,fetch:(...args)=>network(...args),self:{location:{origin},addEventListener:(type,fn)=>handlers[type]=fn,clients:{matchAll:async()=>[],claim:async()=>{}},registration:{showNotification:async()=>{},getNotifications:async()=>[]},skipWaiting:async()=>{}}});
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../public/sw.js'),'utf8'),context);
  return {stores,caches,context,setNetwork(fn){network=fn;},async fetch(path,method='GET'){let response;const tasks=[];handlers.fetch({request:new Request(origin+path,{method}),respondWith(value){response=value;},waitUntil(task){tasks.push(task);}});const result=await response;await Promise.all(tasks);return result;},async message(data){let task;handlers.message({data,ports:[],waitUntil(value){task=value;}});await task;}};
}
test('Offline copies are query/account scoped, expire, and clear on account changes and unauthorized responses',async()=>{
  const w=worker();await w.message({type:'ACCOUNT',accountId:'alice'});
  await w.fetch('/api/solar/reports?year=2026');w.setNetwork(async()=>{throw new Error('offline');});assert.equal((await w.fetch('/api/solar/reports?year=2026')).status,200);assert.equal((await w.fetch('/api/solar/reports?year=2025')).status,503);
  const cache=await w.caches.open('photon-v1-private-alice');await cache.put('https://photon.test/api/solar/history',new Response('{}',{headers:{'x-photon-saved-at':String(Date.now()-31*86400000)}}));assert.equal((await w.fetch('/api/solar/history')).status,503);
  await w.message({type:'ACCOUNT',accountId:'bob'});assert.equal((await w.fetch('/api/solar/reports?year=2026')).status,503);assert.equal(w.stores.has('photon-v1-private-alice'),false);
  w.setNetwork(async()=>new Response('{}',{status:401}));assert.equal((await w.fetch('/api/settings')).status,401);assert.equal(await vm.runInContext('account()',w.context),null);
});
test('Offline writes are rejected without a queue; authentication and credentials are excluded',async()=>{
  const w=worker();w.setNetwork(async()=>{throw new Error('offline');});assert.equal((await w.fetch('/api/tuya/plug/command','POST')).status,503);
  assert.equal(await w.fetch('/api/provider-credentials'),undefined);assert.equal(await w.fetch('/api/mobile/session'),undefined);assert.equal(await w.fetch('/signin-with-chatgpt'),undefined);
  await w.message({type:'CLEAR_PRIVATE'});assert.equal(await vm.runInContext('account()',w.context),null);
});
test('High home load compares kW against the limit and defaults to 2.5 kW',()=>{
  const load=w=>({readings:[{metric:'home_power',value:w,quality:'good',sourceTimestamp:now.toISOString()}],updatedAt:now.toISOString()});
  const high={id:'high-load',kind:'high_load',enabled:true,recovery:false,threshold:null};
  assert.equal(observe(high,load(2600),[],39,now).active,true);
  assert.equal(observe(high,load(2400),[],39,now).active,false);
  assert.equal(observe({...high,threshold:3},load(2600),[],39,now).active,false);
  assert.equal(observe(high,load(2600),[],39,new Date('2026-10-03T11:00:00Z')),null);
});
test('Bill alert fires at the chosen grid units on any date, with the 200-unit warning',()=>{
  const { protectedForecast } = require('../lib/costs.ts');
  const rule={id:'bill-guard',kind:'bill_guard',enabled:true,recovery:false,threshold:150},now=new Date('2026-03-03T10:00:00Z');
  const below=observe(rule,null,[],39,now,[],protectedForecast(149,'2026-03-01','2026-03-03'));
  assert.equal(below.active,false);
  const at=observe(rule,null,[],39,now,[],protectedForecast(150,'2026-03-01','2026-03-03'));
  assert.equal(at.active,true);
  assert.match(at.value,/careful not to go past 200/);
  assert.equal(validateRules([{...rule,threshold:null}],[])[0].threshold,150);
  assert.throws(()=>validateRules([{...rule,threshold:250}],[]));
});
