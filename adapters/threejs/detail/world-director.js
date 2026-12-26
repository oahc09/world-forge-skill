// detail/world-director @bound PARTIAL 导演路由纯核（spec/world-director-mechanisms.md）
// 把 Ada 可编辑世界与 Opus 5.6 乐谱/身份守恒从「规格在包里」接到
// 「生成时必读必查」: 意图→必读规格/必组装纯核/必声明 declare 字段,
// 计划审计 fail-closed。机制本体在 animating-worlds/film-score/
// identity-morph/stunning-pipeline, 本件只做路由与组合审计, 不复制公式。
import { beatFrameGrid, trackBindingVerdict } from './film-score.js';
import { pipelineAudit } from './stunning-pipeline.js';

export const DIRECTOR_ROUTES = Object.freeze({
  editableWorld: Object.freeze({
    label: '可编辑世界/局部精修（Ada）',
    specs: ['spec/world-director-mechanisms.md', 'spec/animating-worlds-mechanisms.md'],
    cores: ['detail/world-director', 'detail/animating-worlds'],
    declare: ['editAxes', 'changedElements', 'keepElements'],
  }),
  directedPhysics: Object.freeze({
    label: '导演力/物理定姿（Ada）',
    specs: ['spec/world-director-mechanisms.md', 'spec/animating-worlds-mechanisms.md'],
    cores: ['detail/world-director', 'detail/animating-worlds'],
    declare: ['forceTable', 'contactKeyframed'],
  }),
  filmScore: Object.freeze({
    label: '乐谱即世界模型/卡点影片（Opus 5.6）',
    specs: ['spec/world-director-mechanisms.md', 'spec/opus56-mechanisms.md', 'spec/film-timing-mechanisms.md'],
    cores: ['detail/world-director', 'detail/film-score', 'detail/film-timing'],
    declare: ['bpm', 'fps', 'tracks'],
  }),
  identityMorph: Object.freeze({
    label: '身份守恒变形/爆炸装配（Opus 5.6）',
    specs: ['spec/world-director-mechanisms.md', 'spec/opus56-mechanisms.md'],
    cores: ['detail/world-director', 'detail/identity-morph'],
    declare: ['sourceCount', 'targetCount', 'scaleSlotFree'],
  }),
  worldReuse: Object.freeze({
    label: '同一世界复用投影（Ada）',
    specs: ['spec/world-director-mechanisms.md', 'spec/animating-worlds-mechanisms.md'],
    cores: ['detail/world-director', 'detail/animating-worlds'],
    declare: ['entityTotal', 'entityMapped', 'declaredCuts'],
  }),
  stunningScene: Object.freeze({
    label: '惊艳画面默认流水线（参考构图+真实资产+盲选）',
    specs: ['spec/world-director-mechanisms.md', 'spec/stunning-pipeline-mechanisms.md', 'spec/silhouette-anchor-mechanisms.md', 'spec/material-calibration-mechanisms.md'],
    cores: ['detail/world-director', 'detail/stunning-pipeline', 'detail/silhouette-anchor', 'detail/material-calibration'],
    declare: ['reference', 'assets', 'lockedControl', 'blindSealed', 'recipeWriteback'],
  }),
});

const dedup = xs => [...new Set(xs)];

export function routeDirectorTask(intents) {
  if (!Array.isArray(intents) || intents.length === 0)
    throw new TypeError('world-director: intents must be non-empty array');
  for (const i of intents)
    if (!Object.hasOwn(DIRECTOR_ROUTES, i))
      throw new RangeError(`world-director: unknown intent ${i} (known: ${Object.keys(DIRECTOR_ROUTES).join('/')})`);
  const routes = dedup(intents);
  return {
    routes,
    specs: dedup(routes.flatMap(r => DIRECTOR_ROUTES[r].specs)),
    cores: dedup(routes.flatMap(r => DIRECTOR_ROUTES[r].cores)),
    declareFields: dedup(routes.flatMap(r => DIRECTOR_ROUTES[r].declare)),
  };
}

// plan = { intents:[...], declare:{...} }。缺声明/数值不成立一律 FAIL 并点名,
// 不猜、不默认通过（R48: 写进包≠生效, 生效靠生成时审计）。
export function directorPlanAudit(plan) {
  const routed = routeDirectorTask(plan?.intents);
  const d = plan?.declare ?? {};
  const issues = [];
  const need = (route, field, ok, why) => { if (!ok) issues.push({ route, field, why }); };
  for (const route of routed.routes) {
    if (route === 'editableWorld') {
      need(route, 'editAxes', Array.isArray(d.editAxes) && d.editAxes.length > 0, '改哪几轴须先声明, 空=整图重生成');
      need(route, 'changedElements', Array.isArray(d.changedElements) && d.changedElements.length > 0, '改哪些元素须点名');
      need(route, 'keepElements', Array.isArray(d.keepElements), '保全元素须声明（可为空数组, 不可缺席）');
      if (Array.isArray(d.changedElements) && Array.isArray(d.keepElements)) {
        const overlap = d.changedElements.filter(id => d.keepElements.includes(id));
        need(route, 'keepElements', overlap.length === 0, `改/保重叠: ${overlap.join(',')}`);
      }
    }
    if (route === 'directedPhysics') {
      need(route, 'forceTable', Array.isArray(d.forceTable) && d.forceTable.length > 0, '导演编排的是力表, 不是逐帧姿势');
      need(route, 'contactKeyframed', d.contactKeyframed === false, '接触时刻须由模拟涌现, 显式声明不 keyframe');
    }
    if (route === 'filmScore') {
      const grid = (typeof d.bpm === 'number' && typeof d.fps === 'number')
        ? beatFrameGrid(d.bpm, d.fps) : null;
      need(route, 'bpm/fps', grid !== null, '乐谱网格须声明 bpm 与 fps');
      if (grid) need(route, 'bpm/fps', grid.isInteger,
        `帧/拍=${grid.framesPerBeat} 非整数, 改 bpm 至 ${grid.nearestIntegerBpm} 或换 fps`);
      if (Array.isArray(d.tracks) && d.tracks.length > 0) {
        const v = trackBindingVerdict(d.tracks);
        need(route, 'tracks', v.pass, `track 绑定账: ${v.issues.map(x => x.kind).join(',')}`);
      } else need(route, 'tracks', false, '每条 track 须声明画面消费者或 audioOnly');
    }
    if (route === 'identityMorph') {
      need(route, 'sourceCount/targetCount',
        Number.isInteger(d.sourceCount) && d.sourceCount > 0 && d.sourceCount === d.targetCount,
        '变形前后元素数须相等且为正整数（身份守恒）');
      need(route, 'scaleSlotFree', d.scaleSlotFree === true, '刚性件数据结构须无 scale 槽位, 显式声明');
    }
    if (route === 'worldReuse') {
      const cuts = Array.isArray(d.declaredCuts) ? d.declaredCuts.length : -1;
      need(route, 'entityTotal/entityMapped/declaredCuts',
        Number.isInteger(d.entityTotal) && d.entityTotal > 0
        && Number.isInteger(d.entityMapped) && d.entityMapped >= 0
        && cuts >= 0 && d.entityMapped + cuts === d.entityTotal,
        '映射数+声明 cut 数须等于实体总数, 未映射不许沉默');
    }
    if (route === 'stunningScene') {
      const v = pipelineAudit(d);
      need(route, 'pipeline', v.pass, `惊艳流水线缺: ${v.missing.join('/')}`);
    }
  }
  return { pass: issues.length === 0, issues, routed };
}
