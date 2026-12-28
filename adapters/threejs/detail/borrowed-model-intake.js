// detail/borrowed-model-intake @bound 真模型借件入场:CC0源许可口径+借件五查+glTF入场审计+形体选路梯
// 病灶:借先验流水线(§120-§125)靠人肉五查,借不到/借错件(覆布车当战车、949MB真松、
// 蒙皮clone变换被吞)都靠亲眼救火;选路梯在 detail/shape-parallel-subject 只有
// 许可/风格/比例/面数/骨骼软分,没有尺寸单位/体积/完整性/朝向名实/骨骼静态化
// 的机械判定,也没有 prompt 资产政策门(新10例多数 prompt 明禁外部模型,借件
// 路线在目录判定之前就被封死,不声明就是偏离 prompt)。本件补:①CC0源注册表与
// 逐件许可判定(全CC0/逐件/逐包三口径分开)②借件五查机械化(尺寸/体积/完整性/
// 朝向/骨骼,每查 pass/warn/fail+机械修复量)③glTF JSON 入场审计(面数/包围盒/
// 占幅对齐/材质槽/扩展准入/骨骼静态化计划/LOD预算)④主体与环境分开选路的
// 梯子+降级声明生成⑤逐例可借判定(目录轴×prompt轴两轴分开报)。
// 阈值 estimated 起始带,未独立评审,PARTIAL(非真GPU,未真下载资产入包,包内0图)。
// 规格 spec/borrowed-model-intake-mechanisms.md;单测 tests/borrowed-model-intake.test.mjs
import { admitExtensions } from './gltf-extensions.js';
import { probeInputGate, SDF_RECIPE_KINDS } from './shape-parallel-subject.js';

const bad = m => { throw new RangeError(m); };
const fin = (x, n) => { if (!Number.isFinite(x)) bad(n + ' 非有限'); return x; };
const r3 = x => +x.toFixed(3);

// ---------- 1) CC0 模型源注册表(口径,不是库存;计数带日期快照另查) ----------
// scope: all-cc0=全站资产CC0 / per-kit=逐包 / per-item=逐件。access 决定 agent
// 能否机械探针:api-keyless 可查目录元数据,manual-zip 只能人下载后本地审计,
// api-key 需宿主凭证(本包不存凭证)。obligations 是许可之外的使用条件。
export const MODEL_SOURCES = Object.freeze({
  polyhaven: { name: 'Poly Haven', scope: 'all-cc0', access: 'api-keyless',
    kinds: ['models', 'textures', 'hdris'],
    obligations: ['API调用带唯一User-Agent', '界面直连live API须credit Poly Haven',
      '资产本身免署名可再分发', 'logo/描述/渲染图非CC0不随资产借', '品牌商标与可识别人物另查(CC0不清商标权)'],
    note: '写实道具/自然件为主,角色与风格化主体近乎没有;dimensions字段单位毫米' },
  ambientcg: { name: 'ambientCG', scope: 'all-cc0', access: 'api-keyless',
    kinds: ['materials', 'hdris', 'models'],
    obligations: ['资产与预览图均CC0免署名', '单人维护API无SLA,探针结果须缓存'],
    note: '材质/HDRI大库,模型只是小子集,主体借件不指望它' },
  kenney: { name: 'Kenney', scope: 'all-cc0', access: 'manual-zip',
    kinds: ['models', 'sprites', 'audio'],
    obligations: ['logo保留不用', '站点robots对自动读者禁/assets/与/downloads/:不抓站,人下载后本地审计'],
    note: '低模套件风格统一,整套借比单件借更不违和;无稳定直链不可脚本探针' },
  quaternius: { name: 'Quaternius', scope: 'per-kit', access: 'manual-zip',
    kinds: ['models'],
    obligations: ['逐包查许可:旧包多CC0,新包QAL禁再分发资产本身(含改版)但可嵌入成品',
      '包页与站点许可页冲突时以下载包内许可文件为准并登记'],
    note: '风格化角色/动物/载具带骨骼动画,是主体借件的主要候选池,但逐包口径' },
  'poly-pizza': { name: 'Poly Pizza', scope: 'per-item', access: 'api-key',
    kinds: ['models'],
    obligations: ['逐件CC0或CC-BY(CC-BY须署名登记)', 'API需免费key,无key只登记不可探针'],
    note: '低模大池含Kenney/Quaternius转载件,转载件许可以原作者标注为准逐件核' },
});
export function sourceById(id) {
  const s = MODEL_SOURCES[id];
  if (!s) bad('未知模型源 ' + id + '(注册表外来源先登记口径再借,不猜许可)');
  return s;
}
// 逐件许可判定:use={commercial,redistributeStandalone,modify,embedInProduct}
// 返回 borrowable + obligations(署名等) + reasons。未知许可 fail-closed。
export function licenseVerdict(sourceId, item = {}, use = {}) {
  const src = sourceById(sourceId);
  const lic = item.license || (src.scope === 'all-cc0' ? 'CC0' : null);
  const reasons = [], obligations = [...src.obligations];
  if (!lic) return { borrowable: false, license: null, obligations,
    reasons: [src.name + ' 为' + (src.scope === 'per-kit' ? '逐包' : '逐件') + '口径,本件许可未声明:不借,先查包内/件页许可'] };
  const L = String(lic).toUpperCase();
  if (L === 'CC0' || L === 'CC0-1.0') reasons.push('CC0:商用/改版/再分发均可,免署名');
  else if (L.startsWith('CC-BY-SA')) { obligations.push('署名+相同方式共享:衍生分发须同许可'); reasons.push('CC-BY-SA 可借,分发条件登记'); }
  else if (L.startsWith('CC-BY-NC')) {
    if (use.commercial) return { borrowable: false, license: lic, obligations, reasons: ['CC-BY-NC 禁商用,本用途商用:不借'] };
    obligations.push('署名'); reasons.push('CC-BY-NC 非商用可借');
  } else if (L.startsWith('CC-BY-ND')) {
    if (use.modify) return { borrowable: false, license: lic, obligations, reasons: ['CC-BY-ND 禁改版,本用途要改:不借'] };
    obligations.push('署名'); reasons.push('CC-BY-ND 原样可借');
  } else if (L.startsWith('CC-BY')) { obligations.push('署名:登记作者与出处,随交付保留'); reasons.push('CC-BY 可借,署名是硬条件不是礼貌'); }
  else if (L === 'QAL' || L.startsWith('QAL')) {
    if (use.redistributeStandalone)
      return { borrowable: false, license: lic, obligations, reasons: ['QAL 禁再分发资产本身(含改版/打包):随包分发不借'] };
    reasons.push('QAL 可嵌入成品商用免署名,但资产文件本身不可单独再分发');
  } else if (['MIT', 'APACHE-2.0'].includes(L)) { obligations.push('保留许可声明'); reasons.push(L + ' 可借'); }
  else return { borrowable: false, license: lic, obligations, reasons: ['许可 ' + lic + ' 不在白名单:不猜,不借'] };
  return { borrowable: true, license: lic, obligations, reasons };
}
// 目录快照审计:计数必须带日期,过期/为零/缺失都不许当现状引用。
export function catalogSnapshotAudit(snap = {}, { now = Date.now(), maxAgeDays = 30 } = {}) {
  const issues = [], warnings = [];
  if (!snap.source) issues.push('快照缺来源');
  if (!snap.fetchedAt) issues.push('快照缺抓取日期:计数不可引用');
  else {
    const ageDays = (now - Date.parse(snap.fetchedAt)) / 864e5;
    if (!(ageDays >= 0)) issues.push('抓取日期不可解析或在未来:' + snap.fetchedAt);
    else if (ageDays > maxAgeDays) warnings.push('快照已 ' + Math.floor(ageDays) + ' 天,超 ' + maxAgeDays + ' 天:复核后再引用计数');
  }
  for (const [k, v] of Object.entries(snap.counts || {})) {
    if (v == null) warnings.push(k + ' 计数缺失:记未知,不记零');
    else if (v === 0) warnings.push(k + ' 计数为零:多半探针失败或口径错,复核不直接引用');
    else if (!(v > 0)) issues.push(k + ' 计数非法:' + v);
  }
  if (snap.httpStatus && snap.httpStatus !== 200) issues.push('探针 HTTP ' + snap.httpStatus + ':目录不可达,计数不成立');
  if (snap.licenseTextSeen === false) warnings.push('本轮未亲见许可原文:口径按注册表旧登记,标待复核');
  return { ok: issues.length === 0, issues, warnings,
    verdict: issues.length ? 'snapshot-reject' : warnings.length ? 'snapshot-stale-or-partial' : 'snapshot-ok' };
}

// ---------- 2) 借件五查(尺寸/体积/完整性/朝向/骨骼)+前置门 ----------
// candidate:{id,source,license,dimsM[3]|dimsMm[3],bytes,tris,textureBytes,
//   parts[],components,forward,measuredForward,up,rigged,joints,skinnedMeshes,
//   rootScale,hasStaticPose,identityMatch(0..1),styleMatch(0..1)}
// need:{targetDimsM[3],maxBytes,maxTris,requiredParts,identityParts,needForward,
//   needRigged,commercial,redistributeStandalone,modify,minIdentity}
// 每查给 status 与机械修复量(fix),不用总分掩盖硬伤:任一 fail 即拒。
const AXIS_YAW = { '+Z': 0, '+X': 90, '-Z': 180, '-X': 270 };
export function borrowFiveCheck(c, need = {}) {
  if (!c || typeof c !== 'object') bad('candidate');
  const gates = [], checks = [], fixes = [];
  // 前置门:许可 + 身份匹配(借错主体比借不到更伤:覆布车不是战车)
  if (c.source) {
    const lv = licenseVerdict(c.source, c, need);
    gates.push({ id: 'license', status: lv.borrowable ? 'pass' : 'fail',
      detail: lv.reasons.join(';'), obligations: lv.obligations });
  } else gates.push({ id: 'license', status: 'fail', detail: '候选缺来源:许可口径不明,不借' });
  const minId = need.minIdentity ?? 0.5;
  if (c.identityMatch == null)
    gates.push({ id: 'identity', status: 'warn', detail: '身份匹配未评估:先亲眼/剪影对参考再借,不默认对' });
  else if (c.identityMatch < minId)
    gates.push({ id: 'identity', status: 'fail',
      detail: '身份匹配 ' + c.identityMatch + '<' + minId + ':借错主体(形似类同不算),拒' });
  else if (c.identityMatch < 0.75)
    gates.push({ id: 'identity', status: 'warn', detail: '身份匹配 ' + c.identityMatch + ':主体对但身份件靠改装/贴图补,上限声明' });
  else gates.push({ id: 'identity', status: 'pass', detail: '身份匹配 ' + c.identityMatch });
  if (c.styleMatch != null && c.styleMatch < 0.5)
    gates.push({ id: 'style', status: 'warn', detail: '风格匹配 ' + c.styleMatch + ':写实件进风格化场景(或反之)须统一材质/描边,否则贴纸感' });

  // 查1 尺寸:原生尺寸 vs 目标,单位嫌疑(mm/cm 当 m)是可修不是拒
  const dimsM = c.dimsM || (c.dimsMm ? c.dimsMm.map(v => v / 1000) : null);
  if (!dimsM) checks.push({ id: 'size', status: 'warn', detail: '原生尺寸未声明:入场后量包围盒再定占幅,不许盲缩放' });
  else {
    dimsM.forEach((v, i) => fin(v, 'dimsM[' + i + ']'));
    const t = need.targetDimsM;
    if (!t) checks.push({ id: 'size', status: 'pass', detail: '原生尺寸 ' + dimsM.map(r3).join('×') + 'm,无目标尺寸只登记' });
    else {
      const ratio = dimsM.map((v, i) => v / t[i]);
      const unitSuspect = ratio.every(r => r > 50) ? '疑似毫米当米(×1000)'
        : ratio.every(r => r > 5 && r <= 50) ? '疑似厘米当米(×100)' : null;
      const aspectOff = Math.max(...ratio) / Math.min(...ratio);
      const scale = r3(t[1] / dimsM[1]);
      if (unitSuspect) {
        checks.push({ id: 'size', status: 'warn', detail: unitSuspect + ':原生 ' + dimsM.map(r3).join('×') + ' 对目标 ' + t.join('×') });
        fixes.push({ id: 'unit-scale', apply: '整体缩放 ×' + scale + '(按高度对齐),缩放后复量三轴' });
      } else if (aspectOff > 1.6)
        checks.push({ id: 'size', status: 'fail',
          detail: '三轴比例偏离 ×' + r3(aspectOff) + '>1.6:非均匀缩放会拉变形体,拒或换件' });
      else if (aspectOff > 1.25) {
        checks.push({ id: 'size', status: 'warn', detail: '三轴比例偏离 ×' + r3(aspectOff) + ':均匀缩放后占幅与参考有差,机位补偿' });
        fixes.push({ id: 'uniform-scale', apply: '均匀缩放 ×' + scale + ',不做非均匀拉伸' });
      } else {
        checks.push({ id: 'size', status: 'pass', detail: '比例偏离 ×' + r3(aspectOff) + ',缩放 ×' + scale + ' 对齐' });
        if (Math.abs(scale - 1) > 0.02) fixes.push({ id: 'uniform-scale', apply: '均匀缩放 ×' + scale });
      }
    }
  }
  // 查2 体积:文件字节+面数+贴图字节,超预算给 LOD/降贴图修复量,超太多拒
  {
    const over = [];
    if (need.maxBytes && c.bytes > need.maxBytes) over.push('文件 ' + c.bytes + 'B>预算 ' + need.maxBytes + 'B');
    if (need.maxTris && c.tris > need.maxTris) over.push('面数 ' + c.tris + '>预算 ' + need.maxTris);
    if (need.maxTextureBytes && c.textureBytes > need.maxTextureBytes)
      over.push('贴图 ' + c.textureBytes + 'B>预算 ' + need.maxTextureBytes + 'B');
    if (!over.length) checks.push({ id: 'volume', status: 'pass',
      detail: '体积在预算内(tris=' + (c.tris ?? '未声明') + ',bytes=' + (c.bytes ?? '未声明') + ')' });
    else if (need.maxTris && c.tris > need.maxTris * 8)
      checks.push({ id: 'volume', status: 'fail', detail: over.join(';') + ':超预算8倍以上,LOD也救不回细节/加载,换件' });
    else {
      checks.push({ id: 'volume', status: 'warn', detail: over.join(';') });
      if (need.maxTris && c.tris > need.maxTris)
        fixes.push({ id: 'lod', apply: 'QEM减面到 ×' + r3(need.maxTris / c.tris) + ',减面后剪影IoU复验' });
      if (need.maxTextureBytes && c.textureBytes > need.maxTextureBytes)
        fixes.push({ id: 'texture-downscale', apply: '贴图降档(8K→2K/1K),近景主体不降diffuse只降rough/nor' });
    }
  }
  // 查3 完整性:必需件/身份件齐不齐,分量碎不碎
  {
    const parts = new Set(c.parts || []);
    const missId = (need.identityParts || []).filter(p => !parts.has(p));
    const missReq = (need.requiredParts || []).filter(p => !parts.has(p));
    if (missId.length) checks.push({ id: 'completeness', status: 'fail',
      detail: '缺身份件 ' + missId.join(',') + ':主体认不出,拒(拼装补件则降为混合体声明)' });
    else if (missReq.length) {
      checks.push({ id: 'completeness', status: 'warn', detail: '缺必需件 ' + missReq.join(',') + ':拼装补齐并声明混合来源' });
      fixes.push({ id: 'assemble-missing', apply: '拼装补 ' + missReq.join(',') + ',补件走同一材质/光照账' });
    } else if ((c.components ?? 1) > 12)
      checks.push({ id: 'completeness', status: 'warn', detail: '分量 ' + c.components + ' 个:查漂浮碎片/散件,入场先清小分量' });
    else checks.push({ id: 'completeness', status: 'pass', detail: '必需件齐,分量 ' + (c.components ?? 1) });
  }
  // 查4 朝向:声明朝向 vs 实测朝向名实,up轴,yaw修复量
  {
    const needF = need.needForward || '+Z';
    const fwd = c.measuredForward || c.forward;
    if (!fwd) checks.push({ id: 'orientation', status: 'warn', detail: '朝向未声明:入场渲染四向缩略图定朝向,不猜' });
    else if (!(fwd in AXIS_YAW)) checks.push({ id: 'orientation', status: 'fail', detail: '朝向值非法:' + fwd });
    else {
      const yaw = ((AXIS_YAW[needF] - AXIS_YAW[fwd]) % 360 + 360) % 360;
      const nameMismatch = c.forward && c.measuredForward && c.forward !== c.measuredForward;
      if (c.up && c.up !== '+Y') {
        checks.push({ id: 'orientation', status: 'warn', detail: 'up=' + c.up + ' 非+Y(Z-up导出常见):先转轴再量尺寸' });
        fixes.push({ id: 'up-convert', apply: '绕X轴转到Y-up,转后复量包围盒与地面偏移' });
      } else if (nameMismatch) {
        checks.push({ id: 'orientation', status: 'warn',
          detail: '朝向名实不符:声明 ' + c.forward + ' 实测 ' + c.measuredForward + ',以实测为准' });
        if (yaw) fixes.push({ id: 'yaw', apply: 'yaw 旋转 ' + yaw + '° 对齐 ' + needF });
      } else if (yaw) {
        checks.push({ id: 'orientation', status: 'warn', detail: '朝向 ' + fwd + ' 需转到 ' + needF });
        fixes.push({ id: 'yaw', apply: 'yaw 旋转 ' + yaw + '°' });
      } else checks.push({ id: 'orientation', status: 'pass', detail: '朝向 ' + fwd + ' 与需求一致' });
    }
  }
  // 查5 骨骼:需动画有没有骨骼;静态用带骨骼件要静态化;蒙皮clone变换坑
  {
    if (need.needRigged && !c.rigged)
      checks.push({ id: 'skeleton', status: 'fail', detail: '需骨骼动画但候选无骨骼:静态件冒充可动主体拒' });
    else if (c.rigged && !need.needRigged) {
      checks.push({ id: 'skeleton', status: 'warn',
        detail: '带骨骼(joints=' + (c.joints ?? '?') + ',蒙皮网格=' + (c.skinnedMeshes ?? '?') + ')静态使用:先静态化烘焙姿态' });
      fixes.push({ id: 'bake-skeleton', apply: '选定姿态帧烘焙顶点(apply骨骼变换),删skin/animation,烘后复量包围盒' });
      if (c.rootScale != null && Math.abs(c.rootScale - 1) > 0.01)
        fixes.push({ id: 'clone-transform', apply: '根节点scale=' + c.rootScale + ':蒙皮clone变换易被吞,烘焙时一并apply并断言占幅' });
    } else if (c.rigged && need.needRigged && !c.hasStaticPose)
      checks.push({ id: 'skeleton', status: 'warn', detail: '有骨骼但无静态姿态:灰模门先定姿态帧再评剪影' });
    else checks.push({ id: 'skeleton', status: 'pass', detail: c.rigged ? '骨骼满足需求' : '静态件,无骨骼负担' });
  }
  const all = [...gates, ...checks];
  const verdict = all.some(x => x.status === 'fail') ? 'reject'
    : all.some(x => x.status === 'warn') || fixes.length ? 'borrow-with-fixes' : 'borrow';
  return { id: c.id ?? '?', verdict, gates, checks, fixes,
    reasons: all.filter(x => x.status !== 'pass').map(x => x.id + ':' + x.detail) };
}

// ---------- 3) glTF 入场审计(JSON 层,不解码 GLB/图片;声明边界) ----------
export function materialSlotMap(gltf = {}) {
  return (gltf.materials || []).map((m, i) => {
    const pbr = m.pbrMetallicRoughness || {};
    const slots = {
      baseColor: !!pbr.baseColorTexture, metalRough: !!pbr.metallicRoughnessTexture,
      normal: !!m.normalTexture, occlusion: !!m.occlusionTexture, emissive: !!m.emissiveTexture,
    };
    const missing = Object.entries(slots).filter(([, v]) => !v).map(([k]) => k);
    return { i, name: m.name ?? ('material' + i), slots, missing,
      alphaMode: m.alphaMode || 'OPAQUE', doubleSided: !!m.doubleSided,
      extensions: Object.keys(m.extensions || {}) };
  });
}
export function skeletonStaticizePlan(gltf = {}) {
  const skins = gltf.skins || [], anims = gltf.animations || [];
  if (!skins.length) return { needed: false, steps: [], risks: [] };
  const joints = skins.reduce((n, s) => n + (s.joints || []).length, 0);
  const risks = [];
  const scaledRoots = (gltf.nodes || []).filter(n => n.skin != null && n.scale &&
    n.scale.some(v => Math.abs(v - 1) > 0.01));
  if (scaledRoots.length) risks.push('蒙皮节点带非单位scale ×' + scaledRoots.length + ':clone/烘焙变换易被吞,烘后断言占幅');
  if (anims.length) risks.push('带 ' + anims.length + ' 条动画:静态化须选定姿态时刻,不是默认T/A-pose冒充成片姿态');
  return { needed: true, skins: skins.length, joints, animations: anims.length, risks,
    steps: ['选定姿态时刻t(灰模剪影门同帧)', '逐蒙皮网格apply骨骼世界变换到顶点与法线',
      '删skin/animation与无用骨骼节点', '复量包围盒/地面偏移/占幅,与烘前同机位对照'] };
}
// 占幅对齐:包围盒→目标高度,地面中心归一(主体占幅对齐前置门 §125 的机械量)
export function alignOccupancy(bbox, { targetHeightM, groundY = 0 } = {}) {
  if (!bbox || !bbox.min || !bbox.max) bad('bbox');
  fin(targetHeightM, 'targetHeightM');
  const dims = bbox.max.map((v, i) => v - bbox.min[i]);
  if (!(dims[1] > 0)) bad('bbox 高度为零');
  const scale = targetHeightM / dims[1];
  return { dimsM: dims.map(r3), scale: r3(scale),
    translate: [r3(-(bbox.min[0] + dims[0] / 2) * scale),
      r3(groundY - bbox.min[1] * scale), r3(-(bbox.min[2] + dims[2] / 2) * scale)],
    scaledDimsM: dims.map(v => r3(v * scale)),
    note: '均匀缩放保形体;非均匀拉伸对齐三轴会变形,禁止用占幅对齐掩盖比例错' };
}
export function gltfIntakeAudit(gltf = {}, { maxTris = 0, supportedExtensions = [],
  targetHeightM = 0 } = {}) {
  const issues = [], warnings = [];
  const accessors = gltf.accessors || [];
  let tris = 0, prims = 0, morphPrims = 0;
  const posMin = [Infinity, Infinity, Infinity], posMax = [-Infinity, -Infinity, -Infinity];
  let hasPos = false;
  for (const mesh of gltf.meshes || []) for (const p of mesh.primitives || []) {
    prims++;
    if (p.targets?.length) morphPrims++;
    const idx = p.indices != null ? accessors[p.indices] : null;
    const pos = p.attributes?.POSITION != null ? accessors[p.attributes.POSITION] : null;
    const count = p.indices != null ? idx?.count : pos?.count;
    const mode = p.mode ?? 4;
    if (!Number.isInteger(count) || count <= 0 || !pos)
      issues.push('primitive ' + prims + ': 缺 POSITION 或 indices/POSITION count 无效');
    else if (mode === 4) tris += Math.floor(count / 3);
    else if (mode === 5 || mode === 6) tris += Math.max(0, count - 2);
    else if (![0, 1, 2, 3].includes(mode)) issues.push('primitive ' + prims + ': mode 非法');
    if (pos?.min && pos?.max) {
      hasPos = true;
      for (let i = 0; i < 3; i++) {
        posMin[i] = Math.min(posMin[i], pos.min[i]);
        posMax[i] = Math.max(posMax[i], pos.max[i]);
      }
    }
  }
  const nodeTransformed = (gltf.nodes || []).some(n => n.mesh != null &&
    (n.scale?.some(v => Math.abs(v - 1) > 0.01) || n.rotation));
  const bbox = hasPos ? { min: posMin.map(r3), max: posMax.map(r3),
    dimsM: posMax.map((v, i) => r3(v - posMin[i])), approx: nodeTransformed } : null;
  if (!hasPos) warnings.push('POSITION accessor 无 min/max:包围盒不可机械量,入场后实测');
  if (nodeTransformed) warnings.push('网格节点带scale/rotation:accessor包围盒未含节点变换,占幅对齐前先apply世界变换复量');
  const { reject: unsupported, degrade: extUsed, issues: extIssues } = admitExtensions(gltf, supportedExtensions);
  issues.push(...extIssues);
  if (unsupported.length) issues.push('extensionsRequired 不支持:' + unsupported.join(',') + ':拒载不静默降级(压缩类须解码器)');
  if (extUsed.length) warnings.push('extensionsUsed 未支持:' + extUsed.join(',') + ':逐项声明降级效果');
  const external = [...(gltf.buffers || []), ...(gltf.images || [])]
    .map(x => x.uri).filter(u => u && !u.startsWith('data:'));
  if (external.length) warnings.push('外部文件 ' + external.length + ' 件须同目录齐备:' + external.slice(0, 4).join(',') +
    (external.length > 4 ? '…' : '') + '(缺一即白模/丢贴图,加载完才许截图)');
  const slots = materialSlotMap(gltf);
  const noNormal = slots.filter(s => !s.slots.normal).length;
  if (slots.length && noNormal === slots.length)
    warnings.push('全部材质缺normal槽:近景表面细节靠几何,照片感上限声明');
  const blend = slots.filter(s => s.alphaMode === 'BLEND').length;
  if (blend) warnings.push(blend + ' 个BLEND材质:排序/深度写入逐个查,果冻类半透不靠BLEND冒充transmission');
  const lod = maxTris && tris > maxTris
    ? { over: true, ratio: r3(maxTris / tris),
        tiers: [1, 0.5, 0.25, 0.1].map(r => ({ ratio: r, tris: Math.round(tris * r) })) }
    : { over: false, tiers: [1, 0.5, 0.25, 0.1].map(r => ({ ratio: r, tris: Math.round(tris * r) })) };
  if (lod.over) warnings.push('面数 ' + tris + '>预算 ' + maxTris + ':LOD到 ×' + lod.ratio + ' 并复验剪影');
  return { ok: issues.length === 0, issues, warnings,
    counts: { meshes: (gltf.meshes || []).length, primitives: prims, tris,
      materials: slots.length, textures: (gltf.textures || []).length,
      images: (gltf.images || []).length, skins: (gltf.skins || []).length,
      animations: (gltf.animations || []).length, morphPrims },
    bbox, align: bbox && targetHeightM ? alignOccupancy(bbox, { targetHeightM }) : null,
    materialSlots: slots, skeleton: skeletonStaticizePlan(gltf), lod,
    verdict: issues.length ? 'intake-reject' : warnings.length ? 'intake-with-warnings' : 'intake-ok' };
}

// ---------- 4) 形体选路梯:主体/环境分开走,每路带降级声明 ----------
// kind→无借件时的后备路。SDF配方只有 animal/person/mecha/vehicle/still 五类
// (shape-parallel-subject),软体生物/果冻/龙卷风不在配方内,不冒充有配方。
export const KIND_FALLBACK = Object.freeze({
  animal: 'sdf-recipe', person: 'sdf-recipe', mecha: 'sdf-recipe',
  vehicle: 'sdf-recipe', still: 'sdf-recipe',
  building: 'assembled-kit', castle: 'assembled-kit', temple: 'assembled-kit',
  mechanical: 'assembled-kit', rocket: 'assembled-kit', iris: 'assembled-kit',
  'soft-creature': 'sdf-custom', jelly: 'sdf-custom', weather: 'volume-procedural',
  landscape: 'assembled-kit',
});
export const ROUTE_CEILING = Object.freeze({
  borrow: '真模型形体+真贴图:上限最高,但身份/风格错配时比程序化更违和,盲选定锚',
  'image-to-3d-probe': '正面形体可达,背面幻觉未验:限机位或补背面参考,产物过伪影门才算数',
  'sdf-recipe': '剪影认得出、交界连续;无UV/无照片材质,惊艳不成立只保下限',
  'sdf-custom': '无现成配方须新写基元组:团块风险高,先剪影门再谈材质',
  'assembled-kit': '硬边/模块件成立;有机曲面与身份细节靠语义件密度,盒体拼装感是已知墙',
  'volume-procedural': '体积/粒子程序化:形体靠密度场与光,无借件可言',
  'silhouette-billboard': '远景剪影+雾/压暗:不冒充主体,近景禁用',
  'env-borrow': '环境件借真模型(崖/岩/树/道具):抬环境下限,不救主体',
  procedural: '全程序化:形体先验是墙,声明上限',
});
export function routeDeclaration(route, ctx = {}) {
  const lines = ['形体路线:' + route, '上限声明:' + (ROUTE_CEILING[route] || '未登记路线,先补上限声明')];
  if (ctx.candidateId) lines.push('借件:' + ctx.candidateId + '(来源/许可/修复量随交付登记,包内不存资产)');
  if (ctx.promptAssetPolicy === 'forbidden')
    lines.push('prompt资产政策:明禁外部模型/离线单文件,借件与图转3D路线关闭,本路线为合规后备');
  if (ctx.degradedFrom) lines.push('降级自:' + ctx.degradedFrom + '(理由见选路trail,不静默降级)');
  return lines;
}
function bestBorrowable(candidates, need) {
  const scored = (candidates || []).map(c => ({ c, r: borrowFiveCheck(c, need) }));
  const rank = { borrow: 0, 'borrow-with-fixes': 1, reject: 2 };
  scored.sort((a, b) => rank[a.r.verdict] - rank[b.r.verdict] ||
    (b.c.identityMatch ?? 0) - (a.c.identityMatch ?? 0));
  return { scored, best: scored.find(s => s.r.verdict !== 'reject') || null };
}
export function shapeRouteLadder({ kind, candidates = [], need = {},
  envCandidates = [], envNeed = {}, hasRefImage = false, probeAvailable = false,
  probeInput = null, promptAssetPolicy = 'allowed' } = {}) {
  const trail = [];
  const forbidden = promptAssetPolicy === 'forbidden';
  let subject = null;
  if (forbidden) trail.push('prompt明禁外部资产:借件/图转3D两路关闭(目录里有也不许用,偏离须明说)');
  else {
    const { scored, best } = bestBorrowable(candidates, need);
    if (best) subject = { route: 'borrow', candidateId: best.c.id, fiveCheck: best.r,
      declaration: routeDeclaration('borrow', { candidateId: best.c.id }) };
    else trail.push('借件无合格候选:' + (scored.map(s => s.c.id + '(' + s.r.reasons.join('/') + ')').join(';') || '候选为空'));
    if (!subject && hasRefImage && probeAvailable) {
      const gate = probeInput ? probeInputGate(probeInput) : { ok: true, warnings: ['探针输入未质检'] };
      if (gate.ok) subject = { route: 'image-to-3d-probe', probeWarnings: gate.warnings,
        declaration: routeDeclaration('image-to-3d-probe', { degradedFrom: 'borrow' }) };
      else trail.push('图转3D探针输入被拒:' + gate.issues.join(';'));
    } else if (!subject) trail.push(hasRefImage ? '有参考图但探针不可用' : '无参考图/探针未开');
  }
  if (!subject) {
    const fb = KIND_FALLBACK[kind] ||
      (SDF_RECIPE_KINDS.includes(kind) ? 'sdf-recipe' : 'silhouette-billboard');
    subject = { route: fb, declaration: routeDeclaration(fb,
      { promptAssetPolicy, degradedFrom: forbidden ? null : 'borrow' }) };
    trail.push(kind + ' 后备路:' + fb);
  }
  // 环境路独立判定:主体借不到不等于环境也全程序化(崖/岩/树/道具最易借)
  let env;
  if (forbidden) env = { route: 'procedural', declaration: routeDeclaration('procedural', { promptAssetPolicy }) };
  else {
    const { best } = bestBorrowable(envCandidates,
      { minIdentity: 0.5, ...envNeed });
    env = best ? { route: 'env-borrow', candidateId: best.c.id, fiveCheck: best.r,
        declaration: routeDeclaration('env-borrow', { candidateId: best.c.id }) }
      : { route: 'procedural', declaration: routeDeclaration('procedural', {}) };
  }
  return { subject, env, trail,
    declaration: [...subject.declaration, ...env.declaration] };
}

// ---------- 5) 逐例可借判定:目录轴 × prompt轴,两轴分开报 ----------
// catalogVerdict 回答"目录里借得到什么",usableVerdict 回答"这道题许不许用"。
// prompt禁资产时 usable 恒为 none-by-prompt,但 catalog 判定保留供无约束复跑。
export function caseBorrowVerdict({ id, kind, promptAssetPolicy = 'allowed',
  candidates = [], need = {}, envCandidates = [], envNeed = {},
  hasRefImage = false, probeAvailable = false, probeInput = null } = {}) {
  const catalog = shapeRouteLadder({ kind, candidates, need, envCandidates, envNeed,
    hasRefImage, probeAvailable, probeInput, promptAssetPolicy: 'allowed' });
  const catalogVerdict = catalog.subject.route === 'borrow' ? 'subject'
    : catalog.env.route === 'env-borrow' ? 'env-only' : 'none';
  if (promptAssetPolicy === 'forbidden') {
    const usable = shapeRouteLadder({ kind, promptAssetPolicy });
    return { id, catalogVerdict, usableVerdict: 'none-by-prompt',
      subjectRoute: usable.subject.route, envRoute: usable.env.route,
      catalogSubjectRoute: catalog.subject.route, catalogEnvRoute: catalog.env.route,
      candidateId: catalog.subject.candidateId ?? null,
      envCandidateId: catalog.env.candidateId ?? null,
      trail: catalog.trail, declaration: usable.declaration };
  }
  return { id, catalogVerdict, usableVerdict: catalogVerdict,
    subjectRoute: catalog.subject.route, envRoute: catalog.env.route,
    candidateId: catalog.subject.candidateId ?? null,
    envCandidateId: catalog.env.candidateId ?? null,
    trail: catalog.trail, declaration: catalog.declaration };
}
