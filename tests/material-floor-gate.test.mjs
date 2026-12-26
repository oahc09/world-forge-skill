#!/usr/bin/env node
// material-floor-gate 单测: node tests/material-floor-gate.test.mjs
// 正例全过 + 负对照逐类抓 (平涂/缺引用/缺图/猜 repeat/出带无
// deviation/E required 未启用/资产账缺/盲评地板), 起始带公式
// 随场景因子移动 (范围非死值), CLI 退出码。
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  startingBand, routeEDecision, materialFloorGate,
} from '../tools/material-floor-gate.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};

const goodPiece = {
  id: 'cliff', role: 'hero', screenShare: 0.4,
  materialClass: 'stone', calibrationRef: 'catalog/material-catalog.md#stone',
  source: 'routeE-pbr', surfaceMeters: [12, 9], repeat: [4, 3],
  maps: { baseColor: true, normal: true, roughness: true, ao: true },
  params: { roughness: 0.88, metalness: 0, envMapIntensity: 0.45, normalScale: 1.1, albedoLinear: 0.18 },
  asset: { license: 'CC0', sourceUrl: 'https://polyhaven.com', mask: 'slope-mask', speciesCheck: 'granite-vs-scene', valueAlign: 'mean-L matched' },
};
const good = {
  style: 'realistic', claimPolished: true, blindMaterialScore: 3.2,
  routeEContext: { heroSurfaceShare: 0.4, legalAssetAvailable: true },
  routeE: { enabled: true },
  pieces: [goodPiece,
    { id: 'sky', role: 'background', screenShare: 0.3, exempt: 'sky 非 PBR' }],
};
const clone = o => JSON.parse(JSON.stringify(o));

// 正例
let r = materialFloorGate(clone(good));
ok('正例 PASS', r.verdict === 'PASS', JSON.stringify(r.fails));
ok('覆盖率只算强制件', r.coverage > 0.5, String(r.coverage));

// 路线 E 判定
ok('E required: 写实+大表面+有资产',
  routeEDecision({ style: 'realistic', heroSurfaceShare: 0.4, legalAssetAvailable: true }).decision === 'required');
ok('E not-required: flat 风格',
  routeEDecision({ style: 'flat-illustration', heroSurfaceShare: 0.9 }).decision === 'not-required');
ok('E not-required: 小表面',
  routeEDecision({ style: 'realistic', heroSurfaceShare: 0.05, nearSurfacePx: 100 }).decision === 'not-required');
ok('E waiverPath: 无合法资产',
  routeEDecision({ style: 'realistic', heroSurfaceShare: 0.4, legalAssetAvailable: false }).waiverPath === true);
ok('E recommended: 程序化已有盲评证据',
  routeEDecision({ style: 'realistic', heroSurfaceShare: 0.4, proceduralVisibilityOk: true }).decision === 'recommended');

// E required 未启用无 waiver -> FAIL; 有 waiver -> PARTIAL 封顶
let d = clone(good); d.routeE = { enabled: false };
d.pieces[0].source = 'procedural'; delete d.pieces[0].asset;
r = materialFloorGate(d);
ok('E required 未启用无 waiver FAIL', r.verdict === 'FAIL'
  && r.fails.some(f => f.includes('路线 E')), JSON.stringify(r.fails));
d.routeE = { enabled: false, waiver: { reason: '资产包体超预算', fallback: '程序化三件套+visibilityAudit' } };
r = materialFloorGate(d);
ok('E waiver 降 PARTIAL 不 FAIL', r.verdict === 'PARTIAL', r.verdict);

// 逐件标定负对照
const neg = (name, mutate, needle) => {
  const dd = clone(good); mutate(dd);
  const rr = materialFloorGate(dd);
  ok(name, rr.verdict === 'FAIL' && rr.fails.some(f => f.includes(needle)),
    JSON.stringify(rr.fails));
};
neg('小占幅未填角色仍按 support 标定', dd => {
  dd.pieces.push({ id: 'stone', screenShare: 0.01 });
}, 'stone: 缺 materialClass');
neg('平涂 hero FAIL', dd => { dd.pieces[0].source = 'flat'; }, '平涂');
neg('缺 materialClass FAIL', dd => { delete dd.pieces[0].materialClass; }, 'materialClass');
neg('类不在 catalog FAIL', dd => { dd.pieces[0].materialClass = 'unobtanium'; }, '不在 44 类');
neg('缺 calibrationRef FAIL', dd => { delete dd.pieces[0].calibrationRef; }, 'calibrationRef');
neg('缺 normal 图 FAIL', dd => { dd.pieces[0].maps.normal = false; }, 'normal');
neg('缺 surfaceMeters FAIL', dd => { delete dd.pieces[0].surfaceMeters; }, 'surfaceMeters');
neg('猜 repeat 尺度脱钩 FAIL', dd => { dd.pieces[0].repeat = [40, 30]; }, '尺度脱钩');
neg('资产缺掩膜账 FAIL', dd => { delete dd.pieces[0].asset.mask; }, '掩膜');
neg('资产缺授权账 FAIL', dd => { delete dd.pieces[0].asset.license; }, '授权账');
neg('rough 出带无 deviation FAIL', dd => { dd.pieces[0].params.roughness = 0.2; }, '出起始带');
neg('albedo 出物理带 FAIL', dd => { dd.pieces[0].params.albedoLinear = 0.005; }, '物理带');
neg('polished 宣称盲评材质<3 FAIL', dd => { dd.blindMaterialScore = 1.55; }, '地板维');
neg('空 pieces FAIL', dd => { dd.pieces = []; }, 'pieces 为空');
neg('hero 豁免不生效 FAIL', dd => {
  dd.pieces[0] = { id: 'cliff', role: 'hero', screenShare: 0.4, exempt: '想偷懒' };
}, 'materialClass');

// deviation 登记后出带降 WARN
d = clone(good); d.pieces[0].params.roughness = 0.2;
d.pieces[0].deviations = [{ param: 'roughness', reason: '瀑布湿岩面', sceneFactor: 'wetness=1' }];
r = materialFloorGate(d);
ok('出带+deviation 降 WARN', r.verdict === 'WARN', r.verdict + JSON.stringify(r.fails));

// 无盲评材质分封顶 PARTIAL
d = clone(good); delete d.blindMaterialScore;
r = materialFloorGate(d);
ok('无盲评材质分 PARTIAL', r.verdict === 'PARTIAL', r.verdict);

// 起始带公式: 湿润下移带心, 风格化放宽带宽, 金属湿移小于介电
const dry = startingBand('stone', {});
const wet = startingBand('stone', { wetness: 1 });
ok('wetness 下移 stone rough 带心', wet.roughness.center < dry.roughness.center - 0.3,
  `${dry.roughness.center}->${wet.roughness.center}`);
const sty = startingBand('stone', { stylization: 1 });
ok('stylization 放宽带宽',
  (sty.roughness.hi - sty.roughness.lo) > (dry.roughness.hi - dry.roughness.lo));
const metalDry = startingBand('metal', {}), metalWet = startingBand('metal', { wetness: 1 });
ok('金属 wet 移幅小于介电',
  (metalDry.roughness.center - metalWet.roughness.center)
  < (dry.roughness.center - wet.roughness.center));
ok('带含公式可复核', /roughBase/.test(dry.roughness.formula));
let threw = false;
try { startingBand('nope', {}); } catch { threw = true; }
ok('未知类抛错不猜', threw);

// CLI: stdin 正例退出 0, 负例退出 1, 无参退出 2
const gate = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'material-floor-gate.mjs');
const runCli = (input, args = ['-']) => spawnSync(process.execPath, [gate, ...args],
  { input, encoding: 'utf8' });
ok('CLI 正例 exit 0', runCli(JSON.stringify(good)).status === 0);
const bad = clone(good); bad.pieces[0].source = 'flat';
ok('CLI 负例 exit 1', runCli(JSON.stringify(bad)).status === 1);
ok('CLI 无参 exit 2', spawnSync(process.execPath, [gate], { encoding: 'utf8' }).status === 2);
ok('CLI 坏 JSON exit 2', runCli('{oops').status === 2);

// Windows 入口回归 (2026-12-21): 禁 file:// 拼接 argv[1] (反斜杠/
// 盘符永不相等 -> 静默 exit 0); 相对路径调用与坏 JSON 必须有输出.
{
  const src = readFileSync(gate, 'utf8');
  ok('入口判断无 file://argv 拼接', !/isMain\s*=.*file:\/\//.test(src));
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const rel = spawnSync(process.execPath,
    [join('tools', gate.split(/[\\/]/).pop()), '-'],
    { input: '{oops', encoding: 'utf8', cwd: root });
  ok('CLI 相对路径坏 JSON exit 2 且 stderr 非空',
    rel.status === 2 && /input error/.test(rel.stderr || ''),
    `status=${rel.status} stderr=${(rel.stderr || '').slice(0, 80)}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
