// diagnostic-views 单测: 模式表/分量掩码/保留判定/丢失定位 +
// fake THREE 下材质替换/uDiagMode 注入/bloom 隐藏/restore 精确性
import assert from 'node:assert';
import { DIAGNOSTIC_MODES, DIAGNOSTIC_GLSL, resolveDiagnosticMode,
  componentMask, diagModeUniformValue, normalToRGB, linearDepth01,
  viewDistanceFromDepth01, baseColorOf, informationRetentionVerdict,
  localizeInformationLoss, applyDiagnosticMode, makeDiagnosticViews, captureEvidence }
  from '../adapters/threejs/systems/diagnostic-views.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// 模式表: 10 模式编号/键唯一, 顺序与规格一致
ok(DIAGNOSTIC_MODES.length === 10, '十模式');
ok(new Set(DIAGNOSTIC_MODES.map(m => m.key)).size === 10, 'key 唯一');
ok(DIAGNOSTIC_MODES.map(m => m.name).join('/') ===
  '轮廓/灰模/法线/深度/基础色/仅直接光/仅镜面/仅透射/无辉光/最终',
  '模式顺序 01-10');
ok(DIAGNOSTIC_MODES.every((m, i) => m.index === i + 1), 'index 连续');
ok(resolveDiagnosticMode(2).key === 'gray', '数字解析');
ok(resolveDiagnosticMode('02').key === 'gray', '零填充解析');
ok(resolveDiagnosticMode('灰模').key === 'gray', '中文名解析');
ok(resolveDiagnosticMode('08-transmission').index === 8, 'id 解析');
assert.throws(() => resolveDiagnosticMode(11), RangeError); n++;
assert.throws(() => resolveDiagnosticMode('bloom'), RangeError); n++;

// 分量掩码与 uniform 约定
ok(componentMask('direct').direct && !componentMask('direct').specular &&
  !componentMask('direct').emissive, '06 只留直接光');
ok(componentMask(7).specular && !componentMask(7).direct, '07 只留镜面');
ok(componentMask(8).transmission && !componentMask(8).specular, '08 只留透射');
ok(!componentMask('noBloom').bloom && componentMask('noBloom').direct &&
  componentMask('noBloom').emissive, '09 只去 bloom');
ok(Object.values(componentMask('final')).every(Boolean), '10 全留');
ok(Object.values(componentMask('gray')).every(v => !v), '02 分量全关');
ok(diagModeUniformValue('direct') === 1 &&
  diagModeUniformValue('specular') === 2 &&
  diagModeUniformValue('transmission') === 3 &&
  diagModeUniformValue('final') === 0 &&
  diagModeUniformValue('gray') === 0, 'uDiagMode 约定值');

// 法线/深度解析值
ok(normalToRGB([0, 0, 1]).join() === '0.5,0.5,1', '正对相机法线蓝');
ok(normalToRGB([2, 0, 0]).join() === '1,0.5,0.5', '归一化后映射');
ok(normalToRGB([0, 0, 0]).join() === '0.5,0.5,1', '零向量兜底');
near(linearDepth01(0.1, 0.1, 100), 0, 1e-12, 'near 处深度 0');
near(linearDepth01(100, 0.1, 100), 1, 1e-12, 'far 处深度 1');
near(linearDepth01(50.05, 0.1, 100), 0.5, 1e-9, '中点线性(非透视压缩)');
ok(linearDepth01(1000, 0.1, 100) === 1 && linearDepth01(0, 0.1, 100) === 0,
  '深度钳制');
near(viewDistanceFromDepth01(0, 0.1, 100), 0.1, 1e-12, 'd=0 回 near');
near(viewDistanceFromDepth01(1, 0.1, 100), 100, 1e-9, 'd=1 回 far');
// 透视压缩实证: 距离中点的缓冲深度远大于 0.5
ok(linearDepth01(viewDistanceFromDepth01(0.9, 0.1, 100), 0.1, 100) < 0.02,
  '缓冲深度 0.9 只对应线性前 2%(线性化必要性)');
assert.throws(() => linearDepth01(1, 10, 10), RangeError); n++;

// 基础色声明优先级
ok(baseColorOf({ color: { r: 1, g: 0, b: 0 } }).join() === '1,0,0',
  'material.color');
ok(baseColorOf({ color: { r: 1, g: 0, b: 0 },
  uniforms: { uBaseColor: { value: [0, 1, 0] } } }).join() === '0,1,0',
  'uniform 优先于 color');
ok(baseColorOf({ userData: { diagBaseColor: [0, 0, 1] },
  uniforms: { uBaseColor: { value: [0, 1, 0] } } }).join() === '0,0,1',
  'diagBaseColor 自声明最高优先');
ok(baseColorOf({}) === null && baseColorOf(null) === null,
  '无声明返回 null 不静默给灰');
near(baseColorOf({ color: { r: 1, g: 0, b: 0 } },
  { diagBaseColor: 0xcfe4de })[0], 0xcf / 255, 1e-9,
  'mesh 级 hex 声明最高优先(真实场景写法)');
ok(baseColorOf(null, { diagBaseColor: [0.1, 0.2, 0.3] }).join() ===
  '0.1,0.2,0.3', '无材质时 mesh 声明仍生效');

// 信息保留判定: 分母=灰模可见件
const pass = informationRetentionVerdict([
  { id: '口腕', grayVisible: true, finalVisible: true },
  { id: '放射管', grayVisible: true, finalVisible: true }]);
ok(pass.verdict === 'PASS' && pass.retentionRate === 1, '全保留 PASS');
const fail = informationRetentionVerdict([
  { id: '口腕', grayVisible: true, finalVisible: true },
  { id: '放射管', grayVisible: true, finalVisible: false },
  { id: '装饰', grayVisible: false, finalVisible: false }]);
ok(fail.verdict === 'FAIL' && fail.lost.join() === '放射管' &&
  fail.denominator === 2 && fail.notInGray.join() === '装饰',
  '灰模可见最终消失 FAIL, 灰模不可见不进分母单独报');
ok(informationRetentionVerdict([]).verdict === 'UNVERIFIED',
  '空分母 UNVERIFIED 不冒充 PASS');
ok(informationRetentionVerdict(
  [{ id: 'x', grayVisible: false, finalVisible: true }]).verdict ===
  'UNVERIFIED', '分母为零 UNVERIFIED');

// 丢失层定位
ok(localizeInformationLoss({ silhouette: false, gray: false }).layer ===
  'geometry', '几何层丢失');
ok(localizeInformationLoss({ gray: true, baseColor: false }).layer ===
  'base-color', '基础色层丢失');
ok(localizeInformationLoss({ gray: true, baseColor: true,
  direct: false, specular: false, transmission: false }).layer ===
  'lighting-components', '光照分量层丢失');
ok(localizeInformationLoss({ gray: true, direct: true,
  noBloom: false, final: true }).layer === 'bloom-dependent',
  '靠辉光撑');
ok(localizeInformationLoss({ gray: true, direct: true,
  noBloom: true, final: false }).layer === 'final-composite',
  '最终合成吞没');
ok(localizeInformationLoss({ gray: true, final: true }).layer ===
  'retained', '保留成立');
ok(localizeInformationLoss({}).layer === 'unknown', '记录不足 unknown');
ok(localizeInformationLoss({ gray: true, baseColor: false }).fixAt ===
  'material', 'fixAt 指回材质层不回结构');

// GLSL 片段结构
ok(DIAGNOSTIC_GLSL.uniformDecl.includes('uDiagMode'), 'GLSL uniform 声明');
ok(DIAGNOSTIC_GLSL.componentSelect.includes('uDiagMode == 1') &&
  DIAGNOSTIC_GLSL.componentSelect.includes('uDiagMode == 3'),
  'GLSL 分量选取分支');
ok(DIAGNOSTIC_GLSL.linearDepth.includes('clamp'), 'GLSL 线性深度');

// ---- fake THREE ----
class FakeColor {
  constructor(r, g, b) {
    if (typeof r === 'number' && g === undefined) {
      this.r = ((r >> 16) & 255) / 255; this.g = ((r >> 8) & 255) / 255;
      this.b = (r & 255) / 255;
    } else { this.r = r; this.g = g; this.b = b; }
  }
}
class FakeMaterial {
  constructor(opts = {}) {
    Object.assign(this, opts); this.disposed = false;
    if (typeof this.color === 'number') this.color = new FakeColor(this.color);
  }
  dispose() { this.disposed = true; }
}
class FakeLight {
  constructor(color, intensity) {
    this.isLight = true; this.visible = true;
    this.position = { set() {} }; this.intensity = intensity;
  }
}
const THREE = {
  Color: FakeColor, FrontSide: 0, DoubleSide: 2,
  MeshBasicMaterial: class extends FakeMaterial {},
  MeshStandardMaterial: class extends FakeMaterial {},
  MeshNormalMaterial: class extends FakeMaterial {},
  AmbientLight: class extends FakeLight {},
  DirectionalLight: class extends FakeLight {},
};
function makeScene() {
  const std = { color: new FakeColor(0.8, 0.2, 0.2), roughness: 0.4,
    metalness: 0, envMapIntensity: 1.2, emissiveIntensity: 0.7,
    side: 0, userData: {} };
  const physical = { color: new FakeColor(0.9, 0.9, 0.9), roughness: 0.1,
    metalness: 0, envMapIntensity: 1, emissiveIntensity: 0,
    transmission: 0.9, side: 0, userData: {} };
  const shader = { uniforms: { uDiagMode: { value: 0 },
    uBaseColor: { value: [0.1, 0.5, 0.9] } }, side: 2, userData: {} };
  const undeclared = { side: 0, userData: {} };
  const meshA = { isMesh: true, visible: true, material: std, userData: {} };
  const meshB = { isMesh: true, visible: true, material: physical, userData: {} };
  const meshC = { isMesh: true, visible: true, material: shader, userData: {} };
  const meshD = { isMesh: true, visible: true, material: undeclared, userData: {} };
  const bloomObj = { isMesh: true, visible: true, material: std,
    userData: { diag: 'bloom' } };
  const basic = { isMeshBasicMaterial: true,
    color: new FakeColor(0.2, 0.3, 0.4), side: 0, userData: {} };
  const backdropObj = { isMesh: true, visible: true, material: basic,
    userData: { diag: 'backdrop' } };
  const points = { isPoints: true, visible: true, userData: {} };
  const light = { isLight: true, visible: true, userData: {} };
  const children = [meshA, meshB, meshC, meshD, bloomObj, backdropObj,
    points, light];
  const scene = { isScene: true, background: 'orig-bg', fog: 'orig-fog',
    environment: 'orig-env', children,
    traverse(cb) { cb(this); for (const c of children) cb(c); },
    add(o) { children.push(o); },
    remove(o) { const i = children.indexOf(o); if (i >= 0) children.splice(i, 1); } };
  return { scene, std, physical, shader, basic, meshA, meshB, meshC,
    meshD, bloomObj, backdropObj, points, light };
}

// 01 轮廓: 材质全替换单色, bloom/points 隐藏, restore 精确
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'silhouette');
  ok(s.meshA.material instanceof THREE.MeshBasicMaterial &&
    s.meshA.material !== s.std, '轮廓替换材质');
  ok(s.meshC.material.side === 2, '保留原材质 side');
  ok(s.bloomObj.visible === false && s.points.visible === false,
    'bloom 标记与 Points 隐藏');
  ok(s.scene.background instanceof FakeColor && s.scene.fog === null,
    '诊断背景+关雾');
  ok(restore.info.hiddenBloom === 1, 'info 记隐藏 bloom 数');
  ok(s.backdropObj.visible === false &&
    restore.info.hiddenBackdrop === 1, 'backdrop 隐藏防吞剪影');
  ok(s.scene.environment === null, '01-05 关 environment');
  const diagMat = s.meshA.material;
  restore(); restore();
  ok(s.meshA.material === s.std && s.bloomObj.visible &&
    s.points.visible && s.backdropObj.visible &&
    s.scene.background === 'orig-bg' && s.scene.fog === 'orig-fog' &&
    s.scene.environment === 'orig-env', 'restore 精确且幂等');
  ok(diagMat.disposed, '诊断材质 dispose');
}

{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'silhouette',
    { keepBackdrop: true });
  ok(s.backdropObj.visible === true &&
    s.backdropObj.material instanceof THREE.MeshBasicMaterial,
    'keepBackdrop 显式保留布景');
  restore();
}

// 02 灰模: 原灯隐藏+临时中性光, restore 移除
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 2);
  ok(s.meshA.material instanceof THREE.MeshStandardMaterial &&
    s.meshA.material.roughness === 1, '灰模标准材质');
  ok(s.light.visible === false, '原灯隐藏');
  ok(s.scene.children.some(c => c instanceof THREE.AmbientLight),
    '临时中性光加入');
  restore();
  ok(s.light.visible &&
    !s.scene.children.some(c => c instanceof THREE.AmbientLight),
    'restore 恢复原灯移除临时光');
}

{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'normal');
  ok(s.meshA.material instanceof THREE.MeshNormalMaterial &&
    s.meshA.material.fog === undefined, '法线材质不传 fog 属性');
  restore();
}

// 04 深度: onBeforeCompile 注入线性化, near/far 校验
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'depth',
    { camera: { near: 0.5, far: 60 } });
  const shader = { uniforms: {},
    vertexShader: 'void main(){ #include <project_vertex> }',
    fragmentShader: 'void main(){ #include <color_fragment> }' };
  s.meshA.material.onBeforeCompile(shader);
  ok(shader.uniforms.uDiagNear.value === 0.5 &&
    shader.uniforms.uDiagFar.value === 60, '深度 uniform 取相机');
  ok(shader.fragmentShader.includes('vDiagViewZ') &&
    shader.vertexShader.includes('-mvPosition.z'), '深度注入在位');
  ok(shader.fragmentShader.includes('pow(1.0 - diagT, 2.2)'),
    '深度 gamma 预编码防 sRGB 抬白');
  restore();
  assert.throws(() => applyDiagnosticMode(THREE, s.scene, 'depth',
    { near: 10, far: 5 }), RangeError); n++;
  // 自动拟合: 主体距相机 10-15, near/far 应拟合到主体范围
  // 而非相机 0.1/100(梯度压没, 实渲实证)
  const s2 = makeScene();
  const camPos = { x: 0, y: 0, z: 0, clone() { return { ...this }; } };
  s2.meshA.getWorldPosition = t => { t.x = 0; t.y = 0; t.z = -10; return t; };
  s2.meshB.getWorldPosition = t => { t.x = 0; t.y = 0; t.z = -15; return t; };
  const r2 = applyDiagnosticMode(THREE, s2.scene, 'depth',
    { camera: { near: 0.1, far: 100, position: camPos } });
  const sh2 = { uniforms: {},
    vertexShader: '#include <project_vertex>',
    fragmentShader: '#include <color_fragment>' };
  s2.meshA.material.onBeforeCompile(sh2);
  ok(sh2.uniforms.uDiagNear.value > 8 && sh2.uniforms.uDiagNear.value < 10 &&
    sh2.uniforms.uDiagFar.value > 15 && sh2.uniforms.uDiagFar.value < 17,
    '深度 near/far 按主体范围拟合');
  ok(r2.info.notes.some(x => x.includes('自动拟合')), '拟合写入 info 账');
  r2();
  const r3 = applyDiagnosticMode(THREE, s2.scene, 'depth',
    { camera: { near: 0.1, far: 100, position: camPos },
      depthFit: false });
  const sh3 = { uniforms: {},
    vertexShader: '#include <project_vertex>',
    fragmentShader: '#include <color_fragment>' };
  s2.meshA.material.onBeforeCompile(sh3);
  ok(sh3.uniforms.uDiagFar.value === 100, 'depthFit=false 回相机 far');
  r3();
}

// 05 基础色: 声明色/ uniform 色/未声明品红计数
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'baseColor');
  near(s.meshA.material.color.r, 0.8, 1e-9, 'material.color 进基础色');
  near(s.meshC.material.color.b, 0.9, 1e-9, 'uBaseColor 进基础色');
  ok(s.meshD.material.color.r === 1 && s.meshD.material.color.b === 1 &&
    s.meshD.material.color.g === 0, '未声明显品红');
  ok(restore.info.undeclaredBaseColor === 1, '未声明计数');
  restore();
  const s2 = makeScene();
  s2.meshA.userData.diagBaseColor = 0x00ff00;
  const r2 = applyDiagnosticMode(THREE, s2.scene, 'baseColor');
  ok(s2.meshA.material.color.g === 1 && s2.meshA.material.color.r === 0,
    '05 读 mesh 级声明色');
  ok(s2.backdropObj.visible === false, '05 backdrop 隐藏不污染配色');
  r2();
}

// 06 仅直接光: shader uniform=1, 标准材质关环境/自发光/透射
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'direct');
  ok(s.shader.uniforms.uDiagMode.value === 1, 'uDiagMode=1 注入');
  ok(s.scene.environment === null, '环境关');
  ok(s.std.envMapIntensity === 0 && s.std.emissiveIntensity === 0 &&
    s.physical.transmission === 0, '标准材质近似隔离');
  ok(s.std.color.r === 0.8, '直接光保留 diffuse 色');
  ok(s.basic.color.r === 0 && s.basic.color.b === 0,
    '06 basic 无光照材质压黑');
  near(s.physical.color.r, 0.9 * 0.1, 1e-9,
    '06 透射件 diffuse 按 (1-transmission) 缩放不白实心');
  ok(restore.info.shaderDiagMaterials === 1 &&
    restore.info.standardApproxMaterials === 4, 'info 分账 shader/标准');
  restore();
  ok(s.shader.uniforms.uDiagMode.value === 0 &&
    s.scene.environment === 'orig-env' &&
    s.std.envMapIntensity === 1.2 && s.physical.transmission === 0.9 &&
    s.physical.color.r === 0.9 && s.basic.color.r === 0.2,
    '06 restore 精确');
}

// 07 仅镜面: 非金属 diffuse 压黑, 环境保留
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 7);
  ok(s.shader.uniforms.uDiagMode.value === 2, 'uDiagMode=2');
  ok(s.std.color.r === 0 && s.scene.environment === 'orig-env',
    'diffuse 压黑环境保留');
  restore();
  ok(s.std.color.r === 0.8, '07 restore 颜色精确');
}

// 08 仅透射: 非透射压灰卡作透射源 / hideNonTransmissive 隐藏
{
  const s = makeScene();
  const restore = applyDiagnosticMode(THREE, s.scene, 'transmission');
  ok(s.shader.uniforms.uDiagMode.value === 3, 'uDiagMode=3');
  ok(s.physical.transmission === 0.9 && s.physical.color.r === 0.9,
    '透射保留且 color 染色不压黑(压黑=透射全黑)');
  ok(s.meshA.material instanceof THREE.MeshBasicMaterial &&
    Math.abs(s.meshA.material.color.r - 0x70 / 255) < 1e-9 &&
    s.std.color.r === 0.8, '非透射件换灰卡且原材质不动');
  ok(s.backdropObj.material instanceof THREE.MeshBasicMaterial &&
    s.meshC.material === s.shader, 'backdrop 入灰卡 shader 件不换');
  const cardMat = s.meshA.material;
  restore();
  ok(s.meshA.material === s.std && s.std.color.r === 0.8 &&
    s.physical.color.r === 0.9 && cardMat.disposed, '08 restore 精确');
  const s2 = makeScene();
  const r2 = applyDiagnosticMode(THREE, s2.scene, 'transmission',
    { hideNonTransmissive: true });
  ok(s2.meshA.visible === false && s2.meshB.visible === true,
    'hideNonTransmissive 隐藏非透射 mesh');
  r2();
  ok(s2.meshA.visible === true, '隐藏 restore');
}

// 09 无辉光: 只藏标记+宿主回调, 材质不动
{
  const s = makeScene();
  let bloomOn = true;
  const restore = applyDiagnosticMode(THREE, s.scene, 'noBloom',
    { onSetBloom: v => { bloomOn = v; } });
  ok(s.bloomObj.visible === false && bloomOn === false &&
    s.meshA.material === s.std, '09 藏标记关 pass 不动材质');
  restore();
  ok(s.bloomObj.visible && bloomOn === true, '09 restore');
}

// 10 最终与控制器: apply 切换先 restore, final 回原状
{
  const s = makeScene();
  const r = applyDiagnosticMode(THREE, s.scene, 'final');
  ok(s.meshA.material === s.std && s.bloomObj.visible, 'final 不改场景');
  r();
  const ctl = makeDiagnosticViews(THREE,
    { scene: s.scene, camera: { near: 0.1, far: 50 } });
  ok(ctl.current().key === 'final', '控制器初始 final');
  ctl.apply('gray');
  ok(ctl.current().key === 'gray' &&
    s.meshA.material instanceof THREE.MeshStandardMaterial, '控制器灰模');
  ctl.apply('direct');
  ok(s.meshA.material === s.std && s.std.envMapIntensity === 0,
    '切换模式先 restore 旧模式');
  ctl.apply('final');
  ok(ctl.current().key === 'final' && s.std.envMapIntensity === 1.2,
    'apply final 全恢复');
  const rSil = ctl.apply('silhouette');
  ok(rSil.info && rSil.info.mode === '01-silhouette' &&
    rSil.mode.key === 'silhouette', '控制器 restore 附 mode/info');
  ctl.restore();
  ok(s.meshA.material === s.std && ctl.current().key === 'final',
    '控制器 restore');
}

// 重载签名 applyDiagnosticMode(scene, mode, {THREE})
{
  const s = makeScene();
  const restore = applyDiagnosticMode(s.scene, 'noBloom', { THREE });
  ok(s.bloomObj.visible === false, '重载签名可用');
  restore();
  assert.throws(() => applyDiagnosticMode(s.scene, 'gray', {}), TypeError);
  n++;
}

// InstancedMesh.instanceColor: 01/02 摘除防漏色, 05 保留, restore 还原
{
  const s = makeScene();
  const ic = { isInstancedBufferAttribute: true };
  s.meshA.instanceColor = ic;
  let restore = applyDiagnosticMode(THREE, s.scene, 'silhouette');
  ok(s.meshA.instanceColor === null, '01 摘除 instanceColor');
  restore();
  ok(s.meshA.instanceColor === ic, '01 restore 还原 instanceColor');
  restore = applyDiagnosticMode(THREE, s.scene, 'baseColor');
  ok(s.meshA.instanceColor === ic, '05 保留 instanceColor');
  restore();
}

// 中途读回失败也须恢复颜色、阴影、材质和目标，并释放临时资源。
{
  const material={isMeshStandardMaterial:true}, background=new FakeColor(0xffffff);
  const mesh={isMesh:true, userData:{diagnosticId:'arm'},material,layers:{test:()=>true}};
  const scene={traverseVisible:fn=>fn(mesh),background};
  let active=null, temporary, target;
  const gl={drawingBufferWidth:2,drawingBufferHeight:2,isContextLost:()=>false,
    readPixels(){},NO_ERROR:0,getError:()=>0};
  const renderer={getContext:()=>gl,getRenderTarget:()=>active,getScissorTest:()=>false,
    capabilities:{isWebGL2:true},autoClear:true,xr:{},shadowMap:{enabled:true},
    setRenderTarget:t=>{active=t;}, getClearColor:()=>background,getClearAlpha:()=>1,
    setClearColor(){},render(){temporary=mesh.material;},
    readRenderTargetPixels(t){target=t;throw Error('read failed');}};
  assert.throws(()=>captureEvidence({...THREE,WebGLRenderTarget:FakeMaterial},
    {renderer,scene,camera:{near:.1,far:100}}),/read failed/);
  ok(active===null && renderer.shadowMap.enabled && scene.background===background &&
    mesh.material===material && temporary.disposed && target.disposed,'采集异常回收');
}

console.log(`diagnostic-views: ${n} passed, 0 failed`);
