// sat-lum 纯函数单测: node --test tests/sat-lum.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hslSat, percL, satRatioK, requiredGainForHiSat, minCapDarkSide,
  maxFloorBrightSide, satLumBoost, stackedAlpha, perLayerAlpha,
  satLumVerdict, SAT_LUM_START,
} from '../adapters/threejs/detail/sat-lum.js';

const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

test('通道比阈值: S=.85 -> k=.081, 两侧公式互洽', () => {
  assert.ok(near(satRatioK(0.85), 0.0811));
  // 暗侧: mx=.6, mn=k*mx 时 S 恰=.85
  const mn = minCapDarkSide(0.6);
  assert.ok(near(hslSat([0.6, mn, mn]), 0.85, 0.002));
  // 亮侧: mn=.65, mx=1-k*(1-mn) 时 S 恰=.85(粉彩亮色也算hiSat)
  const mx = maxFloorBrightSide(0.65);
  assert.ok(near(hslSat([mx, 0.65, 0.65]), 0.85, 0.002));
  assert.ok(hslSat([0.98, 0.65, 0.65]) > 0.85, 'max趋1的亮粉彩进hiSat');
});

test('requiredGainForHiSat: halo体像素实测锚 + 灰像素无解', () => {
  // rerun10 final halo 体中位 (214,155,32): gain~1.11
  const body = [214 / 255, 155 / 255, 32 / 255];
  assert.ok(near(requiredGainForHiSat(body), 1.108, 0.01));
  const boosted = satLumBoost(body, { gain: requiredGainForHiSat(body) * 1.01 });
  assert.ok(hslSat(boosted) > 0.85, '增益达标后进hiSat');
  assert.ok(percL(boosted) > percL(body), '亮侧路饱和与亮度同涨');
  // pelican海中位 (30,150,185): gain~1.28
  assert.ok(near(requiredGainForHiSat([30 / 255, 150 / 255, 185 / 255]), 1.284, 0.01));
  assert.equal(requiredGainForHiSat([0.5, 0.5, 0.5]), Infinity, '灰像素增益救不了');
  assert.ok(requiredGainForHiSat([1, 0.2, 0.2]) <= 1, '已hiSat不需增益');
});

test('satLumBoost: 纯crush必暗(R4教训), 联动双涨', () => {
  const bowl = [189 / 255, 95 / 255, 155 / 255]; // glass base碗中位
  const crushOnly = satLumBoost(bowl, { crush: 0.55 });
  assert.ok(hslSat(crushOnly) > hslSat(bowl), '压min涨饱和');
  assert.ok(percL(crushOnly) < percL(bowl), '纯压min必掉亮度');
  const coupled = satLumBoost(bowl, { gain: 1.3, crush: 0.35 }); // 起始档上沿
  assert.ok(hslSat(coupled) > 0.85, '联动进hiSat');
  assert.ok(percL(coupled) > percL(bowl), '联动亮度不跌反涨');
  assert.deepEqual(satLumBoost(bowl, {}), bowl, '零剂量恒等');
  assert.ok(satLumBoost([0.9, 0.9, 0.9], { gain: 2 }).every((c) => c <= 1), '钳制');
});

test('alpha预算: 层数翻倍单层减半量级, 往返一致', () => {
  assert.ok(near(stackedAlpha(perLayerAlpha(0.8, 25), 25), 0.8, 1e-9));
  assert.ok(perLayerAlpha(0.8, 50) < perLayerAlpha(0.8, 25) * 0.55);
  assert.ok(stackedAlpha(0.3, 25) > 0.999, '25层x.3近乎全不透明=洗粉源');
});

test('satLumVerdict: R4实数判DARK_SAT, 联动判COUPLED', () => {
  const base = { meanL: 0.430, dark: 0.452, mid: 0.441, bright: 0.107, hiSat: 0.023 };
  const target = { meanL: 0.526, dark: 0.243, mid: 0.560, bright: 0.198, hiSat: 0.174 };
  const r4 = { meanL: 0.399, dark: 0.508, mid: 0.395, bright: 0.097, hiSat: 0.119 };
  const v = satLumVerdict(base, r4, target);
  assert.equal(v.verdict, 'DARK_SAT');
  assert.ok(near(v.hiSatRecovery, 0.636, 0.01), 'hiSat回收64%但以过暗为价');
  const coupled = { ...r4, meanL: 0.475, mid: 0.48 };
  assert.equal(satLumVerdict(base, coupled, target).verdict, 'COUPLED');
  const wash = { ...base, meanL: 0.52, hiSat: 0.01 };
  assert.equal(satLumVerdict(base, wash, target).verdict, 'BRIGHT_WASH');
});

test('起始档三型齐全且gain/crush带宽合法', () => {
  for (const k of ['transparent-night', 'daylight-large-surface', 'highkey-product']) {
    const s = SAT_LUM_START[k];
    assert.ok(s.gain[0] > 1 && s.gain[1] > s.gain[0]);
    assert.ok(s.crush[0] >= 0 && s.crush[1] <= 0.4, 'crush上限防R4式过暗');
  }
});
