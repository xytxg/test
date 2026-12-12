/* Local CPU comparison. No network, WebView startup, real disk I/O or device measurements.
 * node Surge/tests/surge-monitor.bench.cjs */
'use strict';
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {compileFunction}=require('node:vm');
const assert=require('node:assert/strict');

const minute=60000, initial=1795592400000, boot=initial-30*60*minute;
const legacy='xy_surge_monitor_pro_v3';
const version=readFileSync(resolve(__dirname,'../Surge-Monitor-Pro.sgmodule'),'utf8').match(/^#!version=(.+)$/m)[1];
const samples=Array.from({length:239},(_,i)=>({
  t:initial-(239-i)*6*minute, v:26+((i*113)%1024)/1024, active:i%30, dns:800+i, bans:0
}));
const fixture=JSON.stringify({
  schema:3, epoch:boot, samples, high:27, low:26, lastAttempt:samples.at(-1).t,
  lastSuccess:samples.at(-1).t, runs:[{from:boot,__version:'6.1.0',__build:'4500',__system:'iOS'}]
});

async function runtime(file){
  const source=readFileSync(resolve(__dirname,'../scripts',file),'utf8');
  const execute=compileFunction(source,['$argument','$trigger','$persistentStore','$done','$httpClient','Date']);
  let now=initial, key=legacy, value=fixture, writes=0, panel;
  class Clock extends Date { static now(){return now;} }
  const store={
    read:k=>k===key?value:null,
    write:(v,k)=>{writes++;key=k;value=v;return true;}
  };
  const http={get:(_,cb)=>cb(null,{status:200},[
    'surge_memory_bytes 28311552','surge_uptime_seconds '+(now-boot)/1000,
    'surge_active_requests 18','surge_dns_cache_entries 1024','surge_active_bans 0',
    'surge_build_info{version="6.1.0",build="4500",system="iOS"} 1',
    'surge_interface_in_bytes_total{interface="Wi-Fi"} 3000000000',
    'surge_interface_out_bytes_total{interface="Wi-Fi"} 200000000'
  ].join('\n'))};
  const args='&traffic=on&lang=zh&api_key=local&api_port=6171';
  function sample(){
    return new Promise(done=>execute('mode=sample'+args,'cron',store,done,http,Clock));
  }
  await sample();
  assert.equal(writes,1);
  const size=Buffer.byteLength(value);
  function passive(view){
    panel=null;
    execute('mode=panel&view='+view+'&speed=tap&diagnostics=false&tap=refresh&warn_mib=45&growth_mib=10'+args,
      'auto-interval',store,v=>{panel=v;},null,Clock);
    assert.equal(panel?.title,'内存 27.0 MiB');
    return panel.content;
  }
  assert.match(passive('detail'),/240\/240/);
  const glance=passive('glance');
  if(file==='surge-monitor-v'+version+'.js'){
    assert.match(glance,/峰值 27\.0 MiB/);
    assert.match(glance,/运行 .* · 流量 3\.20 GB$/);
    assert.doesNotMatch(glance,/网速|MB\/s/);
    assert.equal(glance.split('\n').length,2);
  }
  const rows=glance.split('\n').length;
  assert.equal(writes,1);
  async function measure(mode,n){
    const before=writes;
    const start=performance.now();
    if(mode==='sample'){
      for(let i=0;i<n;i++){now+=6*minute;await sample();}
      assert.equal(writes-before,n);
    }else{
      for(let i=0;i<n;i++)passive(mode);
      assert.equal(writes,before);
    }
    return 1000*(performance.now()-start)/n;
  }
  return {file,size,rows,measure};
}

(async()=>{
  const builds=await Promise.all(['surge-monitor-pro-v4.6.0.js','surge-monitor-v'+version+'.js'].map(runtime));
  console.log(process.version+' | 240 samples | median of 7 batches | microseconds per invocation');
  for(const build of builds)console.log(build.file,build.size+' bytes, '+build.rows+' glance rows');
  for(const mode of ['glance','compact','detail','sample']){
    const n=mode==='sample'?200:600;
    const times=[[],[]];
    for(let round=0;round<8;round++){
      for(const i of round%2?[1,0]:[0,1]){
        const us=await builds[i].measure(mode,n);
        if(round)times[i].push(us);
      }
    }
    const [old,current]=times.map(batch=>batch.sort((a,b)=>a-b)[3]);
    console.log(mode,old.toFixed(1),'->',current.toFixed(1),'us',((current/old-1)*100).toFixed(1)+'%');
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
