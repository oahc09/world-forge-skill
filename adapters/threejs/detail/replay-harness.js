// detail/replay-harness @approx 输入回放验证核:事件表录制与固定步回放和状态哈希序列与首个分歧步定位
// 规格 spec/astra-gallery-mechanisms.md §15 第5项验证缺口补强(2026-12-19 多轮打磨第1轮C组)。
// 定位:只补验证手段——把时序类机制(跳跃缓冲/相位钟/刷怪表等)的输入钉成事件表,
// 同一事件表固定步回放两次比对状态哈希序列,分歧定位到步。它证明的是
// 「给定输入表与固定步长,step 函数确定性可复现」,不证明真机帧时/听感/GPU 画面,
// 十件 PARTIAL 不因此摘帽,真机与听感与 GPU 交叉验证仍 UNVERIFIED。
// 纪律:纯函数零依赖可 node 单测;不读墙钟不读随机源,时间只来自事件表与步长;
// 事件载荷与状态须为可规范化的普通数据(数/串/布尔/null/数组/普通对象),
// 函数与类实例与循环引用在规范化时显式报错,不静默吞掉。

// ---------- 规范化与哈希 ----------
// canonicalize:键排序的稳定序列化。数值按 quantize 网格吸附(默认 1e-9 绝对网格,
// 只吸收浮点表示噪声,不掩盖真实分歧;跨引擎浮点差更大时调用方显式放宽并声明)。
// -0 归 0;非有限数显式报错(状态里出现 NaN 本身就是分歧信号,不许哈希成同值)。
// 量级守卫(第8轮):|v| 大到 v/quantize 溢出时吸附结果为 Infinity——旧版把
// 1e308 与 1.7e308 都序列化成 "Infinity" 哈希碰撞,违背上行自声明。此量级
// 浮点间距远大于网格,吸附无意义,溢出时原样 String(v) 保相异值相异串;
// quantize=Infinity 同理曾让一切数值变 "NaN" 碰撞,须有限。
export function canonicalize(value, { quantize = 1e-9 } = {}) {
  if (!(quantize >= 0) || !Number.isFinite(quantize))
    throw new Error('canonicalize quantize>=0 且有限');
  const seen = new Set();
  const walk = v => {
    if (v === null) return 'null';
    const t = typeof v;
    if (t === 'number') {
      if (!Number.isFinite(v)) throw new Error('canonicalize 非有限数不可哈希');
      let q = quantize > 0 ? Math.round(v / quantize) * quantize : v;
      if (q === 0) q = 0;
      return Number.isFinite(q) ? String(q) : String(v);
    }
    if (t === 'string') return JSON.stringify(v);
    if (t === 'boolean') return v ? 'true' : 'false';
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
      if (seen.has(v)) throw new Error('canonicalize 循环引用不可哈希');
      seen.add(v);
      const out = '[' + [...v].map(walk).join(',') + ']';
      seen.delete(v);
      return out;
    }
    if (t === 'object') {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null)
        throw new Error('canonicalize 只接受普通对象状态');
      if (seen.has(v)) throw new Error('canonicalize 循环引用不可哈希');
      seen.add(v);
      const out = '{' + Object.keys(v).sort()
        .map(k => JSON.stringify(k) + ':' + walk(v[k])).join(',') + '}';
      seen.delete(v);
      return out;
    }
    throw new Error('canonicalize 不可哈希类型 ' + t);
  };
  return walk(value);
}

// FNV-1a 64 位(BigInt 实现,零依赖):同一规范串恒同哈希,跨运行跨机器一致。
export function hashString(str) {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n, mask = 0xffffffffffffffffn;
  for (let i = 0; i < str.length; i++) {
    h ^= BigInt(str.charCodeAt(i) & 0xff);
    h = (h * prime) & mask;
    h ^= BigInt((str.charCodeAt(i) >> 8) & 0xff);
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}

export function hashState(state, opts = {}) {
  return hashString(canonicalize(state, opts));
}

// ---------- 事件表:录制与校验 ----------
// 事件 = {t:秒(>=0 有限), type:非空串, payload:普通数据(可省)}。
// 录制器只收事件不读时钟:调用方把自己的时钟读数传进来,录制与回放同口径。
function cloneData(v) {
  // 递归克隆保 typed array(2026-12-19 C线探针):旧版 JSON 往返把
  // Float32Array 初态变 {"0":1,"1":2} 普通对象,值传初态与工厂初态哈希
  // 不一致、step 读到的状态类型也被偷换。类实例原样透传,由 canonicalize
  // 显式报错(旧版 Date 被 JSON 静默变字符串,同样是偷换)。
  if (Array.isArray(v)) return v.map(cloneData);
  if (ArrayBuffer.isView(v) && !(v instanceof DataView))
    return new v.constructor(v);
  if (v && typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto === Object.prototype || proto === null)
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, cloneData(x)]));
  }
  return v;
}

export function validateEvent(ev, index = -1) {
  const where = index >= 0 ? ' events[' + index + ']' : '';
  if (!ev || typeof ev !== 'object' || Array.isArray(ev))
    throw new Error('validateEvent' + where + ' 须为对象');
  if (!Number.isFinite(ev.t) || ev.t < 0)
    throw new Error('validateEvent' + where + ' t 须为 >=0 有限秒数');
  if (typeof ev.type !== 'string' || ev.type.length === 0)
    throw new Error('validateEvent' + where + ' type 须为非空串');
  if (ev.payload !== undefined) canonicalize(ev.payload);
  return { t: ev.t, type: ev.type, payload: cloneData(ev.payload) };
}

export function createEventRecorder() {
  const events = [];
  return {
    record(t, type, payload) {
      const ev = validateEvent({ t, type, payload }, events.length);
      events.push(ev);
      return ev;
    },
    table() { return events.map(ev => validateEvent(ev)); },
    get length() { return events.length; },
  };
}

// 序列化往返:事件表落盘/跨进程传递后仍是同一张表(哈希口径不变)。
export function serializeEventTable(events) {
  return JSON.stringify(events.map((ev, i) => validateEvent(ev, i)));
}
export function parseEventTable(text) {
  const raw = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error('parseEventTable 须为数组');
  return raw.map((ev, i) => validateEvent(ev, i));
}

// 事件落步:stepIndex = floor(t/dt + 1e-9),恰在步边界的事件归该步(不漂移一格)。
// 同步内保持录制顺序(seq 稳定排序),乱序录入的表按 (t, seq) 归一。
export function bucketEvents(events, { dt = 1 / 60, steps } = {}) {
  if (!(dt > 0) || !Number.isFinite(dt)) throw new Error('bucketEvents dt>0');
  if (!Number.isInteger(steps) || steps < 0)
    throw new Error('bucketEvents steps 须为 >=0 整数');
  const buckets = Array.from({ length: steps }, () => []);
  const dropped = [];
  events.map((ev, seq) => ({ ...validateEvent(ev, seq), seq }))
    .sort((a, b) => (a.t - b.t) || (a.seq - b.seq))
    .forEach(ev => {
      const idx = Math.floor(ev.t / dt + 1e-9);
      if (idx >= steps) dropped.push(ev);
      else buckets[idx].push({ t: ev.t, type: ev.type, payload: ev.payload });
    });
  return { buckets, dropped };
}

// ---------- 固定步回放 ----------
// step(state, inputs, ctx) 任意步进函数:inputs 为本步事件数组(录制序),
// ctx = {step:0 起步号, t:步起始秒, dt}。返回新状态,或原地改后返回 undefined。
// initialState 可为值或工厂函数(每次回放取新份,防两跑共享可变状态假一致)。
// hashes[0] = 初态哈希,hashes[i] = 第 i 步后状态哈希(i 从 1 起),共 steps+1 个。
export function replay({ initialState, events = [], step, dt = 1 / 60,
  steps, hashOpts = {}, collectStates = false } = {}) {
  if (typeof step !== 'function') throw new Error('replay step 须为函数');
  if (!(dt > 0) || !Number.isFinite(dt)) throw new Error('replay dt>0');
  if (!Number.isInteger(steps) || steps < 0)
    throw new Error('replay steps 须为 >=0 整数');
  const { buckets, dropped } = bucketEvents(events, { dt, steps });
  let state = typeof initialState === 'function'
    ? initialState() : cloneData(initialState);
  if (state === undefined) throw new Error('replay initialState 不可省');
  const hashes = [hashState(state, hashOpts)];
  const states = collectStates ? [cloneData(state)] : null;
  for (let i = 0; i < steps; i++) {
    const next = step(state, buckets[i], { step: i, t: i * dt, dt });
    if (next !== undefined) state = next;
    hashes.push(hashState(state, hashOpts));
    if (states) states.push(cloneData(state));
  }
  return { state, hashes, states, dropped, dt, steps };
}

// 两次回放一致性判定 + 首个分歧步定位。
// firstDivergenceStep 为 hashes 下标:0 = 初态就不同,i = 第 i 步后首次不同
// (即步号 i-1 的 step 产出分歧);长度不同且公共前缀全等时为较短长度。
export function compareReplays(a, b) {
  const ha = a.hashes, hb = b.hashes;
  const n = Math.min(ha.length, hb.length);
  for (let i = 0; i < n; i++) {
    if (ha[i] !== hb[i])
      return { equal: false, firstDivergenceStep: i,
        hashA: ha[i], hashB: hb[i], compared: n };
  }
  if (ha.length !== hb.length)
    return { equal: false, firstDivergenceStep: n,
      hashA: ha[n] ?? null, hashB: hb[n] ?? null, compared: n };
  return { equal: true, firstDivergenceStep: -1,
    hashA: null, hashB: null, compared: n };
}

// 一键确定性核查:同参数回放 runs 次(runs>=2),逐对与首跑比对。
// 任一跑分歧即报首个分歧步;全等才 equal。step 闭包若藏可变外部状态,
// 第二跑会与首跑分歧被当场抓住——这正是本核查要防的假确定性。
export function verifyDeterminism(args, { runs = 2 } = {}) {
  if (!Number.isInteger(runs) || runs < 2)
    throw new Error('verifyDeterminism runs>=2');
  const first = replay(args);
  for (let r = 1; r < runs; r++) {
    const again = replay(args);
    const cmp = compareReplays(first, again);
    if (!cmp.equal) return { equal: false, runs, failedRun: r, ...cmp, first };
  }
  return { equal: true, runs, failedRun: -1,
    firstDivergenceStep: -1, compared: first.hashes.length, first };
}
