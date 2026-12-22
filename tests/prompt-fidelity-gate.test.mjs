#!/usr/bin/env node
// prompt-fidelity-gate 单测: node tests/prompt-fidelity-gate.test.mjs
// 正例全过 + 各 FAIL 负对照 + PARTIAL; 负对照形状取 2026-12-20
// 10 例差异分析真实病灶 (06 无手违硬约束/05 油泵 3≠4/07 无笼
// 场景身份错/01 缺飞橇身份件), 只借病灶形状不引案例原件。
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROMPT_FIDELITY, fidelityItemsVerdict, representationVerdict,
  densityBudgetVerdict, hudVerdict, compositionVerdict,
  promptFidelityGate,
} from '../tools/prompt-fidelity-gate.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};

const good = {
  caseId: 'synthetic-good',
  items: [
    { id: 'hero', kind: 'identity', label: '主体身份件在场',
      status: 'present', evidence: '首帧中心主体可指认' },
    { id: 'pumps', kind: 'count', label: '油泵数量',
      expectedCount: 4, actualCount: 4,
      status: 'present', evidence: '等距帧逐台数 4 台' },
    { id: 'no-hands', kind: 'hard-constraint', label: '无手',
      status: 'present', evidence: '全帧核对无手部出现' },
    { id: 'cage', kind: 'scene-identity', label: '笼内微缩景观',
      status: 'present', evidence: '笼体边框与笼内设施在场' },
    { id: 'drag', kind: 'interaction', label: '拖拽旋转可用',
      status: 'present', evidence: '交互录制拖拽后视角转动' },
  ],
  representation: { domain: 'spatial', mode: 'isometric' },
  densityBudget: { subjectDensityShare: 0.7,
    backgroundScatterShare: 0.15, negativeSpaceShare: 0.3 },
  hud: { mode: 'integrated', evidence: '标题排版与场景同字体同色板' },
  composition: {
    subjectOccupancy: { target: [0.35, 0.75], actual: 0.55,
      evidence: '首帧主体框 bbox 面积份额, separation occupancy 同口径' },
    largePlanes: [
      { id: 'canopy-roof', share: 0.22, detail: 'treated',
        treatment: '面板缝网格+积水反光+通风帽' },
      { id: 'ground', share: 0.18, detail: 'detailed',
        evidence: '沥青噪点+伸缩缝+湿地倒影条' },
    ],
    shot: { type: 'hero', refType: 'hero', azimuthDeg: 35 },
    backgroundContext: { mode: 'context',
      layers: ['远山剪影', '林线', '雾带'],
      evidence: '帧上缘与店后可见剪影层' },
  },
};
const clone = o => JSON.parse(JSON.stringify(o));

// 正例
let r = promptFidelityGate(clone(good));
ok('正例 PASS', r.verdict === 'PASS', JSON.stringify(r.fails));
ok('覆盖率 1', r.coverage === 1, String(r.coverage));
ok('逐项报告齐', r.items.length === 5
  && r.items.every(i => i.effectiveStatus === 'present'));
ok('三子门 PASS', r.representation.verdict === 'PASS'
  && r.densityBudget.verdict === 'PASS' && r.hud.verdict === 'PASS');

// 真实病灶形状负对照 (逐例单变量注入, 其余保持正例)
const neg = (name, mutate, needle) => {
  const dd = clone(good); mutate(dd);
  const rr = promptFidelityGate(dd);
  ok(name, rr.verdict === 'FAIL' && rr.fails.some(f => f.includes(needle)),
    rr.verdict + ' ' + JSON.stringify(rr.fails));
};
neg('06 违硬约束: 无手帧中有手 FAIL', dd => {
  const it = dd.items.find(i => i.id === 'no-hands');
  it.status = 'violated'; it.evidence = '帧中出现手部';
}, '违硬约束');
neg('05 数量不符: 油泵 3≠4 FAIL (status 写 present 也不覆盖实数)', dd => {
  const it = dd.items.find(i => i.id === 'pumps');
  it.actualCount = 3;
}, '数量不符');
neg('07 场景身份错: 无笼户外侧视 FAIL', dd => {
  const it = dd.items.find(i => i.id === 'cage');
  it.status = 'violated'; it.evidence = '无笼体, 户外场景';
}, '场景身份错');
neg('01 身份件缺失: 缺飞橇四驯鹿 FAIL', dd => {
  dd.items.push({ id: 'sleigh', kind: 'identity',
    label: '飞橇四驯鹿', status: 'absent', evidence: '全帧无飞橇' });
}, '身份件缺失');
neg('场景身份 absent FAIL', dd => {
  dd.items.find(i => i.id === 'cage').status = 'absent';
}, '场景身份');
neg('硬约束 absent (未成立) FAIL', dd => {
  dd.items.find(i => i.id === 'no-hands').status = 'absent';
}, '硬约束未成立');
neg('交互缺失 FAIL', dd => {
  dd.items.find(i => i.id === 'drag').status = 'absent';
}, '交互缺失');
neg('空 items FAIL', dd => { dd.items = []; }, 'items 为空');
neg('id 重复 FAIL', dd => { dd.items[1].id = 'hero'; }, 'id 重复');
neg('kind 枚举外 FAIL', dd => { dd.items[0].kind = 'vibe'; }, 'kind=');
neg('status 枚举外 FAIL', dd => { dd.items[0].status = 'maybe'; }, 'status=');
neg('count 实数非整数 FAIL', dd => {
  dd.items.find(i => i.id === 'pumps').actualCount = 3.5;
}, '非非负整数');

// PARTIAL: unverified / present 无 evidence / count 缺实数
let d = clone(good);
d.items[0].status = 'unverified'; delete d.items[0].evidence;
r = promptFidelityGate(d);
ok('unverified PARTIAL 不 FAIL', r.verdict === 'PARTIAL'
  && r.coverage === 0.8, r.verdict + ' cov=' + r.coverage);
d = clone(good); delete d.items[0].evidence;
r = promptFidelityGate(d);
ok('present 无 evidence 降 unverified PARTIAL', r.verdict === 'PARTIAL'
  && r.items[0].effectiveStatus === 'unverified'
  && r.coverage === 0.8, JSON.stringify(r.partials));
d = clone(good); delete d.items[1].actualCount;
r = promptFidelityGate(d);
ok('count 缺 actualCount PARTIAL', r.verdict === 'PARTIAL'
  && r.items[1].effectiveStatus === 'unverified', r.verdict);

// representation: 默认 3d / 平面须理由 / 2d 域明示豁免
ok('空间 isometric PASS',
  representationVerdict({ domain: 'world', mode: 'perspective' }).verdict === 'PASS');
ok('空间 front 无 styleReason FAIL',
  representationVerdict({ domain: 'spatial', mode: 'front' }).verdict === 'FAIL');
ok('空间 side 无 styleReason FAIL',
  representationVerdict({ domain: 'spatial', mode: 'side' }).verdict === 'FAIL');
r = representationVerdict({ domain: 'spatial', mode: 'side',
  styleReason: '横版卷轴题材, prompt 明示侧视' });
ok('空间 side 有 styleReason 降 WARN 留痕', r.verdict === 'WARN', r.verdict);
ok('2d 域明示豁免: ui front PASS',
  representationVerdict({ domain: '2d-ui', mode: 'front' }).verdict === 'PASS');
ok('2d 域明示豁免: chart flat-2d PASS',
  representationVerdict({ domain: 'chart', mode: 'flat-2d' }).verdict === 'PASS');
ok('2d 域明示豁免: illustration side PASS',
  representationVerdict({ domain: 'illustration', mode: 'side' }).verdict === 'PASS');
ok('平面未声明 domain FAIL (不许静默冒充 2d 域)',
  representationVerdict({ mode: 'front' }).verdict === 'FAIL');
ok('3d 未声明 domain PARTIAL',
  representationVerdict({ mode: '3d' }).verdict === 'PARTIAL');
ok('representation 未声明 PARTIAL',
  representationVerdict(undefined).verdict === 'PARTIAL');
ok('domain 枚举外 FAIL',
  representationVerdict({ domain: 'dream', mode: '3d' }).verdict === 'FAIL');
ok('mode 枚举外 FAIL',
  representationVerdict({ domain: 'spatial', mode: 'hologram' }).verdict === 'FAIL');
neg('整门: 空间正面无理由 FAIL', dd => {
  dd.representation = { domain: 'spatial', mode: 'front' };
}, 'styleReason');

// densityBudget: 撒点超靶 WARN/FAIL, 主体/负空间靶, 改靶留痕
ok('密度正例 PASS', densityBudgetVerdict(clone(good.densityBudget)).verdict === 'PASS');
r = densityBudgetVerdict({ subjectDensityShare: 0.6,
  backgroundScatterShare: 0.35, negativeSpaceShare: 0.25 });
ok('均匀撒点超靶容忍带内 WARN', r.verdict === 'WARN', JSON.stringify(r.warns));
r = densityBudgetVerdict({ subjectDensityShare: 0.4,
  backgroundScatterShare: 0.55, negativeSpaceShare: 0.25 });
ok('均匀撒点大幅超靶 FAIL', r.verdict === 'FAIL'
  && r.fails.some(f => f.includes('均匀撒点')), JSON.stringify(r.fails));
r = densityBudgetVerdict({ subjectDensityShare: 0.3,
  backgroundScatterShare: 0.2, negativeSpaceShare: 0.3 });
ok('主体内密度远低于靶 FAIL', r.verdict === 'FAIL'
  && r.fails.some(f => f.includes('主体内密度')), JSON.stringify(r.fails));
r = densityBudgetVerdict({ subjectDensityShare: 0.7,
  backgroundScatterShare: 0.1, negativeSpaceShare: 0.02 });
ok('负空间占幅远低于靶 FAIL', r.verdict === 'FAIL'
  && r.fails.some(f => f.includes('负空间')), JSON.stringify(r.fails));
r = densityBudgetVerdict({ subjectDensityShare: 0.7,
  backgroundScatterShare: 0.15, negativeSpaceShare: 0.15 });
ok('负空间略低于靶 WARN', r.verdict === 'WARN', r.verdict);
ok('densityBudget 未声明 PARTIAL',
  densityBudgetVerdict(undefined).verdict === 'PARTIAL');
ok('份额缺失 PARTIAL', densityBudgetVerdict(
  { subjectDensityShare: 0.7 }).verdict === 'PARTIAL');
ok('份额出 [0,1] FAIL', densityBudgetVerdict({ subjectDensityShare: 1.4,
  backgroundScatterShare: 0.1, negativeSpaceShare: 0.3 }).verdict === 'FAIL');
// 本题靶值: 密集室内放宽负空间靶须理由
const dense = { subjectDensityShare: 0.75, backgroundScatterShare: 0.1,
  negativeSpaceShare: 0.08, targets: { negativeSpaceMin: 0.05 } };
r = densityBudgetVerdict(clone(dense));
ok('放宽靶无 targetReason WARN 留痕', r.verdict === 'WARN'
  && r.warns.some(w => w.includes('targetReason')), JSON.stringify(r.warns));
r = densityBudgetVerdict({ ...clone(dense),
  targetReason: '密集室内题材, 负空间在组间空隙不在画幅留白' });
ok('放宽靶有 targetReason 按本题靶判 PASS', r.verdict === 'PASS', r.verdict);
ok('默认靶 tuned 起始带在场',
  PROMPT_FIDELITY.densityTargets.backgroundScatterMax === 0.25
  && PROMPT_FIDELITY.densityFailMargin > 0);
neg('整门: 雪点均匀撒满 FAIL', dd => {
  dd.densityBudget = { subjectDensityShare: 0.35,
    backgroundScatterShare: 0.6, negativeSpaceShare: 0.05 };
}, '均匀撒点');

// hud: 模板黑标签禁止 / 三模式 / 未声明 PARTIAL
ok('hud none PASS', hudVerdict({ mode: 'none' }).verdict === 'PASS');
ok('hud none 字符串简写 PASS', hudVerdict('none').verdict === 'PASS');
ok('hud integrated+evidence PASS',
  hudVerdict({ mode: 'integrated', evidence: '游戏 HUD 与场景一体' }).verdict === 'PASS');
ok('hud integrated 无 evidence PARTIAL',
  hudVerdict({ mode: 'integrated' }).verdict === 'PARTIAL');
ok('hud declared-product-ui+reason PASS', hudVerdict(
  { mode: 'declared-product-ui', reason: '产品界面本体即题材' }).verdict === 'PASS');
ok('hud declared-product-ui 无指认 PARTIAL',
  hudVerdict({ mode: 'declared-product-ui' }).verdict === 'PARTIAL');
ok('hud generic-black-label FAIL',
  hudVerdict({ mode: 'generic-black-label' }).verdict === 'FAIL');
ok('hud generic-black-label 带理由也 FAIL (无 waiver)', hudVerdict(
  { mode: 'generic-black-label', reason: '习惯了' }).verdict === 'FAIL');
ok('hud 未声明 PARTIAL', hudVerdict(undefined).verdict === 'PARTIAL');
ok('hud 枚举外 FAIL', hudVerdict({ mode: 'fancy' }).verdict === 'FAIL');
neg('整门: 左上黑标签 FAIL', dd => {
  dd.hud = { mode: 'generic-black-label' };
}, '模板黑标签禁止');

// 三声明全缺: 清单全 present 也只 PARTIAL (不假 PASS)
d = clone(good);
delete d.representation; delete d.densityBudget; delete d.hud;
r = promptFidelityGate(d);
ok('三声明全缺 PARTIAL', r.verdict === 'PARTIAL'
  && r.partials.length === 3, r.verdict + ' ' + r.partials.length);
// fidelity 嵌套展开
r = promptFidelityGate({ fidelity: clone(good) });
ok('declare.fidelity 嵌套 PASS', r.verdict === 'PASS', r.verdict);
// FAIL 压 PARTIAL
d = clone(good); d.items[0].status = 'unverified';
d.hud = { mode: 'generic-black-label' };
ok('FAIL 优先于 PARTIAL', promptFidelityGate(d).verdict === 'FAIL');
// 纯核直引
ok('fidelityItemsVerdict 覆盖率口径',
  fidelityItemsVerdict(clone(good.items)).coverage === 1);

// composition 三声明 (2026-12-21 10 轮: 主体偏小/大平面空白/
// 背景虚空; 负对照形状取 01 占宽 55%、05 棚顶约 1/4 空白紫板)
ok('composition 正例 PASS',
  compositionVerdict(clone(good.composition)).verdict === 'PASS');
ok('composition 未声明 PARTIAL',
  compositionVerdict(undefined).verdict === 'PARTIAL');
d = clone(good); delete d.composition;
ok('整门: composition 缺失封顶 PARTIAL',
  promptFidelityGate(d).verdict === 'PARTIAL');
neg('整门: 主体占幅实测低于靶 FAIL (主体偏小)', dd => {
  dd.composition.subjectOccupancy.actual = 0.18;
}, '主体偏小');
d = clone(good); delete d.composition.subjectOccupancy.actual;
ok('整门: 占幅只有靶无实测 PARTIAL',
  promptFidelityGate(d).verdict === 'PARTIAL');
neg('整门: 大平面 plain 0.25 无处理 FAIL (空白棚顶)', dd => {
  dd.composition.largePlanes = [
    { id: 'canopy-roof', share: 0.25, detail: 'plain' }];
}, '空白大面');
d = clone(good);
d.composition.largePlanes = [{ id: 'base', share: 0.12, detail: 'plain' }];
ok('整门: 大平面 plain 0.12 无处理 WARN',
  promptFidelityGate(d).verdict === 'WARN');
d = clone(good); delete d.composition.largePlanes;
ok('整门: 大平面未盘点 PARTIAL',
  promptFidelityGate(d).verdict === 'PARTIAL');
neg('整门: 背景 void 无理由 FAIL', dd => {
  dd.composition.backgroundContext = { mode: 'void' };
}, 'voidReason');
d = clone(good); d.composition.backgroundContext = { mode: 'context' };
ok('整门: 背景 context 无 layers PARTIAL',
  promptFidelityGate(d).verdict === 'PARTIAL');
d = clone(good);
d.composition.backgroundContext = { mode: 'void',
  voidReason: '产品白棚题材, prompt 明示纯背景' };
ok('背景 void 带理由 PASS', promptFidelityGate(d).verdict === 'PASS',
  JSON.stringify(promptFidelityGate(d).fails));

d = clone(good); delete d.composition.shot;
ok('整门: shot 未声明 PARTIAL', promptFidelityGate(d).verdict === 'PARTIAL');
d = clone(good); d.composition.shot = { type: 'gameplay', refType: 'menu', azimuthDeg: 35 };
ok('整门: 帧型与原版不一致 WARN', promptFidelityGate(d).verdict === 'WARN');
d = clone(good); d.composition.shot = { type: 'hero', azimuthDeg: 0 };
ok('整门: 纯侧面方位角 WARN', promptFidelityGate(d).verdict === 'WARN');
d = clone(good); d.composition.shot = { type: 'hero', azimuthDeg: 0, azimuthReason: '2d插画域侧面构图' };
ok('shot 方位角带理由 PASS', promptFidelityGate(d).verdict === 'PASS');
neg('整门: shot.type 非枚举 FAIL', dd => { dd.composition.shot.type = 'cinematic'; }, 'shot.type');

// CLI: stdin 正例退出 0, 负例退出 1, PARTIAL 退出 0, 无参/坏 JSON 退出 2
const gate = join(dirname(fileURLToPath(import.meta.url)), '..',
  'tools', 'prompt-fidelity-gate.mjs');
const runCli = (input, args = ['-']) => spawnSync(process.execPath,
  [gate, ...args], { input, encoding: 'utf8' });
ok('CLI 正例 exit 0', runCli(JSON.stringify(good)).status === 0);
const bad = clone(good); bad.hud = { mode: 'generic-black-label' };
ok('CLI 负例 exit 1', runCli(JSON.stringify(bad)).status === 1);
const partial = clone(good); partial.items[0].status = 'unverified';
ok('CLI PARTIAL exit 0', runCli(JSON.stringify(partial)).status === 0);
ok('CLI --json 兼容 exit 0',
  runCli(JSON.stringify(good), ['-', '--json']).status === 0);
ok('CLI 无参 exit 2',
  spawnSync(process.execPath, [gate], { encoding: 'utf8' }).status === 2);
ok('CLI 坏 JSON exit 2', runCli('{oops').status === 2);
const cliOut = JSON.parse(runCli(JSON.stringify(good)).stdout);
ok('CLI 输出含 verdict/coverage/逐项',
  cliOut.verdict === 'PASS' && cliOut.coverage === 1
  && cliOut.items.length === 5);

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
