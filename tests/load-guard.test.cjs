/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict');
require('./helpers.cjs');const {decide,validateGuard}=require('../lib/load-guard.ts');
const c={enabled:true,loadW:1500,solarBelowW:300,holdMinutes:10},t=m=>new Date(Date.UTC(2026,11,5,12,m));
test('switches to grid on heavy load without solar',()=>{
 assert.equal(decide({active:false,lowSince:null},c,100,3000,t(0)).action,'start');
 assert.equal(decide({active:false,lowSince:null},c,2000,3000,t(0)).action,'none');
 assert.equal(decide({active:false,lowSince:null},c,100,1000,t(0)).action,'none');
});
test('returns to battery after load stays low, or solar returns',()=>{
 const a=decide({active:true,lowSince:null},c,0,500,t(0));assert.equal(a.action,'none');assert.ok(a.lowSince);
 assert.equal(decide({active:true,lowSince:t(0).toISOString()},c,0,500,t(11)).action,'stop');
 assert.equal(decide({active:true,lowSince:t(0).toISOString()},c,0,500,t(5)).action,'none');
 assert.equal(decide({active:true,lowSince:t(0).toISOString()},c,0,3000,t(20)).lowSince,null);
 assert.equal(decide({active:true,lowSince:null},c,1600,3000,t(0)).action,'stop');
});
test('validates settings',()=>{assert.throws(()=>validateGuard({enabled:true,loadW:10,solarBelowW:0,holdMinutes:10}));assert.equal(validateGuard(c).loadW,1500);});
