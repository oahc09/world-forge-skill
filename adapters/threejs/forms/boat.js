// forms/boat @approx 小艇/渔船/救生艇:站位放样船体(非椭球+锥头)。
// 病灶(cape-lighthouse 实证):SphereGeometry 缩放船体+ConeGeometry 船头
// 读潜艇/火箭锥,评审判不像救生艇。船形三件:平面图收分(艏窄艉宽平艉)、
// 舷弧 sheer(艏艉上翘中段低)、横剖面 V 形(舷侧外飘-龙骨收窄)。
// THREE 注入;材质由调用方传 {hull,deck,cabin,dark},缺省 stdMat 色。
// 水线/材质分化(lake-harbor 实证:船搁草岸+平涂塑料):船体顶点色乘子
// 分带——水下防污漆暗藻绿/boot-top 亮带/舷侧板条明暗+锈痕/舷口暗带,
// 乘子与 hue 无关,router targetColor 保 hero 色不被改写;放置纪律:
// 水面 y 必须切在 boot-top 带内(group y=水面 y 即水线 y01=0),
// waterlineContact() 出断续泡沫环+接触影,船不许坐在草/岸平面上。
import { lerp, clamp, stdMat, mesh } from './kit.js';

export function boatPlan(o = {}) {
  const length = clamp(o.length ?? 5.4, 2, 30);
  return {
    length,
    beam: clamp(o.beam ?? length * .36, .6, 12),
    depth: clamp(o.depth ?? length * .20, .3, 6),
    seed: o.seed ?? 1,
    cabin: o.cabin !== false,
    mast: o.mast !== false,
  };
}
// 站位 t:0 艉 -> 1 艏。半宽比:艉 0.82(平艉宽)、中段 1、艏尖 0.04。
export function halfBeamRatio(t) {
  t = clamp(t, 0, 1);
  const bow = Math.pow(1 - Math.pow(Math.max(0, t - .52) / .48, 1.7), .62);
  const stern = .82 + .18 * Math.min(1, t / .22);
  return clamp(Math.min(bow, stern), .03, 1);
}
// 舷弧高(相对 depth):中段低、艏上翘最强、艉微翘。
export function sheerRatio(t) {
  t = clamp(t, 0, 1);
  return .92 + .34 * Math.pow(Math.max(0, t - .55) / .45, 2)
    + .12 * Math.pow(Math.max(0, .18 - t) / .18, 2);
}
// 龙骨线高(相对 depth,0=舷口基准下 depth):艏部上收成艏柱。
export function keelRatio(t) {
  t = clamp(t, 0, 1);
  return -1 + .92 * Math.pow(Math.max(0, t - .68) / .32, 1.6)
    + .18 * Math.pow(Math.max(0, .12 - t) / .12, 2);
}
export function boatAudit(plan) {
  return {
    bowWidthRatio: halfBeamRatio(1),
    sternWidthRatio: halfBeamRatio(0),
    midWidthRatio: halfBeamRatio(.45),
    sheerRise: sheerRatio(1) - sheerRatio(.45),
    keelRise: keelRatio(1) - keelRatio(.45),
    freeboardRatio: sheerRatio(.45),   // 水线(y=0)到舷口 / depth
    draftRatio: -keelRatio(.45),       // 水线到龙骨 / depth
    bootTopBand: [-.16, .20],          // 水面须切在此 y01 带内
  };
}
const hash1 = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v); };
// 船体涂装分带乘子(纯函数):y01=y/depth,水线=0。
// 返回 [r,g,b] 乘子:水下暗藻绿、boot-top 提亮、舷侧板条(strake
// 按 s 分条明暗交替+站位锈痕)、舷口暗带。带界平滑过渡防硬切。
export function hullBandMultiplier(y01, t = .5, s = 1, seed = 1) {
  const sm = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u); };
  const mix3 = (A, B, k) => A.map((v, i) => lerp(v, B[i], k));
  const bottom = [.16, .26, .24];            // 防污漆+藻绿
  const boot = [3.4, 3.2, 2.8];           // boot-top 亮带(读水线)
  const strake = Math.floor(Math.abs(s) * 7); // 纵向板条
  const seam = Math.abs(((y01 * 9) % 1 + 1) % 1 - .5) > .42 ? .52 : 1;
  const strakeShade = (.74 + .34 * (strake % 2)
    + .18 * (hash1(seed * 31 + strake * 7) - .5)) * seam;
  const streak = hash1(seed * 57 + Math.floor(t * 22)) > .78
    ? .72 : 1;                                // 稀疏锈痕站位
  const top = [1, 1, 1].map(v => v * strakeShade * streak);
  const sheer = [.42, .44, .46];             // 舷口暗带
  // 带位按可见舷侧标定:剖面 y01<.2 的面朝下不可见,boot-top 须
  // 抬到 y01 .05-.34 才在舷侧读出(estuary-ferry 裁切实证)
  let c = mix3(bottom, boot, sm(-.10, .04, y01));
  c = mix3(c, top, sm(.26, .40, y01));
  c = mix3(c, sheer, sm(.78, .88, y01));
  return c;
}
// 绝对色分带(estuary-ferry 实证:乘子分带在暗 hull 上只读渐变,
// 白 boot-top/红防污漆必须是绝对色而非乘子):返回线性 RGB 顶点色,
// 材质 color 须为白。带界窄过渡(硬边读涂装分界),舷侧板条/锈痕
// 只调制 topside 明度不改带色身份。palette 为 sRGB hex。
const srgbLin = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
const hexLin = hex => { const n = typeof hex === 'number' ? hex
  : parseInt(String(hex).replace('#',''), 16);
  return [srgbLin(((n>>16)&255)/255), srgbLin(((n>>8)&255)/255),
    srgbLin((n&255)/255)]; };
export function hullBandColor(y01, t = .5, s = 1, seed = 1, palette = {}) {
  const sm = (a,b,v) => { const u = clamp((v-a)/(b-a),0,1);
    return u*u*(3-2*u); };
  const mix3 = (A,B,k) => A.map((v,i)=>lerp(v,B[i],k));
  const antifoul = hexLin(palette.antifoul ?? 0x6e2a20);
  const boot = hexLin(palette.boot ?? 0xf4eedd);
  const top0 = hexLin(palette.topside ?? 0xd84818);
  const sheer = hexLin(palette.sheer ?? 0x2e3438);
  const strake = Math.floor(Math.abs(s) * 7);
  const seam = Math.abs(((y01*9)%1+1)%1-.5) > .42 ? .90 : 1;
  const shade = (.88 + .16*(strake%2)
    + .14*(hash1(seed*31+strake*7)-.5)) * seam;
  const rust = hash1(seed*57+Math.floor(t*22)) > .80;
  let top = top0.map(v=>v*shade);
  if (rust) top = mix3(top, hexLin(0x7a4a30), .45);
  let c = mix3(antifoul, boot, sm(-.02,.03,y01));
  c = mix3(c, top, sm(.30,.35,y01));
  c = mix3(c, sheer, sm(.90,.95,y01));
  return c;
}
export function hullBandAudit(palette = {}) {
  const lum = c => c[0]*.2126+c[1]*.7152+c[2]*.0722;
  const bands = { antifoul: hullBandColor(-.5,.5,1,1,palette),
    boot: hullBandColor(.16,.5,1,1,palette),
    topside: hullBandColor(.55,.5,1,1,palette),
    sheer: hullBandColor(.95,.5,1,1,palette) };
  const dist = (a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  return { bands, bootLum: lum(bands.boot),
    bootTopsideDist: dist(bands.boot,bands.topside),
    antifoulTopsideDist: dist(bands.antifoul,bands.topside),
    // 硬边:带界两侧 .04 y01 内颜色跳变占全带距比例
    edgeSharpness: dist(hullBandColor(.28),hullBandColor(.37))
      / Math.max(dist(bands.boot,bands.topside),1e-9) };
}
// 水线平面轮廓(纯函数):沿站位半宽(水线处剖面收分 .92),闭合环点列
// [x,z][],艏艉收分使泡沫环贴船形而非椭圆贴片。
export function waterlineOutline(plan, n = 28) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([(t - .5) * plan.length,
      plan.beam / 2 * halfBeamRatio(t) * .94]);
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    pts.push([(t - .5) * plan.length,
      -plan.beam / 2 * halfBeamRatio(t) * .94]);
  }
  return pts;
}
// 横剖面点:s -1 左舷口 -> 0 龙骨 -> 1 右舷口。V 形+舷侧外飘。
function sectionPoint(plan, t, s) {
  const x = (t - .5) * plan.length;
  const half = plan.beam / 2 * halfBeamRatio(t);
  const sheerY = plan.depth * sheerRatio(t);
  const keelY = plan.depth * keelRatio(t);
  const a = Math.abs(s);
  const z = Math.sign(s) * half * Math.pow(a, .72);
  const y = lerp(keelY, sheerY, Math.pow(a, 1.55));
  return [x, y, z];
}
export function boat(THREE, o = {}, mats = {}) {
  const plan = boatPlan(o);
  const g = new THREE.Group();
  const absolute = o.paintMode === 'absolute';
  let hullM = absolute ? stdMat(THREE, 0xffffff, .48)
    : (mats.hull ?? stdMat(THREE, o.hullColor ?? 0xe84818, .55));
  if (o.paint !== false && !hullM.vertexColors && hullM.clone) {
    hullM = hullM.clone(); hullM.vertexColors = true;
  }
  const palette = { topside: o.hullColor ?? 0xd84818,
    boot: o.bootColor, antifoul: o.antifoulColor, sheer: o.sheerColor };
  const deckM = mats.deck ?? stdMat(THREE, 0xe8e2d4, .8);
  const cabinM = mats.cabin ?? stdMat(THREE, 0xeee8da, .75);
  const darkM = mats.dark ?? stdMat(THREE, 0x394048, .6);
  const NT = 56, NS = 28, pos = [], uv = [], col = [], idx = [];
  for (let i = 0; i <= NT; i++) {
    const t = i / NT;
    for (let j = 0; j <= NS; j++) {
      const s = j / NS * 2 - 1;
      const pt = sectionPoint(plan, t, s);
      pos.push(...pt);
      uv.push(t * 4, j / NS);
      col.push(...(absolute
        ? hullBandColor(pt[1]/plan.depth, t, s, plan.seed, palette)
        : hullBandMultiplier(pt[1]/plan.depth, t, s, plan.seed)));
    }
  }
  for (let i = 0; i < NT; i++) for (let j = 0; j < NS; j++) {
    const a = i * (NS + 1) + j, b = a + NS + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  hullGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hullGeo.setIndex(idx);
  hullGeo.computeVertexNormals();
  const hull = mesh(THREE, hullGeo, hullM);
  hull.name = 'hull';
  g.add(hull);
  // 平艉封板:艉站位剖面扇形封口
  const sternPts = [];
  for (let j = 0; j <= NS; j++) sternPts.push(sectionPoint(plan, 0, j / NS * 2 - 1));
  const sp = [], si = [], sc = [];
  sp.push(-plan.length / 2, plan.depth * .1, 0);
  sc.push(...(absolute ? hullBandColor(.1,0,0,plan.seed,palette)
    : hullBandMultiplier(.1,0,0,plan.seed)));
  for (const p of sternPts) { sp.push(...p);
    sc.push(...(absolute
      ? hullBandColor(p[1]/plan.depth,0,Math.sign(p[2])||1,plan.seed,palette)
      : hullBandMultiplier(p[1]/plan.depth,0,Math.sign(p[2])||1,plan.seed))); }
  for (let j = 0; j < NS; j++) si.push(0, j + 2, j + 1);
  const sternGeo = new THREE.BufferGeometry();
  sternGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sternGeo.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  sternGeo.setIndex(si);
  sternGeo.computeVertexNormals();
  g.add(mesh(THREE, sternGeo, hullM));
  // 甲板:沿站位半宽的条带,略低于舷口
  const dp = [], di = [];
  for (let i = 0; i <= NT; i++) {
    const t = i / NT;
    const x = (t - .5) * plan.length;
    const half = plan.beam / 2 * halfBeamRatio(t) * .94;
    const y = plan.depth * (sheerRatio(t) - .10);
    dp.push(x, y, -half, x, y, half);
  }
  for (let i = 0; i < NT; i++) {
    const a = i * 2;
    di.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
  deckGeo.setIndex(di);
  deckGeo.computeVertexNormals();
  const deck = mesh(THREE, deckGeo, deckM);
  deck.name = 'deck';
  g.add(deck);
  // 舷缘压条:沿两侧舷弧的管,读船口轮廓
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const p = sectionPoint(plan, t, side);
      pts.push(new THREE.Vector3(p[0], p[1] + .02, p[2]));
    }
    const tube = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts), 32, plan.beam * .022, 6, false);
    g.add(mesh(THREE, tube, darkM));
  }
  if (plan.cabin) {
    const cw = plan.length * .30, ch = plan.depth * .95, cd = plan.beam * .58;
    const cabin = mesh(THREE, new THREE.BoxGeometry(cw, ch, cd), cabinM);
    cabin.position.set(-plan.length * .08, plan.depth * .92 + ch / 2, 0);
    cabin.name = 'cabin';
    g.add(cabin);
    const roof = mesh(THREE,
      new THREE.BoxGeometry(cw * 1.08, plan.depth * .10, cd * 1.12), darkM);
    roof.position.set(-plan.length * .08, plan.depth * .92 + ch + plan.depth * .05, 0);
    g.add(roof);
    const win = mesh(THREE,
      new THREE.BoxGeometry(cw * .55, ch * .42, .04), darkM);
    win.position.set(-plan.length * .08, plan.depth * .92 + ch * .62, cd / 2 + .02);
    g.add(win);
  }
  if (plan.mast) {
    const mast = mesh(THREE,
      new THREE.CylinderGeometry(.035, .05, plan.length * .52, 8), darkM);
    mast.position.set(plan.length * .24, plan.depth + plan.length * .24, 0);
    g.add(mast);
  }
  g.userData.plan = plan;
  g.userData.audit = boatAudit(plan);
  return g;
}

// 水线接触层:断续泡沫环(贴船形轮廓,段哈希留缺口,外缘衰减)
// + 接触影带(同轮廓外扩暗带)。放在船 group 内、y=水面相对船原点
// 的高度(默认 0=水线),随船旋转平移;不投影不受影,深度写关防排序闪。
export function waterlineContact(THREE, o = {}) {
  const plan = boatPlan(o);
  const y = o.waterY ?? 0;
  const outline = waterlineOutline(plan, 36);
  const g = new THREE.Group();
  g.name = 'waterline-contact';
  const ribbon = (inner, outer, color, alpha, broken) => {
    const pos = [], alp = [], idx = [];
    const n = outline.length;
    for (let i = 0; i < n; i++) {
      const [x, z] = outline[i];
      const seg = hash1(plan.seed * 91 + Math.floor(i / 3));
      const gap = broken && seg < .34 ? 0 : 1;
      const wob = .92 + .16 * hash1(plan.seed * 37 + i);
      pos.push(x * inner, y, z * inner, x * outer * wob, y, z * outer * wob);
      alp.push(alpha * gap, 0);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = ((i + 1) % n) * 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alp, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      vertexShader: 'attribute float aAlpha; varying float vA;'
        + 'void main(){vA=aAlpha;gl_Position=projectionMatrix'
        + '*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main(){ gl_FragColor = vec4(uColor, vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 3; m.castShadow = false; m.receiveShadow = false;
    return m;
  };
  g.add(ribbon(1.02, 1.85, 0x0c1e26, .52, false));   // 接触影
  g.add(ribbon(.99, 1.20, 0xdfe9e2, .62, true));     // 断续泡沫
  g.add(ribbon(1.10, 1.38, 0xd8e4dc, .30, true));    // 外圈碎沫
  return g;
}

// 倒影+尾迹(estuary-ferry 实证:泡沫环无陪衬读描边)。三件同开:
// ①倒影团:船形条带向观者侧偏移的暗色+boot-top 亮闪条,横纹破碎
// 断续(整块镜像=贴片);②Kelvin 尾迹 V 臂:半角 19.47° 两臂泡沫
// 带宽渐张 alpha 渐衰+段哈希断口;③艉后湍流 churn 中带。
// 局部坐标 +x 艏向,尾迹向 -x;放船 group 内 y=水面。静泊船禁用
// 尾迹(wake:false 只留倒影),航行船三件全开。
export function wakePlan(o = {}) {
  const plan = boatPlan(o);
  return { ...plan, wakeLength: plan.length * (o.wakeRatio ?? 2.1),
    halfAngleDeg: 19.47, reflectionAlpha: o.reflectionAlpha ?? .34 };
}
export function wakeAudit(o = {}) {
  const p = wakePlan(o);
  return { halfAngleDeg: p.halfAngleDeg,
    wakeLengthRatio: p.wakeLength / p.length,
    reflectionAlpha: p.reflectionAlpha,
    armSpreadAtEnd: Math.tan(p.halfAngleDeg * Math.PI / 180)
      * p.wakeLength / p.beam };
}
export function boatReflectionWake(THREE, o = {}) {
  const p = wakePlan(o), y = (o.waterY ?? 0) + .015;
  const dir = o.reflectionDir ?? [0, 1];
  const g = new THREE.Group(); g.name = 'reflection-wake';
  const strip = (centers, widths, alphas, color, broken = .3) => {
    const pos = [], alp = [], idx = [];
    centers.forEach((c, i) => {
      const n = centers[Math.min(i + 1, centers.length - 1)];
      const pv = centers[Math.max(i - 1, 0)];
      let dx = n[0] - pv[0], dz = n[1] - pv[1];
      const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const px = -dz, pz = dx, w = widths[i] / 2;
      const seg = hash1(p.seed * 131 + i * 7);
      const gap = seg < broken ? .25 : 1;
      pos.push(c[0] - px * w, y, c[1] - pz * w,
        c[0], y, c[1], c[0] + px * w, y, c[1] + pz * w);
      alp.push(0, alphas[i] * gap, 0);
    });
    for (let i = 0; i + 1 < centers.length; i++) {
      const a = i * 3, b = a + 3;
      idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2,
        a + 2, b + 1, b + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alp, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      vertexShader: 'attribute float aAlpha; varying float vA;'
        + 'void main(){vA=aAlpha;gl_Position=projectionMatrix'
        + '*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main(){ gl_FragColor = vec4(uColor, vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2; m.castShadow = false; m.receiveShadow = false;
    return m;
  };
  // ①倒影团(暗 topside 影 + boot-top 亮闪,横纹断续)
  const rc = [], rw = [], ra = [], bc = [], bw = [], ba = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, x = (t - .5) * p.length;
    const half = p.beam / 2 * halfBeamRatio(t);
    const off = p.beam * (.42 + .30 * Math.sin(t * Math.PI));
    rc.push([x + dir[0] * off, dir[1] * off]);
    rw.push(Math.max(half * 2.5, .18));
    ra.push(p.reflectionAlpha * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** .7);
    bc.push([x + dir[0] * off * .62, dir[1] * off * .62]);
    bw.push(Math.max(half * 1.15, .1));
    ba.push(.30 * Math.sin(t * Math.PI));
  }
  g.add(strip(rc, rw, ra, o.hullColor ?? 0xd84818, .38));
  g.add(strip(bc, bw, ba, o.bootColor ?? 0xf4eedd, .45));
  if (o.wake !== false) {
    const tan = Math.tan(19.47 * Math.PI / 180);
    for (const side of [-1, 1]) {           // ②Kelvin V 臂
      const c = [], w = [], a = [];
      for (let i = 0; i <= 20; i++) {
        const d = i / 20 * p.wakeLength;
        c.push([-p.length / 2 - d, side * (p.beam * .30 + tan * d)]);
        w.push(.24 + d * .16);
        a.push(.78 * Math.pow(1 - i / 20, 1.15));
      }
      g.add(strip(c, w, a, 0xe6efe8, .34));
    }
    const c = [], w = [], a = [];           // ③艉后湍流
    for (let i = 0; i <= 16; i++) {
      const d = i / 16 * p.wakeLength * .72;
      c.push([-p.length / 2 - d, (hash1(p.seed * 17 + i) - .5) * p.beam * .3]);
      w.push(p.beam * (.72 - .38 * i / 16));
      a.push(.58 * Math.pow(1 - i / 16, 1.1));
    }
    g.add(strip(c, w, a, 0xdfe9e0, .30));
    for (const side of [-1, 1]) {           // 艏波小 V
      const c2 = [], w2 = [], a2 = [];
      for (let i = 0; i <= 8; i++) {
        const d = i / 8 * p.length * .55;
        c2.push([p.length / 2 - d * .35, side * (p.beam * .12 + tan * d)]);
        w2.push(.10 + d * .07); a2.push(.42 * (1 - i / 8));
      }
      g.add(strip(c2, w2, a2, 0xe6efe8, .3));
    }
  }
  return g;
}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 boat 保留兼容。
export { boat as makeBoat };
