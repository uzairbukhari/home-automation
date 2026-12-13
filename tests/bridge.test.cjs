/* eslint-disable @typescript-eslint/no-require-imports */
const test=require('node:test'),assert=require('node:assert/strict');
const {env,database}=require('./helpers.cjs');
test('PI30 queries have the documented CRC and only read commands are allowed',async()=>{
  const {buildQuery,parseQpigs,parseReply}=await import('../bridge/pi30.mjs');
  assert.equal(buildQuery('QPIGS').toString('hex'),'5150494753b7a90d');
  assert.equal(buildQuery('QPI').toString('hex'),'515049beac0d');
  assert.equal(buildQuery('QMOD').length,7);
  assert.throws(()=>buildQuery('POP00'),/only read queries/);
  const raw='(230.0 50.0 230.0 50.0 0575 0503 010 380 27.00 000 100 0033 00.0 000.0 00.00 00000 10010110 00 00 00000 010';
  const reply=parseReply(Buffer.concat([Buffer.from(raw+'\0\0'),Buffer.from([0x0d])]));
  const data=parseQpigs(reply);
  assert.equal(data.gridVoltage,230);assert.equal(data.batteryVoltage,27);assert.equal(data.batteryCapacity,100);assert.equal(data.outputActivePower,503);
});
test('Eybond frames round-trip and split across chunks',async()=>{
  const {encode,decode}=await import('../bridge/eybond.mjs');
  const a=encode({tid:1,devcode:0x1234,fc:4,payload:Buffer.from('hello')}),b=encode({tid:2,devcode:0x1234,fc:1});
  const joined=Buffer.concat([a,b]),first=decode(joined.subarray(0,10)),second=decode(Buffer.concat([first.rest,joined.subarray(10)]));
  assert.equal(first.frames.length,0);assert.equal(second.frames.length,2);assert.equal(second.frames[0].payload.toString(),'hello');assert.equal(second.frames[1].fc,1);
});
test('live push needs the secret and keeps only the newest reading',async()=>{
  database();env.LIVE_PUSH_SECRET='s3cret';
  const {POST}=require('../app/api/live/push/route.ts'),{readLiveReading}=require('../lib/live-reading.ts');
  const call=(secret,body)=>POST(new Request('http://x/api/live/push',{method:'POST',headers:secret?{'x-live-secret':secret}:{},body:JSON.stringify(body)}));
  assert.equal((await call(null,{data:{}})).status,401);assert.equal((await call('wrong',{data:{}})).status,401);
  assert.equal((await call('s3cret',{})).status,400);
  assert.equal((await call('s3cret',{qpigs:'a',data:{batteryCapacity:50}})).status,200);
  assert.equal((await call('s3cret',{qpigs:'b',data:{batteryCapacity:51}})).status,200);
  assert.equal((await readLiveReading()).data.batteryCapacity,51);
});
test('relay forwards bytes both ways unchanged',async()=>{
  const net=require('node:net'),{relay}=await import('../bridge/relay.mjs'),{encode}=await import('../bridge/eybond.mjs');
  const cloudGot=[],loggerGot=[];
  const cloud=net.createServer(s=>{s.on('data',d=>{cloudGot.push(d);s.write(Buffer.from('from-cloud'));});}).listen(0);
  await new Promise(r=>cloud.on('listening',r));
  const bridge=net.createServer(s=>relay(s,{host:'127.0.0.1',port:cloud.address().port,log:()=>{}})).listen(0);
  await new Promise(r=>bridge.on('listening',r));
  const frame=encode({tid:1,devcode:5,fc:1,payload:Buffer.from('SN')});
  const logger=net.connect(bridge.address().port,'127.0.0.1');
  logger.on('data',d=>loggerGot.push(d));
  await new Promise(r=>logger.on('connect',r));logger.write(frame);
  await new Promise(r=>setTimeout(r,200));
  assert.equal(Buffer.concat(cloudGot).toString('hex'),frame.toString('hex'));assert.equal(Buffer.concat(loggerGot).toString(),'from-cloud');
  logger.destroy();bridge.close();cloud.close();
});
test('relay can hold back a cloud parameter write and acknowledge it itself',async()=>{
  const net=require('node:net'),{relay}=await import('../bridge/relay.mjs'),{encode,decode}=await import('../bridge/eybond.mjs');
  const cloudGot=[],loggerGot=[];let cloudSock;
  const cloud=net.createServer(s=>{cloudSock=s;s.on('data',d=>cloudGot.push(d));}).listen(0);
  await new Promise(r=>cloud.on('listening',r));
  const bridge=net.createServer(s=>relay(s,{host:'127.0.0.1',port:cloud.address().port,log:()=>{},blockParams:[0x1d]})).listen(0);
  await new Promise(r=>bridge.on('listening',r));
  const logger=net.connect(bridge.address().port,'127.0.0.1');logger.on('data',d=>loggerGot.push(d));
  await new Promise(r=>logger.on('connect',r));await new Promise(r=>setTimeout(r,100));
  cloudSock.write(Buffer.concat([encode({tid:7,devcode:1,addr:255,fc:3,payload:Buffer.from([0x1d,0x31])}),encode({tid:8,devcode:1,addr:255,fc:3,payload:Buffer.from([0x19,0x31,0x37])})]));
  await new Promise(r=>setTimeout(r,200));
  const toLogger=decode(Buffer.concat(loggerGot)).frames,ack=decode(Buffer.concat(cloudGot)).frames;
  assert.equal(toLogger.length,1);assert.equal(toLogger[0].payload[0],0x19);
  assert.equal(ack.length,1);assert.equal(ack[0].tid,7);assert.deepEqual([...ack[0].payload],[0,0x1d]);
  logger.destroy();bridge.close();cloud.close();
});
test('probe asks the logger a read-only question and keeps the answer away from the cloud',async()=>{
  const net=require('node:net'),{relay}=await import('../bridge/relay.mjs'),{encode,decode}=await import('../bridge/eybond.mjs');
  const cloudGot=[],logs=[];let loggerSock;
  const cloud=net.createServer(s=>{s.on('data',d=>cloudGot.push(d));}).listen(0);
  await new Promise(r=>cloud.on('listening',r));
  const bridge=net.createServer(s=>relay(s,{host:'127.0.0.1',port:cloud.address().port,log:(...a)=>logs.push(a.join(' ')),probeParams:[21,22]})).listen(0);
  await new Promise(r=>bridge.on('listening',r));
  const logger=net.connect(bridge.address().port,'127.0.0.1');let asked=null;
  logger.on('data',d=>{const f=decode(d).frames[0];asked=f;logger.write(encode({tid:f.tid,devcode:258,addr:255,fc:2,payload:Buffer.concat([Buffer.from([0,21]),Buffer.from('vip1.eybond.com,502,TCP')])}));});
  loggerSock=logger;await new Promise(r=>setTimeout(r,3400));
  assert.equal(asked.fc,2);assert.deepEqual([...asked.payload],[21,22]);
  assert.ok(logs.some(l=>l.includes('PROBE reply')&&l.includes('vip1.eybond.com,502,TCP')));
  assert.equal(Buffer.concat(cloudGot).length,0);
  loggerSock.destroy();bridge.close();cloud.close();
});
