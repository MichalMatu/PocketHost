import assert from 'node:assert/strict';
import test from 'node:test';
import { createRemotePanelAuthBoundary } from '../../src/modules/host/panel-auth-http.ts';
import { serveRemotePanelOverview } from '../../src/modules/host/remote-panel-overview.ts';

const origin='https://panel.example.test', path='/api/v1/remote-panel/overview';
const cookie='pockethost_panel_session='+'a'.repeat(64);
const auth={state:()=> 'configured',authenticate:(token,_touch,mode)=>mode==='remote'&&token==='a'.repeat(64)?{username:'fixture'}:null};
const boundary=createRemotePanelAuthBoundary(auth,{origin,verifiedIngress:async req=>req.headers['x-fixture-admitted']==='yes'});
async function request({admitted=true,method='GET',session=true,host='panel.example.test',url=path,direct=false}={}) {
 const headers={'host':host,'origin':origin,'x-fixture-admitted':admitted?'yes':'no',...(session?{cookie}:{})};
 const incoming={url,method,headers,socket:{remoteAddress:'127.0.0.1'}};
 const actual={};
 const reply={setHeader(name,value){actual[name.toLowerCase()]=value;},writeHead(status){actual.status=status;return this;},
  end(body){actual.status ??= this.statusCode; actual.body=body?JSON.parse(body):null;}};
 if(direct)serveRemotePanelOverview(incoming,reply);
 else await boundary(incoming,reply,()=>serveRemotePanelOverview(incoming,reply));
 return actual;
}

test('overview requires both remote admission and the remote owner session',async()=>{
 assert.equal((await request({admitted:false})).status,403);
 assert.equal((await request({session:false})).status,401);
 assert.equal((await request({direct:true})).status,401);
 assert.equal((await request({host:'localhost:8787'})).status,403);
 const result=await request();
 assert.equal(result.status,200);
 assert.equal(result['cache-control'],'no-store');
 assert.deepEqual(Object.keys(result.body).sort(),['memoryTotalBytes','memoryUsedBytes','services','storage','uptimeSeconds']);
 const {storage,services}=result.body;
 if (storage !== null) {
  assert.deepEqual(Object.keys(storage).sort(),['availableMiB','totalMiB']);
  assert.ok(Number.isInteger(storage.availableMiB) && storage.availableMiB >= 0);
  assert.ok(Number.isInteger(storage.totalMiB) && storage.totalMiB >= storage.availableMiB);
 }
 if (services !== null) {
  assert.deepEqual(Object.keys(services).sort(),['running','stopped','total','unknown']);
  assert.ok(Object.values(services).every(value => Number.isInteger(value) && value >= 0));
  assert.equal(services.total,services.running+services.stopped+services.unknown);
 }
 assert.equal((await request({method:'HEAD'})).body,null);
 assert.equal((await request({method:'POST'})).status,404);
 assert.equal((await request({url:'/api/v1/termux-admin'})).status,404);
});
