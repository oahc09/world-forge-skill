// skybox.js @bound — 程序化天空盒: 四段渐变 + 太阳/月亮盘 + fbm 云层(双层,受光)
 // + 星空(三层 hash 星 + 银河带/暗尘埃带)。治"背景单调": 渐变壳只有色带,
 // 无云无层次, 地平线与主体之间没有中间调。
 // 约定: 颜色按 display 空间著色, 输出 pow(c,2.2) 转线性喂 post 链 ACES
 // (与 gradient-sky / post-system 一致); 盘面值 >1 进 bloom。
 // 云在星空之上合成(遮星), 地平线处淡出防硬边; 云面投影 d.xz/(d.y+k)。
 // 诚实边界: 云是 2D fbm 平面投影非体积云, 无自阴影/光线步进;
 // 星是方向 hash 非真实星表; 单壳无视差。THREE 由调用方注入。
export const SKY_PRESETS = {
  night: { top:[.012,.025,.085], mid:[.045,.085,.24], hor:[.13,.16,.34], low:[.05,.05,.11],
           disc:[1.05,.98,.86], discPow:6500, discGain:1.5, halo:[.45,.55,.9], haloGain:.30,
           cloudLit:[.30,.36,.55], cloudShadow:[.035,.05,.11], coverage:.52, cloudAlpha:.85,
           stars:1, milkyWay:.5, afterglow:[.5,.22,.08], afterglowGain:.5 },
  dawn:  { top:[.10,.22,.48], mid:[.36,.52,.78], hor:[.99,.68,.46], low:[.72,.76,.86],
           disc:[1.0,.62,.32], discPow:1600, discGain:1.35, halo:[1.0,.66,.38], haloGain:.16,
           cloudLit:[1.02,.78,.62], cloudShadow:[.42,.50,.68], coverage:.46, cloudAlpha:.9,
           stars:.12, milkyWay:0, afterglow:[.95,.5,.3], afterglowGain:.35 },
  day:   { top:[.08,.30,.72], mid:[.30,.55,.92], hor:[.78,.86,.96], low:[.62,.68,.76],
           disc:[1.0,.95,.86], discPow:2400, discGain:1.6, halo:[.9,.94,1.0], haloGain:.14,
           cloudLit:[1.05,1.03,1.0], cloudShadow:[.55,.62,.74], coverage:.5, cloudAlpha:.95,
           stars:0, milkyWay:0, afterglow:[1,.9,.8], afterglowGain:.12 },
  dusk:  { top:[.06,.10,.30], mid:[.30,.28,.52], hor:[.98,.52,.30], low:[.24,.18,.26],
           disc:[1.0,.5,.24], discPow:1800, discGain:1.4, halo:[1.0,.55,.3], haloGain:.2,
           cloudLit:[.98,.62,.48], cloudShadow:[.26,.24,.42], coverage:.48, cloudAlpha:.9,
           stars:.35, milkyWay:.15, afterglow:[.9,.4,.2], afterglowGain:.4 },
};
export const skyPreset = name => {
  const p = SKY_PRESETS[name];
  if (!p) throw new Error('unknown sky preset: ' + name);
  return p;
};
// 方位/高度角(度) -> 单位方向; 方位 0 = -Z(画面深处), 向右为正。
export function sunDirection(azimuthDeg, elevationDeg) {
  const az = azimuthDeg * Math.PI / 180, el = elevationDeg * Math.PI / 180;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

const FRAG = `
varying vec3 vP;
uniform vec3 uSun, uTop, uMid, uHor, uLow, uDisc, uHalo, uCloudLit, uCloudShadow, uAfter;
uniform float uTime, uDiscPow, uDiscGain, uHaloGain, uCoverage, uCloudAlpha, uStars, uMilky, uAfterGain;
float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float noise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x), f.y), f.z); }
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec3(11.3); a*=.5; } return s; }
float starLayer(vec3 d, float scale, float thresh){
  vec3 cell = floor(d*scale); float h = hash(cell);
  float star = step(thresh, h);
  float tw = .75 + .25*sin(uTime*(1.5+h*3.) + h*80.);
  return star * tw * (.35 + .65*fract(h*91.7));
}
void main(){
  vec3 d = normalize(vP); float h = d.y;
  vec3 c = h > .22 ? mix(uMid, uTop, smoothstep(.22,.72,h))
                   : mix(uHor, uMid, smoothstep(-.02,.22,h));
  c = mix(uLow, c, smoothstep(-.30,-.02,h));
  float s = max(dot(d, uSun), 0.);
  /* 地平余晖: 朝太阳方位的低空暖晕 */
  vec2 dxz = normalize(d.xz + vec2(1e-5)); vec2 sxz = normalize(uSun.xz + vec2(1e-5));
  float ag = pow(max(dot(dxz, sxz), 0.), 3.) * exp(-max(h,0.)*6.5);
  c += uAfter * ag * uAfterGain;
  /* 星空 + 银河(云合成前, 云遮星) */
  float skyVis = smoothstep(-.01,.16,h);
  if (uStars > .001) {
    float st = starLayer(d,150.,.9972)*.8 + starLayer(d,260.,.9982) + starLayer(d,420.,.9988)*.7;
    c += vec3(.82,.88,1.) * st * uStars * skyVis * (1. - ag*.7);
  }
  if (uMilky > .001) {
    vec3 bn = normalize(vec3(.45,.88,.25));
    float band = exp(-pow(abs(dot(d,bn))*3.4, 2.));
    float mw = fbm(d*7. + 3.1);
    float dust = smoothstep(.42,.75, fbm(d*5. + 9.7));   /* 暗尘埃带挖空 */
    c += vec3(.42,.48,.70) * band * smoothstep(.30,.85,mw) * (.25+.75*dust) * uMilky * skyVis;
    c += vec3(.9,.92,1.) * starLayer(d,520.,.9965) * band * uMilky * skyVis; /* 带内密星 */
  }
  /* fbm 云层: 平面投影双层漂移, 太阳侧亮边(silver lining) */
  float cloudFade = smoothstep(.005,.10,h);
  if (cloudFade > .001 && uCloudAlpha > .001) {
    vec2 cuv = d.xz / (abs(h) + .18);
    float n1 = fbm(vec3(cuv*1.35 + vec2(uTime*.006, uTime*.002), 4.2));
    float n2 = fbm(vec3(cuv*3.4 - vec2(uTime*.011, 0.), 8.7));
    float dens = n1*.72 + n2*.38;
    float cov = smoothstep(uCoverage, uCoverage+.34, dens);
    float edge = smoothstep(uCoverage-.06, uCoverage+.10, dens) - cov; /* 云缘带 */
    vec3 cloudCol = mix(uCloudShadow, uCloudLit, clamp(pow(s,1.35)*1.05 + edge*.55, 0., 1.));
    cloudCol += uHalo * pow(s, 5.) * .22;                  /* 朝日侧透光 */
    float a = cov * uCloudAlpha * cloudFade;
    c = mix(c, cloudCol, a);
    c += uCloudLit * edge * pow(s,3.) * .18 * cloudFade;  /* 镶边 */
  }
  /* 日/月盘 + 光晕(云后画盘, 薄云透光感靠 halo 叠加)。
     2026-12-18 沙丘天空竖直硬缝回修:宽辉光/云透光/镶边原指数
     9/18/6 在 s≈0.75-0.9 段叠加陡降+左侧 ACES 饱和平台,投影成
     竖直硬缝(隔离渲染证无尘墙仍在,非 slab 缺陷);宽项指数降至
     3/5/3 并压增益(去饱和平台崖口)把过渡摊宽,日盘/紧辉光保锐利,远日侧仍暗。 */
  c += uDisc * pow(s, uDiscPow) * uDiscGain;
  c += uHalo * pow(s, 260.) * uHaloGain;
  c += uHalo * pow(s, 3.) * uHaloGain * .28;
  gl_FragColor = vec4(pow(max(c, vec3(0.)), vec3(2.2)), 1.); /* 转线性喂 ACES post 链 */
}`;

export function makeSkybox(THREE, presetName = 'night', {
  sunDir = [0.3, 0.35, -0.85], radius = 400, time = 0, overrides = {},
} = {}) {
  const p = { ...skyPreset(presetName), ...overrides };
  const v3 = a => ({ value: new THREE.Vector3(...a) });
  const f = x => ({ value: x });
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSun: { value: new THREE.Vector3(...sunDir).normalize() }, uTime: f(time),
      uTop: v3(p.top), uMid: v3(p.mid), uHor: v3(p.hor), uLow: v3(p.low),
      uDisc: v3(p.disc), uHalo: v3(p.halo), uCloudLit: v3(p.cloudLit),
      uCloudShadow: v3(p.cloudShadow), uAfter: v3(p.afterglow),
      uDiscPow: f(p.discPow), uDiscGain: f(p.discGain), uHaloGain: f(p.haloGain),
      uCoverage: f(p.coverage), uCloudAlpha: f(p.cloudAlpha),
      uStars: f(p.stars), uMilky: f(p.milkyWay), uAfterGain: f(p.afterglowGain),
    },
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: FRAG,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 28), mat);
  sky.renderOrder = -10; sky.frustumCulled = false; sky.name = 'skybox';
  sky.userData.setTime = t => { mat.uniforms.uTime.value = t; };
  sky.userData.uniforms = mat.uniforms;
  return sky;
}
