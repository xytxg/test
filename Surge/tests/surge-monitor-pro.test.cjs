/* Surge Monitor v5.2.0 simulated runtime tests (no dependencies).
 * node Surge/tests/surge-monitor-pro.test.cjs */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const moduleText=fs.readFileSync(path.resolve(__dirname,'../Surge-Monitor-Pro.sgmodule'),'utf8');
const version=moduleText.match(/^#!version=(.+)$/m)[1];
const scriptFile='surge-monitor-v'+version+'.js';
const filename=path.resolve(__dirname,'../scripts',scriptFile);
const source=fs.readFileSync(filename,'utf8');
const entry=new vm.Script(source,{filename});
const STORE='surge_monitor_v4', LEGACY='xy_surge_monitor_pro_v3';
const storage=new Map(), logs=[], readKeys=[];
let readError=false, rejectWrite=false, parses=0;
let now=1795592400000, boot=now-600000, mib=30, dns=140, active=18;
let build='4500',ver='6.12.0',os='iOS',status=200,bad=false,failOnce=false;
let bans=null;
let requests=0,reloads=0,checks=0,writes=0,holdRetry=false,pendingRetry=null,holdEpochRead=false;
let speedCalls=0, diagnosticCalls=0, otherCalls=0;
let speedData={in:12800000,out:2400000,downloadSpeedHistory:[0,1000000,2000000,3000000],uploadSpeedHistory:[0,1000,2000,3000]};
let diagnosticData={'log-level':'warning','log-file-size-limit':0,'debug-cpu-usage':false,'ponte-debug-notification':true};
let hangSpeed=false, holdSpeed=false, pendingSpeed=null, holdMetrics=false, pendingMetrics=null, shortDeadline=false, interfaceFirst=false;
let interfaces=[];
let omitUptime=false, holdEpoch=false, pendingEpoch=null;
class FakeDate extends Date{
 constructor(...a){super(...(a.length?a:[now]));}
 static now(){return now;}
}
const ok=(yes,label)=>{assert.ok(yes,label);checks++;};
// Independently decode the stored rows for assertions, including samples
// that have fallen out of the six most recent points.
function saved(){
 const data=JSON.parse(storage.get(STORE)||'null');
 if(!data?.history)return data;
 const values=JSON.parse(data.history), old=[];
 assert.equal(values.length%5,0);
 for(let i=0;i<values.length;i+=5){
  const [t,v,active,dns,bans]=values.slice(i,i+5);
  const row={t,v};
  if(active!=null)row.active=active;
  if(dns!=null)row.dns=dns;
  if(bans!=null)row.bans=bans;
  old.push(row);
 }
 data.samples=old.concat(data.samples);
 delete data.history;
 return data;
}
function historyUnchanged(original){
 const before=JSON.parse(original),after=JSON.parse(storage.get(STORE));
 return ['samples','history','lastSuccess','lastAttempt','failures','recoveryCount','trafficSnapshot','reloadCount']
   .every(key=>JSON.stringify(before[key])===JSON.stringify(after[key]));
}
function metrics(){
 return [...(interfaceFirst?interfaces:[]),'surge_memory_bytes '+Math.round(mib*1048576),
  ...(omitUptime?[]:['surge_uptime_seconds '+Math.max(0,Math.floor((now-boot)/1000))]),
  'surge_active_requests '+active,'surge_dns_cache_entries '+dns,
  'surge_build_info{version="'+ver+'",build="'+build+'",system="'+os+'"} 1',
  'surge_policy_in_bytes_total{policy="DIRECT"} 1234',
  ...(bans===null?[]:['surge_active_bans '+bans]),...(interfaceFirst?[]:interfaces)].join('\n');
}
function run(mode='panel',{button=false,view='glance',key='test-key',tap='refresh',
eventName='profile-reloaded',lang='zh',speed='off',diagnostics=false,traffic='on',warn=45,growth=10,adaptive=false}={}){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Missing $done '+mode)),3000);
  let finished=false;
  const finish=v=>{if(finished)return;finished=true;clearTimeout(timer);resolve(v);};
  const context={
   Date:FakeDate,Promise,setTimeout:(f,ms)=>{if(holdRetry&&ms===650){pendingRetry=f;return 0;}return setTimeout(f,shortDeadline&&ms===4500?20:ms);},clearTimeout,console:{log:x=>logs.push(String(x))},
   JSON:{parse:v=>{parses++;return JSON.parse(v);},stringify:JSON.stringify},
   $trigger:button?'button':'auto-interval',
   $argument:'mode='+mode+'&lang='+lang+'&view='+view+'&api_key='+key+'&tap='+tap+
     '&api_port=6171&warn_mib='+warn+'&growth_mib='+growth+'&speed='+speed+'&diagnostics='+diagnostics+'&traffic='+traffic+'&adaptive='+adaptive,
   $event:{name:eventName},
   $environment:{system:os,'surge-version':ver,'surge-build':build},
   $persistentStore:{
    read:k=>{readKeys.push(k);if(readError)throw Error('Read failed');return storage.get(k)??null;},
    write:(v,k)=>{writes++;if(rejectWrite)return false;storage.set(k,v);return true;}
   },
   $httpAPI:(method,url,body,cb)=>{
    if(url==='/v1/traffic'){const value={startTime:boot/1000};if(holdEpochRead){pendingEpoch=()=>cb({startTime:boot/1000});}else if(holdEpoch){pendingEpoch=()=>cb(value);}else cb(value);}
    else if(url==='/v1/metrics'){requests++;cb(bad?{error:'unavailable'}:metrics());}
    else if(url==='/v1/profiles/reload'){reloads++;cb({success:true});}
    else if(url==='/v1/traffic/speed'){assert.equal(method,'GET');speedCalls++;if(holdSpeed)pendingSpeed=()=>cb(speedData);else if(!hangSpeed)cb(speedData);}
    else if(url==='/v1/diagnostic-settings'){assert.equal(method,'GET');diagnosticCalls++;cb(diagnosticData);}
    else {otherCalls++;cb({error:'unknown endpoint'});}
   },
   $httpClient:{get:(opt,cb)=>{
    requests++;
    assert.equal(opt.url,'http://127.0.0.1:6171/v1/metrics');
    assert.equal(opt.headers['X-Key'],key);
    if(failOnce){failOnce=false;cb('unavailable',null,null);return;}
    if(holdMetrics){pendingMetrics=cb;return;}
    cb(null,{status},bad?'':metrics());
   }},
   $done:finish
  };
  try{entry.runInNewContext(context,{timeout:1000});}
  catch(error){clearTimeout(timer);reject(error);}
 });
}
function tick(minutes=6,increase=0){now+=minutes*60000;mib+=increase;dns++;}
(async()=>{
 ok(!/\btimeOf\s*\(/.test(source),'No undefined timeOf');
 ok(!/[▁▂▃▄▅▆▇█▌]/.test(source),'No oversized block glyphs');
 let panel=await run();
 ok(panel.content.includes('等待首次自动采样'),'Empty panel');
 ok(storage.size===0,'Panel read-only before collection');
 await run('start');
 ok(saved().samples.length===1,'Engine-started sample');
 ok(saved().runs.length===1,'Engine run metadata');
 const count0=requests;
 panel=await run();
 ok(requests===count0,'Auto panel uses cached data');
 ok(panel.content.split('\n').length<=3,'Compact native layout');
 const previousStorage=storage.get(STORE);
 mib=31.5;panel=await run('panel',{button:true});
 ok(panel.title.includes('实时内存'),'Button reads live memory');
 ok(requests===count0+1,'Only one on-demand read');
 ok(historyUnchanged(previousStorage),'Manual read does not create history');
 tick(6,0.5);await run('sample');
 ok(saved().samples.length===2,'Scheduled sample');
 tick(.25,.1);await run('sample');
 ok(saved().samples.length===2,'30s duplicate merge');
 for(let i=0;i<5;i++){tick(6,2.6);await run('sample');}
 panel=await run();
 ok(panel.content.includes('内存持续上涨'),'Sustained growth warning');
 ok(!panel.content.includes('近30分') && panel.content.includes('峰值'),'Growth alarm replaces duplicate delta but keeps peak');
 ok((await run('panel',{view:'compact'})).content.includes('24h峰'),'Peak displayed in overview');
 ok(!panel.content.includes('24h峰'),'Glance retains growth alerts without full day statistics');
 ok(panel['icon-color']==='#FF9500','Growth warning color');
 const reloadBefore=saved().reloadCount;
 await run('reloaded',{eventName:'manually'});
 ok(saved().reloadCount===reloadBefore,'Ignore unrelated event');
 await run('reloaded');
 ok(saved().reloadCount===reloadBefore+1,'Count actual reload');
 await run('panel',{button:true,tap:'reload'});
 ok(reloads===1 && saved().reloadCount===reloadBefore+1,'No double-count on button reload');
 tick(6,.5);await run('sample');
 panel=await run('panel',{view:'detail'});
 ok(panel.content.includes('重载前后采样'),'Reload delta recorded');
 status=403;tick();await run('sample');
 ok(saved().failures===1 && saved().lastError.includes('密钥'),'403 classified');
 const errorLogs=logs.filter(x=>x.includes('密钥或权限异常')).length;
 tick();await run('sample');
 ok(saved().failures===2,'Consecutive failures');
 ok(logs.filter(x=>x.includes('密钥或权限异常')).length===errorLogs,'Only transition logs');
 status=200;tick();await run('sample');
 ok(saved().failures===0 && saved().recoveryCount===1,'Recovery recorded');
 ok(logs.some(x=>x.includes('采样恢复')),'Recovery logged');
 ok((await run('panel',{view:'detail'})).content.includes('采样已恢复'),'Detail shows recovery');
 tick(19);panel=await run();
 ok(panel.title.includes('历史内存'),'Stale sample title');
 ok(panel['icon-color']==='#FF9500','Stale icon');
 const oldCount=saved().samples.length;
 os='macOS';build='4501';boot=now;tick(6);mib=24.2;await run('start');
 ok(saved().samples.length>=oldCount,'Keep old build observations');
 ok(saved().runs.length>=2,'New build metadata');
 tick(6,.2);await run('sample');
 panel=await run('panel',{view:'detail'});
 ok(panel.content.includes('24h峰 24.4'),'New-run peak excludes previous build');
 ok(panel.content.includes('上个 Build'),'Previous build identified');
 ok(panel.content.includes('Mac 15+ 新网络栈'),'Mac memory attribution note');
 ok(saved().high<30,'Session-high reset on change');
 const state=saved(),last=state.samples[state.samples.length-1];
 state.samples.push({t:last.t,v:1000,active:0,dns:0});
 state.samples.unshift({t:-1000,v:0});
 storage.set(STORE,JSON.stringify(state));
 const before=storage.get(STORE);panel=await run();
 ok(storage.get(STORE)===before,'Panel never rewrites malformed data');
 ok(!panel.content.includes('1000.0 MiB'),'Timestamp conflict retains earlier observation');
 tick(6);boot=now;build='4502';failOnce=true;
 const earlier=requests;await run('start');
 ok(requests===earlier+2,'One bounded startup retry');
 ok(saved().failures===0,'Startup recovered');
 status=503;const intact=storage.get(STORE);
 panel=await run('panel',{button:true});
 ok(panel.content.includes('实时读取失败'),'Live API failure message');
 ok(storage.get(STORE)===intact,'Live failure preserves data');
 status=200;
 tick(6,0);mib=25;await run('sample');
 tick(1,3);const original=storage.get(STORE);
 panel=await run('panel',{button:true,view:'compact'});
 ok(panel.title==='实时内存 28.0 MiB','Live headline reflects fresh value');
 ok(panel.content.includes('近1分钟 ↑ 3.0 MiB'),'Live trend uses fresh endpoint');
 ok(historyUnchanged(original),'Live trend leaves history intact');
 bans=2;panel=await run('panel',{button:true});
 ok(panel.content.includes('未授权访问封禁 2 个'),'Official active-bans metric shown');
 ok(panel['icon-color']==='#FF9500','Active bans highlight status');
 ok(historyUnchanged(original),'Live ban counts stay out of scheduled history');
 bans=0;panel=await run('panel',{button:true});
 ok(!panel.content.includes('未授权访问封禁'),'Zero bans do not clutter glance');
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.includes('未授权访问封禁 0 个'),'Detail shows zero');
 bans=null;panel=await run('panel',{button:true,view:'detail'});
 ok(!panel.content.includes('未授权访问封禁'),'Missing metric is not invented');
 status=503;tick(6);await run('sample');
 status=200;panel=await run('panel',{button:true});
 ok(panel.content.includes('实时已读 · 后台连续失败'),'Live success distinguished from background recovery');
 ok(saved().failures===1,'Live success does not erase background failures');
 tick(6);await run('sample');
 ok(saved().failures===0,'Actual background success clears failure');
 bad=true;tick(6);await run('sample',{key:''});
 ok(saved().lastError.includes('API 设置'),'Internal API error not mislabeled as missing key');
 bad=false;tick(6);await run('sample',{key:''});
 ok(saved().failures===0,'Legacy keyless successful sample remains supported');

 // Ordered cache fast path and repair fallback must yield the same display.
 const stable=storage.get(STORE);
 const normal=await run('panel',{view:'detail'});
 const scrambled=saved();
 scrambled.samples.reverse();
 scrambled.samples.push({t:now+60000,v:9999});
 scrambled.runs.reverse();
 storage.set(STORE,JSON.stringify(scrambled));
 const reordered=await run('panel',{view:'detail'});
 ok(normal.title===reordered.title && normal.content===reordered.content,'Unsorted input repaired without changing statistics');
 ok(storage.get(STORE)!==stable,'Panel does not rewrite repaired cache');
 storage.set(STORE,stable);
 // Build-only change cannot be presented as proof of a new VPN start.
 const previousRestart=saved().lastRestart;
 tick(6);build='4503';await run('sample');
 ok(saved().lastTransition==='build','Build change recorded separately');
 ok(saved().lastRestart===previousRestart,'Build-only change leaves last restart intact');
 panel=await run('panel',{view:'detail'});
 ok(panel.content.includes('停止原因以 Surge Logbook 为准'),'No invented VPN stop reason');
 tick(6);boot=now;await run('start');
 ok(saved().lastTransition==='epoch' && saved().lastRestart===boot,'Observed boot-time change recorded');
 status=503;tick(6);await run('sample');
 status=200;tick(6);await run('sample');
 ok(saved().lastOutageSpan===360000,'Observed outage span recorded');
 ok((await run('panel',{view:'detail'})).content.includes('上次采样故障观测跨度 6分'),'Outage span visible only as observation');
 ok(!(await run()).content.includes('故障观测跨度'),'Glance remains concise');
 tick(1441);
 const callsBefore=requests;
 panel=await run();
 ok(panel.content.includes('采样已过期'),'Fully expired history stays distinguishable from first run');
 ok(panel['icon-color']==='#FF9500','Expired history retains warning');
 ok(requests===callsBefore,'Expired automatic view performs no extra API requests');

 // Explicit language selection does not write state or depend on Surge log language.
 tick(6);boot=now;os='iOS';build='4504';mib=26;await run('start');
 const langState=storage.get(STORE), langRequests=requests;
 const english=await run('panel',{lang:'en'});
 ok(english.title==='Memory 26.0 MiB','English title');
 ok(english.content.includes('Up ') && !english.content.includes('Requests '),'English glance labels');
 ok((await run('panel',{view:'compact',lang:'en'})).content.includes('Requests '),'English compact retains request count');
 ok(!/[\u3400-\u9fff]/.test(english.title+english.content),'English default view fully localized');
 ok(storage.get(STORE)===langState && requests===langRequests,'Language change no write or request');
 const englishDetail=await run('panel',{lang:'en',view:'detail'});
 ok(!/[\u3400-\u9fff]/.test(englishDetail.title+englishDetail.content),'English detail fully localized');
 status=403;tick(6);await run('sample',{lang:'en'});
 const englishFailure=await run('panel',{lang:'en'});
 ok(englishFailure.content.includes('HTTP API key or permission error'),'English error translated');
 ok(saved().lastError.includes('密钥'),'Legacy storage error format preserved');
 ok((await run()).content.includes('密钥'),'Chinese panel same data');
 status=200;tick(6);await run('sample');
 for(let i=0;i<5;i++){tick(6,2.5);await run('sample');}
 ok((await run()).content.includes('内存持续上涨'),'Historical growth still detected');
 const beforeLive=storage.get(STORE);
 mib=26;tick(1);
 const lowLive=await run('panel',{button:true});
 ok(!lowLive.content.includes('内存持续上涨'),'Live drop clears outdated growth warning');
 ok(historyUnchanged(beforeLive) && !(await run()).content.includes('内存持续上涨'),'Live drop clears stale warnings without a new background sample');
 const unknownLanguage=await run('panel',{lang:'invalid'});
 ok(unknownLanguage.title.startsWith('内存 '),'Unknown language uses Chinese default');
 const defaultView=await run('panel',{view:'invalid'});
 ok(!defaultView.content.includes('Surge 6.'),'Unknown view falls back to glance');

 // New official APIs are strictly on-demand and independent of memory sampling.
 const pre=storage.get(STORE), sp0=speedCalls, dg0=diagnosticCalls;
 const passive=await run('panel',{speed:'tap',diagnostics:true,view:'detail'});
 ok(speedCalls===sp0 && diagnosticCalls===dg0,'Automatic panel never polls new APIs');
 ok(!passive.content.includes('MB/s'),'Automatic panel never presents old speed as live');
 const memCalls=requests;
 for(const view of ['glance','compact']){
  const refreshed=await run('panel',{button:true,speed:'tap',view,diagnostics:true});
  ok(refreshed.title.startsWith('实时内存 ')&&!/流量|网速|MB\/s|下载|上传/.test(refreshed.content),view+' refresh is memory first');
 }
 ok(speedCalls===sp0 && diagnosticCalls===dg0 && requests===memCalls+2,'Memory views issue only one metrics request each even with optional features enabled');
 const liveSpeed=await run('panel',{button:true,speed:'tap',view:'detail'});
 ok(liveSpeed.content.includes('↓ 12.8 MB/s · ↑ 2.40 MB/s'),'Official bytes/s formatted as decimal rates');
 ok(speedCalls===sp0+1 && diagnosticCalls===dg0,'Only one optional speed read');
 ok(historyUnchanged(pre) && !/speed|History|diagnostic/i.test(JSON.stringify(saved().manual)),'Speed snapshot never persists');
 const detailSpeed=await run('panel',{button:true,speed:'tap',view:'detail',diagnostics:true});
 ok(detailSpeed.content.includes('下载 近4秒均 1.50 MB/s · 峰 3.00 MB/s'),'Download average and peak from actual 4 samples');
 ok(detailSpeed.content.includes('上传 近4秒均 1.50 KB/s · 峰 3.00 KB/s'),'Upload history independently calculated');
 ok(detailSpeed.content.includes('日志等级 warning') && detailSpeed.content.includes('日志大小限制 系统默认'),'Read-only diagnostic settings');
 ok(detailSpeed.content.includes('CPU 调试 关闭') && detailSpeed.content.includes('Ponte 调试通知 开启'),'Boolean settings preserved');
 ok(diagnosticCalls===dg0+1,'Diagnostics read once');
 ok(historyUnchanged(pre) && !/warning|log-level|cpu|diagnostic/i.test(storage.get(STORE)),'Diagnostics never persist in storage');
 const enSpeed=await run('panel',{button:true,speed:'tap',view:'detail',lang:'en',diagnostics:true});
 ok(enSpeed.content.includes('Last 4s avg') && enSpeed.content.includes('CPU debug off'),'English optional views localized');
 ok(!/[\u3400-\u9fff]/.test(enSpeed.title+enSpeed.content),'English optional view no Chinese text');
 const oldApi={error:'unknown endpoint'};
 speedData=oldApi;diagnosticData=oldApi;
 const fallback=await run('panel',{button:true,speed:'tap',view:'detail',diagnostics:true});
 ok(fallback.title.startsWith('实时内存 '),'Optional API error does not block memory');
 ok(fallback.content.includes('网速暂不可读')&&fallback.content.includes('诊断设置暂不可读'),'Unsupported APIs explicitly unavailable');
 ok(fallback['icon-color']!=='#FF9500' || (await run('panel',{button:true} ))['icon-color']==='#FF9500','Optional API error alone never raises memory warning');
 speedData={in:0,out:0,downloadSpeedHistory:[0,0],uploadSpeedHistory:[0,0]};
 const idle=await run('panel',{button:true,speed:'tap',view:'detail'});
 ok(idle.content.includes('↓ 0 B/s · ↑ 0 B/s'),'Real zero is valid');
 speedData={in:0,out:0,downloadSpeedHistory:[0,null],uploadSpeedHistory:[0,1000]};
 const partial=await run('panel',{button:true,speed:'tap',view:'detail'});
 ok(!partial.content.includes('下载 近')&&partial.content.includes('上传 近2秒'),'Malformed history is not treated as zero');
 speedData={in:'12',out:1};
 ok((await run('panel',{button:true,speed:'tap',view:'detail'})).content.includes('网速暂不可读'),'Invalid current numeric data rejected');
 speedData={in:1,out:1,downloadSpeedHistory:Array(65).fill(1000),uploadSpeedHistory:Array(60).fill(0)};
 const bounded=await run('panel',{button:true,speed:'tap',view:'detail'});
 ok(bounded.content.includes('下载 近60秒均'),'History capped at last 60 seconds');
 const sp1=speedCalls,dg1=diagnosticCalls;
 await run('sample',{speed:'tap',diagnostics:true,view:'detail'});
 await run('panel',{button:true,speed:'off',view:'glance',diagnostics:true});
 await run('panel',{button:true,tap:'reload',speed:'tap',view:'detail',diagnostics:true});
 ok(speedCalls===sp1&&diagnosticCalls===dg1,'Cron, disabled speed, non-detail diagnostics and reload add no optional requests');
 ok(otherCalls===0,'No unexpected APIs');
 hangSpeed=true;
 const delayed=await run('panel',{button:true,speed:'tap',view:'detail'});
 hangSpeed=false;
 ok(delayed.title.startsWith('实时内存 ')&&delayed.content.includes('网速暂不可读'),'Optional timeout is isolated');

 // Official interface counters appear after the required gauges and policy series.
 function iface(name,down,up) {
   return ['surge_interface_in_bytes_total{interface="'+name+'"} '+down,
           'surge_interface_out_bytes_total{interface="'+name+'"} '+up];
 }
 tick(6);boot=now;build='4505';bans=0;mib=27;
 interfaces=[...iface('Wi-Fi',2000000000,300000000),...iface('Cellular',1000000000,200000000)];
 const q0=requests;
 await run('start');
 ok(requests===q0+1,'Traffic reuses one metrics request');
 ok(saved().trafficSnapshot.down===3000000000&&saved().trafficSnapshot.up===500000000,'All interface directions summed, policy ignored');
 panel=await run();
 ok(panel.content.startsWith('峰值 27.0 MiB') && panel.content.endsWith(' · 流量 3.50 GB') && !panel.content.includes('较上次'),'First sample pairs the new peak with session usage without an invented trend');
 ok((await run('panel',{view:'detail'})).content.includes('本次流量 3.50 GB\n↓ 3.00 GB · ↑ 500.00 MB'),'Detail preserves cached session usage');
 ok(requests===q0+1,'No extra automatic API requests');
 ok(panel.content.split('\n').length<=3,'Glance remains compact with traffic');
 const trafficState=storage.get(STORE);
 const usageSpeeds=speedCalls, usageCalls=requests, usageWrites=writes;
 interfaces=[...iface('Wi-Fi',3000000000,400000000),...iface('Cellular',1000000000,200000000)];
 for(const view of ['glance','compact']){
   const usage=await run('panel',{button:true,view,speed:'tap'});
   ok(usage.title.startsWith('实时内存 ') && usage.content.includes(' · 流量 4.60 GB') && !usage.content.includes('/s'),view+' refresh reads fresh session usage with memory');
 }
 ok(requests===usageCalls+2 && speedCalls===usageSpeeds && writes===usageWrites+2 && historyUnchanged(trafficState),'One metrics request and one cache write per tap, no change to background history');
 ok((await run()).content.endsWith(' · 流量 4.60 GB'),'A manual reading supersedes old automatic data even at the same timestamp');
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.includes('本次流量 4.60 GB'),'Manual refresh uses new totals');
 ok(panel.content.includes('已记录累计 4.60 GB'),'Live cumulative preview');
 ok(historyUnchanged(trafficState),'Manual traffic refresh keeps scheduled samples intact');
 tick(6);await run('sample');
 ok(saved().trafficLedger.down===4000000000,'Monotonic sampled high-water');
 interfaces=[...iface('Wi-Fi',1000000000,100000000)];
 tick(6);await run('sample');
 ok(saved().trafficSnapshot.down===1000000000&&saved().trafficLedger.down===4000000000,'Disappearing interface does not inflate recorded total');
 tick(6);boot=now;
 interfaces=iface('Wi-Fi',500000000,100000000);
 await run('start');
 ok(saved().trafficLedger.closedDown===4000000000&&saved().trafficLedger.closedUp===600000000,'Prior observed session retained on confirmed reboot');
 panel=await run('panel',{view:'detail'});
 ok(panel.content.includes('本次流量 600.00 MB')&&panel.content.includes('已记录累计 5.20 GB'),'Session and recorded total clearly distinct');
 ok(panel.content.includes('上次采样耗时'),'Sample wall-clock duration available');
 const eng=await run('panel',{view:'detail',lang:'en'});
 ok(eng.content.includes('Recorded total 5.20 GB')&&!/[\u3400-\u9fff]/.test(eng.title+eng.content),'English traffic display');
 interfaces=iface('Wi-Fi',0,0);
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.includes('本次流量 0 B'),'Valid idle counters show zero');
 ok((await run('panel',{button:true,speed:'tap'})).content.endsWith(' · 流量 0 B'),'Zero is displayed instead of cached nonzero usage on a live refresh');
 for(const broken of [
   ['surge_interface_in_bytes_total{interface="Wi-Fi"} 100'],
   [...iface('Wi-Fi',100,50),...iface('Wi-Fi',100,50)],
   [...iface('Wi-Fi',100,50),...iface('Cellular','NaN',50)],
   [...iface('Wi-Fi',100,50),'surge_interface_in_bytes_total{interface="bad"} -2']
 ]){
   interfaces=broken;
   panel=await run('panel',{button:true,view:'detail'});
   ok(panel.content.includes('本次流量暂不可读')&&panel.title.startsWith('实时内存'),'Invalid interface rows do not poison memory or fabricate usage');
   const missing=await run('panel',{button:true,speed:'tap'});
   ok(!missing.content.includes('流量') && missing.title.startsWith('实时内存') && missing.content.includes('运行 '),'Malformed live counters do not fall back to stale usage or hide uptime');
 }
 interfaces=[];tick(6);await run('sample');
 ok(saved().trafficSnapshot===null&&saved().trafficLedger.closedDown===4000000000,'Missing counters clear snapshot, retain recorded total');
 interfaces=iface('Wi-Fi',100,20);
 panel=await run('panel',{button:true,traffic:'off',view:'detail'});
 ok(!panel.content.includes('本次流量')&&!panel.content.includes('已记录累计'),'Traffic off hides both totals');

 tick(6);interfaces=iface('Wi-Fi',3000000000,200000000);mib=29;await run('sample');
 const layoutState=storage.get(STORE), layoutCalls=requests;
 panel=await run();
 ok(panel.content.startsWith('峰值 29.0 MiB · 近6分 ↑ 2.0\n运行 '),'Memory change, session peak, then uptime');
 ok(panel.content.endsWith('运行 12分 · 流量 3.20 GB') && !/网速|MB\/s|下载|上传|已记录累计/.test(panel.content),'One session total shares the uptime row without rates or direction counters');
 const overview=await run('panel',{view:'compact'});
 ok(overview.content.includes('请求') && overview.content.includes('运行 12分 · 流量 3.20 GB') && overview.content.startsWith('近6分钟'),'Compact keeps memory trends above supporting metrics');
 ok(panel.content.split('\n').length===2,'Normal glance fits two rows');
 ok(!/请求|DNS|1h均|24h峰|趋势/.test(panel.content),'Glance avoids secondary metrics');
 ok(panel.icon==='memorychip' && panel['icon-color']==='#0D9488','Healthy icon');
 ok(storage.get(STORE)===layoutState&&requests===layoutCalls,'Layout adds no data access');
 const enLayout=await run('panel',{lang:'en'});
 ok(enLayout.content.startsWith('Peak 29.0 MiB · 6m ↑ 2.0\nUp ') && enLayout.content.endsWith('Up 12m · Used 3.20 GB'),'English follows memory layout');
 const currentDetail=await run('panel',{view:'detail'});
 ok(currentDetail.content.includes('本次流量 3.20 GB\n↓ 3.00 GB · ↑ 200.00 MB') && currentDetail.content.indexOf('本次流量')>currentDetail.content.indexOf('有效样本'),'Optional network values follow memory and runtime details');
 mib=50;panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.startsWith('内存达到预警线'),'Important warning stays above details');
 ok(panel.content.includes('已记录累计'),'Detailed cumulative preserved');
 ok(!/电池电量|电量消耗|Battery energy/.test(panel.content),'No fabricated energy values');

 tick(6);mib=27;
 for (const malformed of [
   'surge_interface_in_bytes_total',
   'surge_interface_out_bytes_total{interface="Broken"}',
   'surge_interface_out_bytes_total{interface="Broken"} 0.5',
   'surge_interface_in_bytes_total{interface="Broken"} 9007199254740992'
 ]) {
   interfaces=[...iface('Wi-Fi',100,50),malformed];
   panel=await run('panel',{button:true,view:'detail'});
   ok(panel.content.includes('本次流量暂不可读')&&panel.title==='实时内存 27.0 MiB','Malformed candidate never silently omitted');
 }
 interfaces=[...iface('Wi-Fi',9007199254740991,1)];
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.includes('本次流量暂不可读'),'Sum overflow rejected');
 interfaces=[...iface('Wi-Fi','1e9','2e8').map(x=>x+'\r'),...iface('Cellular',999999999,0)];
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.includes('本次流量 2.20 GB')&&panel.content.includes('↓ 2.00 GB'),'Scientific notation and CRLF accepted');
 interfaces=iface('Wi-Fi',999999999,0);
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.content.includes('本次流量 1.00 GB'),'Unit rollover avoids 1000 MB');
 const beforeNoEpoch=storage.get(STORE);
 omitUptime=true;
 panel=await run('panel',{button:true,view:'detail'});
 omitUptime=false;
 ok(panel.content.includes('运行 暂无数据'),'Unknown live uptime not replaced by cached boot');
 ok(historyUnchanged(beforeNoEpoch),'Unknown live boot does not change stored history');
 holdEpoch=true;
 const late=run('reloaded');
 ok(typeof pendingEpoch==='function','Old reload callback held');
 holdEpoch=false;
 tick(6);boot=now;interfaces=iface('Wi-Fi',1200,200);
 await run('start');
 const newRunState=storage.get(STORE);
 pendingEpoch();await late;
 ok(storage.get(STORE)===newRunState,'Old reload cannot overwrite newer engine session');
 tick(1);await run('reloaded');
 ok(saved().reloadProbe.after===null,'Probe initially has no after observation');
 tick(19);await run('sample');
 ok(saved().reloadProbe.after===null,'Out-of-window reload delta stays unset');
 const cache=storage.get(STORE), calls=requests;
 await run();await run('panel',{view:'detail',lang:'en'});
 ok(storage.get(STORE)===cache&&requests===calls,'No new passive requests or writes');

 // Combined parser accepts arbitrary order, rejects malformed traffic independently.
 tick(6);mib=28;bans=0;interfaces=iface('Wi-Fi',1000000000,200000000);interfaceFirst=true;
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.title==='实时内存 28.0 MiB'&&panel.content.includes('本次流量 1.20 GB'),'Interface counters before gauges');
 interfaces.push('surge_interface_in_bytes_total{interface="bad"}');
 panel=await run('panel',{button:true,view:'detail'});
 ok(panel.title==='实时内存 28.0 MiB'&&panel.content.includes('本次流量暂不可读'),'Malformed early traffic still reads later gauges');
 panel=await run('panel',{button:true,traffic:'off',view:'detail'});
 ok(panel.title==='实时内存 28.0 MiB'&&!panel.content.includes('本次流量'),'Disabled traffic ignores malformed rows');
 interfaceFirst=false;interfaces=iface('Wi-Fi',100,50);
 // Callback after deadline must not even inspect the response body.
 shortDeadline=true;holdMetrics=true;
 const timed=await run('panel',{button:true});
 holdMetrics=false;shortDeadline=false;
 ok(timed.content.includes('实时读取失败'),'Deadline fallback rendered');
 let inspected=0;
 pendingMetrics(null,{status:200},{get content(){inspected++;return metrics();}});
 ok(inspected===0,'Late response skips parsing completely');
 // A delayed speed read must not present a prior session as live.
 holdSpeed=true;
 const slowPanel=run('panel',{button:true,speed:'tap',view:'detail'});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 holdSpeed=false;tick(6);boot=now;mib=24;await run('start');
 const newer=storage.get(STORE);
 pendingSpeed();panel=await slowPanel;
 ok(panel.title==='内存 24.0 MiB'&&panel.content.includes('运行会话已变化'),'New session beats delayed live snapshot');
 ok(!panel.content.includes('MB/s')&&storage.get(STORE)===newer,'Discard obsolete speed and keep state read-only');
 const passiveCalls=requests, passiveState=storage.get(STORE);
 await run();await run('panel',{view:'detail',lang:'en'});
 ok(requests===passiveCalls&&storage.get(STORE)===passiveState,'Passive rendering still has zero I/O writes or requests');

 {
 // v4.6: absent optional values do not inflate JSON; legitimate zero remains.
 tick(6);bans=null;dns=NaN;active=NaN;interfaces=iface('Wi-Fi',500,100);
 await run('sample');
 let last=saved().samples.at(-1);
 ok(!('bans' in last)&&!('dns' in last)&&!('active' in last),'Missing optional metrics omitted from cache');
 const oldShape={...last,bans:null,dns:null,active:null};
 const perPoint=JSON.stringify(oldShape).length-JSON.stringify(last).length;
 ok(perPoint===37,'Sparse sample removes 37 ASCII bytes when all three optional gauges absent');
 const sparsePanel=await run('panel',{view:'detail'});
 const sparseState=storage.get(STORE);
 const legacy=saved();Object.assign(legacy.samples.at(-1),{bans:null,dns:null,active:null});
 storage.set(STORE,JSON.stringify(legacy));
 const legacyPanel=await run('panel',{view:'detail'});
 ok(sparsePanel.title===legacyPanel.title&&sparsePanel.content===legacyPanel.content,'Null and absent legacy fields render identically');
 storage.set(STORE,sparseState);
 bans=0;dns=0;active=0;tick(6);dns=0;await run('sample');
 last=saved().samples.at(-1);
 ok(last.bans===0&&last.dns===0&&last.active===0,'Real zero gauges preserved');
 const identical=storage.get(STORE), sameWrites=writes;
 await run('sample');
 ok(writes===sameWrites&&storage.get(STORE)===identical,'Exact duplicate sample skips serialization/write');
 interfaces=iface('Wi-Fi',501,100);await run('sample');
 ok(writes===sameWrites+1&&saved().trafficSnapshot.down===501,'Changed counter at same timestamp still saved');
 mib=25;await run('sample');
 ok(saved().samples.at(-1).v===25,'Changed memory at same timestamp still saved');
 // Retry after startup failure is unnecessary once a newer sampler succeeds.
 tick(6);failOnce=true;holdRetry=true;
 const retry=run('start');
 for(let i=0;i<8&&!pendingRetry;i++)await Promise.resolve();
 ok(typeof pendingRetry==='function','Startup retry waiting');
 holdRetry=false;tick(1);await run('sample');
 const afterNew=storage.get(STORE), retryCalls=requests, retryWrites=writes;
 pendingRetry();await retry;
 ok(requests===retryCalls&&writes===retryWrites&&storage.get(STORE)===afterNew,'Superseded retry makes no second API request or write');
 // Metrics obtained before a new boot must not inherit fallback boot timestamp.
 tick(6);omitUptime=true;holdEpochRead=true;pendingEpoch=null;
 const beforeBoot=storage.get(STORE), beforeBootWrites=writes;
 const mixed=run('sample');
 for(let i=0;i<8&&!pendingEpoch;i++)await Promise.resolve();
 ok(typeof pendingEpoch==='function','Fallback traffic API held');
 tick(1);boot=now;pendingEpoch();await mixed;
 omitUptime=false;holdEpochRead=false;
 ok(writes===beforeBootWrites&&storage.get(STORE)===beforeBoot,'Reject metrics read before returned boot');
 // Passive panel uses a synchronous cache path and no HTTP requests or writes.
 const passiveBefore=requests, writeBefore=writes;
 await run();await run('panel',{view:'detail',lang:'en'});
 ok(requests===passiveBefore&&writes===writeBefore,'Passive panel remains read-only and offline');
 }
 {
 // The installed module, all four entry points and the runtime must agree.
 ok(/^#!name=Surge Monitor$/m.test(moduleText) && !/\bXY_/i.test(moduleText),'Simple module and entry names');
 ok(source.includes("const VERSION = '"+version+"'") && !source.includes('Surge Monitor Pro'),'Runtime uses module name and version');
 const scripts=moduleText.split('[Script]')[1].trim().split('\n');
 const ids=scripts.map(line=>line.split(' = ')[0]);
 const panelLine=moduleText.split('[Panel]')[1].trim().split('\n')[0];
 const expected='https://raw.githubusercontent.com/xytxg/test/main/Surge/scripts/'+scriptFile;
 ok(scripts.length===4 && new Set(ids).size===4 && scripts.every(line=>line.includes('script-path='+expected+',script-update-interval=-1,')),'Four immutable script URLs');
 ok(ids.every(id=>id.startsWith('SurgeMonitor')) && panelLine.startsWith(ids[0]+' = ') && panelLine.includes('script-name='+ids[0]+',update-interval=60'),'Panel bound to generic script');
 ok(scripts[0].includes('type=generic,') && scripts[1].includes('type=cron,cronexp="*/6 * * * *",wake-system={{{wake}}}'),'Cadence and configurable wake preserved');
 ok(scripts[2].includes('event-name=engine-started') && scripts[3].includes('event-name=profile-reloaded'),'Event triggers preserved');
 const declared=moduleText.match(/^#!arguments=(.+)$/m)[1].split(',').map(s=>s.split(':')[0]);
 const used=new Set(Array.from(moduleText.matchAll(/\{\{\{(\w+)\}\}\}/g),m=>m[1]));
 ok(declared.length===used.size && declared.every(k=>used.has(k)),'All parameter names and placeholders agree');
 }

 {
 // A full v4.6 installation with two runs, a cumulative balance and sparse rows.
 tick(6);boot=now-2*86400000;mib=28;dns=100;active=12;bans=0;status=200;
 interfaces=iface('Wi-Fi',3000000000,200000000);
 const points=Array.from({length:240},(_,i)=>({
   t:now-(239-i)*360000, v:i===0?83:i===5?41:i===239?28:27.25,
   ...(i%2?{active:i%7}:{}),...(i%3?{dns:0}:{}),...(i%5?{bans:0}:{})
 }));
 const ledger={epoch:boot,down:3000000000,up:200000000,closedDown:6000000000,closedUp:100000000};
 const legacyValue=JSON.stringify({
   schema:3,epoch:boot,runs:[{from:points[0].t,__version:ver,__build:'4499',__system:os},
     {from:points[3].t,__version:ver,__build:build,__system:os}],
   samples:points,lastSuccess:now,lastAttempt:now,high:41,low:27.25,reloadCount:7,
   trafficSnapshot:{t:now,down:ledger.down,up:ledger.up},trafficLedger:ledger
 });
 storage.clear();storage.set(LEGACY,legacyValue);
 const startWrites=writes, startRequests=requests;
 const oldPanel=await run(), oldDetail=await run('panel',{view:'detail'});
 ok(oldPanel.content.includes('峰值 41.0 MiB') && oldPanel.content.endsWith(' · 流量 3.20 GB') && oldDetail.content.includes('本次流量 3.20 GB') && oldDetail.content.includes('已记录累计 9.30 GB'),'Upgrade preserves run peak and recorded totals before first sample');
 ok(writes===startWrites && requests===startRequests && !storage.has(STORE),'No migration or requests from passive reads');
 ok(oldDetail.content.includes('24h峰 41.0') && oldDetail.content.includes('上个 Build 4499'),'Historical peaks isolated from earlier run');
 await run('panel',{button:true});
 ok(storage.has(STORE) && saved().samples.length===240 && storage.get(LEGACY)===legacyValue,'Refresh migrates all legacy points without touching the old key');
 storage.delete(STORE); // Repeat from the original state to test a failed scheduled migration.
 tick(6);rejectWrite=true;await run('sample');rejectWrite=false;
 ok(!storage.has(STORE) && storage.get(LEGACY)===legacyValue,'Failed write preserves legacy cache');
 const migrationWrites=writes;
 await run('sample');
 const encoded=storage.get(STORE), packed=JSON.parse(encoded), decoded=saved();
 ok(writes===migrationWrites+1 && storage.get(LEGACY)===legacyValue && packed.schema===4,'One new-key write, rollback state intact');
 ok(packed.samples.length===6 && JSON.parse(packed.history).length===234*5,'Archive split preserves six recent samples');
 ok(JSON.stringify(decoded.samples.slice(0,-1))===JSON.stringify(points.slice(1)),'All retained timestamps, memory, missing fields and zeros survive migration');
 ok(decoded.reloadCount===7 && decoded.trafficLedger.closedDown===ledger.closedDown && decoded.trafficLedger.closedUp===ledger.closedUp,'Counters and ledger preserved');
 ok(Buffer.byteLength(encoded)<Buffer.byteLength(legacyValue),'Full migrated record uses fewer bytes');
 const readsBefore=readKeys.length, parsesBefore=parses, r0=requests, w0=writes;
 panel=await run();
 ok(readKeys.length===readsBefore+1 && readKeys.at(-1)===STORE && parses===parsesBefore+1,'Glance uses one read and skips archive decode');
 ok(requests===r0 && writes===w0 && panel.content.split('\n').length===2,'Full cache stays two lines and read-only');
 const overview=await run('panel',{view:'compact'});
 ok(parses===parsesBefore+3 && overview.content.includes('24h峰 41.0') && overview.content.includes('重载 7 次'),'Compact decodes older values for peak and retains reload count');
 const full=await run('panel',{view:'detail'});
 ok(full.content.includes('有效样本 240/240') && full.content.includes('已记录累计 9.30 GB') && full.content.includes('上个 Build 4499'),'Details include full sample count and historical build');
 storage.set(LEGACY,'bad data');
 ok((await run()).content===panel.content,'New cache wins without a legacy lookup');
 readError=true;await run('sample');readError=false;
 ok(writes===w0 && storage.get(STORE)===encoded,'Storage access failure never resets saved state');
 storage.set(STORE,JSON.stringify({...packed,history:'not-json'}));
 ok((await run()).title===panel.title && (await run('panel',{view:'detail'})).content.includes('有效样本 6/240'),'Broken older rows do not hide valid recent readings');
 storage.set(STORE,JSON.stringify({...packed,trafficSnapshot:{...packed.trafficSnapshot,t:now-1}}));
 ok(!(await run('panel',{view:'detail'})).content.includes('本次流量 3.20 GB'),'Mismatched memory and traffic snapshots never displayed together');
 ok(!(await run()).content.includes('流量'),'Glance rejects mismatched traffic timestamps as well');
 storage.set(STORE,encoded);
 speedData={in:12800000,out:2400000};
 const optionalBefore=speedCalls, memoryBefore=requests;
 const live=await run('panel',{button:true,speed:'tap'});
 ok(live.content.split('\n').length===2 && live.content.includes('近30分') && live.content.includes('峰值 41.0 MiB') && live.content.endsWith(' · 流量 3.20 GB'),'Session peak outside six-point window remains visible alongside usage on refresh');
 ok((await run()).content===panel.content && historyUnchanged(encoded),'Real-time memory does not overwrite background samples');
 const wider=await run('panel',{button:true,speed:'tap',view:'compact'});
 ok(wider.content.includes('24h峰 41.0') && wider.content.includes(' · 流量 3.20 GB') && !/网速|MB\/s/.test(wider.content),'Compact view retains full memory history without rates');
 ok(requests===memoryBefore+2 && speedCalls===optionalBefore,'Two memory taps make two requests total');
 mib=43;
 const higher=await run('panel',{button:true,speed:'tap'});
 ok(higher.title==='实时内存 43.0 MiB' && higher.content.includes('峰值 43.0 MiB') && saved().high===43 && saved().highAt===now,'Manual high is recorded with its observation time');
 mib=28;
 const network=await run('panel',{view:'detail',button:true,speed:'tap'});
 ok(network.content.includes('↓ 3.00 GB') && network.content.includes('12.8 MB/s') && speedCalls===optionalBefore+1,'Explicit detail refresh still supports speed and counters');
 const idleTraffic=await run('panel',{traffic:'off'});
 ok(!idleTraffic.content.includes('GB') && idleTraffic.content.includes('运行 ') && idleTraffic.content.includes('刚刚更新'),'Traffic toggle keeps uptime and freshness');
 const offRefresh=await run('panel',{button:true,traffic:'off',speed:'tap'});
 ok(!offRefresh.content.includes('流量') && offRefresh.content.includes('运行 '),'Traffic switch respected on a manual refresh');
 storage.set(STORE,encoded);
 const savedClock=now;
 now+=7*60000;
 const delayedSample=await run();
 ok(delayedSample.content.includes('运行 2天 · 流量 3.20 GB') && delayedSample.title.includes('7分钟前') && delayedSample.content.split('\n').length===2,'Long uptime stays compact and flags delayed sampling');
 now=savedClock;
 const multiDay={...packed,epoch:now-(123*24*60+23*60+58)*60000};
 storage.set(STORE,JSON.stringify(multiDay));
 const longPanel=await run();
 ok(longPanel.content.endsWith('运行 123天23小时 · 流量 3.20 GB') && longPanel.content.split('\n').length===2,'Long sessions cap the footer at days and hours');
 storage.set(STORE,encoded);
 speedData={in:999999,out:999.9};
 const rounded=await run('panel',{button:true,speed:'tap',view:'detail'});
 ok(rounded.content.includes('↓ 1.00 MB/s · ↑ 1.00 KB/s'),'Rounding carries over both rate unit boundaries');
 const warning=await run('panel',{warn:25});
 ok(warning.content.startsWith('内存达到预警线 25 MiB') && warning.icon==='exclamationmark.triangle.fill','Custom threshold is applied to cached values');

 // A late optional response cannot overwrite a newer observation in the same run.
 holdSpeed=true;pendingSpeed=null;
 const delayed=run('panel',{button:true,speed:'tap',view:'detail'});
 for(let i=0;i<8;i++)await Promise.resolve();
 holdSpeed=false;tick(6);mib=31;await run('sample');
 const recentValue=storage.get(STORE);
 pendingSpeed();panel=await delayed;
 ok(panel.title==='内存 31.0 MiB' && !panel.content.includes('/s') && panel.content.includes('较新的后台采样'),'Newer same-session sample supersedes old live result');
 ok(storage.get(STORE)===recentValue,'Superseded panel cannot write');
 status=403;tick();await run('sample');
 const memoryFault=await run('panel',{button:true,speed:'tap'});
 ok(memoryFault.title.startsWith('历史内存') && !/网速|流量|峰值|近30分|MB\/s/.test(memoryFault.content),'A failed refresh never presents cached values as live or adds network information');
 const fault=await run('panel',{button:true,speed:'tap',view:'detail'});
 ok(fault.title.startsWith('历史内存') && fault['icon-color']==='#E5484D' && fault.content.includes('历史流量'),'Read failures label cached values');
 ok(fault.content.match(/密钥或权限异常/g)?.length===1 && fault.content.includes('实时 ↓'),'Identical failures appear once and rates are labelled');
 status=200;tick();await run('sample');
 const afterRecovery=await run();
 ok(afterRecovery.content.includes('采样已恢复') && afterRecovery['icon-color']==='#0D9488','Recovery restores healthy state');
 tick(19);const stalePanel=await run();
 ok(stalePanel.icon==='clock' && stalePanel.content.includes('当时运行') && stalePanel.content.includes('采样已过期') && !stalePanel.content.includes('流量'),'Expired uptime stops at the last known sample');
 const expiring=await run('panel',{view:'detail'});
 ok(!expiring.content.includes('240/240'),'Partial age pruning applies to archived records');
 ok(!logs.some(line=>line.includes('test-key')),'No API key in runtime logs');
 }
 // Reproduce the v5.0.2 rollback with a live read between two scheduled samples.
 async function series(values, gap=6){
   storage.clear();tick(60);boot=now;status=200;bad=false;os='iOS';ver='6.100.0';build='4063';
   dns=140;active=18;bans=0;interfaces=iface('Wi-Fi',3000000000,200000000);
   for(let i=0;i<values.length;i++){
     if(i)tick(gap);
     mib=values[i];
     await run(i?'sample':'start');
   }
 }
 {
 await series([26,27,31.2,29,28.8]);
 const at24=await run();
 ok(at24.content.includes('近24分 ↑ 2.8') && !at24.content.includes('30分'),'24 minutes of data uses a 24-minute label');
 const at24Detail=await run('panel',{view:'detail'});
 ok(at24Detail.content.includes('DNS 近24分钟') && at24Detail.content.includes('近24分钟 ↑ 2.8 MiB'),'Memory and DNS use actual spans');
 tick(6);mib=28.6;await run('sample');
 const prior=storage.get(STORE), baseline=await run();
 ok(baseline.content.startsWith('峰值 31.2 MiB · 近30分 ↑ 2.6\n运行 30分 · 流量 3.20 GB'),'Glance has two balanced lines');
 const req=requests, w=writes, sp=speedCalls;
 tick(1);mib=36.8;interfaces=iface('Wi-Fi',3000000000,450000000);
 const peakTime=now;
 const tappedPanel=await run('panel',{button:true,speed:'tap'});
 ok(tappedPanel.title==='实时内存 36.8 MiB' && tappedPanel.content.includes('峰值 36.8 MiB · 近31分 ↑ 10.8'),'Live rise uses actual 31-minute interval');
 ok(!tappedPanel.content.includes('持续上涨'),'A solitary manual spike never creates a sustained rise');
 ok(requests===req+1 && writes===w+1 && speedCalls===sp && historyUnchanged(prior),'One refresh writes only the current snapshot and counters without appending samples');
 tick(1);
 const auto=await run();
 ok(auto.title==='内存 36.8 MiB' && auto.content.includes('峰值 36.8 MiB') && auto.content.endsWith('3.45 GB'),'Next automatic view retains manual memory, peak and traffic');
 ok(requests===req+1 && writes===w+1 && speedCalls===sp,'Rendering a retained reading is read-only and offline');
 ok(saved().manual.t===peakTime && saved().highAt===peakTime && saved().samples.length===6,'Peak time independent of the scheduled series');
 const at32Detail=await run('panel',{view:'detail'});
 const localTime=new Date(peakTime);
 const hhmm=[localTime.getHours(),localTime.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':');
 ok(at32Detail.content.includes('本次峰值 36.8 MiB · ') && at32Detail.content.includes(hhmm),'Peak timestamp uses observation time');
 ok(at32Detail.content.includes('24h均 28.4 · 最低 26.0 MiB') && at32Detail.content.includes('24h峰 31.2 MiB'),'Background 24-hour values ignore a live outlier');
 const at32English=await run('panel',{view:'detail',lang:'en'});
 ok(at32English.content.includes('24h avg 28.4 · min 26.0 MiB') && at32English.content.includes('Session peak 36.8 MiB') && !/[\u3400-\u9fff]/.test(at32English.content),'English statistics and time');
 tick(6);
 const delayed=await run();
 ok(delayed.title.endsWith('7分钟前') && delayed.content.split('\n').length===2,'A delayed sampler never adds a third normal row');
 mib=36.8;await run('panel',{button:true});
 ok(saved().highAt===peakTime,'Equal peaks keep the first timestamp');
 tick(1);mib=26.5;await run('panel',{button:true});
 ok(saved().highAt===peakTime && (await run()).title==='内存 26.5 MiB' && historyUnchanged(prior),'Manual drops update memory but leave peak and samples intact');
 tick(3);mib=29;interfaces=iface('Wi-Fi',3000000000,500000000);await run('sample');
 const scheduled=await run();
 ok(!saved().manual && saved().samples.length===7 && scheduled.title==='内存 29.0 MiB' && scheduled.content.endsWith('3.50 GB'),'Next real sample retires the manual snapshot');
 ok(scheduled.content.includes('峰值 36.8 MiB') && saved().highAt===peakTime,'Session peak survives a lower cron sample');
 const intact=storage.get(STORE);
 tick(1);rejectWrite=true;mib=43;
 const lost=await run('panel',{button:true});rejectWrite=false;
 ok(lost.content.includes('本次读数未保存') && storage.get(STORE)===intact,'Manual write failure is visible and cannot replace old state');
 const badSaved=JSON.parse(intact);
 badSaved.manual={t:now+60000,v:999,epoch:boot};
 storage.set(STORE,JSON.stringify(badSaved));
 ok((await run()).title===scheduled.title,'Future manual data ignored');
 badSaved.manual={t:now,v:888,epoch:boot-180000};
 storage.set(STORE,JSON.stringify(badSaved));
 ok((await run()).title===scheduled.title,'Other-session manual data ignored');
 badSaved.manual={t:now-120000,v:777,epoch:boot};
 storage.set(STORE,JSON.stringify(badSaved));
 ok((await run()).title===scheduled.title,'Older manual sample cannot mask newer cron');
 storage.set(STORE,intact);
 tick(1441);mib=25;await run('sample');tick(6);mib=27;await run('sample');
 const nextDay=await run('panel',{view:'detail'});
 ok(nextDay.content.includes('24h均 26.0 · 最低 25.0 MiB') && nextDay.content.includes('24h峰 27.0 MiB'),'Day summary expires previous-day points');
 ok(nextDay.content.includes('本次峰值 36.8 MiB') && saved().highAt===peakTime,'Same-run peak remains beyond 24h');
 tick(6);boot=now;mib=22;interfaces=iface('Wi-Fi',1000,50);
 await run('panel',{button:true});
 ok(saved().high===22 && saved().highAt===now && (await run()).content.startsWith('峰值 22.0 MiB\n'),'New session detected by a tap resets the peak and trend');
 tick(6);mib=24;await run('sample');tick(6);mib=26;await run('sample');
 const newSession=await run('panel',{view:'detail'});
 ok(newSession.content.includes('24h均 25.0 · 最低 24.0 MiB') && !newSession.content.includes('36.8 MiB'),'No cross-session daily contamination');
 }
 {
 await series([22,22,22,22,22,34]);
 ok(!(await run()).content.includes('持续上涨'),'A single large step after a plateau is not sustained growth');
 await series([22,22.2,22.4,22.6,22.8,34]);
 ok(!(await run()).content.includes('持续上涨'),'Growth dominated by a single jump is filtered');
 await series([22,25,28,24,29,34]);
 ok(!(await run()).content.includes('持续上涨'),'A substantial intervening decline breaks the rise');
 await series([22,24.5,27,29.5,32,34.5]);
 ok((await run()).content.startsWith('内存持续上涨 +12.5 MiB'),'Consistent rising memory triggers an early warning');
 await run('reloaded');
 ok(!(await run()).content.includes('持续上涨'),'A reload establishes a new alert window');
 await series([22,26,30,34],12);
 ok((await run()).content.includes('持续上涨') && (await run('panel',{growth:20})).content.includes('近36分'),'Four real samples across 36 minutes are enough at a slower cadence');
 await series([22,26,30,34],14);
 ok(!(await run()).content.includes('持续上涨'),'A missed interval cannot be used to infer continuous growth');
 }
 {
 await series([28,28.1,28,28.3,28.2,28]);
 const stable=storage.get(STORE), t0=now, r=requests, w=writes;
 tick(6);await run('sample',{adaptive:true});
 ok(requests===r && writes===w && storage.get(STORE)===stable,'Stable opt-in cron skips a poll and a write');
 tick(6);interfaces=iface('Wi-Fi',3300000000,250000000);await run('sample',{adaptive:true});
 ok(requests===r+1 && writes===w+1 && saved().lastSuccess===now && (await run()).content.includes('3.55 GB'),'The next 12-minute reading is mandatory and captures interface totals');
 const startCalls=requests, startWrites=writes;
 for(let i=0;i<10;i++){tick(6);await run('sample',{adaptive:true});}
 ok(requests-startCalls===5 && writes-startWrites===5,'A stable simulated hour uses five polls and writes');
 const regular=requests;
 for(let i=0;i<10;i++){tick(6);await run('sample');}
 ok(requests-regular===10,'Normal default stays at ten polls per hour');
 async function requiresPoll(label,modify=()=>{},opts={}){
   const data=JSON.parse(stable);modify(data);
   storage.set(STORE,JSON.stringify(data));
   now=t0+360000;
   const before=requests;
   await run('sample',{adaptive:true,...opts});
   ok(requests===before+1,label);
 }
 await requiresPoll('Near-threshold memory never skips',()=>{},{warn:30});
 await requiresPoll('High variance never skips',data=>{data.samples[2].v=35;});
 await requiresPoll('A recent reload prevents a skip',data=>{data.lastReload=t0-60000;});
 await requiresPoll('Failure forces a recovery attempt',data=>{data.failures=1;data.lastError='HTTP API 服务暂不可用';});
 await requiresPoll('A recent recovery prevents a skip',data=>{data.lastRecovered=t0;});
 await requiresPoll('A ban prevents a skip',data=>{data.samples.at(-1).bans=1;});
 await requiresPoll('Version changes bypass adaptive mode',data=>{data.runs.at(-1).__build='4000';});
 await requiresPoll('A manual refresh forces the next scheduled observation',data=>{data.manual={t:t0+1,v:28,epoch:boot};});
 const beforeStart=requests;
 storage.set(STORE,stable);now=t0+360000;boot=now;
 await run('start',{adaptive:true});
 ok(requests===beforeStart+1 && saved().lastRestart===boot,'Engine start always samples immediately');
 ok(moduleText.includes('adaptive:false') && /type=cron,.*adaptive=\{\{\{adaptive\}\}\}.*warn_mib=\{\{\{warn_mib\}\}\}.*growth_mib=\{\{\{growth_mib\}\}\}/.test(moduleText),'Opt-in setting and thresholds reach cron');
 }
 {
 // Delay a metrics response itself (not only optional speed) across a fresher read.
 await series([28,29,30]);
 tick(1);mib=40;const oldBody=metrics();
 holdMetrics=true;
 const delayed=run('panel',{button:true});holdMetrics=false;
 tick(0.01);mib=32;await run('panel',{button:true});
 const latest=storage.get(STORE);pendingMetrics(null,{status:200},oldBody);
 const late=await delayed;
 ok(late.title==='内存 32.0 MiB' && late.content.includes('较新的读数') && storage.get(STORE)===latest,'Late older tap cannot replace a newer tap or its peak');
 tick(0.01);holdMetrics=true;const oldCron=run('sample');holdMetrics=false;
 tick(0.01);mib=33;await run('panel',{button:true});
 const fresh=storage.get(STORE);
 pendingMetrics(null,{status:200},oldBody);await oldCron;
 ok(storage.get(STORE)===fresh && saved().high===33,'Old cron response does not roll back a tap');
 ok(!storage.get(STORE).includes('test-key') && !logs.join('').includes('test-key'),'Credentials stay out of both storage and logs');
 }
 console.log('Surge Monitor v'+version+': '+checks+' assertions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
