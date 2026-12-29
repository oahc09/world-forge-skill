import { makeStonePiece } from '../../adapters/threejs/forms/stone-piece.js';
import { parseSceneProbeParams, QUALITY_LADDER }
  from '../../adapters/threejs/detail/scene-gpu-account.js';
import { sceneIR } from './scene-ir.js';

// GPU 验证探针参数 (任务 20-24): ?probe=1&width=&height=
// &pixelRatio=&quality=high|medium|low|auto。无参数时行为与
// 原示例一致 (IR 尺寸、浏览器默认像素比)。
const probeParams = parseSceneProbeParams(location.search);
const qualityTier = QUALITY_LADDER.find(t =>
  t.tier === (probeParams.quality === 'auto'
    ? 'high' : probeParams.quality)) ?? QUALITY_LADDER[0];

const viewport = document.querySelector('#viewport');
const graybox = document.querySelector('#graybox');
const download = document.querySelector('#download');
const status = document.querySelector('#status');

function mount(THREE, ir) {
  const width = probeParams.width ?? ir.width;
  const height = probeParams.height ?? ir.height;
  const renderer = new THREE.WebGLRenderer({
    antialias: qualityTier.msaaSamples > 0 });
  if (probeParams.pixelRatio !== null || probeParams.probe)
    renderer.setPixelRatio(Math.min(
      probeParams.pixelRatio ?? devicePixelRatio,
      qualityTier.pixelRatioCap));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.replaceChildren(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', '冷蓝色台面上的岩石标本');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(ir.background);
  const camera = new THREE.PerspectiveCamera(ir.camera.fov, width / height, 0.1, 40);
  camera.position.set(...ir.camera.position);
  camera.lookAt(...ir.camera.target);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({ color: ir.ground.color, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = ir.ground.y;
  ground.receiveShadow = true;

  const subject = makeStonePiece(THREE, ir.subject.shape);
  subject.name = ir.subject.id;
  subject.position.set(...ir.subject.position);
  subject.position.y += subject.userData.groundOffset
    - (ir.subject.groundEmbed ?? 0);
  subject.rotation.y = ir.subject.yaw;
  subject.castShadow = true;
  subject.receiveShadow = true;
  const stoneMaterial = subject.material;
  const neutral = new THREE.MeshStandardMaterial({ color: 0xbababa, roughness: 1, flatShading: true });

  const key = new THREE.DirectionalLight(ir.lights.key.color, ir.lights.key.intensity);
  key.position.set(...ir.lights.key.position);
  key.castShadow = true;
  key.shadow.mapSize.set(qualityTier.shadowMapSize,
    qualityTier.shadowMapSize);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, far: 16 });
  key.shadow.normalBias = 0.018;
  const backdrop = new THREE.PointLight(ir.lights.backdrop.color, ir.lights.backdrop.intensity);
  backdrop.position.set(...ir.lights.backdrop.position);
  scene.add(ground, subject, key, backdrop,
    new THREE.HemisphereLight(ir.lights.sky, ir.lights.bounce, ir.lights.fill));

  // 分阶段诊断: renderSubmitMs 是 CPU 提交侧耗时 (不是 GPU
  // 帧时), 只作瓶颈定位; 整帧 GPU 计时由 gpu-verify 探针量。
  const submitMs = [];
  function render() {
    subject.material = graybox.checked ? neutral : stoneMaterial;
    const t0 = performance.now();
    renderer.render(scene, camera);
    submitMs.push(performance.now() - t0);
    if (submitMs.length > 240) submitMs.shift();
  }

  // 资源生命周期: 首帧后记基线, 探针逐帧采样计数窗口,
  // dispose 计数供 resourceLifecycleVerdict 判定。
  const resourceCounts = () => ({
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    programs: renderer.info.programs?.length ?? 0 });
  let baseline = null, disposedCount = 0, probeFrames = 0;
  const windowSamples = [];
  let disposed = false;
  function disposeScene() {
    if (disposed) return disposedCount;
    disposed = true;
    const resources = new Set([neutral, key.shadow]);
    scene.traverse(o => {
      if (o.isMesh) { resources.add(o.material); resources.add(o.geometry); }
    });
    for (const resource of resources) { resource.dispose(); disposedCount++; }
    renderer.dispose();
    return disposedCount;
  }
  addEventListener('pagehide', e => { if (!e.persisted) disposeScene(); });

  // 合作式 GPU 探针钩子: gl 是真实 WebGL2 上下文, 身份由
  // gpu-verify 实测, 本页不自报渲染器名。render(tMs) 按时间
  // 缓转主体逐帧真渲染, 保证每帧都有完整场景工作量。
  window.__worldforgeProbe = {
    gl: renderer.getContext(),
    params: { ...probeParams, width, height,
      qualityTier: qualityTier.tier,
      pixelRatio: renderer.getPixelRatio() },
    render(tMs) {
      subject.rotation.y = ir.subject.yaw + (tMs / 1000) * 0.15;
      render();
      if (++probeFrames % 30 === 0) {
        windowSamples.push(resourceCounts());
        if (windowSamples.length > 64) windowSamples.shift();
      }
    },
    stageTimings: () => ({ renderSubmitMs: [...submitMs] }),
    runtime: ir.runtime,
    resources: () => ({ baseline, current: resourceCounts(),
      disposed: disposedCount, created: null, windowSamples }),
    applyQuality(tierName) {
      const tier = QUALITY_LADDER.find(t => t.tier === tierName);
      if (!tier) return null;
      renderer.setPixelRatio(Math.min(
        probeParams.pixelRatio ?? devicePixelRatio,
        tier.pixelRatioCap));
      renderer.setSize(width, height, false);
      key.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
      key.shadow.map?.dispose();
      key.shadow.map = null;
      render();
      return tier.tier;
    },
    dispose: disposeScene,
  };
  graybox.addEventListener('change', render);
  download.addEventListener('click', () => {
    const name = graybox.checked ? 'stone-graybox.png' : 'stone-study.png';
    render();
    renderer.domElement.toBlob(blob => {
      if (!blob) {
        status.textContent = '无法导出 PNG，请重新渲染后再试。';
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  });
  render();
  baseline = resourceCounts();
  graybox.disabled = download.disabled = false;
  status.textContent = '已渲染 · 多尺度特征 '
    + ir.runtime.structure.counts.emitted.micro + ' 微观件'
    + ' · 落地嵌入 ' + Math.round(ir.subject.groundEmbed * 1000) + ' mm';
}

try {
  const THREE = await import('/three.module.js');
  mount(THREE, sceneIR);
} catch (error) {
  status.textContent = '无法渲染。请检查 WebGL 和 Three.js 是否可用。';
  console.error(error);
}
