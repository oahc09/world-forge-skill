// 纯核补测第二批(2026-12-20):此前无直引单测的三件优先件
// detail/final-audit、detail/motion-beat、systems/contact-patch
// (catalog/test-coverage.md §2 下一批优先;contact-patch 此前只经
// shadow-system 转发被 tests/shadow.test.mjs 传递导入,本文件直引其
// 本体,断言取恒等式/边界,不重复 shadow 的转发路径断言)。
// 判据用解析真值/恒等式/负对照,不抄实现阈值自证;阈值只验边界归属。
// 探针先验边界(2026-12-20):final-audit 未知状态曾判 SHIP、regression
// 新增维 NaN 曾判 OK——与本件病灶「未验项被沉默吞掉」直接冲突,已修
// 生成件并在下方锁定;contactAudit/loopSeam 空输入真空 SYNCED/SEAMLESS
// 未改(调用方契约,见 catalog/test-coverage.md §2 残项注),不在此锁定。
// 运行: node --test tests/final-audit-motion-contact.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shipVerdict, floorDim, unverifiedList, regression,
} from '../adapters/threejs/detail/final-audit.js';
import {
  EASING, trackAt, contactAudit, loopSeam, beatDensity, avSync,
} from '../adapters/threejs/detail/motion-beat.js';
import {
  DEFAULT_CONTACT_ANGULAR, penumbraWidthWorld, contactPatchGeometry,
  contactPatchAlpha, contactPatchColorLinear, mergedContactPatchGeometry,
  makeContactPatch, makeMergedContactPatches, addContactPatches,
} from '../adapters/threejs/systems/contact-patch.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---- detail/final-audit:分母冻结/地板维/未验清单/回归 ----
test('final-audit shipVerdict:全 PASS 才 SHIP,缺席/SKIP 只 PARTIAL', () => {
  assert.equal(shipVerdict({ a: 'PASS', b: 'PASS' }, ['a', 'b']).verdict, 'SHIP');
  const missing = shipVerdict({ a: 'PASS' }, ['a', 'b']);
  assert.equal(missing.verdict, 'PARTIAL', 'required 缺席不许拼凑 SHIP');
  assert.deepEqual(missing.missing, ['b']);
  const skip = shipVerdict({ a: 'PASS', b: 'SKIP' }, ['a', 'b']);
  assert.equal(skip.verdict, 'PARTIAL', 'SKIP 不计 PASS');
  assert.deepEqual(skip.missing, ['b']);
});

test('final-audit shipVerdict:FAIL 优先 BLOCK,required 外的 FAIL/PARTIAL 不吞', () => {
  assert.equal(
    shipVerdict({ a: 'FAIL', b: 'PARTIAL' }, ['a', 'b', 'c']).verdict, 'BLOCK',
    'FAIL 优先于缺席与 PARTIAL');
  // 负对照:只报 required 内结果会把 extra 的 FAIL 吞掉
  const extra = shipVerdict({ a: 'PASS', x: 'FAIL' }, ['a']);
  assert.equal(extra.verdict, 'BLOCK');
  assert.deepEqual(extra.fails, ['x']);
  assert.equal(shipVerdict({ a: 'PASS', x: 'PARTIAL' }, ['a']).verdict, 'PARTIAL');
});

test('final-audit shipVerdict:未知状态与零门不沉默判 SHIP(探针修复锁定)', () => {
  const unknown = shipVerdict({ a: 'WAT' }, ['a']);
  assert.equal(unknown.verdict, 'PARTIAL', '契约外状态不冒充 PASS');
  assert.deepEqual(unknown.unknown, ['a']);
  assert.equal(shipVerdict({}, []).verdict, 'PARTIAL', '一门未报无证据');
  assert.equal(shipVerdict({ a: 'PASS' }, []).verdict, 'SHIP',
    'required 空但有门全 PASS 仍可 SHIP(修复不误伤)');
});

test('final-audit floorDim:看地板不看平均,边界归属与取整', () => {
  const r = floorDim({ hook: 5, form: 5, light: 2.9 });
  assert.equal(r.floorDim, 'light');
  assert.equal(r.floor, 2.9);
  assert.ok(r.mean > 4, '平均高掩盖不了地板');
  assert.equal(r.verdict, 'BELOW');
  assert.ok(near(r.gapToTarget, 0.6), '差多少写多少:3.5-2.9');
  assert.equal(floorDim({ a: 3.5, b: 4 }).verdict, 'AT_TARGET',
    '地板恰达 target 算达线');
  assert.equal(floorDim({ a: 3.49, b: 4 }).verdict, 'BELOW');
  assert.equal(floorDim({ a: 3, b: 3, c: 5 }).floorDim, 'a', '并列取先到维');
  assert.equal(floorDim({ a: 4, b: 4 }, 4.5).gapToTarget, 0.5, 'target 可配');
  assert.throws(() => floorDim({}), '空评分大声失败,不静默给地板');
});

test('final-audit unverifiedList:每条须原因+影响,空清单是声明不是默认', () => {
  const ok = unverifiedList([{ item: '真机帧时', reason: '本机无 GPU', impact: '帧时 UNVERIFIED' }]);
  assert.equal(ok.verdict, 'DECLARED');
  assert.equal(ok.count, 1);
  assert.equal(unverifiedList([{ item: 'x', impact: 'y' }]).verdict, 'HIDDEN_GAP',
    '缺原因=隐藏缺口');
  assert.equal(unverifiedList([{ item: 'x', reason: 'y' }]).verdict, 'HIDDEN_GAP',
    '缺影响面=隐藏缺口');
  assert.equal(unverifiedList([{ item: 'x', reason: '', impact: 'y' }]).verdict,
    'HIDDEN_GAP', '空串原因不算声明');
  const empty = unverifiedList([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.verdict, 'DECLARED', '空清单即声明全验,count=0 可查');
});

test('final-audit regression:退步边界 -0.2 归 OK,-0.21 判 REGRESSED', () => {
  const up = regression({ a: 3, b: 3 }, { a: 3.4, b: 3.1 });
  assert.equal(up.verdict, 'OK');
  assert.deepEqual(up.delta, { a: 0.4, b: 0.1 });
  assert.equal(regression({ a: 3.5 }, { a: 3.3 }).verdict, 'OK',
    '恰退 0.2 不算回归(严格大于)');
  const down = regression({ a: 3.5, b: 4 }, { a: 3.29, b: 4.5 });
  assert.equal(down.verdict, 'REGRESSED', '一维大退不被另一维大涨抵消');
  assert.equal(down.worstDim, 'a');
  assert.ok(near(down.worst, -0.21));
});

test('final-audit regression:维集不一致判 PARTIAL 不沉默 OK(探针修复锁定)', () => {
  const added = regression({ a: 4 }, { a: 4, b: 1 });
  assert.equal(added.verdict, 'PARTIAL', '新增维无基线不许 NaN 判 OK');
  assert.deepEqual(added.added, ['b']);
  assert.equal(added.delta.b, null);
  const removed = regression({ a: 4, b: 1 }, { a: 4 });
  assert.equal(removed.verdict, 'PARTIAL', '删掉最差维藏退步同样不许 OK');
  assert.deepEqual(removed.removed, ['b']);
  assert.equal(regression({ a: 4 }, { a: 3, b: 1 }).verdict, 'REGRESSED',
    '已证退步优先于维集不全');
  assert.deepEqual(regression({ a: 4 }, { a: 4 }).added, []);
  assert.deepEqual(regression({ a: 4 }, { a: 4 }).removed, []);
});

// ---- detail/motion-beat:缓动原语/帧表/接触/接缝/节拍/音画 ----
test('motion-beat EASING:只此五种,端点恒等与解析值', () => {
  assert.deepEqual(Object.keys(EASING).sort(),
    ['anticipate', 'easeInOut', 'easeOut', 'linear', 'smooth']);
  for (const [name, f] of Object.entries(EASING)) {
    assert.ok(near(f(0), 0, 1e-12), `${name}(0)=0`);
    assert.ok(near(f(1), 1, 1e-12), `${name}(1)=1`);
  }
  assert.equal(EASING.linear(0.37), 0.37);
  assert.equal(EASING.smooth(0.5), 0.5);
  assert.equal(EASING.easeOut(0.5), 0.875, '1-(1-t)^3 在 t=.5 解析值');
  assert.equal(EASING.easeInOut(0.25), 0.0625, '4t^3 在 t=.25 解析值');
  // smooth/easeInOut 关于 (.5,.5) 点对称:f(t)+f(1-t)=1
  for (const t of [0.1, 0.3, 0.42]) {
    assert.ok(near(EASING.smooth(t) + EASING.smooth(1 - t), 1, 1e-12));
    assert.ok(near(EASING.easeInOut(t) + EASING.easeInOut(1 - t), 1, 1e-12));
  }
  // 除 anticipate 蓄势段外单调不减
  for (const name of ['linear', 'smooth', 'easeOut', 'easeInOut']) {
    let prev = -Infinity;
    for (let i = 0; i <= 20; i++) {
      const v = EASING[name](i / 20);
      assert.ok(v >= prev - 1e-12, `${name} 单调`);
      prev = v;
    }
  }
});

test('motion-beat anticipate:先回抽到 -0.08 再释放,接缝连续', () => {
  assert.ok(near(EASING.anticipate(0.25), -0.08, 1e-12), '回抽极值');
  assert.ok(EASING.anticipate(0.125) < 0, '蓄势段为负(反向预备)');
  assert.ok(near(EASING.anticipate(0.5), 0.2, 1e-12),
    '-0.08+1.08*smooth(1/3)=0.2 解析值');
  let prev = EASING.anticipate(0.25);
  for (let i = 6; i <= 20; i++) {
    const v = EASING.anticipate(i / 20);
    assert.ok(v >= prev - 1e-12, '释放段单调');
    prev = v;
  }
});

test('motion-beat trackAt:表外钳制不外推,分段缓动取段尾 ease', () => {
  const keys = [{ t: 10, v: 2 }, { t: 20, v: 6, ease: 'linear' },
    { t: 30, v: 6 }];
  assert.equal(trackAt(keys, 0), 2, '表前钳制首值');
  assert.equal(trackAt(keys, 99), 6, '表后钳制末值,不外推');
  assert.equal(trackAt(keys, 10), 2);
  assert.equal(trackAt(keys, 20), 6);
  assert.equal(trackAt(keys, 15), 4, 'linear 段中点解析值');
  assert.equal(trackAt(keys, 25), 6, '等值段恒定');
  assert.equal(trackAt([{ t: 0, v: 0 }, { t: 2, v: 10 }], 1), 5,
    '缺省 smooth 中点=半程');
  assert.equal(trackAt([{ t: 0, v: 0 }, { t: 2, v: 10, ease: 'nope' }], 1), 5,
    '未知 ease 回退 smooth 不抛错');
  assert.equal(trackAt([], 5), 0, '空表恒 0');
  assert.equal(trackAt([{ t: 3, v: 7 }], 0), 7, '单键恒定');
  assert.equal(trackAt([{ t: 3, v: 7 }], 100), 7);
  // 单调键表采样单调(帧表不回跳)
  const mono = [{ t: 0, v: 0 }, { t: 1, v: 3 }, { t: 2, v: 3 }, { t: 4, v: 9 }];
  let prev = -Infinity;
  for (let i = 0; i <= 40; i++) {
    const v = trackAt(mono, i / 10);
    assert.ok(v >= prev - 1e-12, '单调键表采样单调');
    prev = v;
  }
});

test('motion-beat contactAudit:容差边界归属,缺实际值判 FLOATING', () => {
  const ok = contactAudit([10, 30, 50], [10, 31, 49]);
  assert.deepEqual(ok.errors, [0, 1, 1]);
  assert.equal(ok.maxError, 1);
  assert.equal(ok.verdict, 'SYNCED', '误差恰 =tolFrames 算同步');
  assert.equal(contactAudit([10], [12]).verdict, 'FLOATING', '超 1 帧判飘');
  assert.equal(contactAudit([10], [12], { tolFrames: 2 }).verdict, 'SYNCED',
    '容差可配');
  // 负对照:实际接触缺席不许默认对齐
  assert.equal(contactAudit([10, 20], [10]).verdict, 'FLOATING');
});

test('motion-beat loopSeam:全分量差,缺分量判 JUMP 不真空通过', () => {
  assert.deepEqual(loopSeam({ x: 1, y: 2 }, { x: 1, y: 2 }),
    { maxDiff: 0, verdict: 'SEAMLESS' });
  assert.equal(loopSeam({ x: 0 }, { x: 0.001 }).verdict, 'SEAMLESS',
    '差恰 =tol 算无缝');
  const jump = loopSeam({ x: 0, y: 0 }, { x: 0.01, y: 0.5 });
  assert.equal(jump.verdict, 'JUMP');
  assert.equal(jump.maxDiff, 0.5, '取最大分量差');
  assert.equal(loopSeam({ x: 1, y: 2 }, { x: 1 }).verdict, 'JUMP',
    '尾状态缺分量不算无缝');
  assert.equal(loopSeam({ x: 0 }, { x: 0.01 }, { tol: 0.02 }).verdict,
    'SEAMLESS', 'tol 可配');
});

test('motion-beat beatDensity:CV 解析边界 0.08/0.8 归 OK', () => {
  assert.equal(beatDensity([0, 1]).verdict, 'TOO_FEW');
  assert.equal(beatDensity([]).verdict, 'TOO_FEW');
  const metro = beatDensity([0, 1, 2, 3]);
  assert.equal(metro.cv, 0);
  assert.equal(metro.verdict, 'METRONOME', '全等间隔=节拍器');
  // 间隔 .92/1.08:mean=1,sd=.08,cv=.08 恰在下界,归 OK(严格小于才呆板)
  const lo = beatDensity([0, 0.92, 2.0]);
  assert.ok(near(lo.cv, 0.08, 1e-9));
  assert.equal(lo.verdict, 'OK');
  // 间隔 .2/1.8:mean=1,sd=.8,cv=.8 恰在上界,归 OK(严格大于才混乱)
  const hi = beatDensity([0, 0.2, 2.0]);
  assert.ok(near(hi.cv, 0.8, 1e-9));
  assert.equal(hi.verdict, 'OK');
  assert.equal(beatDensity([0, 0.1, 3.1]).verdict, 'CHAOTIC',
    '间隔 .1/3 的 cv≈.935 超上界');
  assert.equal(beatDensity([0, 0.8, 1.9, 2.6]).verdict, 'OK',
    '适度变化有节拍');
});

test('motion-beat avSync:20/45ms 边界归属与符号对称', () => {
  assert.deepEqual(avSync(1, 1), { offsetMs: 0, verdict: 'SYNCED' });
  assert.equal(avSync(0, 0.02).verdict, 'SYNCED', '恰 20ms 无感档');
  assert.equal(avSync(0, 0.021).verdict, 'MARGINAL');
  assert.equal(avSync(0, 0.045).verdict, 'MARGINAL', '恰 45ms 仍临界档');
  assert.equal(avSync(0, 0.046).verdict, 'DESYNC');
  assert.equal(avSync(2, 1.97).offsetMs, avSync(1.97, 2).offsetMs,
    '偏移取绝对值,音画谁先谁后同判');
});

// ---- systems/contact-patch:penumbra/几何扫掠/alpha/颜色/合并 ----
const BBOX = { min: [-1, 0, -2], max: [1, 2, 2] }; // 足迹 2x4,高 2

test('contact-patch penumbra:相似三角形恒等与钳制', () => {
  assert.equal(DEFAULT_CONTACT_ANGULAR, 0.05, '默认角直径与 shadow 标定同口径');
  assert.equal(penumbraWidthWorld(0, 0.05), 0, 'gap=0 接触锐利');
  assert.equal(penumbraWidthWorld(-3, 0.05), 0, '负 gap 钳 0');
  assert.equal(penumbraWidthWorld(5, 0), 0, '点光源无半影');
  assert.ok(near(penumbraWidthWorld(10, 0.05), 2 * penumbraWidthWorld(5, 0.05)),
    '对 gap 线性');
  assert.ok(penumbraWidthWorld(5, 0.1) > penumbraWidthWorld(5, 0.05),
    '角直径越大半影越宽');
  // 小角近似 width≈gap*theta,相对误差 O(theta^2/12)
  const approx = penumbraWidthWorld(5, 0.05) / (5 * 0.05);
  assert.ok(Math.abs(approx - 1) < 0.001, '小角近似成立');
});

test('contact-patch 几何:垂直光贴片=足迹+扩散,45° 光 shift=height', () => {
  const vert = contactPatchGeometry(
    { bbox: BBOX, toLight: [0, 1, 0], pad: 0, angular: 0 });
  assert.deepEqual(vert.center, [0, 0, 0]);
  assert.equal(vert.length, 2, '无扩散时长度=足迹 x 向全长');
  assert.equal(vert.width, 4, '宽度=足迹 z 向全长');
  assert.equal(vert.shift, 0);
  assert.equal(vert.stretch, 1);
  assert.equal(vert.capped, false);
  // 光从 +x 45° 来:影向 -x,顶面平移 height*tan45=height
  const s = Math.SQRT1_2;
  const diag = contactPatchGeometry(
    { bbox: BBOX, toLight: [s, s, 0], pad: 0, angular: 0 });
  assert.ok(near(diag.dir[0], -1) && near(diag.dir[1], 0), '影向 -x');
  assert.ok(near(diag.shift, 2), 'shift=height*horiz/ly=2');
  assert.ok(near(diag.center[0], -1), '中心沿影向移 shift/2');
  assert.ok(near(diag.length, 4), '长度=足迹长+shift');
  assert.ok(near(diag.angleZ, Math.PI), '本地 +X 对齐影向 -x');
  // 光从 +z 来:影向 -z,长宽互换(足迹长边转到影向)
  const zLight = contactPatchGeometry(
    { bbox: BBOX, toLight: [0, s, s], pad: 0, angular: 0 });
  assert.ok(near(zLight.dir[0], 0) && near(zLight.dir[1], -1), '影向 -z');
  assert.ok(near(zLight.length, 6), '长度=z 向足迹 4+shift 2');
  assert.ok(near(zLight.width, 2), '宽度=x 向足迹 2');
  assert.ok(near(zLight.angleZ, Math.PI / 2));
});

test('contact-patch 几何:对角光投影恒等,pad/spread 分解', () => {
  // toLight 水平分量 (0.6,0.8) 已归一(horiz=1),ly=1:dir=(-.6,-.8)
  const g = contactPatchGeometry(
    { bbox: BBOX, toLight: [0.6, 1, 0.8], pad: 0, angular: 0 });
  assert.ok(near(Math.hypot(g.dir[0], g.dir[1]), 1, 1e-12), '影向单位长');
  // extentAlong=|.6|*1+|.8|*2=2.2,shift=height*1/1=2
  assert.ok(near(g.length, 2 * 2.2 + 2), '长度=2*投影半长+shift');
  assert.ok(near(g.center[0], -0.6) && near(g.center[2], -0.8),
    '中心=足迹中心+dir*shift/2');
  // pad 与 spread 各在长宽两侧加:增量分解恒等
  const base = contactPatchGeometry({ bbox: BBOX, toLight: [0, 1, 0] });
  const padded = contactPatchGeometry(
    { bbox: BBOX, toLight: [0, 1, 0], pad: 0.15 + 0.1 });
  assert.ok(near(padded.length - base.length, 0.2)
    && near(padded.width - base.width, 0.2), 'pad 增量两侧各一份');
  assert.ok(near(base.spread, penumbraWidthWorld(2, DEFAULT_CONTACT_ANGULAR) / 2),
    'spread=penumbra 全宽之半');
  const noSpread = contactPatchGeometry(
    { bbox: BBOX, toLight: [0, 1, 0], angular: 0 });
  assert.ok(near(base.length - noSpread.length, 2 * base.spread),
    'spread 增量两侧各一份');
});

test('contact-patch 几何:低角度光拉长封顶,恰达上限不算 capped', () => {
  const horizon = contactPatchGeometry(
    { bbox: BBOX, toLight: [1, 0, 0], pad: 0, angular: 0 });
  assert.equal(horizon.capped, true, '光在地平线必封顶');
  assert.equal(horizon.shift, 6, 'shift 封顶=足迹长 2*maxStretch 3');
  assert.equal(horizon.length, 8);
  const capped2 = contactPatchGeometry(
    { bbox: BBOX, toLight: [1, 0, 0], pad: 0, angular: 0, maxStretch: 1 });
  assert.equal(capped2.shift, 2, 'maxStretch 可配');
  // rawShift 恰 =maxShift:horiz/ly=3,height=2 => shift=6=maxShift
  const inv = 1 / Math.sqrt(10);
  const exact = contactPatchGeometry(
    { bbox: BBOX, toLight: [3 * inv, inv, 0], pad: 0, angular: 0 });
  assert.ok(near(exact.shift, 6));
  assert.equal(exact.capped, false, '恰达上限未截断');
  // groundY 高于 bbox 顶:height 钳 0,无 shift 无 spread
  const buried = contactPatchGeometry(
    { bbox: BBOX, toLight: [0, 1, 0], groundY: 5, pad: 0 });
  assert.equal(buried.height, 0);
  assert.equal(buried.spread, 0);
  assert.equal(buried.center[1], 5, '贴片落在接收面高度');
});

test('contact-patch alpha:可分离乘积恒等,对称/钳制/单调/平台', () => {
  for (const u of [0, 0.3, 0.6, 0.9]) {
    for (const v of [-0.8, -0.3, 0, 0.5]) {
      assert.ok(near(contactPatchAlpha(u, v),
        contactPatchAlpha(u, 0) * contactPatchAlpha(0, v), 1e-12),
        'alpha(u,v)=along(u)*across(v) 可分离');
      assert.equal(contactPatchAlpha(u, v), contactPatchAlpha(u, -v),
        '横向对称');
    }
  }
  assert.equal(contactPatchAlpha(0.2, 0.4), 1, '头部平台全浓');
  assert.equal(contactPatchAlpha(1, 0), 0, '尾部全透');
  assert.equal(contactPatchAlpha(0, 1), 0, '横向边缘全透');
  assert.equal(contactPatchAlpha(-1, 0), 1, 'u 负钳到头');
  assert.equal(contactPatchAlpha(2, 0), 0, 'u 超 1 钳到尾');
  assert.equal(contactPatchAlpha(0, 5), 0, 'v 超界钳到边缘');
  let prevU = Infinity, prevV = Infinity;
  for (let i = 0; i <= 20; i++) {
    const au = contactPatchAlpha(i / 20, 0);
    const av = contactPatchAlpha(0, i / 20);
    assert.ok(au <= prevU + 1e-12 && av <= prevV + 1e-12, '双向单调不增');
    assert.ok(au >= 0 && au <= 1, 'alpha 值域 [0,1]');
    prevU = au; prevV = av;
  }
});

test('contact-patch 颜色:sRGB->linear 解析锚与多口径等价', () => {
  assert.deepEqual(contactPatchColorLinear(0xffffff), [1, 1, 1]);
  assert.deepEqual(contactPatchColorLinear(), [0, 0, 0], '缺省纯黑');
  assert.deepEqual(contactPatchColorLinear('#fff'), [1, 1, 1], '#rgb 展开');
  assert.deepEqual(contactPatchColorLinear('#FF0000'),
    contactPatchColorLinear(0xff0000), '大小写不敏感');
  assert.deepEqual(contactPatchColorLinear([1, 0, 0]),
    contactPatchColorLinear('#f00'), '数组口径与 hex 等价');
  // sRGB 0.5 的 linear 值是已知常数 ≈0.21404114
  assert.ok(near(contactPatchColorLinear([0.5, 0.5, 0.5])[0],
    0.2140411404715882, 1e-12));
  // 分段点 0.04045 以下走线性段:c/12.92
  assert.ok(near(contactPatchColorLinear([0.04, 0, 0])[0],
    0.04 / 12.92, 1e-9), '暗段线性式');
  assert.deepEqual(contactPatchColorLinear([2, -1, 0.5])[0], 1, '数组钳 [0,1]');
  assert.deepEqual(contactPatchColorLinear({ r: 0.1, g: 0.2, b: 0.3 }),
    [0.1, 0.2, 0.3], 'THREE.Color 已在工作空间原样用');
  assert.throws(() => contactPatchColorLinear('blue'), TypeError);
  assert.throws(() => contactPatchColorLinear(null), TypeError);
  assert.throws(() => contactPatchColorLinear({ r: 1, g: 0 }), TypeError,
    '缺 b 分量大声失败');
});

test('contact-patch 合并几何:统计恒等/角点几何/顶点色烘入', () => {
  const items = [
    { bbox: BBOX, toLight: [0, 1, 0], opacity: 0.4 },
    { bbox: { min: [3, 0, 3], max: [5, 1, 5] }, toLight: [1, 1, 0],
      opacity: 0.5, color: 0xff0000, groundY: 0.2, lift: 0.05 },
    { bbox: BBOX, toLight: [0, 1, 1], opacity: 0.3 },
  ];
  const m = mergedContactPatchGeometry(items);
  assert.deepEqual(m.stats,
    { patches: 3, draws: 1, legacyDraws: 3, tris: 6, vertices: 12 },
    'N 贴片合并 1 draw,三角数不变');
  assert.equal(m.indices.length, 18);
  assert.deepEqual(m.indices.slice(6, 12), [4, 6, 5, 6, 7, 5],
    '第二贴片索引偏移 4');
  assert.ok(m.normals.every((v, i) => v === (i % 3 === 1 ? 1 : 0)),
    '法线恒朝上');
  // 尾边两角点(uv u=1)中点 = center + dir*length/2(头->尾对齐影向)
  items.forEach((it, k) => {
    const geo = m.patches[k];
    const tail = [1, 3].map(c => m.positions.slice((k * 4 + c) * 3, (k * 4 + c) * 3 + 3));
    const mid = tail[0].map((v, i) => (v + tail[1][i]) / 2);
    assert.ok(near(mid[0], geo.center[0] + geo.dir[0] * geo.length / 2, 1e-9)
      && near(mid[2], geo.center[2] + geo.dir[1] * geo.length / 2, 1e-9),
      `贴片 ${k} 尾边中点几何恒等`);
    assert.ok(near(mid[1], (it.groundY ?? 0) + (it.lift ?? 0.03), 1e-9),
      'y=groundY+lift');
  });
  // 顶点色:第二贴片红 linear=[1,0,0],alpha=opacity
  assert.deepEqual(m.colors.slice(16, 20), [1, 0, 0, 0.5]);
  assert.equal(m.colors[3], 0.4, '第一贴片 alpha=其 opacity');
  const empty = mergedContactPatchGeometry([]);
  assert.deepEqual(empty.stats,
    { patches: 0, draws: 0, legacyDraws: 0, tris: 0, vertices: 0 });
  assert.deepEqual(empty.positions, []);
});

test('contact-patch mesh 组装(fake THREE):逐件/合并/空', () => {
  class FakeGeo {
    constructor() { this.attributes = {}; }
    setAttribute(n, a) { this.attributes[n] = a; }
    setIndex(i) { this.index = i; }
    computeBoundingSphere() { this.boundingSphere = {}; }
  }
  class FakeMesh {
    constructor(geometry, material) {
      this.geometry = geometry; this.material = material; this.userData = {};
      this.rotation = {};
      this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    }
  }
  const FakeTHREE = {
    BufferGeometry: FakeGeo,
    Float32BufferAttribute: class {
      constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; }
    },
    Mesh: FakeMesh,
    PlaneGeometry: class extends FakeGeo {
      constructor(l, w) { super(); this.length = l; this.width = w; }
    },
    MeshBasicMaterial: class { constructor(opts) { Object.assign(this, opts); } },
    DataTexture: class {
      constructor(data, w, h, format) {
        this.data = data; this.width = w; this.height = h; this.format = format;
      }
    },
    RGBAFormat: 'rgba', LinearFilter: 'linear',
    LinearMipmapLinearFilter: 'linmip',
  };
  const s = Math.SQRT1_2;
  const mesh = makeContactPatch(FakeTHREE,
    { bbox: BBOX, toLight: [s, s, 0], opacity: 0.5, color: 0x1a2a4a });
  const geo = contactPatchGeometry({ bbox: BBOX, toLight: [s, s, 0] });
  assert.equal(mesh.name, 'contact-patch');
  assert.equal(mesh.rotation.x, -Math.PI / 2, '平面躺平');
  assert.ok(near(mesh.rotation.z, geo.angleZ), '朝向对齐影向');
  assert.ok(near(mesh.position.x, geo.center[0])
    && near(mesh.position.y, 0.03) && near(mesh.position.z, geo.center[2]),
    '位置=center+lift');
  assert.equal(mesh.renderOrder, 2);
  assert.equal(mesh.material.transparent, true);
  assert.equal(mesh.material.depthWrite, false, '不写深度防遮挡真影');
  assert.equal(mesh.material.opacity, 0.5);
  assert.equal(mesh.material.color, 0x1a2a4a, '色偏透传(白贴图乘入)');
  assert.ok(near(mesh.geometry.length, geo.length)
    && near(mesh.geometry.width, geo.width), 'PlaneGeometry 尺寸=几何核');
  assert.deepEqual(mesh.userData.patch, geo);
  // 贴图 alpha 头浓尾零(与 alpha 纯函数同源采样)
  const tex = mesh.material.map;
  const midRow = 64 * tex.width * 4;
  assert.ok(tex.data[midRow + 3] > 250, '头部 alpha 近满');
  assert.equal(tex.data[midRow + (tex.width - 1) * 4 + 3], 0, '尾部 alpha 零');
  // 合并空 items 不提交空 draw;addContactPatches 空返回 []
  assert.equal(makeMergedContactPatches(FakeTHREE, []), null);
  const scene = { children: [], add(m) { this.children.push(m); } };
  assert.deepEqual(addContactPatches(FakeTHREE, scene, []), []);
  assert.equal(scene.children.length, 0);
});
