import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIRECTOR_ROUTES, routeDirectorTask, directorPlanAudit }
  from '../adapters/threejs/detail/world-director.js';

test('路由表六意图齐全且每条都指向真实规格与纯核', () => {
  assert.deepEqual(Object.keys(DIRECTOR_ROUTES).sort(),
    ['directedPhysics', 'editableWorld', 'filmScore', 'identityMorph', 'stunningScene', 'worldReuse']);
  for (const r of Object.values(DIRECTOR_ROUTES)) {
    assert.ok(r.specs.includes('spec/world-director-mechanisms.md'));
    assert.ok(r.cores.includes('detail/world-director'));
    assert.ok(r.declare.length >= 2);
  }
});

test('多意图合并去重: 影片+变形只读一份 opus 规格', () => {
  const r = routeDirectorTask(['filmScore', 'identityMorph', 'filmScore']);
  assert.deepEqual(r.routes, ['filmScore', 'identityMorph']);
  assert.equal(r.specs.filter(s => s === 'spec/opus56-mechanisms.md').length, 1);
  assert.ok(r.cores.includes('detail/film-score') && r.cores.includes('detail/identity-morph'));
  assert.ok(r.declareFields.includes('bpm') && r.declareFields.includes('sourceCount'));
});

test('未知意图与空意图 fail-closed 抛错, 不静默降级', () => {
  assert.throws(() => routeDirectorTask(['makeItPretty']), /unknown intent/);
  assert.throws(() => routeDirectorTask([]), /non-empty/);
  assert.throws(() => directorPlanAudit({}), /non-empty/);
});

const goodFilm = { intents: ['filmScore'], declare: {
  bpm: 160, fps: 24, tracks: [{ name: 'lead', consumer: 'hero' }, { name: 'pad', audioOnly: true }] } };

test('乐谱计划: 160BPM×24fps=9帧/拍整数网格 PASS', () => {
  assert.equal(directorPlanAudit(goodFilm).pass, true);
});

test('乐谱计划负对照: 非整数网格 FAIL 并给出修正 bpm', () => {
  const v = directorPlanAudit({ intents: ['filmScore'], declare: { ...goodFilm.declare, bpm: 150 } });
  assert.equal(v.pass, false);
  assert.match(v.issues[0].why, /非整数/);
});

test('乐谱计划负对照: track 无消费者 FAIL', () => {
  const v = directorPlanAudit({ intents: ['filmScore'],
    declare: { bpm: 160, fps: 24, tracks: [{ name: 'lead' }] } });
  assert.equal(v.pass, false);
  assert.match(v.issues.at(-1).why, /unbound/);
});

test('可编辑世界: 改/保声明齐全 PASS, 重叠 FAIL, 缺 keep FAIL', () => {
  const ok = { intents: ['editableWorld'], declare: {
    editAxes: ['lighting'], changedElements: ['sun'], keepElements: ['hero', 'set'] } };
  assert.equal(directorPlanAudit(ok).pass, true);
  const overlap = structuredClone(ok); overlap.declare.keepElements.push('sun');
  assert.equal(directorPlanAudit(overlap).pass, false);
  const missing = structuredClone(ok); delete missing.declare.keepElements;
  assert.equal(directorPlanAudit(missing).pass, false);
});

test('导演力: 无力表或接触 keyframe 均 FAIL', () => {
  assert.equal(directorPlanAudit({ intents: ['directedPhysics'],
    declare: { forceTable: [{ t: 0, wind: 3 }], contactKeyframed: false } }).pass, true);
  assert.equal(directorPlanAudit({ intents: ['directedPhysics'],
    declare: { forceTable: [{ t: 0 }], contactKeyframed: true } }).pass, false);
  assert.equal(directorPlanAudit({ intents: ['directedPhysics'],
    declare: { contactKeyframed: false } }).pass, false);
});

test('身份守恒: 件数相等+无 scale 槽 PASS, 差一件 FAIL', () => {
  assert.equal(directorPlanAudit({ intents: ['identityMorph'],
    declare: { sourceCount: 2106, targetCount: 2106, scaleSlotFree: true } }).pass, true);
  assert.equal(directorPlanAudit({ intents: ['identityMorph'],
    declare: { sourceCount: 2106, targetCount: 2105, scaleSlotFree: true } }).pass, false);
  assert.equal(directorPlanAudit({ intents: ['identityMorph'],
    declare: { sourceCount: 10, targetCount: 10 } }).pass, false);
});

test('世界复用: 映射+cut=总数 PASS, 沉默未映射 FAIL', () => {
  assert.equal(directorPlanAudit({ intents: ['worldReuse'],
    declare: { entityTotal: 12, entityMapped: 10, declaredCuts: ['a', 'b'] } }).pass, true);
  assert.equal(directorPlanAudit({ intents: ['worldReuse'],
    declare: { entityTotal: 12, entityMapped: 10, declaredCuts: ['a'] } }).pass, false);
});

test('惊艳流水线: 五件齐 PASS, 缺盲选封存 FAIL 点名', () => {
  const full = { reference: 1, assets: 1, lockedControl: 1, blindSealed: 1, recipeWriteback: 1 };
  assert.equal(directorPlanAudit({ intents: ['stunningScene'], declare: full }).pass, true);
  const v = directorPlanAudit({ intents: ['stunningScene'], declare: { ...full, blindSealed: 0 } });
  assert.equal(v.pass, false);
  assert.match(v.issues[0].why, /盲选/);
});

test('组合计划: 任一路由 FAIL 整单 FAIL（不平均掩盖）', () => {
  const v = directorPlanAudit({ intents: ['filmScore', 'identityMorph'],
    declare: { ...goodFilm.declare, sourceCount: 5, targetCount: 4, scaleSlotFree: true } });
  assert.equal(v.pass, false);
  assert.equal(v.issues.length, 1);
  assert.equal(v.issues[0].route, 'identityMorph');
});
