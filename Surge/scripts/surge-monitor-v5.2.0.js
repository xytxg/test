/*
 * Surge Monitor 5.2.0
 * Device layouts, on-demand reports and opt-in local alerts.
 * Automatic panels stay read-only. Manual readings are kept outside the history series.
 */
'use strict';

const VERSION = '5.2.0';
const STORE_KEY = 'surge_monitor_v4';
const LEGACY_KEY = 'xy_surge_monitor_pro_v3';
const GROWTH_POINTS = 6;
const ROW_WIDTH = 5; // time, memory, active requests, DNS entries, active bans
const MAX_SAMPLES = 240;
const MiB = 1048576;
const MINUTE = 60000;
const HISTORY_AGE = 1440 * MINUTE;
const MAX_SAMPLE_GAP = 12 * MINUTE;
const SAMPLE_INTERVAL = 6 * MINUTE;
const CLOCK_TOLERANCE = 30000;
const STALE_AGE = 18 * MINUTE;
const STARTED_AT = Date.now();
const args = parseArgs(typeof $argument === 'string' ? $argument : '');
const MODE = args.mode || 'panel';
const mac = args.platform === 'mac' || (args.platform !== 'ios' &&
  typeof $environment === 'object' && $environment && /^mac/i.test($environment.system));
const EN = args.lang === 'en';
function L(zh, en) { return EN ? en : zh; }
const tapped = typeof $trigger !== 'undefined' && $trigger === 'button';
const tapAction = args.tap === 'reload' || args.tap === 'expand' ? args.tap : 'refresh';
const baseView = ['auto','compact','report','detail'].includes(args.view) ? args.view : 'glance';
const VIEW = tapped && tapAction === 'expand' && baseView !== 'detail' ? 'report' : baseView;
const shortRead = VIEW === 'glance' || (VIEW === 'auto' && !mac);
const palette = {teal:'#0D9488', blue:'#4072DE', violet:'#8057D5', graphite:'#687584'};
const accent = Object.prototype.hasOwnProperty.call(palette, args.accent)
  ? palette[args.accent] : mac && VIEW !== 'glance' ? palette.blue : palette.teal;
// The session total comes from the same metrics response as memory.
// Only a detailed refresh needs a separate speed request.
const adaptive = args.adaptive === 'true';
const trafficEnabled = args.traffic !== 'off';
const speedEnabled = trafficEnabled && VIEW === 'detail' && args.speed !== 'off';
const diagnosticsEnabled = args.diagnostics === 'true' && VIEW === 'detail';
const warnMiB = limitInt(args.warn_mib, mac ? 256 : 45, 1, 65536);
const growthMiB = limitInt(args.growth_mib, mac ? 32 : 10, 1, 4096);
const apiKey = String(args.api_key || '').trim();
const apiPort = limitInt(args.api_port, 6171, 1, 65535);

// Opening the panel after its refresh interval needs no asynchronous work.
if (MODE === 'panel' && !tapped) {
  try {
    const now = STARTED_AT;
    $done(renderPanel(readState(now, shortRead), {now}));
  } catch (error) { reportError(error); }
} else {
  run().then(result => $done(MODE === 'panel' ? result : undefined)).catch(reportError);
}

function reportError(error) {
  console.log('[Surge Monitor] ' + message(error));
  if (MODE !== 'panel') { $done(); return; }
  $done({
    title: L('Surge 内存', 'Surge Memory'),
    content: L('状态暂不可用，请查看脚本日志', 'Unavailable · see script logs'),
    icon: 'exclamationmark.circle.fill',
    'icon-color': '#E5484D'
  });
}

async function run() {
  if (MODE === 'sample' || MODE === 'start') return collect();
  if (MODE === 'reloaded') return recordReload();
  return display();
}

// Persistent storage is shared by cron, event and panel scripts.
function blankState() {
  return {
    schema: 4, epoch: null, samples: [], runs: [], high: null, highAt: null, low: null, lastRestart: 0,
    reloadCount: 0, lastReload: 0, reloadProbe: null,
    lastSuccess: 0, lastAttempt: 0, lastError: '', failures: 0,
    outageSince: 0, lastRecovered: 0, recoveryCount: 0,
    lastOutageSpan: null, lastTransition: '',
    trafficSnapshot: null, trafficLedger: null, sampleDuration: null
  };
}
// One value and one write per sample. Only the six observations used by the
// growth alarm are objects on disk. Keep older rows in a numeric JSON string
// so the default panel does not allocate, validate or scan the entire day.
function encodeState(state) {
  const split = state.samples.length - GROWTH_POINTS;
  if (split <= 0) return JSON.stringify(state);
  const older = [];
  for (let i = 0; i < split; i++) {
    const {t, v, active, dns, bans} = state.samples[i];
    // Array JSON encodes missing gauges as null, preserving actual zeros.
    older.push(t, v, active, dns, bans);
  }
  return JSON.stringify({...state, samples: state.samples.slice(split), history: JSON.stringify(older)});
}

function unpackHistory(history, recent) {
  let values;
  try { values = JSON.parse(history); } catch (_) { return recent; }
  if (!Array.isArray(values) || values.length % ROW_WIDTH || values.length > MAX_SAMPLES * ROW_WIDTH) return recent;
  const older = [];
  for (let i = 0; i < values.length; i += ROW_WIDTH) {
    const row = {t: values[i], v: values[i + 1]};
    if (finite(values[i + 2])) row.active = values[i + 2];
    if (finite(values[i + 3])) row.dns = values[i + 3];
    if (finite(values[i + 4])) row.bans = values[i + 4];
    older.push(row);
  }
  return older.concat(recent);
}

function readState(now = Date.now(), recentOnly = false) {
  // Only consult the previous key before the first successful v4 write.
  // A storage read error must abort a writer instead of resetting the ledger.
  const raw = $persistentStore.read(STORE_KEY) ?? $persistentStore.read(LEGACY_KEY);
  if (!raw) return blankState();
  let data;
  try { data = JSON.parse(raw); }
  catch (_) { return blankState(); }
  if (!data || (data.schema !== 3 && data.schema !== 4) || !Array.isArray(data.samples)) return blankState();
  if (data.schema === 4 && typeof data.history === 'string') {
    // A device clock correction can put the recent window in the future.
    const tail = data.samples[data.samples.length - 1];
    if (!recentOnly || !tail || !finite(tail.t) || tail.t > now || !finite(tail.v) || tail.v >= 100000)
      data.samples = unpackHistory(data.history, data.samples);
    delete data.history;
  }
  data.schema = 4;
  // Keep normal read work bounded, and tolerate legacy/out-of-order records.
  const cutoff = now - HISTORY_AGE;
  // JSON.parse already created a private array. Compact it in place.
  // Ordered history is the usual path: no extra slice/filter/sort allocation.
  const ordered = data.samples;
  let length = 0, needsSort = false;
  for (let i = Math.max(0, ordered.length - MAX_SAMPLES * 4); i < ordered.length; i++) {
    const item = ordered[i];
    if (!item || !finite(item.t) || !finite(item.v) || item.v >= 100000 ||
        item.t < cutoff || item.t > now) continue;
    if (length && item.t < ordered[length - 1].t) needsSort = true;
    if (length && item.t === ordered[length - 1].t) continue;
    ordered[length++] = item;
  }
  ordered.length = length;
  if (needsSort) {
    ordered.sort((a,b) => a.t - b.t);
    let unique = 0;
    for (let i = 0; i < ordered.length; i++) {
      const item = ordered[i];
      if (unique && item.t === ordered[unique - 1].t) continue;
      ordered[unique++] = item;
    }
    ordered.length = unique;
  }
  if (!Array.isArray(data.runs)) {
    const prev = data.metricsCache && typeof data.metricsCache === 'object'
      ? data.metricsCache : {};
    const from = (ordered[0] && ordered[0].t) || data.lastSuccess || data.epoch;
    data.runs = finite(from) && from <= now ? [{
      from, __version:clean(prev.__version), __build:clean(prev.__build),
      __system:clean(prev.__system)
    }] : [];
  }
  delete data.metricsCache;
  const runs = data.runs;
  let runCount = 0, sortRuns = false;
  for (let i = Math.max(0, runs.length - 256); i < runs.length; i++) {
    const item = runs[i];
    if (!item || typeof item !== 'object' || !finite(item.from) || item.from > now) continue;
    if (runCount && item.from < runs[runCount - 1].from) sortRuns = true;
    runs[runCount++] = item;
  }
  runs.length = runCount;
  if (sortRuns) runs.sort((a,b) => a.from - b.from);
  if (runs.length > 64) runs.splice(0, runs.length - 64);
  for(const name of ['reloadCount','failures','recoveryCount'])
    if(!finite(data[name]))data[name]=0;
  for(const name of ['lastAttempt','lastReload','outageSince','lastRecovered',
                     'lastRestart','lastSuccess'])
    if(!finite(data[name])||data[name]>now)data[name]=0;
  if(!finite(data.epoch)||data.epoch>now)data.epoch=null;
  if(!data.reloadProbe||typeof data.reloadProbe!=='object'||
     !finite(data.reloadProbe.at)||data.reloadProbe.at>now)data.reloadProbe=null;
  if(!finite(data.high))data.high=null;
  if(!finite(data.low))data.low=null;
  if(typeof data.lastError!=='string')data.lastError='';
  if(!finite(data.lastOutageSpan))data.lastOutageSpan=null;
  if(!['epoch','build','version'].includes(data.lastTransition))data.lastTransition='';
  const snap = data.trafficSnapshot;
  if (!snap || !finite(snap.t) || snap.t > now || !validTraffic(snap)) data.trafficSnapshot = null;
  if (!validLedger(data.trafficLedger, now)) data.trafficLedger = null;
  if (!validDay(data.trafficDay, now) || !data.trafficLedger) delete data.trafficDay;
  if (!finite(data.sampleDuration)) data.sampleDuration = null;
  pruneHistory(data, now);
  const run = currentRun(data);
  const start = run ? run.from : 0;
  if (!finite(data.highAt) || data.highAt < start || data.highAt > now || !finite(data.high)) {
    data.highAt = null;
    // Earlier versions stored the maximum without a timestamp. Recover only
    // a matching observation from this run, never guess a time for an old peak.
    if (!recentOnly && finite(data.high)) {
      const match = data.samples.find(row => row.t >= start && row.v === data.high);
      if (match) data.highAt = match.t;
    }
  }
  const manual = data.manual;
  if (manual) {
    if (!finite(manual.t) || manual.t < Math.max(start, data.lastSuccess, cutoff) || manual.t > now ||
        !finite(manual.v) || manual.v <= 0 || manual.v >= 100000 || epochChanged(data, manual.epoch)) {
      delete data.manual;
    } else {
      if (!finite(manual.epoch) || manual.epoch > manual.t) manual.epoch = null;
      if (!validTraffic(manual.traffic)) delete manual.traffic;
    }
  }
  return data;
}

function pruneHistory(state, now) {
  const samples = state.samples;
  const cutoff = now - HISTORY_AGE;
  let remove = Math.max(0, samples.length - MAX_SAMPLES);
  while (remove < samples.length && samples[remove].t < cutoff) remove++;
  if (remove) samples.splice(0, remove);
  const oldest = samples.length ? samples[0].t : now;
  const runs = state.runs;
  let first = 0;
  while (first + 1 < runs.length && runs[first + 1].from <= oldest) first++;
  if (first) runs.splice(0, first);
  if (!samples.length && runs.length > 1) runs.splice(0, runs.length - 1);
}
function saveState(state) {
  try {
    if ($persistentStore.write(encodeState(state), STORE_KEY)) return true;
    console.log('[Surge Monitor] 无法保存采样状态');
  }
  catch (error) { console.log('[Surge Monitor] Storage: ' + message(error)); }
  return false;
}
function trackPeak(state, reading) {
  if (!finite(state.high) || reading.v > state.high || (reading.v === state.high && !finite(state.highAt))) {
    state.high = reading.v;
    state.highAt = reading.t;
  }
}
function epochChanged(state, epoch) {
  return finite(epoch) && finite(state.epoch) && Math.abs(epoch - state.epoch) > 30000;
}
function currentRun(state) {
  return state.runs[state.runs.length - 1];
}
function updateRun(state, epoch, info, observedAt) {
  const current = currentRun(state);
  const bootChanged = epochChanged(state, epoch);
  const buildChanged = !!(current && current.__build && info.__build && current.__build !== info.__build);
  const versionChanged = !!(current && current.__version && info.__version && current.__version !== info.__version);
  const changed = bootChanged || buildChanged || versionChanged;
  if (changed) {
    // Build/version changes are a new statistics baseline, not proof of a VPN stop.
    state.lastTransition = bootChanged ? 'epoch' : buildChanged ? 'build' : 'version';
    if (bootChanged) state.lastRestart = epoch;
    state.lastOutageSpan = null;
    state.trafficSnapshot = null;
    state.sampleDuration = null;
    state.epoch = null;
    state.high = state.highAt = state.low = state.reloadProbe = null;
    delete state.notices;
    delete state.manual;
    state.lastReload = state.reloadCount = state.lastSuccess = 0;
    state.lastError = '';
    state.failures = state.outageSince = state.lastRecovered = state.recoveryCount = 0;
  }
  if (!current || changed) {
    state.runs.push({from: observedAt, ...info});
    if (state.runs.length > 64) state.runs.splice(0, state.runs.length - 64);
  }
  else {
    if (info.__version) current.__version = info.__version;
    if (info.__build) current.__build = info.__build;
    if (info.__system) current.__system = info.__system;
  }
  if (epoch !== null) state.epoch = epoch;
  return changed;
}

function epochFromMetrics(metrics, observedAt) {
  const uptime = value(metrics, 'surge_uptime_seconds');
  return uptime !== null && uptime * 1000 <= observedAt ? observedAt - uptime * 1000 : null;
}

async function trafficEpoch() {
  const traffic = await httpAPI('GET', '/v1/traffic', 2500);
  const time = Number(traffic && traffic.startTime);
  if (!finite(time) || time === 0) return null;
  const epoch = time > 1e12 ? time : time * 1000;
  return epoch <= Date.now() ? epoch : null;
}

function observationAt(metrics, time) {
  // Missing optional metrics are omitted, not serialized as repeated nulls.
  // Both old nulls and absent fields retain identical display semantics.
  const observation = {t:time, v:value(metrics,'surge_memory_bytes')/MiB};
  const active=value(metrics,'surge_active_requests');
  const dns=value(metrics,'surge_dns_cache_entries');
  const bans=value(metrics,'surge_active_bans');
  if (active !== null) observation.active=active;
  if (dns !== null) observation.dns=dns;
  if (bans !== null) observation.bans=bans;
  return observation;
}

function superseded(state) {
  const run=currentRun(state);
  return state.lastAttempt > STARTED_AT || !!(run && run.from > STARTED_AT) ||
    !!(state.manual && state.manual.t > STARTED_AT);
}

function duplicateSample(state, metrics, epoch, info, observation) {
  const run=currentRun(state), last=state.samples[state.samples.length-1];
  if (!run || !last || state.failures || state.lastError ||
      state.lastAttempt !== STARTED_AT || state.lastSuccess !== observation.t ||
      state.epoch !== epoch || last.t !== observation.t || last.t < run.from ||
      last.v !== observation.v ||
      (info.__version && info.__version !== run.__version) ||
      (info.__build && info.__build !== run.__build) ||
      (info.__system && info.__system !== run.__system)) return false;
  for (const key of ['active','dns','bans'])
    if ((last[key] ?? null) !== (observation[key] ?? null)) return false;
  const snap=state.trafficSnapshot, incoming=trafficEnabled && validTraffic(metrics.traffic);
  if (!incoming) return snap === null;
  if (!snap || snap.t !== observation.t || snap.down !== metrics.traffic.down || snap.up !== metrics.traffic.up) return false;
  if (snap.wifi !== metrics.traffic.wifi || snap.cell !== metrics.traffic.cell) return false;
  const ledger=state.trafficLedger;
  // An incomplete ledger must still be repaired, even for identical samples.
  return !finite(epoch) || !!(ledger && Math.abs(ledger.epoch-epoch)<=30000 &&
    ledger.down>=snap.down && ledger.up>=snap.up);
}

// Cron still fires every six minutes. In opt-in mode, skip at most one
// metrics read if the recent window is stable and safely below the threshold.
function canDefer(state, now) {
  const run = currentRun(state);
  const points = state.samples;
  const first = points.length - GROWTH_POINTS;
  const age = now - state.lastSuccess;
  if (first < 0 || !run || !finite(state.epoch) || state.failures || state.lastError ||
      state.manual || age < SAMPLE_INTERVAL - CLOCK_TOLERANCE || age > SAMPLE_INTERVAL + CLOCK_TOLERANCE ||
      points[points.length - 1].t !== state.lastSuccess || points[first].t < run.from ||
      state.lastReload >= points[first].t || state.lastRecovered >= points[first].t ||
      state.lastSuccess - points[first].t < 25 * MINUTE) return false;
  const info = buildInfo({});
  if ((info.__build && run.__build && info.__build !== run.__build) ||
      (info.__version && run.__version && info.__version !== run.__version)) return false;
  let min = Infinity, max = 0;
  for (let i = first; i < points.length; i++) {
    const row = points[i];
    if (row.bans > 0 || (i > first && row.t - points[i - 1].t > MAX_SAMPLE_GAP + CLOCK_TOLERANCE))
      return false;
    min = Math.min(min, row.v);
    max = Math.max(max, row.v);
  }
  return max < warnMiB - Math.max(2, warnMiB * 0.1) && max - min <= Math.min(0.75, growthMiB / 4);
}

async function collect() {
  if (MODE === 'sample' && adaptive && canDefer(readState(STARTED_AT, true), STARTED_AT)) return;
  let metrics = await getMetrics();
  if (MODE === 'start' && metrics.fault && metrics.retryable) {
    await new Promise(resolve => setTimeout(resolve, 650));
    // Only the rare startup retry needs this extra cache read.
    // Release the slot without another request if a newer execution won.
    if (superseded(readState())) return;
    metrics = await getMetrics();
  }
  const observedAt = Date.now();
  let epoch = epochFromMetrics(metrics, observedAt);
  if (epoch === null && (!metrics.fault || MODE === 'start')) epoch = await trafficEpoch();
  const state = readState();
  // A delayed startup retry must not overwrite a newer cron attempt.
  if (superseded(state)) return;
  // A fallback traffic response may belong to a boot after the metrics read.
  if (finite(epoch) && epoch > observedAt) return;
  const info=buildInfo(metrics);
  const observation=metrics.fault ? null : observationAt(metrics,observedAt);
  if (observation && duplicateSample(state,metrics,epoch,info,observation)) return;
  const changed = updateRun(state, epoch, info, observedAt);
  if(changed)console.log('[Surge Monitor] [engine] 已切换统计基线 · '+(state.lastTransition==='epoch'?'启动时间变化':'版本变化')+'；停止原因请查看 Surge Logbook');
  state.lastAttempt = STARTED_AT;
  if (metrics.fault) {
    if(state.failures===0 || state.lastError!==metrics.fault)
      console.log('[Surge Monitor] [sample] '+faultText(metrics.fault));
    state.failures = Math.min(9999, state.failures + 1);
    if (!state.outageSince) state.outageSince = observedAt;
    state.lastError = metrics.fault;
    saveSample(state, null, observedAt);
    return;
  }
  const samples = state.samples, last = samples[samples.length - 1];
  if (last && last.t > observedAt) return;
  // Avoid duplicate startup/cron observations that happen within 30 seconds.
  if (last && !changed && last.t >= currentRun(state).from && observedAt - last.t < 30000) {
    samples[samples.length - 1] = observation;
  } else samples.push(observation);
  pruneHistory(state, observedAt);
  delete state.manual;
  trackPeak(state, observation);
  state.low = finite(state.low) ? Math.min(state.low, observation.v) : observation.v;
  attachReloadSample(state.reloadProbe, observation);
  if (state.failures > 0) {
    console.log('[Surge Monitor] [sample] 采样恢复，之前连续失败'+state.failures+L('次', ''));
    state.lastOutageSpan = state.outageSince > 0 && observedAt >= state.outageSince ? observedAt - state.outageSince : null;
    state.lastRecovered = observedAt;
    state.recoveryCount += 1;
  }
  state.outageSince = 0;
  state.lastSuccess = observedAt;
  state.sampleDuration = Math.max(0, Date.now() - STARTED_AT);
  if (trafficEnabled) {
    state.trafficSnapshot = validTraffic(metrics.traffic) ? {t:observedAt, ...metrics.traffic} : null;
    if (state.trafficSnapshot) trackTraffic(state, state.trafficSnapshot, epoch, observedAt);
  } else state.trafficSnapshot = null;
  state.lastError = '';
  state.failures = 0;
  saveSample(state, observation, observedAt);
}

function quietHours(time) {
  const range = /^(\d{1,2})-(\d{1,2})$/.exec(args.quiet || '');
  if (!range) return false;
  const start = Number(range[1]), end = Number(range[2]);
  if (start > 23 || end > 23 || start === end) return false;
  const hour = new Date(time).getHours();
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

// Only a completed background observation may change notification state.
// Persist the latch in the same write as the sample before posting a notice.
function saveSample(state, observation, now) {
  if (!['memory', 'all'].includes(args.notify) || typeof $notification === 'undefined' ||
      !$notification || typeof $notification.post !== 'function') {
    delete state.notices;
    return saveState(state);
  }
  const before = state.notices || {};
  const quiet = quietHours(now);
  const next = {};
  const messages = [];
  if (!observation) {
    if (before.memory) next.memory = before.memory;
    if (args.notify === 'all' && state.failures >= 2) {
      if (before.outage) next.outage = true;
      else if (!quiet) {
        next.outage = true;
        messages.push(L('连续采样失败 ', 'Sampling failures ') + state.failures +
          L(' 次 · ', ' · ') + faultText(state.lastError));
      }
    }
  } else {
    const growth = continuousGrowth(state.samples,
      Math.max(currentRun(state).from, state.lastRecovered, state.lastReload), growthMiB);
    const high = observation.v >= warnMiB;
    const level = high ? 'high' : growth !== null ? 'growth' : '';
    const current = fixed(observation.v) + ' MiB';
    // Keep a small dead band below the limit to avoid repeat notices.
    if (before.memory === 'high' && (level || observation.v >= warnMiB * 0.95)) {
      next.memory = 'high';
    } else if (level) {
      if (before.memory === level) next.memory = level;
      else if (!quiet) {
        next.memory = level;
        messages.push(high
          ? L('内存达到预警线 ', 'Memory threshold ') + warnMiB + L(' MiB · 当前 ', ' MiB · now ') + current
          : L('内存持续上涨 ', 'Sustained rise ') + signed(growth) + L(' MiB · 当前 ', ' MiB · now ') + current);
      } else if (before.memory) next.memory = before.memory;
    } else if (before.memory && !quiet) {
      messages.push(L('内存预警解除 · 当前 ', 'Memory alert cleared · now ') + current);
    }
    if (args.notify === 'all' && before.outage && !quiet)
      messages.push(L('后台采样已恢复', 'Background sampling recovered'));
  }
  state.notices = next;
  if (saveState(state) && messages.length) {
    try {
      $notification.post('Surge Monitor', mac ? 'Mac' : 'iOS', messages.join('\n'));
    } catch (_) { console.log('[Surge Monitor] Notification unavailable'); }
  }
}

async function recordReload() {
  if (typeof $event === 'object' && $event && $event.name !== 'profile-reloaded') return;
  const epoch = await trafficEpoch();
  const state = readState();
  // An event from an older session may complete after a newer sampler.
  const run = currentRun(state);
  if (run && run.from > STARTED_AT) return;
  if (finite(epoch) && epoch > STARTED_AT) return;
  if (state.lastReload > STARTED_AT && epochChanged(state, epoch)) return;
  updateRun(state, epoch, buildInfo({}), STARTED_AT);
  state.reloadCount += 1;
  if (STARTED_AT >= state.lastReload) {
    const index = state.samples.findIndex(sample => sample.t >= STARTED_AT);
    const before = state.samples[index < 0 ? state.samples.length - 1 : index - 1];
    state.lastReload = STARTED_AT;
    state.reloadProbe = {
      at: STARTED_AT,
      before: before && before.t >= currentRun(state).from && STARTED_AT - before.t <= MAX_SAMPLE_GAP
        ? before.v : null,
      after: null, delta: null
    };
    if (index >= 0 && state.samples[index].t >= currentRun(state).from)
      attachReloadSample(state.reloadProbe, state.samples[index]);
  }
  saveState(state);
}

function attachReloadSample(probe, observation) {
  if (!probe || probe.after != null || observation.t < probe.at || observation.t - probe.at > MAX_SAMPLE_GAP) return;
  probe.after = observation.v;
  probe.afterAt = observation.t;
  probe.delta = finite(probe.before) && observation.t - probe.at <= MAX_SAMPLE_GAP
    ? observation.v - probe.before : null;
}

async function display() {
  let metrics = null;
  let speed = null, diagnostics = null;
  let live = null;
  let epoch = null;
  let note = '';
  let actionFailed = false;
  if (tapped) {
    if (tapAction === 'reload') {
      const result = await httpAPI('POST', '/v1/profiles/reload');
      actionFailed = hasError(result);
      note = actionFailed ? L('重载请求失败，请查看 Surge 日志', 'Reload failed · see Surge logs') : L('已请求重载配置', 'Profile reload requested');
    } else {
      let time;
      if (!speedEnabled && !diagnosticsEnabled) {
        metrics = await getMetrics();
        time = Date.now();
      } else {
        // Keep the observation timestamp independent of slower optional APIs.
        const [reading, rates, settings] = await Promise.all([
          getMetrics().then(data => ({data, at: Date.now()})),
          speedEnabled ? readSpeed() : null,
          diagnosticsEnabled ? readDiagnostics() : null
        ]);
        metrics = reading.data;
        time = reading.at;
        speed = rates;
        diagnostics = settings;
      }
      actionFailed = !!metrics.fault;
      if (actionFailed) note = L('实时读取失败 · ', 'Live read failed · ') + faultText(metrics.fault);
      else {
        live = observationAt(metrics, time);
        epoch = epochFromMetrics(metrics, time);
      }
    }
  }
  const now = Date.now();
  // A successful refresh writes one snapshot, so preserve the full archive.
  // Re-read after all asynchronous work to keep newer samples and other taps.
  const state = readState(now, !live && shortRead);
  const run = currentRun(state);
  if (live && ((run && run.from > STARTED_AT) || state.lastSuccess > STARTED_AT ||
      (state.manual && state.manual.t > STARTED_AT))) {
    if (run && run.from > STARTED_AT) note = L('运行会话已变化 · 请刷新', 'Session changed · refresh again');
    else if (state.manual && state.manual.t > STARTED_AT) note = L('已显示较新的读数', 'Showing newer reading');
    else note = L('已显示较新的后台采样', 'Showing newer sample');
    live = null; speed = null; diagnostics = null; epoch = null;
  }
  const changed = live ? updateRun(state, epoch, buildInfo(metrics), live.t) : false;
  if (live) {
    // Do not insert manual data into the scheduled series, mark recovery,
    // persist API credentials or cache transient speed and diagnostics.
    const manual = {...live, epoch};
    if (trafficEnabled && validTraffic(metrics.traffic)) {
      manual.traffic = metrics.traffic;
      trackTraffic(state, metrics.traffic, epoch, live.t);
    }
    trackPeak(state, live);
    state.manual = manual;
    if (!saveState(state)) note = L('本次读数未保存', 'Reading could not be saved');
  }
  return renderPanel(state, {
    now, live: !!live, changed, note, actionFailed, speed, diagnostics, liveFault: metrics && metrics.fault
  });
}

function renderPanel(state, {now, live, changed, note, actionFailed, speed, diagnostics, liveFault}) {
  const detail = VIEW === 'detail';
  const report = VIEW === 'report';
  const monitor = VIEW === 'auto' || report;
  const glance = VIEW === 'glance' || monitor;
  const run = currentRun(state);
  const runStart = run ? run.from : 0;
  const last = state.samples[state.samples.length - 1];
  const recent = last && !changed && last.t >= runStart ? last : null;
  const reading = state.manual;
  const latest = reading || recent;
  const failed = state.failures > 0;
  const stale = latest ? now - latest.t > STALE_AGE
    : state.lastSuccess > 0 && now - state.lastSuccess > STALE_AGE;
  const freshManual = reading && reading.t >= state.lastAttempt && !stale && !liveFault;
  const historical = stale || !!liveFault || (failed && !freshManual);
  const overLimit = latest && !historical && latest.v >= warnMiB;
  const securityAlert = latest && !historical && finite(latest.bans) && latest.bans > 0;
  const growth = recent && !failed && !historical && now - recent.t <= STALE_AGE
    ? continuousGrowth(state.samples, Math.max(runStart, state.lastRecovered, state.lastReload), growthMiB, reading) : null;

  let title = latest
    ? (live ? L('实时内存 ', 'Live memory ') : historical ? L('历史内存 ', 'Last memory ') : L('内存 ', 'Memory ')) + fixed(latest.v) + ' MiB'
    : L('Surge 内存', 'Surge Memory');
  const delayed = !live && latest && !historical && now - latest.t > SAMPLE_INTERVAL;
  const lines = [];
  // Status always comes before the numbers, even in the detailed view.
  if (overLimit) lines.push(L('内存达到预警线 ', 'Memory threshold ') + warnMiB + ' MiB');
  if (growth !== null) lines.push(L('内存持续上涨 ', 'Sustained rise ') + signed(growth) + ' MiB');
  if (securityAlert) lines.push(banText(latest.bans));
  if (failed) {
    const sameFault = liveFault && liveFault === state.lastError;
    const label = sameFault ? L('实时读取失败 · 后台失败 ', 'Live read failed · background failures ')
      : live ? L('实时已读 · 后台连续失败 ', 'Live OK · background failures ') : L('后台采样失败 ', 'Background failures ');
    lines.push(label + state.failures + L(' 次', ''), faultText(state.lastError));
    if (sameFault) note = '';
  } else if (!actionFailed && recentlyRecovered(state, now, (detail ? 60 : 15) * MINUTE)) {
    lines.push(L('采样已恢复 · ', 'Sampling recovered · ') + timeHM(state.lastRecovered) +
      (detail ? L(' · 累计', ' · total ') + state.recoveryCount + L('次', '') : ''));
  }
  if (note) lines.push(note);
  if (changed) lines.push(state.lastTransition === 'epoch'
    ? L('启动时间变化 · 等待新一轮采样', 'Boot time changed · awaiting sample')
    : L('版本变化 · 等待新一轮采样', 'Version changed · awaiting sample'));
  if (!latest && !failed && !actionFailed) {
    if (stale) lines.push(L('采样已过期 · 等待新采样', 'Samples expired · awaiting data'));
    else if (state.lastTransition || state.lastRestart > 0) lines.push(L('等待本次运行首次采样', 'Awaiting session sample'));
    else lines.push(L('等待首次自动采样', 'Awaiting first sample'));
  }

  const freshSeries = recent && !historical && now - recent.t <= STALE_AGE;
  const change = !monitor && freshSeries && growth === null
    ? memoryChange(state.samples, runStart, recent, reading) : null;
  if (monitor && latest && !historical) {
    appendMonitor(lines, state, latest, now, runStart, freshSeries && growth === null, report);
  } else if (glance && latest && !historical && finite(state.high)) {
    const peak = L('峰值 ', 'Peak ') + fixed(state.high) + ' MiB';
    lines.push(change ? peak + ' · ' + changeText(change, true) : peak);
  } else if (change) lines.push(changeText(change, false));
  if (!glance && freshSeries) appendStatistics(lines, state, now, runStart, latest);
  if (!glance && latest) {
    if (detail && finite(state.high)) {
      const time = finite(state.highAt) ? ' · ' + dateTime(state.highAt) : '';
      lines.push(L('本次峰值 ', 'Session peak ') + fixed(state.high) + ' MiB' + time);
    }
    if (detail && finite(state.low)) lines.push(L('本次采样最低 ', 'Session sample min ') + fixed(state.low) + ' MiB');
    const active = finite(latest.active) ? L('请求 ', 'Requests ') + count(latest.active) : '';
    const dns = finite(latest.dns) ? 'DNS ' + count(latest.dns) : '';
    if (active || dns) lines.push(active && dns ? active + ' · ' + dns : active || dns);
    if (detail && !securityAlert && finite(latest.bans))
      lines.push(banText(latest.bans) + (historical ? L('（历史）', ' (old)') : ''));
  }

  // A live memory reading must never inherit counters from an older sample.
  const candidate = reading ? reading.traffic : state.trafficSnapshot;
  const snap = trafficEnabled && latest && validTraffic(candidate) && (reading || candidate.t === latest.t)
    ? candidate : null;
  const epoch = reading ? reading.epoch : state.epoch;
  if (latest || (!glance && !historical && finite(epoch))) {
    const end = historical && latest ? latest.t : now;
    const elapsed = finite(epoch) && epoch <= end ? (end - epoch) / 1000 : null;
    const showTotal = !detail && !report && !historical && !!snap;
    // Limit long-running sessions to two time units in the shared row.
    const seconds = showTotal && elapsed >= 86400 ? Math.floor(elapsed / 3600) * 3600 : elapsed;
    const uptime = seconds === null ? L('暂无数据', 'unknown') : briefDuration(seconds);
    const label = historical && latest ? L('当时运行 ', 'Was up ') : L('运行 ', 'Up ');
    if (showTotal) {
      if (glance && delayed) title += ' · ' + briefAge(now - latest.t);
      lines.push(label + uptime + ' · ' + usageText(state, latest, snap, now));
      // Glance places the age in its headline instead of adding another row.
      if (delayed && !glance) lines.push(sampleAge(latest, now, live, stale));
    } else if (report && !historical) {
      lines.push(label + uptime + L(' · 重载 ', ' · Reloads ') + state.reloadCount + L(' 次', ''));
      if (!live && latest) title += ' · ' + timeHM(latest.t);
      if (trafficEnabled) appendUsageReport(lines, state, latest, snap, now);
    } else {
      const age = latest && (!detail || stale) ? sampleAge(latest, now, live, stale) : '';
      lines.push(label + uptime + (age ? ' · ' + age : ''));
    }
  }
  if (!glance) {
    const version = 'Surge ' + versionText(run || buildInfo({}));
    const reloads = L('重载 ', 'Reloads ') + state.reloadCount + L(' 次', '');
    if (detail) {
      lines.push(version + L(' · 监控 ', ' · monitor ') + VERSION);
      if (latest) {
        const kind = live ? L('实时读取 ', 'Live read ') : reading ? L('手动读取 ', 'Manual read ') : L('上次采样 ', 'Last sample ');
        lines.push(kind + dateTime(latest.t));
      }
      lines.push(finite(epoch) ? L('启动 ', 'Started ') + dateTime(epoch) + ' · ' + reloads : reloads);
      appendDetails(lines, state, now, run, diagnostics);
      appendNetwork(lines, state, latest, historical, snap, speed, now);
    } else lines.push(state.reloadCount ? version + ' · ' + reloads : version);
  }

  const content = lines.join('\n');
  if (actionFailed || (failed && !freshManual))
    return {title, content, icon: 'exclamationmark.circle.fill', 'icon-color': '#E5484D'};
  if (stale || failed || growth !== null || overLimit || securityAlert)
    return {title, content, icon: stale ? 'clock' : 'exclamationmark.triangle.fill', 'icon-color': '#FF9500'};
  if (!latest) return {title, content, icon: 'clock', 'icon-color': '#8E8E93'};
  return {title, content, icon: 'memorychip', 'icon-color': accent};
}

// Use actual elapsed time on the horizontal axis. Stop at a missed interval,
// session change or restart. A tap changes only the visible endpoint.
function trendText(samples, latest, start) {
  const window = (mac ? 60 : 30) * MINUTE;
  const points = [latest];
  for (let i = samples.length - 1; i >= 0; i--) {
    const row = samples[i], next = points[points.length - 1];
    if (row.t >= next.t) continue;
    if (row.t < start || latest.t - row.t > window + SAMPLE_INTERVAL / 2 ||
        next.t - row.t > MAX_SAMPLE_GAP + CLOCK_TOLERANCE) break;
    points.push(row);
    if (latest.t - row.t >= window - CLOCK_TOLERANCE) break;
  }
  if (points.length < 2) return '';
  const base = points[points.length - 1];
  const text = changeText({span:latest.t - base.t, diff:latest.v - base.v}, false);
  if (points.length < 3 || args.chart === 'off') return text;
  return miniChart(points.reverse(), mac ? 11 : 8) + '  ' + text;
}

// Two columns in each Braille cell. The minimum vertical scale keeps tiny
// changes from appearing as full-height spikes. The numeric delta stays visible.
function miniChart(points, width) {
  const left = [64, 4, 2, 1], right = [128, 32, 16, 8];
  let min = Infinity, max = 0;
  for (const point of points) {
    min = Math.min(min, point.v);
    max = Math.max(max, point.v);
  }
  const scale = mac ? 4 : 1.5;
  if (max - min < scale / 4) return '⠒'.repeat(width);
  const range = Math.max(max - min, scale);
  const center = (max + min) / 2;
  const first = points[0].t;
  const step = (points[points.length - 1].t - first) / (2 * width - 1);
  let segment = 1, bits = 0, result = '';
  for (let i = 0; i < width * 2; i++) {
    const t = first + i * step;
    while (segment < points.length - 1 && t > points[segment].t) segment++;
    const a = points[segment - 1], b = points[segment];
    const value = a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t);
    const level = Math.round(1.5 + 3 * (value - center) / range);
    if (i % 2) result += String.fromCharCode(0x2800 + bits + right[level]);
    else bits = left[level];
  }
  return result;
}

function appendMonitor(lines, state, latest, now, start, usable, report) {
  if (usable) {
    const trend = trendText(state.samples, latest, Math.max(start, state.lastRecovered));
    if (trend) lines.push(trend);
  }
  const gap = warnMiB - latest.v;
  const headroom = gap > 0 ? L('距预警 ', 'To limit ') + (gap < 0.05 ? '<0.1' : fixed(gap)) : '';
  const peak = L('峰值 ', 'Peak ') + fixed(state.high ?? latest.v);
  if (report) {
    lines.push(peak + ' MiB' + (finite(state.highAt) ? ' · ' + dateTime(state.highAt) : ''));
  } else {
    lines.push(peak + (headroom ? ' · ' + headroom : '') + ' MiB');
  }
  if (!mac && !report) return;
  const stats = summarize(state.samples, now, start, report);
  const mean = stats.hourMean === null ? '' : L('1h 均值 ', '1h avg ') + fixed(stats.hourMean);
  if (report) {
    const memory = [mean, headroom].filter(Boolean).join(' · ');
    if (memory) lines.push(memory + ' MiB');
    if (stats.n) {
      const p95 = stats.p95 === null ? '' : 'P95 ' + fixed(stats.p95) + ' MiB · ';
      lines.push('24h ' + p95 + L('预警 ', 'High ') + stats.highCount + '/' + stats.n);
    }
  }
  let active = finite(latest.active) ? L('请求 ', 'Requests ') + count(latest.active) : '';
  if (report && mac && active && finite(stats.hourMaxRequests))
    active += L(' · 1h 峰 ', ' · 1h peak ') + count(stats.hourMaxRequests);
  const dns = finite(latest.dns) ? 'DNS ' + count(latest.dns) : '';
  const usage = [report ? '' : mean, active, dns].filter(Boolean).join(' · ');
  if (usage) lines.push(usage);
}

function appendInterfaces(lines, snap) {
  if (mac) return false;
  const parts = [];
  if (finite(snap.wifi) && snap.wifi <= snap.down + snap.up) parts.push('Wi-Fi ' + formatBytes(snap.wifi));
  if (finite(snap.cell) && snap.cell <= snap.down + snap.up) parts.push(L('蜂窝 ', 'Cell ') + formatBytes(snap.cell));
  if (parts.length) lines.push(parts.join(' · '));
  return parts.length > 0;
}
function appendUsageReport(lines, state, latest, snap, now) {
  if (!snap) {
    lines.push(L('本次流量暂不可读', 'Session traffic unavailable'));
    return;
  }
  const ledger = state.trafficLedger;
  const all = ledger ? ledgerTotal(ledger) : null;
  const total = snap.down + snap.up;
  lines.push(L('本次 ', 'Session ') + formatBytes(total) +
    (all !== null && all !== total ? L(' · 累计 ', ' · Total ') + formatBytes(all) : ''));
  if (!appendInterfaces(lines, snap)) lines.push(directions(snap, formatBytes));
  appendDay(lines, state, latest, now);
}

function banText(value) {
  return L('未授权访问封禁 ', 'Active access bans ') + count(value) + L(' 个', '');
}
function directions(pair, format) {
  return '↓ ' + format(pair.down) + ' · ↑ ' + format(pair.up);
}

function appendNetwork(lines, state, latest, historical, snap, speed, now) {
  if (trafficEnabled) {
    if (snap) {
      lines.push((historical ? L('历史流量 ', 'Last traffic ') : L('本次流量 ', 'Session traffic ')) +
        formatBytes(snap.down + snap.up));
      lines.push(directions(snap, formatBytes));
      if (!historical) {
        appendInterfaces(lines, snap);
        appendDay(lines, state, latest, now);
      }
    } else if (latest) lines.push(L('本次流量暂不可读', 'Session traffic unavailable'));
    const ledger = state.trafficLedger;
    if (ledger) {
      const down = ledger.closedDown + ledger.down, up = ledger.closedUp + ledger.up;
      lines.push(L('已记录累计 ', 'Recorded total ') + formatBytes(down + up) + L('（采样值）', ' (sampled)'));
      if (!snap || down !== snap.down || up !== snap.up) lines.push(directions({down, up}, formatBytes));
    }
  }
  if (speed) {
    const prefix = historical ? L('实时 ', 'Live ') : '';
    lines.push(speed.ok ? prefix + directions(speed, formatSpeed) : L('网速暂不可读', 'Speed unavailable'));
    if (speed.downHistory) lines.push(L('下载 ', 'Down ') + historyText(speed.downHistory));
    if (speed.upHistory) lines.push(L('上传 ', 'Up ') + historyText(speed.upHistory));
  }
}

function memoryChange(samples, runStart, recent, reading) {
  const endpoint = reading || recent;
  const near = aroundDelta(samples, 'v', runStart, 30 * MINUTE, endpoint);
  if (near) return near;
  // Use the actual observation span even when only two readings exist.
  let base = reading ? recent : samples[samples.length - 2];
  if (base && base.t === endpoint.t) base = samples[samples.length - 2];
  if (!base || base.t < runStart || endpoint.t <= base.t || endpoint.t - base.t > MAX_SAMPLE_GAP + CLOCK_TOLERANCE)
    return null;
  return {diff: endpoint.v - base.v, span: endpoint.t - base.t};
}

function intervalLabel(ms, short) {
  if (ms < MINUTE) return L('较上次', 'Since last');
  const minutes = Math.round(ms / MINUTE);
  return L('近' + minutes + (short ? '分' : '分钟'), minutes + 'm');
}
function changeText(change, short) {
  const label = intervalLabel(change.span, short);
  return label + ' ' + motion(change.diff, short);
}

function appendStatistics(lines, state, now, runStart, endpoint) {
  const {hourMean, dayPeak, dayLow, dayMean} = summarize(state.samples, now, runStart);
  if (hourMean !== null && dayPeak !== null) {
    lines.push(L('1h均 ', '1h avg ') + fixed(hourMean) + L(' · 24h峰 ', ' · 24h max ') + fixed(dayPeak) + ' MiB');
  } else if (dayPeak !== null) {
    lines.push(L('24h峰 ', '24h max ') + fixed(dayPeak) + ' MiB');
  }
  if (VIEW === 'detail') {
    if (dayMean !== null) lines.push(L('24h均 ', '24h avg ') + fixed(dayMean) +
      L(' · 最低 ', ' · min ') + fixed(dayLow) + ' MiB');
    const dns = aroundDelta(state.samples, 'dns', runStart, 30 * MINUTE, endpoint);
    if (dns) lines.push('DNS ' + intervalLabel(dns.span, false) + ' ' + signed(dns.diff, 0) + L(' 条', ' entries'));
  }
}

function appendDetails(lines, state, now, run, diagnostics) {
  const samples = state.samples;
  const last = samples[samples.length - 1], previous = samples[samples.length - 2];
  if (state.lastRestart > 0) lines.push(L('检测到启动时间变化 ', 'Boot change ') + dateTime(state.lastRestart));
  if (state.lastTransition) lines.push(L('停止原因以 Surge Logbook 为准', 'See Surge Logbook for stop reason'));
  if (finite(state.lastOutageSpan) && state.lastRecovered > 0)
    lines.push(L('上次采样故障观测跨度 ', 'Last observed outage span ') + briefDuration(state.lastOutageSpan / 1000));
  if (last && previous && last.t - previous.t > MAX_SAMPLE_GAP) {
    lines.push(L('最近两次采样间隔 ', 'Last sampling gap ') + briefDuration((last.t - previous.t) / 1000));
  }
  const earlier = previousBuildSample(samples, state.runs);
  if (earlier) {
    lines.push(L('上个 Build ', 'Previous build ') + earlier.build + ' · ' + fixed(earlier.sample.v) + ' MiB');
    if(macNetworkBufferNotice(run))lines.push(L('Mac 15+ 新网络栈：进程内存口径可能变化', 'macOS 15+: memory accounting may differ'));
  }
  if (state.lastReload > 0) lines.push(L('最近重载 ', 'Last reload ') + dateTime(state.lastReload));
  const probe = state.reloadProbe;
  if (probe && Number.isFinite(probe.delta) && now - probe.at <= 60 * MINUTE) {
    lines.push(L('重载前后采样 ', 'Reload sample delta ') + signed(probe.delta) + ' MiB' +
      (probe.afterAt ? L(' · 重载后', ' · after ') + briefDuration((probe.afterAt - probe.at) / 1000) : ''));
  }
  if (finite(state.sampleDuration)) lines.push(L('上次采样耗时 ', 'Last sample duration ') + Math.round(state.sampleDuration) + ' ms');
  lines.push(L('有效样本 ', 'Samples ') + samples.length + '/' + MAX_SAMPLES);
  if (diagnostics) {
    if (!diagnostics.ok) lines.push(L('诊断设置暂不可读', 'Diagnostics unavailable'));
    else {
      if (diagnostics.level !== null)
        lines.push(L('日志等级 ', 'Log level ') + diagnostics.level);
      if (diagnostics.limit !== null)
        lines.push(L('日志大小限制 ', 'Log size limit ') +
          (diagnostics.limit === 0 ? L('系统默认', 'default') : diagnostics.limit + ' MB'));
      if (diagnostics.cpu !== null)
        lines.push(L('CPU 调试 ', 'CPU debug ') + onOff(diagnostics.cpu));
      if (diagnostics.ponte !== null)
        lines.push(L('Ponte 调试通知 ', 'Ponte debug alerts ') + onOff(diagnostics.ponte));
    }
  }
}

// Official JSON API (iOS 6.1+ / Mac 6.13+).
// $httpAPI is local, parsed JSON and needs no authentication parameters.
// Never persist speed history or change device diagnostic settings.
async function readSpeed() {
  try {
    const data = await httpAPI('GET', '/v1/traffic/speed', 2500);
    if (hasError(data) || !finite(data.in) || !finite(data.out)) return {ok:false};
    return {ok:true, down:data.in, up:data.out,
      downHistory: speedHistory(data.downloadSpeedHistory),
      upHistory: speedHistory(data.uploadSpeedHistory)};
  } catch (_) { return {ok:false}; }
}
function speedHistory(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const first = Math.max(0, values.length - 60);
  let sum = 0, peak = 0, n = 0;
  for (let i = first; i < values.length; i++) {
    const v = values[i];
    // Invalid values cannot be interpreted as zero traffic.
    if (!finite(v)) return null;
    sum += v; peak = Math.max(peak, v); n++;
  }
  return Number.isFinite(sum) ? {mean:sum/n, peak, n} : null;
}
function formatSpeed(bytes) {
  // Decimal SI rates; the API supplies bytes/sec, not bits/sec.
  const units = ['B/s','KB/s','MB/s','GB/s','TB/s'];
  let n = bytes, i = 0;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  if (i < units.length - 1 && Number(n.toFixed(i === 0 ? 0 : 1)) >= 1000) { n /= 1000; i++; }
  return (i === 0 ? Math.round(n).toString() : n.toFixed(n < 10 ? 2 : 1)) + ' ' + units[i];
}
function historyText(stats) {
  return L('近', 'Last ') + stats.n + L('秒均 ', 's avg ') + formatSpeed(stats.mean) +
    L(' · 峰 ', ' · peak ') + formatSpeed(stats.peak);
}
function onOff(flag) { return flag ? L('开启','on') : L('关闭','off'); }
async function readDiagnostics() {
  try {
    const data = await httpAPI('GET', '/v1/diagnostic-settings', 2500);
    if (hasError(data) || typeof data !== 'object') return {ok:false};
    const raw = data['log-level'];
    const level = typeof raw === 'string' && /^[a-z][a-z-]{0,31}$/i.test(raw) ? raw : null;
    const limit = finite(data['log-file-size-limit']) ? data['log-file-size-limit'] : null;
    const cpu = typeof data['debug-cpu-usage'] === 'boolean' ? data['debug-cpu-usage'] : null;
    const ponte = typeof data['ponte-debug-notification'] === 'boolean' ? data['ponte-debug-notification'] : null;
    return {ok: level !== null || limit !== null || cpu !== null || ponte !== null,
      level, limit, cpu, ponte};
  } catch (_) { return {ok:false}; }
}

// Only translate messages generated by this module; never inspect native Surge log text.
function faultText(fault) {
  if (!EN) return fault;
  switch (fault) {
    case '内部指标接口暂不可用；请检查本机 API 设置': return 'Internal metrics API unavailable';
    case '内存指标不可读；可在模块参数填写本机 HTTP API 密钥': return 'Memory metric unavailable · check API key';
    case '本机 HTTP API 无响应，请检查端口和 API 设置': return 'Local API unavailable · check port/settings';
    case 'HTTP API 密钥或权限异常': return 'HTTP API key or permission error';
    case '当前 Surge 版本未提供内存指标接口': return 'Memory metrics endpoint unavailable';
    case 'HTTP API 服务暂不可用': return 'HTTP API service unavailable';
    case '指标响应处理异常': return 'Metric response processing error';
    case '内存指标缺失或格式异常': return 'Missing or invalid memory metric';
    default: {
      const status = /^HTTP API 请求失败（(\d+)）$/.exec(fault);
      return status ? 'HTTP API request failed (' + status[1] + ')' : 'Sampling error · see script logs';
    }
  }
}
function sampleAge(sample, now, live, stale) {
  if (stale) return L('采样已过期', 'Sample expired');
  if (live) return L('', 'Updated ') + timeHM(sample.t) + L(' 更新', '');
  return briefAge(now - sample.t) + L('更新', '');
}

function recentlyRecovered(state, now, maxAge) {
  return state.lastRecovered > 0 && now >= state.lastRecovered && now - state.lastRecovered < maxAge;
}
function motion(diff, short) {
  if (Math.abs(diff) < 0.05) return L('→ 持平', '→ steady');
  return (diff > 0 ? '↑ ' : '↓ ') + Math.abs(diff).toFixed(1) + (short ? '' : ' MiB');
}

function summarize(samples, now, runStart, report = false) {
  const hourStart = Math.max(runStart, now - 60 * MINUTE);
  const dayStart = Math.max(runStart, now - HISTORY_AGE);
  const sorted = report ? [] : null;
  let highCount = 0, hourMaxRequests = null;
  let peak = null, low = null, sum = 0, n = 0, hourly = 0, count = 0;
  for (let i = samples.length - 1; i >= 0; i--) {
    const row = samples[i];
    if (row.t < dayStart) break;
    peak = peak === null ? row.v : Math.max(peak, row.v);
    low = low === null ? row.v : Math.min(low, row.v);
    sum += row.v;
    n++;
    if (report) {
      sorted.push(row.v);
      if (row.v >= warnMiB) highCount++;
    }
    if (row.t >= hourStart) {
      hourly += row.v;
      count++;
      if (report && finite(row.active)) hourMaxRequests = Math.max(hourMaxRequests || 0, row.active);
    }
  }
  return {
    n, highCount, hourMaxRequests,
    p95: report && n >= 20 ? sorted.sort((a,b) => a-b)[Math.ceil(n * 0.95) - 1] : null,
    hourMean: count >= 2 ? hourly / count : null, dayPeak: peak,
    dayLow: low, dayMean: n ? sum / n : null
  };
}
function macNetworkBufferNotice(run){
  const ver=run&&run.__version;
  const match=typeof ver==='string' && /^(\d+)\.(\d+)/.exec(ver);
  const os=run&&run.__system;
  return !!(typeof os==='string' && /mac/i.test(os) && match &&
    (Number(match[1])>6 || (Number(match[1])===6&&Number(match[2])>=12)));
}
function previousBuildSample(samples, runs) {
  const current = runs[runs.length - 1];
  if (!current || !current.__build || runs.length < 2) return null;
  let index = runs.length - 1;
  for (let i = samples.length - 1; i >= 0 && index >= 0; i--) {
    const sample = samples[i];
    while (index >= 0 && sample.t < runs[index].from) index--;
    const build = index >= 0 && runs[index].__build;
    if (build && build !== current.__build) return {build, sample};
  }
  return null;
}
function aroundDelta(samples, key, runStart, duration, current = samples[samples.length - 1]) {
  if (!current || !finite(current[key])) return null;
  const target = current.t - duration;
  let best = null, diff = Infinity;
  const earliest = Math.max(runStart, target - 8 * MINUTE);
  for (let i = samples.length - 1; i >= 0; i--) {
    const item = samples[i];
    if (item.t < earliest) break;
    if (!finite(item[key]) || item.t >= current.t) continue;
    const distance = Math.abs(item.t - target);
    if (distance <= diff) { diff = distance; best = item; }
    else if (item.t < target) break;
  }
  return best && diff <= 8 * MINUTE
    ? {diff: current[key] - best[key], span: current.t - best.t} : null;
}
function continuousGrowth(samples, runStart, threshold, reading) {
  const last = samples[samples.length - 1];
  const first = Math.max(0, samples.length - GROWTH_POINTS);
  let start = samples.length - 1;
  // Six-minute and adaptive twelve-minute histories may have different
  // point counts. Base the alert on elapsed time and actual positive steps.
  while (start > first && last.t - samples[start].t < 25 * MINUTE) {
    const prior = samples[start - 1];
    if (prior.t < runStart || samples[start].t - prior.t > MAX_SAMPLE_GAP + CLOCK_TOLERANCE) break;
    start--;
  }
  const span = last.t - samples[start].t;
  if (span < 24 * MINUTE - CLOCK_TOLERANCE || span > 37 * MINUTE || samples.length - start < 4)
    return null;
  const increase = last.v - samples[start].v;
  if (increase < threshold) return null;
  let rises = 0, largest = 0;
  for (let i = start + 1; i < samples.length; i++) {
    const step = samples[i].v - samples[i - 1].v;
    if (step < -0.15) return null;
    if (step >= Math.min(0.15, threshold * 0.05)) rises++;
    largest = Math.max(largest, step);
  }
  if (rises < 3 || largest > increase * 0.8) return null;
  if (!reading) return increase;
  // A manual dip can cancel a warning. A manual spike cannot create one.
  if (reading.t < last.t || reading.t - last.t > MAX_SAMPLE_GAP + CLOCK_TOLERANCE ||
      reading.v < last.v - 0.15 || reading.v - samples[start].v < threshold) return null;
  return reading.v - samples[start].v;
}

// Surge's HTTP API is JSON except /v1/metrics (Prometheus plaintext).
function getMetrics() {
  const useKey = !!apiKey && !/^\{\{\{.*\}\}\}$/.test(apiKey);
  if (!useKey) {
    // Keep the legacy fallback for environments which return a wrapped text body.
    return httpAPI('GET', '/v1/metrics', 3500).then(data => {
      if (hasError(data)) return {fault: '内部指标接口暂不可用；请检查本机 API 设置', retryable: true};
      const metrics = parseMetrics(data);
      return metrics.fault ? {fault: '内存指标不可读；可在模块参数填写本机 HTTP API 密钥', retryable: true} : metrics;
    });
  }
  const unavailable = {fault: '本机 HTTP API 无响应，请检查端口和 API 设置', retryable: true};
  return withDeadline(4500, unavailable, finish => {
    $httpClient.get({
      url: 'http://127.0.0.1:' + apiPort + '/v1/metrics',
      headers: {'X-Key': apiKey, 'Accept': 'text/plain'},
      policy: 'DIRECT',
      'auto-redirect': false,
      timeout: 4
    }, (error, response, body) => {
      if (finish.isSettled()) return;
      try {
      const status = Number(response && (response.status || response.statusCode));
      if (status === 401 || status === 403) return finish({fault: 'HTTP API 密钥或权限异常'});
      if (status === 404) return finish({fault: '当前 Surge 版本未提供内存指标接口'});
      if (status >= 500) return finish({fault: 'HTTP API 服务暂不可用', retryable: true});
      if (error || !status) return finish(unavailable);
      if (status !== 200) return finish({fault: 'HTTP API 请求失败（' + status + '）'});
      finish(parseMetrics(body));
      } catch (_) { finish({fault: '指标响应处理异常', retryable: true}); }
    });
  });
}
// Interface counters describe a session, not a carrier billing counter.
// Keep only a compact high-water record per observed boot; no per-policy sums,
// no traffic history arrays. This is a sampled total, not exact lifetime usage.
function validTraffic(v) {
  return !!v && finite(v.down) && finite(v.up) && Number.isSafeInteger(v.down) &&
    Number.isSafeInteger(v.up) && Number.isSafeInteger(v.down + v.up);
}
function validLedger(v, now) {
  return validTraffic(v) && finite(v.epoch) && v.epoch <= now &&
    Number.isSafeInteger(v.closedDown) && v.closedDown >= 0 &&
    Number.isSafeInteger(v.closedUp) && v.closedUp >= 0 &&
    Number.isSafeInteger(v.closedDown + v.closedUp + v.down + v.up);
}
function advanceLedger(old, snap, epoch) {
  if (!validTraffic(snap) || !finite(epoch) || epoch <= 0) return old || null;
  if (epoch > Date.now()) return old || null;
  if (!old) return {epoch, closedDown:0, closedUp:0, down:snap.down, up:snap.up};
  // An unknown/backwards boot timestamp must not create a second session.
  if (epoch < old.epoch - 30000) return old;
  if (epoch <= old.epoch + 30000 && snap.down <= old.down && snap.up <= old.up) return old;
  const next = epoch > old.epoch + 30000
    ? {epoch, closedDown:old.closedDown+old.down, closedUp:old.closedUp+old.up, down:snap.down, up:snap.up}
    : {...old, down:Math.max(old.down,snap.down), up:Math.max(old.up,snap.up)};
  return validLedger(next, Date.now()) ? next : old;
}
function ledgerTotal(ledger) {
  return ledger.closedDown + ledger.closedUp + ledger.down + ledger.up;
}
function midnight(time, offset = 0) {
  // Local calendar boundaries also handle 23/25-hour days.
  const day = new Date(time);
  day.setHours(0, 0, 0, 0);
  if (offset) day.setDate(day.getDate() + offset);
  return day.getTime();
}
function validDay(day, now) {
  return day && finite(day.start) && finite(day.at) && day.start <= day.at && day.at <= now &&
    Number.isSafeInteger(day.bytes) && day.bytes >= 0 &&
    (day.previous == null || (Number.isSafeInteger(day.previous) && day.previous >= 0));
}
// Count only deltas that can be placed in one local day. A session that
// predates midnight has an unknown starting balance, even after migration.
function trackTraffic(state, snap, epoch, time) {
  const previous = state.trafficLedger;
  const next = advanceLedger(previous, snap, epoch);
  state.trafficLedger = next;
  if (!next || !finite(epoch) || epoch <= 0 || epoch > time ||
      Math.abs(epoch - next.epoch) > CLOCK_TOLERANCE) return;
  const start = midnight(time);
  const day = state.trafficDay;
  if (day && day.at > time) return;
  if (!day || start !== day.start) {
    // A timezone change can move the boundary through a previously counted
    // session. Never credit that session twice.
    const afterBoundary = next.epoch >= start && (!day || day.at < start);
    state.trafficDay = {
      start, at:time, bytes:afterBoundary ? next.down + next.up : 0,
      previous:day && day.start === midnight(time, -1) ? day.bytes : null
    };
  } else if (previous) {
    const bytes = day.bytes + (ledgerTotal(next) - ledgerTotal(previous));
    if (Number.isSafeInteger(bytes) && bytes >= day.bytes) {
      day.bytes = bytes;
      day.at = time;
    }
  }
}
function todayFor(state, latest, now) {
  const day = state.trafficDay;
  return day && latest && day.at === latest.t && day.start === midnight(now) ? day : null;
}
function usageText(state, latest, snap, now) {
  if (args.traffic === 'today') {
    const day = todayFor(state, latest, now);
    return L('今日 ', 'Today ') + (day ? formatBytes(day.bytes) : '—');
  }
  if (args.traffic === 'total') {
    const ledger = state.trafficLedger;
    return L('累计 ', 'Total ') + (ledger ? formatBytes(ledgerTotal(ledger)) : '—');
  }
  return L('流量 ', 'Used ') + formatBytes(snap.down + snap.up);
}
function appendDay(lines, state, latest, now) {
  const day = todayFor(state, latest, now);
  if (day) lines.push(L('今日 ', 'Today ') + formatBytes(day.bytes) +
    (day.previous == null ? '' : L(' · 昨日 ', ' · Yesterday ') + formatBytes(day.previous)));
}
function formatBytes(bytes) {
  let unit = 0, n = bytes;
  const units = ['B','KB','MB','GB','TB','PB'];
  while (n >= 1000 && unit < units.length-1) { n /= 1000; unit++; }
  if (unit > 0 && unit < units.length-1 && Number(n.toFixed(2)) >= 1000) { n /= 1000; unit++; }
  return (unit === 0 ? String(Math.round(n)) : n.toFixed(2)) + ' ' + units[unit];
}
// One traversal of Prometheus text for gauges, metadata and optional interface
// counters. A malformed traffic row never blocks memory diagnostics.
function parseMetrics(body) {
  if (body && typeof body === 'object') body = body.content || body.body || body.data || '';
  const result = {};
  if (typeof body === 'string') {
    const rows = /^[\uFEFF \t]*surge_(?:(memory_bytes|uptime_seconds|active_requests|dns_cache_entries|active_bans)[ \t]+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(?=\s|$)|build_info\{([^\r\n]*)\}|interface_(in|out)_bytes_total(?=\{|[ \t]|[\r\n]|$)([^\r\n]*))/gm;
    const fields = /^\{interface="((?:\\.|[^"\\\r\n])*)"\}[ \t]+(\S+)(?:[ \t]+[^\r\n]*)?$/;
    const numeric = /^\+?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    let row, gaugesReady=false, invalidTraffic=false, seen=null, down=0, up=0;
    let wifi = null, cell = null;
    while ((row=rows.exec(body)) !== null) {
      if (row[4]) {
        if (!trafficEnabled || invalidTraffic) {
          if (gaugesReady) break;
          continue;
        }
        const item=fields.exec(row[5]);
        if (!item || !numeric.test(item[2])) { invalidTraffic=true; seen=null; if (gaugesReady) break; continue; }
        const n=Number(item[2]);
        if (!Number.isSafeInteger(n) || n<0) { invalidTraffic=true; seen=null; if (gaugesReady) break; continue; }
        if (!seen) seen=new Map();
        const mask=row[4]==='in'?1:2;
        const prior=seen.get(item[1])||0;
        if (prior&mask) { invalidTraffic=true; seen=null; if (gaugesReady) break; continue; }
        seen.set(item[1],prior|mask);
        if (mask===1) down+=n; else up+=n;
        // Only group explicit transport labels. Never infer a radio from en0
        // on a Mac or persist interface names, SSIDs or policy names.
        if (!mac) {
          if (/^(?:wi-?fi|wlan|无线局域网)$/i.test(item[1])) wifi = (wifi || 0) + n;
          else if (/^(?:cellular(?: data)?|蜂窝(?:数据|网络)?|pdp_ip\d+)$/i.test(item[1])) cell = (cell || 0) + n;
        }
        if (!Number.isSafeInteger(down+up)) {
          invalidTraffic=true; seen=null;
          if (gaugesReady) break;
        }
        continue;
      }
      if (gaugesReady) continue;
      if (row[1]) result['surge_'+row[1]]=Number(row[2]);
      else {
        const version=/(?:^|,)\s*version="([^"]*)"/.exec(row[3]);
        const build=/(?:^|,)\s*build="([^"]*)"/.exec(row[3]);
        const system=/(?:^|,)\s*system="([^"]*)"/.exec(row[3]);
        if(version)result.__version=version[1];
        if(build)result.__build=build[1];
        if(system)result.__system=system[1];
      }
      gaugesReady=!!(result.__version && result.__build && result.surge_memory_bytes>0 &&
        finite(result.surge_uptime_seconds) && finite(result.surge_active_requests) &&
        finite(result.surge_dns_cache_entries) && finite(result.surge_active_bans));
      if (gaugesReady && (!trafficEnabled || invalidTraffic)) break;
    }
    if (trafficEnabled) {
      if (seen && !invalidTraffic) {
        for (const mask of seen.values()) if(mask!==3){invalidTraffic=true;break;}
      }
      result.traffic=seen && !invalidTraffic ? {down,up} : null;
      if (result.traffic && wifi !== null) result.traffic.wifi = wifi;
      if (result.traffic && cell !== null) result.traffic.cell = cell;
    }
  }
  if (!(value(result,'surge_memory_bytes')>0)) {
    result.fault='内存指标缺失或格式异常';
    result.retryable=true;
  }
  return result;
}
function withDeadline(ms, fallback, invoke) {
  return new Promise(resolve => {
    let completed = false;
    const finish = result => {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      resolve(result);
    };
    finish.isSettled = () => completed;
    const timer = setTimeout(() => finish(fallback), ms);
    try { invoke(finish); }
    catch (_) { finish(fallback); }
  });
}
function httpAPI(method, path, timeout = 4500) {
  return withDeadline(timeout, {error: '本机 API 无响应'}, finish => {
    $httpAPI(method, path, null, finish);
  });
}
function hasError(result) {
  return result == null || (typeof result === 'object' &&
    !!(result.error || result.success === false));
}
function value(metrics, key) {
  const num = metrics && metrics[key];
  return finite(num) ? num : null;
}
function buildInfo(metrics) {
  const env = typeof $environment === 'object' && $environment ? $environment : {};
  return {
    __version: clean(metrics.__version) || clean(env['surge-version']),
    __build: clean(metrics.__build) || clean(env['surge-build']),
    __system: clean(metrics.__system) || clean(env.system)
  };
}
function versionText(info) {
  const version = info.__version, revision = info.__build;
  return version ? version + (revision && !version.includes(revision) ? ' (' + revision + ')' : '') : L('版本未知', 'version unknown');
}
function clean(input) {
  const s = input == null ? '' : String(input).trim();
  return !s || s === 'undefined' || s === 'null' ? '' : s.replace(/^Surge\s+/i, '');
}
function parseArgs(input) {
  const params = Object.create(null);
  for (const item of input.split('&')) {
    const separator = item.indexOf('=');
    if (separator < 0) continue;
    const key = item.slice(0, separator).trim(), raw = item.slice(separator + 1);
    try { params[key] = raw.includes('%') ? decodeURIComponent(raw) : raw; }
    catch (_) { params[key] = raw; }
  }
  return params;
}
function finite(num) { return typeof num === 'number' && Number.isFinite(num) && num >= 0; }
function limitInt(value, fallback, low, high) {
  const num = Number(value);
  return Number.isFinite(num) && num >= low && num <= high ? Math.floor(num) : fallback;
}
function fixed(num) { return finite(num) ? num.toFixed(1) : '—'; }
function signed(num, decimals = 1) {
  const rounded = num.toFixed(decimals);
  return num >= 0 ? '+' + rounded : rounded;
}
function count(num) { return finite(num) ? String(Math.round(num)) : '—'; }
function briefAge(ms) {
  if (ms < 60000) return L('刚刚', 'just now');
  if (ms < 3600000) return Math.floor(ms / 60000) + L('分钟前', 'm ago');
  return Math.floor(ms / 3600000) + L('小时前', 'h ago');
}
function briefDuration(seconds) {
  if (seconds < 60) return L('不足1分钟', '<1m');
  let minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440); minutes %= 1440;
  const hours = Math.floor(minutes / 60); minutes %= 60;
  return ((days ? days + L('天', 'd ') : '') + (hours ? hours + L('小时', 'h ') : '') +
    (minutes ? minutes + L('分', 'm') : '')).trimEnd();
}
function timeHM(ms) {
  const date = new Date(ms);
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}
function dateTime(ms) {
  const date = new Date(ms);
  return pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + timeHM(ms);
}
function pad(num) { return String(num).padStart(2, '0'); }
function message(error) { return String(error && error.message ? error.message : error).slice(0, 140); }
