/* eslint-disable @typescript-eslint/no-require-imports */
const test=require('node:test'),assert=require('node:assert/strict');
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
test('master mode: heartbeat format, read-only commands, and parsing of real replies',async()=>{
  const {command,heartbeat,parseReads}=await import('../bridge/master.mjs');
  assert.equal(heartbeat(1,new Date(Date.UTC(2026,11,13,11,56,9))).toString('hex'),'0001000100 0a'.replace(' ','')+'ff011a0c0d0b38090023');
  assert.equal(command('HOP').toString('hex'),'484f500d');
  assert.throws(()=>command('PSDV'),/not an allowed read/);
  const d=parseReads({HGRID:'(225.4 49.9 280 090',HOP:'(230.0 49.9 01055 01037 026 020',HBAT:'(02 025.8 084 000',HPV:'(060.1 00.0 00000 00000.0'});
  assert.equal(d.gridVoltage,225.4);assert.equal(d.outputActivePower,1037);assert.equal(d.batteryVoltage,25.8);assert.equal(d.pvPower,0);
});
test('master mode talks to a fake logger and pushes readings',async()=>{
  const net=require('node:net'),{runMaster}=await import('../bridge/master.mjs'),{encode,decode}=await import('../bridge/eybond.mjs');
  const pushed=[],cmds=[];
  const bridge=net.createServer(s=>runMaster(s,{log:()=>{},push:b=>pushed.push(b),pollMs:300,pushMs:0,maxSeconds:5})).listen(0);
  await new Promise(r=>bridge.on('listening',r));
  const logger=net.connect(bridge.address().port,'127.0.0.1');let buf=Buffer.alloc(0);
  logger.on('data',d=>{buf=Buffer.concat([buf,d]);const {frames,rest}=decode(buf);buf=rest;for(const f of frames){
    if(f.fc===1)logger.write(encode({tid:f.tid,devcode:258,addr:255,fc:1,payload:Buffer.from('I20000244889991584')}));
    if(f.fc===4){const c=f.payload.toString().trim();cmds.push(c);logger.write(encode({tid:f.tid,devcode:1,addr:255,fc:4,payload:Buffer.from(`(${c==='HOP'?'230.0 49.9 01055 01037 026':'1 2 3 4 5'}\r`)}));}}});
  await new Promise(r=>setTimeout(r,2500));
  assert.ok(cmds.includes('HOP')&&cmds.includes('HPV'));assert.ok(cmds.every(c=>/^H[A-Z]+$/.test(c)));
  assert.ok(pushed.length>=1);assert.equal(pushed[0].data.outputActivePower,1037);
  logger.destroy();bridge.close();
});
test('fast reader asks the inverter only when the cloud is idle and pushes parsed values',async()=>{
  const net=require('node:net'),{relay}=await import('../bridge/relay.mjs'),{encode,decode}=await import('../bridge/eybond.mjs');
  const cloudGot=[],pushes=[],asked=[];let cloudSock;
  const cloud=net.createServer(s=>{cloudSock=s;s.on('data',d=>cloudGot.push(d));}).listen(0);
  await new Promise(r=>cloud.on('listening',r));
  const bridge=net.createServer(s=>relay(s,{host:'127.0.0.1',port:cloud.address().port,log:()=>{},fast:{intervalMs:()=>300,push:b=>pushes.push(b)}})).listen(0);
  await new Promise(r=>bridge.on('listening',r));
  const logger=net.connect(bridge.address().port,'127.0.0.1');
  const replies={HOP:'(230.0 49.8 00644 00624 016 042 04000',HGRID:'(225.4 49.9 280',HBAT:'(02 026.0 079 000',HPV:'(060.1 00.0 00000'};
  logger.on('data',d=>{for(const f of decode(d).frames){const name=f.payload.toString().trim();asked.push([f.fc,name]);if(f.fc===4&&replies[name]!==undefined)logger.write(encode({tid:f.tid,devcode:258,addr:255,fc:4,payload:Buffer.from(replies[name]+'\r')}));else if(f.fc===4)logger.write(encode({tid:f.tid,devcode:258,addr:255,fc:4,payload:Buffer.from('(x\r')}));}});
  await new Promise(r=>logger.on('connect',r));
  logger.write(encode({tid:1,devcode:258,addr:255,fc:1,payload:Buffer.from('SN')}));
  await new Promise(r=>setTimeout(r,1500));
  assert.ok(pushes.length>=1);const p=pushes[0].data;
  assert.equal(p.gridVoltage,225.4);assert.equal(p.batteryCapacity,79);assert.equal(p.outputActivePower,624);
  assert.ok(asked.every(([fc,name])=>fc===4&&/^H[A-Z]+$/.test(name)));
  // our replies never reach the cloud; only the heartbeat the logger sent does
  assert.deepEqual(decode(Buffer.concat(cloudGot)).frames.map(f=>f.fc),[1]);
  // while the cloud has an unanswered request, no new reads are sent
  const before=asked.length;cloudSock.write(encode({tid:9,devcode:1,addr:255,fc:2,payload:Buffer.from([25])}));
  await new Promise(r=>setTimeout(r,200));const during=asked.length;
  await new Promise(r=>setTimeout(r,900));
  assert.ok(during-before<=1);assert.equal(asked.length,during);
  logger.destroy();bridge.close();cloud.close();
});
test('live passes are signed, expire, and match the server endpoint formula',async()=>{
  const {makeTicket,verifyTicket}=await import('../bridge/live.mjs'),crypto=require('node:crypto');
  const t=makeTicket('s3cret',1000,5000);
  assert.ok(verifyTicket(t,'s3cret',2000));assert.ok(!verifyTicket(t,'other',2000));assert.ok(!verifyTicket(t,'s3cret',7000));
  assert.ok(!verifyTicket('garbage','s3cret',2000));assert.ok(!verifyTicket(undefined,'s3cret',2000));
  const exp=Date.now()+60000,mac=crypto.createHmac('sha256','s3cret').update(`live:${exp}`).digest('hex');
  assert.ok(verifyTicket(`${exp}.${mac}`,'s3cret'));
});
test('live stream needs a pass, counts viewers and delivers readings',async()=>{
  const http=require('node:http'),{createLiveHub,makeTicket}=await import('../bridge/live.mjs');
  const hub=createLiveHub({secret:'s3cret',keepAliveMs:50}),server=http.createServer(hub.handler).listen(0);
  await new Promise(r=>server.on('listening',r));const port=server.address().port;
  const status=await new Promise(r=>http.get({port,path:'/live?ticket=bad'},res=>{res.resume();r(res.statusCode);}));
  assert.equal(status,401);assert.equal(hub.viewers(),0);
  const chunks=[];let req;
  await new Promise(r=>{req=http.get({port,path:'/live?ticket='+makeTicket('s3cret')},res=>{res.on('data',d=>chunks.push(d.toString()));r();});});
  await new Promise(r=>setTimeout(r,100));assert.equal(hub.viewers(),1);
  hub.setLogger(true);hub.broadcast({at:'t',gridVoltage:225});
  await new Promise(r=>setTimeout(r,150));
  const text=chunks.join('');
  assert.match(text,/event: status/);assert.match(text,/"logger":true/);assert.match(text,/event: reading\ndata: {"at":"t","gridVoltage":225}/);assert.match(text,/: ping/);
  req.destroy();await new Promise(r=>setTimeout(r,150));assert.equal(hub.viewers(),0);assert.ok(hub.idleSince()>0);
  server.close();
});
test('live values overlay the saved readings for display and the link command targets the bridge',()=>{
  const {overlayLive,linkCommand}=require('../lib/live-overlay.ts');
  const snap={updatedAt:'2026-12-14T10:00:00.000Z',readings:[{metric:'battery_soc',value:80,quality:'stale'},{metric:'solar_today',value:9,quality:'good'}]};
  const out=overlayLive(snap,{batteryCapacity:78,pvPower:0},Date.parse('2026-12-14T10:05:00.000Z'));
  assert.equal(out.readings[0].value,78);assert.equal(out.readings[0].quality,'good');assert.equal(out.readings[1].value,9);
  assert.equal(out.updatedAt,'2026-12-14T10:05:00.000Z');assert.equal(snap.readings[0].value,80);
  assert.match(linkCommand('1.2.3.4:8899'),/set>server=1\.2\.3\.4:8899;/);
});
