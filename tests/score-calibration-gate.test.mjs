#!/usr/bin/env node
// score-calibration-gate 单测: node tests/score-calibration-gate.test.mjs
// 校准扣 0.4+区间、自评作交付 FAIL、盲评口径实算核对、
// 差>0.2 触发复评 (均值/地板任一)、复评后解冻、72h 实测
// 形状回放 (自评地板 2.45 vs 盲评 2.03 必须触发)。
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calibrateScore, calibrateDims, scoreCalibrationGate,
} from '../tools/score-calibration-gate.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};
const clone = o => JSON.parse(JSON.stringify(o));

// 校准算术
let c = calibrateScore(3.0);
ok('校准点扣 0.4', c.calibrated === 2.6, String(c.calibrated));
ok('区间扣通胀带 [0.2,0.7]', c.interval[0] === 2.3 && c.interval[1] === 2.8,
  JSON.stringify(c.interval));
c = calibrateScore(1.2);
ok('贴量表底钳制并标注', c.interval[0] === 1 && c.clamped === true);
let threw = false;
try { calibrateScore(5.5); } catch { threw = true; }
ok('出量表抛错', threw);

const dims = calibrateDims({ hook: 4, material: 2.5, composition: 3.5 });
ok('地板维单独校准', dims.floor.dim === 'material' && dims.floor.calibrated === 2.1);
ok('均值校准', Math.abs(dims.mean.calibrated - (10 / 3 - 0.4)) < 0.01);

// 正例: 盲评交付, 差 <=0.2
const good = {
  selfDims: { hook: 3.6, composition: 3.4, light: 3.2, material: 3.0, motion: 3.0 },
  blindDims: { hook: 3.5, composition: 3.3, light: 3.1, material: 2.9, motion: 3.0 },
  blindMeta: { independent: true, judges: 2, anonymous: true },
  delivery: { basis: 'blind', mean: 3.16, floorDim: 'material', floor: 2.9 },
};
let r = scoreCalibrationGate(clone(good));
ok('正例 PASS', r.verdict === 'PASS', JSON.stringify(r.fails));
ok('差账齐全', r.diff && Math.abs(r.diff.meanDiff - 0.08) < 0.01, JSON.stringify(r.diff));

// 72h 实测回放: 自评地板 2.45 vs 盲评 2.03 (差 0.42) 必须触发复评
const replay = {
  selfDims: { hook: 3.2, composition: 3.0, light: 2.9, material: 2.45, motion: 2.6 },
  blindDims: { hook: 2.8, composition: 2.6, light: 2.5, material: 2.03, motion: 2.2 },
  blindMeta: { independent: true, judges: 2, anonymous: true },
  delivery: { basis: 'blind', mean: 2.426, floorDim: 'material', floor: 2.03 },
};
r = scoreCalibrationGate(clone(replay));
ok('72h 回放触发 RE_REVIEW', r.verdict === 'FAIL'
  && r.fails.some(f => f.includes('RE_REVIEW_REQUIRED')), JSON.stringify(r.fails));
// 复评后解冻, 交付改用复评盲分
const reviewed = clone(replay);
reviewed.reReview = { done: true, blindDims: { hook: 2.7, composition: 2.5, light: 2.4, material: 2.0, motion: 2.1 }, note: 'second fresh judge' };
reviewed.delivery = { basis: 'blind', mean: 2.34, floorDim: 'material', floor: 2.0 };
r = scoreCalibrationGate(reviewed);
ok('复评后解冻且原差入账', r.verdict !== 'FAIL'
  && r.notes.some(n => n.includes('原差')), r.verdict + JSON.stringify(r.fails));

// 均值差小但地板差大也触发
const floorOnly = clone(good);
floorOnly.selfDims.material = 3.6; // 地板自评虚高, 盲评地板仍 material 2.9
r = scoreCalibrationGate(floorOnly);
ok('地板维差>0.2 单独触发', r.verdict === 'FAIL'
  && r.fails.some(f => f.includes('RE_REVIEW')), JSON.stringify(r.fails));

// 交付口径负对照
const neg = (name, mutate, needle) => {
  const dd = clone(good); mutate(dd);
  const rr = scoreCalibrationGate(dd);
  ok(name, rr.verdict === 'FAIL' && rr.fails.some(f => f.includes(needle)),
    JSON.stringify(rr.fails));
};
neg('仅复评分不可交付', dd => {
  dd.reReview = { done: true, blindDims: dd.blindDims };
  delete dd.blindDims; delete dd.blindMeta;
}, '原始');
neg('空盲分 FAIL', dd => { dd.blindDims = {}; }, 'blindDims');
neg('非数字盲分 FAIL', dd => { dd.blindDims.hook = 'bad'; }, 'blindDims');
neg('自评原分作交付 FAIL', dd => { dd.delivery = { basis: 'self', mean: 3.24 }; }, '自评原分');
neg('缺 delivery.basis FAIL', dd => { dd.delivery = { mean: 3.16 }; }, 'delivery.basis');
neg('盲评口径无盲分 FAIL', dd => { delete dd.blindDims; }, '无分可依');
neg('交付均值与盲评不符 FAIL', dd => { dd.delivery.mean = 3.8; }, '不符');
neg('交付缺地板单列 FAIL', dd => { delete dd.delivery.floor; delete dd.delivery.floorDim; }, '地板维必须单列');
neg('交付地板造假 FAIL', dd => { dd.delivery.floor = 3.5; }, '地板');
neg('盲评未声明独立 FAIL', dd => { dd.blindMeta.independent = false; }, 'independent');
neg('复评 done 无分 FAIL', dd => {
  dd.selfDims.material = 3.9;
  dd.reReview = { done: true };
}, '复评无分');

// 校准自评 provisional: PARTIAL 不 FAIL, 数须等于校准点
const prov = {
  selfDims: { hook: 3.6, composition: 3.4, light: 3.2, material: 3.0, motion: 3.0 },
  delivery: { basis: 'calibrated-self', mean: 2.84 },
};
r = scoreCalibrationGate(clone(prov));
ok('校准自评 PARTIAL', r.verdict === 'PARTIAL', r.verdict + JSON.stringify(r.fails));
const provBad = clone(prov); provBad.delivery.mean = 3.24; // 报回自评原均值
r = scoreCalibrationGate(provBad);
ok('校准自评报原分 FAIL', r.verdict === 'FAIL', JSON.stringify(r.fails));

// 单评审 WARN 不 FAIL
const single = clone(good); single.blindMeta.judges = 1;
r = scoreCalibrationGate(single);
ok('单评审 WARN', r.verdict === 'WARN', r.verdict);

// CLI
const gate = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'score-calibration-gate.mjs');
const runCli = input => spawnSync(process.execPath, [gate, '-'], { input, encoding: 'utf8' });
ok('CLI 正例 exit 0', runCli(JSON.stringify(good)).status === 0);
ok('CLI 复评触发 exit 1', runCli(JSON.stringify(replay)).status === 1);
ok('CLI 无参 exit 2', spawnSync(process.execPath, [gate], { encoding: 'utf8' }).status === 2);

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
