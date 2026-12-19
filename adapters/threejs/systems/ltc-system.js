// ltc-system.js @approx — LTC 面积光(窗/灯带/柔光箱) + 探针盒投影(box-projected cubemap)
// 来源: GAMES202 讲7-11 原理推导(spec/graphics-foundations.md §6); three RectAreaLight
//   是 LTC 实现(GGX 瓣线性变换查 LUT + 多边形边积分), 本件包装其初始化/预设/分账,
//   并给不依赖 LUT 的 CPU 参考积分作真值地基(漫反射余弦瓣解析边积分)。
// 分账纪律: 面光管高光形态(窗形拉长)与柔衰减; 阴影仍由方向/聚光承担
//   (RectAreaLight 无阴影, 只对 MeshStandard/Physical 生效, 这是语义不是 bug)。
//   同一窗光不许面光+点光双份: 换算见 rectToPointIntensity, 二选一或按比例拆分声明。
// 诚实边界: LUT 只拟合 GGX 类瓣, 掠射/极低粗糙残差可见; 盒投影只校正镜面 env
//   采样方向(漫反射辐照度仍单点), 房间非 AABB/捕获点不在盒内时校正失真须关。
// 纯函数核可 node 单测, THREE 与 RectAreaLightUniformsLib 由调用方注入。

// ---- 纯函数核: 余弦瓣多边形边积分(投影立体角) ----
// E = L * Ωp, Ωp = ∫_polygon cosθ dω。边积分式(Heitz LTC 漫反射项):
//   Ωp = 0.5 * Σ_edges β_i * (n · γ_i), β=两端方向夹角, γ=normalize(cross(v_i,v_{i+1}))
// 前提: 多边形已裁剪到法线半球(n·v>0)且顶点绕序法线=cross(e1,e2)=发光方向(从发光侧看逆时针)。
// 不变量: 无光源/背向 => 0; 大面贴近 => 趋 π(半球余弦积分上限)。
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// 把多边形(相对着色点的顶点)裁剪到半球 n·v>0(Sutherland–Hodgman, 平面过原点)。
export function clipPolygonToHemisphere(verts, n) {
  const out = [];
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i], b = verts[(i + 1) % verts.length];
    const da = dot(a, n), db = dot(b, n);
    if (da > 0) out.push(a);
    if ((da > 0) !== (db > 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

// 投影立体角 Ωp ∈ [0, π]。verts: 世界坐标多边形顶点; p: 着色点; n: 着色法线。
export function projectedSolidAngle(verts, p, n) {
  const rel = clipPolygonToHemisphere(verts.map(v => sub(v, p)), n);
  if (rel.length < 3) return 0;
  const dirs = rel.map(norm);
  let sum = 0;
  for (let i = 0; i < dirs.length; i++) {
    const a = dirs[i], b = dirs[(i + 1) % dirs.length];
    const c = cross(a, b), cl = len(c);
    if (cl < 1e-12) continue;
    const beta = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
    sum += beta * dot(n, [c[0] / cl, c[1] / cl, c[2] / cl]);
  }
  // 符号: 绕序法线=发光方向时边积分和为负, 取负得正(与 MC 对照定版, 单测锁死)
  return Math.min(Math.PI, Math.max(0, -0.5 * sum));
}

// 矩形面光漫反射辐照度 E = L * Ωp(L: 辐射亮度, 与 RectAreaLight.intensity 同量纲口径)。
// corners: 四角世界坐标(绕序朝发光面外); 返回标量 E(乘 albedo/π 得漫反射出射)。
export function rectIrradiance(corners, p, n, radiance = 1) {
  return radiance * projectedSolidAngle(corners, p, n);
}

// 蒙特卡洛对照(固定种子 LCG): 均匀采样矩形面, E ≈ mean(L·cosθs·cosθl/r²·A)。
// 只作真值对照, 不进渲染路径; 种子固定保证单测可复现。
export function rectIrradianceMC(corners, p, n, radiance = 1, samples = 20000, seed = 12345) {
  let s = seed >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const [c0, c1, , c3] = corners;
  const e1 = sub(c1, c0), e2 = sub(c3, c0);
  const area = len(cross(e1, e2));
  const lightN = norm(cross(e1, e2)); // 与绕序一致的发光面法线
  let acc = 0;
  for (let i = 0; i < samples; i++) {
    const u = rnd(), v = rnd();
    const q = [c0[0] + e1[0] * u + e2[0] * v, c0[1] + e1[1] * u + e2[1] * v, c0[2] + e1[2] * u + e2[2] * v];
    const d = sub(q, p), r2 = dot(d, d), r = Math.sqrt(r2);
    const dir = [d[0] / r, d[1] / r, d[2] / r];
    const cosS = Math.max(0, dot(n, dir));
    const cosL = Math.max(0, -dot(lightN, dir));
    acc += radiance * cosS * cosL / r2 * area;
  }
  return acc / samples;
}

// ---- 强度分账换算 ----
// 面光总通量 Φ = π·L·A(Lambertian 发射体半球积分)。
// 轴上等效点光强度 I_axis = L·A(小面积/远场时 E=I/r² 与面光 E=L·A·cos/r² 对齐);
// 各向同性等效 I_iso = Φ/4π = L·A/4。换点光冒充窗光用 I_axis 保轴上亮度,
// 代价是高光变圆点、光池边缘过锐(bypass 对照即此)。
export const rectFlux = (radiance, area) => Math.PI * radiance * area;
export const rectToPointIntensity = (radiance, area) => radiance * area;
export const rectToIsotropicIntensity = (radiance, area) => radiance * area / 4;

// 色温(K) -> 线性 RGB 近似(Tanner Helland 拟合, 1000–12000K 外钳制声明)。
export function kelvinToRGB(kelvin) {
  const t = Math.min(12000, Math.max(1000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661
    : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : (t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307);
  const srgb = [r, g, b].map(x => Math.min(255, Math.max(0, x)) / 255);
  return srgb.map(x => Math.pow(x, 2.2)); // 近似转线性, 标定以实渲为准
}

// 预设: 尺寸(m)/辐射亮度起始带/色温。强度是起始带(tuned), 须按场景 EV 标定:
// 标定法: 关其他光, 窗面正对墙面中心亮度对 declare 靶调 intensity, 再开方向光补阴影。
export const AREA_LIGHT_PRESETS = {
  window:  { width: 1.6, height: 2.2, intensity: 4.0, kelvin: 6500 }, // 日光窗
  strip:   { width: 3.0, height: 0.25, intensity: 6.0, kelvin: 4000 }, // 灯带/条光
  softbox: { width: 1.2, height: 1.2, intensity: 3.0, kelvin: 5600 }, // 影棚柔光箱
  warmLamp:{ width: 0.6, height: 0.9, intensity: 2.0, kelvin: 2700 }, // 暖色落地灯罩
};

// ---- Three 集成 ----
// 初始化 LTC LUT(幂等): UniformsLib 由调用方从 three/addons 注入
// (examples/jsm/lights/RectAreaLightUniformsLib.js)。未初始化时 RectAreaLight
// 静默不出光——这是最常见坑, 故 makeAreaLight 强制先 init。
let ltcInited = false;
export function initRectAreaLights(UniformsLib) {
  if (!UniformsLib?.init) throw new Error('ltc-system: RectAreaLightUniformsLib 未注入, RectAreaLight 会静默不出光');
  if (!ltcInited) { UniformsLib.init(); ltcInited = true; }
  return true;
}

// 建面光: preset 名或 {width,height,intensity,kelvin|color}。
// 返回 {light, setIntensity, audit}: audit 给分账数(通量/等效点光强度/面积)。
// light.lookAt 决定发光方向(RectAreaLight 沿 -Z? three 约定: 朝 lookAt 方向发光)。
export function makeAreaLight(THREE, UniformsLib, opts = {}) {
  initRectAreaLights(UniformsLib);
  const preset = typeof opts.preset === 'string' ? AREA_LIGHT_PRESETS[opts.preset] : {};
  if (typeof opts.preset === 'string' && !preset) throw new Error('unknown area light preset: ' + opts.preset);
  const o = { ...preset, ...opts };
  const width = o.width ?? 1, height = o.height ?? 1;
  const intensity = o.intensity ?? 3;
  const rgb = o.color ? null : kelvinToRGB(o.kelvin ?? 6500);
  const color = o.color ?? new THREE.Color(rgb[0], rgb[1], rgb[2]);
  const light = new THREE.RectAreaLight(color, intensity, width, height);
  if (o.position) light.position.set(...o.position);
  if (o.lookAt) light.lookAt(...o.lookAt);
  const area = width * height;
  return {
    light,
    setIntensity: v => { light.intensity = v; },
    audit: () => ({
      width, height, area, intensity: light.intensity,
      flux: rectFlux(light.intensity, area),
      pointIntensityAxis: rectToPointIntensity(light.intensity, area),
      note: '无阴影/仅 Standard+Physical; 阴影由方向或聚光承担, 勿与等效点光双份',
    }),
  };
}

// ---- 探针盒投影(box-projected cubemap) ----
// 纯函数: 射线 pos+dir 与 AABB 交点, 返回校正方向 hit-capture(未归一)。
// 不变量: pos=capture 时校正方向与 dir 同向(恒等); dir 指向盒外无交点时返回 dir。
export function boxProjectDirection(pos, dir, capture, boxMin, boxMax) {
  let tMax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-12) continue;
    const t1 = (boxMin[i] - pos[i]) / dir[i];
    const t2 = (boxMax[i] - pos[i]) / dir[i];
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  if (!isFinite(tMax) || tMax <= 0) return [...dir];
  const hit = [pos[0] + dir[0] * tMax, pos[1] + dir[1] * tMax, pos[2] + dir[2] * tMax];
  return sub(hit, capture);
}

const BOX_MARKER = 'wfBoxProject';
const ENVMAP_INCLUDE = '#include <envmap_physical_pars_fragment>';

// 修改版 envmap_physical_pars chunk(基于 three r186): onBeforeCompile 时
// #include 尚未展开, 无法锚定 chunk 内部行, 故整段替换 include 为本实现。
// 版本漂移风险声明: three 升级后须对照新 chunk 的函数签名(irradiance/radiance/
// retro/anisotropy 五函数)复核; 锚点缺失时 injected=false 不假装。
const BOX_ENVMAP_CHUNK = `
#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );
			reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			if ( uWfBoxEnabled > 0.5 ) { // wfBoxProject: 反射射线打房间 AABB, 以捕获点重定向
				vec3 wfDir = normalize( reflectVec );
				vec3 wfT1 = ( uWfBoxMin - vWfWorldPos ) / wfDir;
				vec3 wfT2 = ( uWfBoxMax - vWfWorldPos ) / wfDir;
				vec3 wfTMax = max( wfT1, wfT2 );
				float wfT = min( min( wfTMax.x, wfTMax.y ), wfTMax.z );
				if ( wfT > 0.0 ) reflectVec = ( vWfWorldPos + wfDir * wfT ) - uWfBoxCapture;
			}
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_RETROREFLECTION
		vec3 getIBLRetroRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 retroVec = normalize( mix( viewDir, normal, pow4( roughness ) ) );
				retroVec = transformDirectionByInverseViewMatrix( retroVec, viewMatrix );
				vec4 envMapColor = textureCubeUV( envMap, envMapRotation * retroVec, roughness );
				return envMapColor.rgb * envMapIntensity;
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			vec3 bentNormal = cross( bitangent, viewDir );
			bentNormal = normalize( cross( bentNormal, bitangent ) );
			bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
			return getIBLRadiance( viewDir, bentNormal, roughness );
		}
		#ifdef USE_RETROREFLECTION
			vec3 getIBLAnisotropyRetroRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRetroRadiance( viewDir, bentNormal, roughness );
			}
		#endif
	#endif
#endif
`;

// 纯函数: shader 注入。锚点 #include <envmap_physical_pars_fragment> 整段替换。
// enabled 经 uniform 开关(bypass 不重编译)。
export function injectBoxProjection(shader, { capture = [0, 1.5, 0], boxMin = [-4, 0, -4], boxMax = [4, 3, 4] } = {}) {
  if (!shader.fragmentShader.includes(ENVMAP_INCLUDE)) {
    return { injected: false, reason: 'anchor envmap_physical_pars_fragment include not found' };
  }
  if (shader.fragmentShader.includes(BOX_MARKER)) return { injected: false, reason: 'already injected' };
  shader.uniforms.uWfBoxCapture = { value: capture };
  shader.uniforms.uWfBoxMin = { value: boxMin };
  shader.uniforms.uWfBoxMax = { value: boxMax };
  shader.uniforms.uWfBoxEnabled = { value: 1 };
  // uniform/varying 声明须在 chunk 函数之前: 前置到 fragment 顶部;
  // vWfWorldPos 自带 varying(three 的 vWorldPosition 仅法线/凹凸贴图时声明, 不可依赖)
  shader.fragmentShader =
    `uniform vec3 uWfBoxCapture; uniform vec3 uWfBoxMin; uniform vec3 uWfBoxMax; uniform float uWfBoxEnabled; varying vec3 vWfWorldPos; // ${BOX_MARKER}\n`
    + shader.fragmentShader.replace(ENVMAP_INCLUDE, BOX_ENVMAP_CHUNK);
  if (shader.vertexShader && shader.vertexShader.includes('#include <worldpos_vertex>')) {
    shader.vertexShader = `varying vec3 vWfWorldPos; // ${BOX_MARKER}\n` + shader.vertexShader
      .replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n\tvWfWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
  } else if (shader.vertexShader) {
    return { injected: false, reason: 'anchor worldpos_vertex include not found in vertex shader' };
  }
  return { injected: true };
}

// 给材质启用盒投影(室内题; 室外关)。串联已有 onBeforeCompile。
// handle.setEnabled(false) 走 uniform bypass(同程序对照, 无重编译差异)。
export function applyBoxProjection(material, opts = {}) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  const state = { enabled: opts.enabled !== false, lastInject: null, uniforms: null };
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer);
    state.lastInject = injectBoxProjection(shader, opts);
    if (state.lastInject.injected) {
      state.uniforms = shader.uniforms;
      shader.uniforms.uWfBoxEnabled.value = state.enabled ? 1 : 0;
    }
  };
  material.customProgramCacheKey = function () {
    return (prevKey ? prevKey.call(this) : '') + '|wfBoxProject';
  };
  material.needsUpdate = true;
  return {
    get enabled() { return state.enabled; },
    get lastInject() { return state.lastInject; },
    setEnabled(v) {
      state.enabled = !!v;
      if (state.uniforms?.uWfBoxEnabled) state.uniforms.uWfBoxEnabled.value = v ? 1 : 0;
    },
  };
}
