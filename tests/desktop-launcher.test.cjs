const test=require('node:test');
const assert=require('node:assert/strict');
const net=require('node:net');
const {baseEnvironment,serviceSpecs,assertFree,health}=require('../scripts/desktop-launcher.cjs');
test('launcher isolates tokens and credentials and fixes service ports',()=>{
 const source={PATH:'example',JARVIS_TOKEN:'old',GRAVITY_STATUS_DATABASE_URL:'postgresql://dummy:dummy@localhost/db',OTHER_SECRET:'private',JARVIS_APP_LAUNCH_ENABLED:'1'};
 const specs=serviceSpecs('/dashboard','/home',source,'new-token');
 assert.deepEqual(specs.map(s=>s.port),[8082,8081,3010]);
 assert.equal(specs[0].env.JARVIS_TOKEN,'new-token');
 assert.equal(specs[0].env.JARVIS_APP_LAUNCH_ENABLED,'1');
 assert.equal(specs[1].env.JARVIS_TOKEN,undefined);
 assert.equal(specs[0].env.GRAVITY_STATUS_DATABASE_URL,undefined);
 assert.equal(specs[2].env.GRAVITY_STATUS_DATABASE_URL,undefined);
 assert.equal(specs[2].env.JARVIS_TOKEN,undefined);
 assert.equal(specs[2].env.OTHER_SECRET,undefined);
 assert.deepEqual(baseEnvironment({PATH:'x',SECRET:'y'}),{PATH:'x'});
});
test('launcher refuses occupied ports',async()=>{
 const server=net.createServer(socket=>socket.end());
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 try{await assert.rejects(assertFree(port),/already in use/);}
 finally{await new Promise(resolve=>server.close(resolve));}
 await assertFree(port);
});
test('health validation rejects unexpected local service',async()=>{
 const spec=serviceSpecs('/dashboard','/home',{},'test')[2];
 const check=body=>health(spec,async(url,init)=>{
  assert.equal(url,'http://127.0.0.1:3010/api/desktop-health');
  assert.equal(init.redirect,'error');
  assert.equal(init.headers,undefined);
  return new Response(JSON.stringify(body));
 });
 assert.equal(await check({service:'wrong',phase:18}),false);
 assert.equal(await check({service:'nexora-dashboard',phase:18}),true);
});
