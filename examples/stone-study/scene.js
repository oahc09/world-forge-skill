import { HEIGHT, heightField } from '../../adapters/threejs/systems/pbr-texture.js';
import { diskLightSamples, meterLight } from '../../adapters/threejs/detail/material-light-runtime.js';
import { applyPCSS, enablePCSSShadows, shadowCalibration } from '../../adapters/threejs/systems/shadow-system.js';
import { bounceFill } from '../../adapters/threejs/systems/gi-system.js';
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

  const coldBaseline = {geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0};
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(ir.environment.background);
  const camera = new THREE.PerspectiveCamera(ir.camera.fov, width / height, 0.1, 40);
  camera.position.set(...ir.camera.position);
  camera.lookAt(...ir.camera.target);

  const materialFor = id => ir.materials[ir.structure.find(part=>part.id===id).materialId];
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial(materialFor('ground')));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = ir.ground.y;
  ground.receiveShadow = true;

  const query = new URLSearchParams(location.search);
  const phase = query.get('production');
  const calls = {};
  function stone(shape) {
    const mesh = makeStonePiece(THREE, shape);
    const key = 'forms/stone-piece#makeStonePiece';
    calls[key] = (calls[key] ?? 0) + 1;
    return mesh;
  }
  const subject = stone(ir.subject.shape);
  subject.name = ir.subject.id;
  subject.position.set(...ir.subject.position);
  subject.position.y += subject.userData.groundOffset
    - (ir.subject.groundEmbed ?? 0);
  subject.rotation.y = ir.subject.yaw;
  subject.castShadow = true;
  subject.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking });
  subject.receiveShadow = true;
  const neutral = new THREE.MeshStandardMaterial({ color: 0xbababa, roughness: 1, flatShading: true });
  const chips = new THREE.Group();
  const count = 54;
  if (phase) {
    graybox.checked = phase === 'gray';
    // Scatter weathered fragments in two clusters on the same ground plane.
    ground.material.color.setHex(0x173044);
    for (let j=0;j<count;j++) {
      const radius = .03 + .09*((j*37)%53/53)**2;
      const chip = stone({kind:'boulder',size:[radius*2,radius,radius*1.4],seed:90+j,lod:'far'});
      const u = (j%3===0 ? -1.13 : 1.07) + .46*Math.sin(j*2.4);
      const v = .38+.84*((j*17)%53/53);
      const x=.824*u+.567*v, z=-.567*u+.824*v;
      chip.position.set(x,ground.position.y+chip.userData.groundOffset,z);
      chip.rotation.y=j*2.4;
      chip.castShadow=chip.receiveShadow=true;
      if(graybox.checked){chip.material.dispose();chip.material=neutral;}
      chips.add(chip);
    }
    scene.add(chips);
    ground.name='ground';
  }
  let stoneMaterial = subject.material;
  stoneMaterial.roughness = materialFor(subject.name).roughness;

  // No UV seam on a closed specimen. Object coordinates keep the grain
  // attached during rotation. Derive relief and tint from one height field.
  let grain;
  if (ir.subject.shape.surface && query.get('grain') !== '0') {
    const size = 256;
    const h = heightField(size, HEIGHT.rock, ir.subject.shape.seed);
    grain = new THREE.DataTexture(Uint8Array.from(h, x => Math.round(x * 255)),
      size, size, THREE.RedFormat);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.magFilter = THREE.LinearFilter;
    grain.minFilter = THREE.LinearMipmapLinearFilter;
    grain.generateMipmaps = true;
    grain.needsUpdate = true;
    stoneMaterial.onBeforeCompile = shader => {
      shader.uniforms.grainMap = {value: grain};
      const vary = 'varying vec3 localP, localN;\n';
      shader.vertexShader = vary + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nlocalP = position; localN = normal;');
      shader.fragmentShader = vary + 'uniform sampler2D grainMap;\n' +
        shader.fragmentShader.replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec3 w = pow(abs(localN), vec3(4.));
          w /= max(dot(w, vec3(1.)), 1e-6);
          vec3 p = localP * 1.35;
          float h = dot(w, vec3(texture2D(grainMap,p.zy).r,
            texture2D(grainMap,p.xz).r,texture2D(grainMap,p.xy).r));
          diffuseColor.rgb *= 0.72 + h * 0.78;
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 a = cross(dy,normal), b = cross(normal,dx);
          float det = dot(dx,a);
          vec3 slope = dFdx(h)*a + dFdy(h)*b;
          normal = normalize(normal - 0.030 * sign(det)*slope/max(abs(det),1e-8));
        `);
    };
  }
  const skip = new Set((query.get('skipLight') ?? '').split(',').filter(Boolean));
  const enabled = name => query.get('lighting') !== '0' && !skip.has(name);
  const lighting = { skipped: [...skip], active: query.get('lighting') !== '0' };
  const source = ir.lights.key;
  const keys = diskLightSamples(source.position, source.intensity, enabled('area') ? 0.19 : 0)
    .map(sample => {
      const light = new THREE.DirectionalLight(source.color, sample.intensity);
      light.position.set(...sample.position);
      light.castShadow = true;
      Object.assign(light.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, far: 16 });
      light.shadow.normalBias = 0.018;
      return light;
    });
  const shadowGrid = Math.sqrt(keys.length);
  let calibration;
  function sizeShadows(tier) {
    const mapSize = tier.shadowMapSize / shadowGrid;
    for (const light of keys) {
      light.shadow.map?.dispose();
      light.shadow.map = null;
      light.shadow.mapSize.set(mapSize, mapSize);
    }
    const next = shadowCalibration({ extent: 6, depthRange: 15.5, mapSize,
      angular: 0.19 / shadowGrid, maxGapWorld: ir.subject.shape.size[1] });
    if (!calibration) calibration = next;
    else for (const [k, u] of Object.entries(next.uniforms)) calibration.uniforms[k].value = u.value;
    lighting.shadow = { lights: keys.length, mapSize, pcss: enabled('shadow') };
  }
  sizeShadows(qualityTier);
  if (enabled('shadow')) {
    enablePCSSShadows(THREE, renderer);
    applyPCSS(THREE, ground.material, calibration, {blockerTaps: 8, filterTaps: 12});
  }
  const backdrop = new THREE.PointLight(ir.lights.backdrop.color, ir.lights.backdrop.intensity);
  backdrop.position.set(...ir.lights.backdrop.position);
  if (phase) {
    backdrop.position.set(-2.6,1.75,-3.2);
    backdrop.intensity=190;
  }
  const fill = new THREE.HemisphereLight(ir.lights.sky, ir.lights.bounce, ir.lights.fill);
  if (enabled('bounce')) {
    const irradiance = keys[0].color.toArray().map(x => x * source.intensity *
      Math.max(0, source.position[1] / Math.hypot(...source.position)));
    lighting.bounce = bounceFill([{area: 1, normal: [0,1,0],
      albedo: ground.material.color.toArray(), irradiance}], {strength: 0.65}).rgb;
    fill.groundColor.add(new THREE.Color().fromArray(lighting.bounce));
  }
  scene.add(ground, subject, ...keys, backdrop, fill);
  // Homogeneous single scattering. Integrate extinction to the visible
  // surface in linear space, before exposure and tone mapping.
  if (enabled('fog')) {
    camera.updateMatrixWorld();
    const towardLight = keys[0].position.clone().transformDirection(camera.matrixWorldInverse);
    for (const mat of [ground.material, stoneMaterial, neutral]) {
      const previous = mat.onBeforeCompile, key = mat.customProgramCacheKey();
      mat.customProgramCacheKey = () => key + ':studio-air';
      mat.onBeforeCompile = function(shader, renderer) {
        previous.call(this, shader, renderer);
        shader.uniforms.wfSource = {value: towardLight};
        shader.uniforms.wfRadiance = {value: keys[0].color.clone().multiplyScalar(source.intensity)};
        shader.uniforms.wfSky = {value: scene.background};
        shader.fragmentShader = 'uniform vec3 wfSource, wfRadiance, wfSky;\n' +
          shader.fragmentShader.replace('#include <opaque_fragment>', `
            float trans = exp(-0.009 * length(vViewPosition));
            float mu = dot(-normalize(vViewPosition),wfSource);
            float g = 0.45;
            float phase = (1.-g*g)/(12.56637*pow(1.+g*g-2.*g*mu,1.5));
            outgoingLight = mix(wfSky + wfRadiance * phase, outgoingLight, trans);
            #include <opaque_fragment>`);
      };
    }
  }
  const hdr = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  let environment;
  if (enabled('reflection') && hdr) {
    // Pre-filter an analytic studio sky and one bright panel for rough surfaces.
    const studio = new THREE.Scene();
    studio.background = fill.color.clone().multiplyScalar(0.12);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(6, 4),
      new THREE.MeshBasicMaterial({ color: keys[0].color.clone().multiplyScalar(4) }));
    panel.position.set(...source.position);
    panel.lookAt(0, 0, 0);
    const floor = new THREE.Mesh(ground.geometry,
      new THREE.MeshBasicMaterial({color: ground.material.color.clone().multiplyScalar(0.45)}));
    floor.rotation.copy(ground.rotation);
    floor.position.y = ground.position.y - subject.position.y;
    studio.add(panel, floor);
    const pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromScene(studio, 0.02, 0.1, 30);
    scene.environment = environment.texture;
    floor.material.dispose();
    panel.geometry.dispose();
    panel.material.dispose();
    pmrem.dispose();
  }
  lighting.reflection = !!environment;
  const yaw = {value: subject.rotation.y};
  if (enabled('occlusion')) {
    const previous = ground.material.onBeforeCompile;
    const [sx,,sz] = ir.subject.shape.size;
    ground.material.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      shader.uniforms.wfYaw = yaw;
      shader.uniforms.wfScale = {value: new THREE.Vector2(sx * 0.5, sz * 0.5)};
      shader.uniforms.wfCenter = {value: new THREE.Vector2(subject.position.x, subject.position.z)};
      shader.vertexShader = 'varying vec2 wfXZ;\n' + shader.vertexShader.replace(
        '#include <worldpos_vertex>', '#include <worldpos_vertex>\nwfXZ=(modelMatrix*vec4(transformed,1.)).xz;');
      shader.fragmentShader = 'varying vec2 wfXZ; uniform float wfYaw; uniform vec2 wfScale, wfCenter;\n'
        + shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
          float c=cos(wfYaw), s=sin(wfYaw);
          vec2 p=mat2(c,s,-s,c)*(wfXZ-wfCenter)/wfScale;
          float d2=dot(p,p);
          reflectedLight.indirectDiffuse *= 1.-0.56*exp(-2.7*d2)-0.24*exp(-0.65*d2);`);
    };
  }
  // 分阶段诊断: renderSubmitMs 是 CPU 提交侧耗时 (不是 GPU
  // 帧时), 只作瓶颈定位; 整帧 GPU 计时由 gpu-verify 探针量。
  const submitMs = [];
  function render() {
    yaw.value = subject.rotation.y;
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
  lighting.meter = null;
  lighting.hdrSupported = hdr;
  if (phase==='gray') subject.material=neutral;
  if (hdr && (enabled('exposure') || enabled('calibration'))) {
    // Meter linear radiance at low resolution once, outside measured frames.
    const w = 64, h = 48;
    const target = new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType});
    const pixels = new Uint16Array(w*h*4);
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    } finally {
      renderer.setRenderTarget(null);
      target.dispose();
    }
    const center = [], sides = [];
    for (let y=16; y<32; y++) for (let x=0; x<w; x++) {
      const i = 4*(y*w+x);
      const samples = Math.abs(x-31.5) < 8 ? center : Math.abs(x-31.5) >= 24 ? sides : null;
      if (samples) samples.push(0.2126*THREE.DataUtils.fromHalfFloat(pixels[i])
        + 0.7152*THREE.DataUtils.fromHalfFloat(pixels[i+1])
        + 0.0722*THREE.DataUtils.fromHalfFloat(pixels[i+2]));
    }
    if (pixels[3] && center.some(x => x > 0)) {
      const meter = meterLight({subject: center, surround: sides});
      lighting.meter = meter;
      if (enabled('exposure')) renderer.toneMappingExposure = meter.exposure;
      if (enabled('calibration')) {
        fill.intensity *= 1 + meter.fillGain;
        backdrop.intensity *= 1 - meter.backgroundDimFraction;
      }
    }
  }
  lighting.applied = {exposure: renderer.toneMappingExposure, fill: fill.intensity,
    backdrop: backdrop.intensity};

  let baseline = null, disposedCount = 0, probeFrames = 0;
  const windowSamples = [];
  let disposed = false;
  function disposeScene() {
    if (disposed) return disposedCount;
    disposed = true;
    grain?.dispose();
    const resources = new Set([neutral, stoneMaterial, ...keys.map(k => k.shadow), subject.customDepthMaterial]);
    if (environment) resources.add(environment);
    scene.traverse(o => {
      if (o.isMesh) { resources.add(o.material); resources.add(o.geometry); }
    });
    if (phase) for(const mat of [stoneMaterial,ground.material]) {
      for(const texture of Object.values(mat)) if(texture?.isTexture)resources.add(texture);
    }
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
      if (ir.diagnostics.targets.includes(subject.name))
        subject.rotation.y = ir.subject.yaw + (tMs / 1000) * ir.diagnostics.probeYawRate;
      render();
      if (++probeFrames % 30 === 0) {
        windowSamples.push(resourceCounts());
        if (windowSamples.length > 64) windowSamples.shift();
      }
    },
    stageTimings: () => ({ renderSubmitMs: [...submitMs] }),
    sceneIR: ir,
    runtime: {...ir.runtime, lighting},
    resources: () => ({ coldBaseline, baseline, current: resourceCounts(),
      disposed: disposedCount, created: null, windowSamples }),
    applyQuality(tierName) {
      const tier = QUALITY_LADDER.find(t => t.tier === tierName);
      if (!tier) return null;
      renderer.setPixelRatio(Math.min(
        probeParams.pixelRatio ?? devicePixelRatio,
        tier.pixelRatioCap));
      renderer.setSize(width, height, false);
      sizeShadows(tier);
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
  if (phase) {
    // Production pages never render a candidate on gray requests.
    window.captureStudy = async () => {
      const {collectDensity}=await import('../../adapters/threejs/detail/density-budget.js');
      let material;
      if (phase==='candidate') {
        const {bindSurface,surfaceEvidence}=await import('../../adapters/threejs/materials/material-router.js');
        const p=subject.geometry.attributes.position;
        const uv=new THREE.BufferAttribute(new Float32Array(p.count*2),2);
        const [w,h,d]=ir.subject.shape.size;
        for(let j=0;j<p.count;j++)uv.setXY(j,.5+p.getX(j)/w,.5+(p.getZ(j)-p.getY(j))/(h+d));
        subject.geometry.setAttribute('uv',uv);
        function bind(mesh,kind,span,seed) {
          const result=bindSurface(THREE,mesh,kind,span,{seed});
          const key='materials/material-router#bindSurface';
          calls[key]=(calls[key]??0)+1;
          return result;
        }
        const bound=bind(subject,'stone',[w,h+d],ir.subject.shape.seed);
        const slate=ground.material;
        const base=bind(ground,'asphalt',[100,100],77);
        base.color.setHex(0x7699b0);
        base.onBeforeCompile=slate.onBeforeCompile;
        slate.dispose();
        stoneMaterial.dispose();
        stoneMaterial=bound;
        // Use a stronger studio key for the darker calibrated stone instead of the neutral clay.
        for(const light of keys)light.intensity*=5;
        fill.intensity*=1.6;
        for (const chip of chips.children) {
          const v=chip.geometry.attributes.position;
          const tex=new THREE.BufferAttribute(new Float32Array(v.count*2),2);
          for(let k=0;k<v.count;k++)tex.setXY(k,.5+(v.getX(k)+chip.position.x)/w,.5+(v.getZ(k)+chip.position.z-v.getY(k))/(h+d));
          chip.geometry.setAttribute('uv',tex);
          chip.material.dispose();
          chip.material=bound;
        }
        material={pieces:[surfaceEvidence(subject),surfaceEvidence(ground,{role:'support'})]};
      }
      const {seamTriangles}=await import('../../adapters/threejs/detail/uv-pole.js');
      render();
      const stats={tier:'desktop',tris:renderer.info.render.triangles,
        drawCalls:renderer.info.render.calls,provenance:'renderer.info'};
      const density=collectDensity({renderer,trisCap:150000,
        groups:[{root:chips,name:'chips',tier:'mid',budgetParts:count,budgetSmall:count,isSmall:o=>o.parent===chips}],
        scatter:{points:chips.children.map(o=>o.position),rect:[4,4],focus:[0,0]}});
      if(phase==='candidate'){
        density.seamRatio=seamTriangles(subject.geometry).ratio;
      }
      return {png:renderer.domElement.toDataURL('image/png').split(',')[1],
        rendererInfo:{...renderer.info.render},calls,stats,density,material};
    };
    return;
  }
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
