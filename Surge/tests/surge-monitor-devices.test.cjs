/* Exercise the shipped parameter tables and script declarations end to end.
 * Run with Node.js 18+ from any working directory. No network or packages. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {Script} = require('node:vm');

const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const version = read('Surge-Monitor-Pro.sgmodule').match(/^#!version=(.+)$/m)[1];
const file = 'surge-monitor-v' + version + '.js';
const runtime = new Script(read('scripts/' + file), {filename:file});
const minute = 60000;
const dots = /[\u2800-\u28ff]+/u;
const modules = {};
for (const name of ['iOS', 'Mac', 'Pro']) {
  const source = read('Surge-Monitor-' + name + '.sgmodule');
  const entries = source.match(/^#!arguments=(.+)$/m)[1].split(',');
  const defaults = Object.fromEntries(entries.map(item => {
    const [key, value = ''] = item.split(':');
    return [key, value];
  }));
  const lines = source.split('[Script]')[1].trim().split('\n');
  modules[name] = {source, defaults, lines};
  test(name + ' module matches the pinned runtime and declares every placeholder once', () => {
    assert.equal(source.match(/^#!version=(.+)$/m)[1], version);
    assert.equal(entries.length, Object.keys(defaults).length);
    const refs = new Set(Array.from(source.matchAll(/\{\{\{(\w+)\}\}\}/g), m => m[1]));
    assert.deepEqual(refs, new Set(Object.keys(defaults)));
    if (name === 'Pro') assert.doesNotMatch(source, /#!requirement=/);
    else assert.ok(source.includes("#!requirement=SYSTEM=='" + (name === 'Mac' ? 'macOS' : 'iOS') + "'"));
    assert.equal(lines.length, 4);
    assert.equal(new Set(lines.map(s => s.split(' = ')[0])).size, 4);
    assert.match(lines[0], /^SurgeMonitor = type=generic,/);
    assert.match(lines[1], /type=cron,cronexp="\*\/6 \* \* \* \*"/);
    assert.equal(lines[1].includes('wake-system='), name !== 'Mac');
    assert.match(lines[2], /event-name=engine-started/);
    assert.match(lines[3], /event-name=profile-reloaded/);
    for (const line of lines) {
      assert.ok(line.includes('/xytxg/test/main/Surge/scripts/' + file + ',script-update-interval=-1,'));
      const params = new URLSearchParams(line.split('argument=')[1]);
      assert.equal(new Set(params.keys()).size, Array.from(params.keys()).length);
      if (params.get('mode') === 'reloaded') assert.equal(params.has('api_key'), false);
      else assert.ok(['api_key','api_port','growth_mib','warn_mib','traffic'].every(k => params.has(k)));
    }
  });
}

function fixture(name, system = name === 'Mac' ? 'macOS' : 'iOS') {
  const module = modules[name];
  const clock = new Date(2026, 11, 14, 11, 0).getTime();
  const d = {
    now:clock, boot:clock - 90 * minute, memory:30, active:17, dns:425, status:200,
    net:[['Wi-Fi', 1200000000, 100000000], ['Cellular', 80000000, 20000000]],
    reads:0, writes:0, calls:[], alerts:[], logs:[], store:null,
    options:{}, failWrite:false, missingNotifier:false, noEpoch:false
  };
  class Clock extends Date {
    constructor(...a) { super(...(a.length ? a : [d.now])); }
    static now() { return d.now; }
  }
  function metrics() {
    return [
      'surge_memory_bytes ' + Math.round(d.memory * 1048576),
      d.noEpoch ? '' : 'surge_uptime_seconds ' + Math.floor((d.now - d.boot) / 1000),
      'surge_active_requests ' + d.active, 'surge_dns_cache_entries ' + d.dns,
      'surge_active_bans 0',
      ...d.net.flatMap(([key,down,up]) => [
        'surge_interface_in_bytes_total{interface="' + key + '"} ' + down,
        'surge_interface_out_bytes_total{interface="' + key + '"} ' + up
      ])
    ].join('\n');
  }
  d.run = async (mode, extra = {}, tapped = false) => {
    const declaration = module.lines.find(line => line.includes('argument=mode=' + mode + '&'));
    const params = {...module.defaults, api_key:'local-only', ...d.options, ...extra};
    const argument = declaration.split('argument=')[1].replace(/\{\{\{(\w+)\}\}\}/g, (_, key) => params[key]);
    let completions = 0;
    const result = await new Promise((done, reject) => {
      const timer = setTimeout(() => reject(new Error('Missing $done for ' + mode)), 1500);
      runtime.runInNewContext({
        Date:Clock, setTimeout, clearTimeout, console:{log:m => d.logs.push(m)},
        $environment:{system,'surge-build':'4701','surge-version':'6.13.0'},
        $argument:argument, $event:{name:'profile-reloaded'},
        $trigger:tapped ? 'button' : mode === 'panel' ? 'auto-interval' : undefined,
        $notification:d.missingNotifier ? undefined : {post:(...a) => d.alerts.push(a)},
        $persistentStore:{
          read:key => { d.reads++; return key === 'surge_monitor_v4' ? d.store : null; },
          write:(value,key) => {
            assert.equal(key, 'surge_monitor_v4');
            if (d.failWrite) return false;
            d.store = value;
            d.writes++;
            return true;
          }
        },
        $httpClient:{get:(o,cb) => {
          d.calls.push(o.url);
          assert.equal(o['auto-redirect'], false);
          assert.equal(o.headers['X-Key'], params.api_key);
          cb(null, {status:d.status}, metrics());
        }},
        $httpAPI:(method,path,data,cb) => {
          d.calls.push(method + ' ' + path);
          if (path === '/v1/metrics') cb(metrics());
          else if (path === '/v1/traffic') cb(d.noEpoch ? {} : {startTime:d.boot / 1000});
          else cb({error:'unsupported'});
        },
        $done:result => { completions++; clearTimeout(timer); done(result); }
      }, {timeout:1000});
    });
    assert.equal(completions, 1);
    return result;
  };
  d.panel = options => d.run('panel', options);
  d.tap = options => d.run('panel', options, true);
  d.sample = (value, step = 6) => { d.now += step * minute; d.memory = value; return d.run('sample'); };
  d.state = () => JSON.parse(d.store);
  return d;
}

test('independent defaults, runtime detection, short and desktop panels', async () => {
  for (const [tag, os] of [['Mac','macOS'],['iOS','iOS'],['Pro','macOS'],['Pro','iOS']]) {
    const mac = os === 'macOS', d = fixture(tag, os);
    const empty = await d.panel();
    assert.equal(empty.icon, 'clock');
    await d.run('start');
    assert.doesNotMatch((await d.panel()).content, dots);
    for (let i = 1; i <= 10; i++) await d.sample(30 + i * 0.4);
    const baseline = [d.writes, d.calls.length, d.reads];
    const p = await d.panel();
    assert.deepEqual([d.writes, d.calls.length, d.reads], [baseline[0], baseline[1], baseline[2]+1]);
    assert.equal(p.title, '内存 34.0 MiB');
    assert.equal(p['icon-color'], mac ? '#4072DE' : '#0D9488');
    assert.equal(p.content.split('\n').length, mac ? 4 : 3);
    assert.match(p.content, mac ? /近60分钟 ↑ 4.0 MiB/ : /近30分钟 ↑ 2.0 MiB/);
    assert.match(p.content, mac ? /距预警 222.0 MiB/ : /距预警 11.0 MiB/);
    assert.equal(p.content.match(dots)[0].length, mac ? 11 : 8);
    assert.equal(p.content.includes('请求 17 · DNS 425'), mac);
    assert.match(p.content, /运行 2小时30分 · 流量 1.40 GB$/);
    assert.doesNotMatch(p.content, /网速|MB\/s|版本/);
    const alt = await d.panel({chart:'off',accent:'violet',lang:'en'});
    assert.doesNotMatch(alt.content, dots);
    assert.doesNotMatch(alt.title+alt.content, /[\u3400-\u9fff]/);
    assert.equal(alt['icon-color'], '#8057D5');
    assert.equal((await d.panel({accent:'constructor'}))['icon-color'], p['icon-color']);
    assert.equal((await d.panel({view:'glance'})).content.split('\n').length, 2);
    await d.sample(50);
    assert.equal((await d.panel()).content.includes('达到预警线'), !mac);
    assert.equal(d.alerts.length, 0);
  }
});

test('expand is one real refresh, one write, no speed call, no change to the sampled series', async () => {
  for (const tag of ['Mac','iOS']) {
    const d = fixture(tag);
    for (let i = 1; i <= 20; i++) {
      d.active = i === 12 ? 98 : 17;
      await d.sample(i + 19);
    }
    const before = d.state(), calls = d.calls.length, writes = d.writes;
    d.memory = 42;
    d.now += minute;
    const p = await d.tap({warn_mib:36});
    assert.match(p.title, /实时内存 42.0/);
    assert.match(p.content, /24h P95 38.0 MiB · 预警 4\/20/);
    assert.match(p.content, /峰值 42.0 MiB/);
    assert.equal(p.content.includes('Wi-Fi 1.30 GB · 蜂窝 100.00 MB'), tag === 'iOS');
    assert.equal(p.content.includes('1h 峰 98'), tag === 'Mac');
    assert.deepEqual(d.state().samples, before.samples);
    assert.equal(d.state().history, before.history);
    assert.equal(d.calls.length, calls + 1);
    assert.equal(d.writes, writes + 1);
    assert.equal(d.alerts.length, 0);
    assert.doesNotMatch((await d.panel()).content, /P95/);
    assert.doesNotMatch((await d.tap({tap:'refresh'})).content, /P95/);
    const en = await d.panel({view:'report',lang:'en'});
    assert.match(en.content, /24h P95/);
    assert.doesNotMatch(en.title+en.content, /[\u3400-\u9fff]/);
    assert.doesNotMatch(JSON.stringify([d.store,d.logs,d.alerts]), /local-only|Wi-Fi|Cellular/);
  }
});

test('no false graph across a gap, old session, stale value or failed live refresh', async () => {
  const d = fixture('iOS');
  for (const v of [31,30,32]) await d.sample(v);
  assert.match((await d.panel()).content, dots);
  await d.sample(34, 18);
  assert.doesNotMatch((await d.panel()).content, dots);
  await d.sample(36);
  await d.sample(35);
  assert.match((await d.panel()).content, /近12分钟/);
  d.now += 19 * minute;
  const stale = await d.panel();
  assert.match(stale.title, /历史内存/);
  assert.doesNotMatch(stale.content, /距预警|P95|流量/);
  assert.doesNotMatch(stale.content, dots);
  d.boot = d.now;
  await d.run('start');
  const fresh = await d.panel({view:'report'});
  assert.doesNotMatch(fresh.content, dots);
  assert.doesNotMatch(fresh.content, /P95/);
  assert.match(fresh.content, /预警 0\/1/);
  d.status = 403;
  const p = await d.tap();
  assert.match(p.content, /实时读取失败/);
  assert.doesNotMatch(p.content, /P95|今日|请求 |距预警/);
});

test('traffic tracks the local day, session totals, rollover, counter rollback and restarts', async () => {
  const d = fixture('iOS');
  d.now = new Date(2026,11,14,23,54).getTime();
  d.boot = d.now - 120 * minute;
  d.net = [['Wi-Fi',1000,0]];
  await d.run('start');
  assert.match((await d.panel({traffic:'today'})).content, /今日 1.00 KB/);
  d.net = [['Wi-Fi',1500,0]];
  d.now += 4 * minute;
  await d.tap();
  await d.tap();
  assert.equal(d.state().trafficDay.bytes,1500);
  d.now += 3 * minute;
  assert.match((await d.panel({traffic:'today'})).content, /今日 —/);
  d.net = [['Wi-Fi',1800,0]];
  await d.sample(30,0);
  assert.equal(d.state().trafficDay.bytes,0);
  assert.equal(d.state().trafficDay.previous,1500);
  for (const n of [2000,1950,2100]) { d.net = [['Wi-Fi',n,0]]; await d.sample(31); }
  assert.equal(d.state().trafficDay.bytes,300);
  d.boot = d.now + minute;
  d.net = [['pdp_ip0',100,50]];
  await d.sample(29);
  assert.equal(d.state().trafficDay.bytes,450);
  assert.match((await d.panel({view:'report'})).content, /今日 450 B · 昨日 1.50 KB/);
  assert.match((await d.panel({traffic:'total'})).content, /累计 2.25 KB/);
  assert.match((await d.panel({traffic:'on'})).content, /流量 150 B/);
  assert.match((await d.tap()).content, /蜂窝 150 B/);
  await d.sample(29, 2*1440);
  assert.equal(d.state().trafficDay.previous,null);
  assert.doesNotMatch((await d.panel({view:'report'})).content, /昨日/);
});

test('missing and disabled traffic never borrow earlier counters or query speed', async () => {
  const d = fixture('iOS');
  await d.run('start');
  d.net = [['unrecognized-network',100,23]];
  const p = await d.tap();
  assert.match(p.content, /↓ 100 B · ↑ 23 B/);
  assert.doesNotMatch(d.store, /unrecognized-network/);
  d.net = [];
  assert.match((await d.tap()).content, /本次流量暂不可读/);
  d.options.traffic = 'off';
  assert.doesNotMatch((await d.tap({view:'detail'})).content, /今日|Wi-Fi|网速|流量|累计/);
  assert.ok(d.calls.every(s => s === 'http://127.0.0.1:6171/v1/metrics'));
  const other = fixture('Pro');
  other.noEpoch = true;
  await other.run('start', {api_key:''});
  assert.equal(other.state().trafficDay,undefined);
  assert.match((await other.panel({traffic:'today'})).content, /今日 —/);
  assert.deepEqual(other.calls, ['GET /v1/metrics','GET /v1/traffic']);
});

test('opt-in notifications latch across high samples, use a recovery margin and ignore panel taps', async () => {
  const d = fixture('iOS');
  d.options.notify = 'memory';
  for (const n of [44,45,46,44,45,44]) await d.sample(n);
  assert.equal(d.alerts.length,1);
  assert.match(d.alerts[0][2], /内存达到预警线 45 MiB/);
  d.memory=30;
  await d.tap();
  await d.panel();
  assert.equal(d.alerts.length,1);
  await d.sample(41);
  assert.equal(d.alerts.length,2);
  assert.match(d.alerts[1][2], /预警解除/);
  d.failWrite = true;
  await d.sample(48);
  assert.equal(d.alerts.length,2);
  d.failWrite = false;
  await d.sample(49);
  assert.equal(d.alerts.length,3);
  d.missingNotifier = true;
  await d.sample(27);
  assert.equal(d.state().high,49);
  assert.equal(d.state().notices,undefined);
});

test('growth alert escalates once and only repeated sampling errors notify', async () => {
  const d = fixture('Mac');
  d.options = {notify:'all', growth_mib:10, warn_mib:65, lang:'en'};
  for (const n of [40,42,44,46,48,51,54]) await d.sample(n);
  assert.equal(d.alerts.length,1);
  assert.match(d.alerts[0][2], /Sustained rise/);
  await d.sample(65);
  assert.equal(d.alerts.length,2);
  d.status = 503;
  await d.sample(65);
  assert.equal(d.alerts.length,2);
  await d.sample(65);
  await d.sample(65);
  assert.equal(d.alerts.length,3);
  assert.match(d.alerts[2][2], /Sampling failures 2/);
  d.status = 200;
  await d.sample(40);
  assert.equal(d.alerts.length,4);
  assert.match(d.alerts[3][2], /alert cleared.*\nBackground sampling recovered/);
  assert.doesNotMatch(JSON.stringify(d.alerts), /local-only|[\u3400-\u9fff]/);
});

test('quiet hours respect the local clock, without replaying cleared alarms', async () => {
  const d = fixture('iOS');
  d.options = {notify:'memory', quiet:'23-7'};
  d.now = new Date(2026,11,14,22,55).getTime();
  await d.sample(46);
  await d.sample(43);
  await d.sample(49);
  assert.equal(d.alerts.length,0);
  d.now = new Date(2026,11,15,6,54).getTime();
  await d.sample(48);
  assert.equal(d.alerts.length,1);
  d.options.quiet = '7-9';
  await d.sample(30);
  await d.sample(50);
  await d.sample(28);
  d.now += 120 * minute;
  await d.sample(28);
  assert.equal(d.alerts.length,1);
});

test('only the iOS preset adapts out of the box and small changes remain visually level', async () => {
  for (const name of ['iOS','Mac','Pro']) {
    const d = fixture(name);
    for (const value of [28,28.1,28,28.2,28,28.1]) await d.sample(value);
    const original = await d.panel();
    const points = original.content.match(dots)[0];
    assert.equal(new Set(points).size,1);
    const calls = d.calls.length, writes = d.writes;
    await d.sample(28);
    const count = name === 'iOS' ? 0 : 1;
    assert.equal(d.calls.length, calls + count);
    assert.equal(d.writes, writes + count);
    await d.sample(28.1);
    assert.equal(d.calls.length, calls + count + 1);
  }
});

test('a legacy cache without daily totals stays intact until the next successful sample', async () => {
  const d = fixture('Pro');
  for (let i=0;i<12;i++) await d.sample(27 + (i%3));
  const state = d.state();
  delete state.trafficDay;
  delete state.trafficSnapshot.wifi;
  delete state.trafficSnapshot.cell;
  state.trafficLedger.closedDown = 2400000000;
  const old = JSON.stringify(state);
  d.store = old;
  assert.match((await d.panel()).content, /流量 1.40 GB/);
  assert.match((await d.panel({traffic:'today'})).content, /今日 —/);
  assert.equal(d.store, old);
  d.failWrite = true;
  await d.sample(30);
  assert.equal(d.store, old);
  d.failWrite = false;
  d.net[0][1] += 10000000;
  await d.sample(30);
  assert.equal(d.state().trafficDay.bytes, 1410000000);
  assert.equal(d.state().trafficLedger.closedDown, 2400000000);
  assert.match((await d.panel({view:'report'})).content, /预警 0\/13/);
  const summary = await d.panel({traffic:'total'});
  assert.match(summary.content, /累计 3.81 GB/);
});

test('changing devices, language or view cannot override the configured alert line', async () => {
  for (const tag of ['iOS','Mac','Pro']) {
    const d = fixture(tag);
    d.options = {warn_mib:90,notify:'memory',lang:'en',api_port:6012};
    await d.sample(89);
    assert.match((await d.panel()).content,/To limit 1.0 MiB/);
    await d.sample(90);
    for (const view of ['auto','report','glance','compact','detail']) {
      const p = await d.panel({view});
      assert.match(p.content,/Memory threshold 90 MiB/);
      assert.equal(p['icon-color'],'#FF9500');
    }
    assert.equal(d.alerts.length,1);
    assert.ok(d.calls.every(c => c === 'http://127.0.0.1:6012/v1/metrics'));
    assert.match(d.alerts[0][2],/Memory threshold 90 MiB/);
  }
});
