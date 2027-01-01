#!/usr/bin/env node
/**
 * first-draft-gate.mjs — 一稿协议门禁 (spec/first-draft-protocol.md).
 * Subcommands:
 *  target <png> [--advisory]  reference numeric targets; MISS exit 1,
 *    --advisory downgrades to exit 0.
 *  form <png> --hero-color rrggbb (--hero-width a-b | --hero-share a-b)
 *    | --no-hero <reason> [--ambient n --strength n --bounce-fill]
 *    [--foreground-ok <reason>] [--hero-box x0,y0,x1,y1]
 *    --hero-box (form only): declared-box mode for warm-dye same-hue
 *    scenes where the color proxy swallows the whole frame (2026-12-20
 *    c2 lesson). Box = declare subjectBox, normalized 0-1. Geometry is
 *    reconciled against the declared bands: box width vs --hero-width,
 *    box area vs --hero-share lower bound (upper bound is delegated,
 *    real pixels are never larger than the box), margin >=0.02 unless
 *    --bleed. Color-proxy checks are skipped (delegated line), and the
 *    real separation quality stays with tools/subject-separation-gate
 *    (declared 框真判); this gate never certifies quality from a box.
 *    silhouette/hero proxy + shadowWall ambient-band judgement +
 *    foreground low-detail plane gate (bottom contiguous low-edge
 *    bands >=0.35 of frame = FAIL, Autonomous8 T7/T4);
 *    no hero declaration or no occupancy band = PARTIAL/MISS exit 1.
 *  lint <files|--self-test>   comment-swallowed code, GLSL preprocessor
 *    / reserved-word, material allowlist, unclamped .count, double
 *    output transform (FAIL); bare repeat.set, sRGB-canvas linear
 *    write, roughness-map, canvas-base (WARN). Negative controls in
 *    --self-test and tests/gates.test.mjs: bad must FAIL, good clean.
 *  diff <a.png> <b.png> [--expect-change [minChangedFrac]]
 *    MAD / changedFrac / mean difference; expect-change with
 *    changedFrac near zero = fake mechanism, FAIL exit 1.
 *  perf <stats.json>          budget tiers (mobile-low|mobile-mid|
 *    mobile=alias of mid|desktop|hero; spec/perf-tiers.md) +
 *    probeCapture capture-cost check (ms>30000 OVER;
 *    simplify/hideSmall off WARN). Optional pixels/shadowMapSize/
 *    postPasses/transparentOverdraw judged only when declared.
 *    Hard gates when declared (Autonomous8 T3/T4/T5): declaredBudget
 *    exceeded = OVER (no delivery), assets[] bbox scale vs
 *    calibratedSize outside 0.4-2.5x = OVER unless scaleJustified,
 *    camera.clearanceM<=0 (buried) or camera.subjectVisibleFrac
 *    below min (default 0.55) = OVER.
 *  candidates <scores.json>   floor-dim gate + weighted ranking + gain;
 *    candidates[].reviews[{id,role,blind,scores}] requires two independent
 *    blind reviews per candidate. Incomplete evidence = PARTIAL; winner <3.5 = not
 *    established, candidate count != 3 warns.
 * Zero dependencies; PNG decoder shared with pixel-assert.mjs.
 * Exit: 0 pass, 1 FAIL/OVER/PARTIAL/MISS, 2 usage/IO.
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
function decodePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error('not a PNG file');
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (interlace !== 0) throw new Error('interlaced PNG not supported; re-capture non-interlaced');
  if (bitDepth !== 8 && bitDepth !== 16) throw new Error(`unsupported PNG bit depth ${bitDepth}`);
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported PNG color type ${colorType} (palette PNGs: re-capture as RGB)`);
  const bps = bitDepth / 8, bpp = channels * bps, stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(height * stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const row = raw.subarray(p, p + stride); p += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      } else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
      cur[x] = v;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const s = i * bpp;
    if (colorType === 0 || colorType === 4) rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = out[s];
    else {
      rgb[i * 3] = out[s];
      rgb[i * 3 + 1] = out[s + bps];
      rgb[i * 3 + 2] = out[s + 2 * bps];
    }
  }
  return { width, height, rgb };
}


/* ---------- colour metrics (target / form) ---------- */
function hsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2;
  if(mx===mn)return{h:0,s:0,l};const d=mx-mn,s=l>0.5?d/(2-mx-mn):d/(mx+mn);
  let h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h*=60;if(h<0)h+=360;return{h,s,l};}
function lum(r,g,b){const f=c=>{c/=255;return c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4);};
  return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);}
// 连通域: grid 计数>=minCount 占用, 8 邻域 BFS(斜邻接防细线断裂误判散布)
function components(grid,gw,gh,minCount){
  const seen=new Uint8Array(gw*gh),sizes=[];
  for(let s=0;s<gw*gh;s++){if(seen[s]||grid[s]<minCount)continue;
    let size=0,pixels=0;const stack=[s];seen[s]=1;
    while(stack.length){const c=stack.pop();size++;pixels+=grid[c];
      const cx=c%gw,cy=(c/gw)|0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const nx=cx+dx,ny=cy+dy;if(nx<0||ny<0||nx>=gw||ny>=gh)continue;
        const ni=ny*gw+nx;
        if(!seen[ni]&&grid[ni]>=minCount){seen[ni]=1;stack.push(ni);}}}
    sizes.push({cells:size,pixels});}
  return sizes.sort((a,b)=>b.pixels-a.pixels);}
// 阴影墙分档 (与 adapters gi-system SHADOW_WALL_TIERS 同口径):
// ambient 下限按最大暗连通域占比分档, wall 档低 ambient 须 bounceFill
// 二选一, dominant 档 bounceFill 必开。form --ambient/--strength 按此判。
const SHADOW_TIERS={
  narrow:{ambient:[0.12,0.20],strength:[0.55,0.80],bounce:'none'},
  band:{ambient:[0.20,0.32],strength:[0.45,0.65],bounce:'optional'},
  wall:{ambient:[0.32,0.45],alt:[0.20,0.30],strength:[0.35,0.55],bounce:'or-ambient-low'},
  dominant:{ambient:[0.40,0.55],strength:[0.35,0.50],bounce:'mandatory'}};
function imageMetrics({width:w,height:h,rgb},opts={}){
  const n=w*h;let neutral=0,hiSat=0,warm=0,cold=0,sumL=0,dark=0,mid=0,bright=0,flat=0,edges=0;
  // hero 主角色像素(形体门主角 bbox:全图 subject 代理量测不了主角,须按 declare 主角色实测)
  const heroRgb=opts.heroColor?opts.heroColor.map(v=>parseInt(v,16)):null;
  const heroTol=opts.heroTol??90;
  let heroN=0,hx0=1,hy0=1,hx1=0,hy1=0;const heroXs=[],heroYs=[];
  // 连通域网格(hero 唯一性 + 阴影墙占比): 320 列降采样, 格内计数>=2 记占用
  const gw=320,gh=Math.max(1,Math.round(320*h/w));
  const heroGrid=new Uint16Array(gw*gh),darkGrid=new Uint16Array(gw*gh);
  const heroCells=new Float64Array(16);
  const thirds=[0,1,2].map(()=>({sumL:0,n:0,edges:0,sampled:0}));
  // 前景巨面: 20 条 5% 高横带逐带横向亮度梯度 (mean|dx lum|,
  // 按帧宽归一到 960); 自底向上连续低梯度带 (<=1.25) 占比 =
  // 无细节前景单面占幅代理。Autonomous8 32 图校准 (tuned):
  // T7 B 0.35 / C 0.40、T4 B 0.40 命中 >=0.35, 其余 29 图
  // <=0.30。边缘密度测不出此病 (水面波纹/海面闪光边缘不低但
  // 横向均匀), 渐变色连通域链式合并全图、量化色连通域被渐变
  // 切碎, 均不可用; 横带后缀测「下半幅整片横向无信息」本身。
  // 横向等高线类主体 (梯田本体) 可能误报, 走 --foreground-ok。
  const fgBands=Array.from({length:20},()=>({dxSum:0,dxN:0}));
  const hues={};const border=[];
  for(let x=0;x<w;x+=4){border.push(x*3,((h-1)*w+x)*3);}
  for(let y=0;y<h;y+=4){border.push(y*w*3,(y*w+w-1)*3);}
  const bg=[0,1,2].map(c=>border.map(i=>rgb[i+c]).sort((a,b)=>a-b)[border.length>>1]);
  let subj=0,x0=1,y0=1,x1=0,y1=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*3,r=rgb[i],g=rgb[i+1],b=rgb[i+2];
    const{h:hh,s,l}=hsl(r,g,b),L=Math.pow(lum(r,g,b),1/3);sumL+=L;
    if(L<0.38)dark++;else if(L<0.72)mid++;else bright++;
    if(s<0.12)neutral++;else{const fam=Math.floor(hh/30)*30;hues[fam]=(hues[fam]||0)+1;
      if(s>0.85)hiSat++;if(hh<70||hh>330)warm++;else cold++;}
    const st=Math.max(1,Math.round(w/800));
    const th=thirds[Math.min(2,Math.floor(y/h*3))];th.sumL+=L;th.n++;
    if(x+st<w&&y+st<h&&(x%st===0)&&(y%st===0)){const j=i+st*3,k=i+w*st*3;
      const d=Math.abs(r-rgb[j])+Math.abs(g-rgb[j+1])+Math.abs(b-rgb[j+2])
             +Math.abs(r-rgb[k])+Math.abs(g-rgb[k+1])+Math.abs(b-rgb[k+2]);
      th.sampled++;if(d<12)flat++;if(d>90){edges++;th.edges++;}}
    if(x+1<w){const j=i+3,fb=fgBands[Math.min(19,Math.floor(y/h*20))];
      fb.dxSum+=Math.abs((rgb[j]+rgb[j+1]+rgb[j+2]-r-g-b)/3);fb.dxN++;}
    const gx=Math.min(gw-1,Math.floor(x/w*gw)),gy=Math.min(gh-1,Math.floor(y/h*gh));
    if(L<0.38)darkGrid[gy*gw+gx]++;
    if(heroRgb&&Math.hypot(r-heroRgb[0],g-heroRgb[1],b-heroRgb[2])<=heroTol){heroN++;
      heroXs.push(x/w);heroYs.push(y/h);heroGrid[gy*gw+gx]++;
      heroCells[Math.min(3,Math.floor(y/h*4))*4+Math.min(3,Math.floor(x/w*4))]++;
      hx0=Math.min(hx0,x/w);hy0=Math.min(hy0,y/h);hx1=Math.max(hx1,x/w);hy1=Math.max(hy1,y/h);}
    if(Math.hypot(r-bg[0],g-bg[1],b-bg[2])>48){subj++;
      x0=Math.min(x0,x/w);y0=Math.min(y0,y/h);x1=Math.max(x1,x/w);y1=Math.max(y1,y/h);}}
  const hueShares=Object.entries(hues).map(([k,v])=>({hue:+k,share:+(v/n).toFixed(4)}))
    .sort((a,b)=>b.share-a.share);
  const r4=v=>+v.toFixed(4);
  return{width:w,height:h,meanLstar:r4(sumL/n),
    bands:{dark:r4(dark/n),mid:r4(mid/n),bright:r4(bright/n)},
    neutral:r4(neutral/n),hiSat:r4(hiSat/n),warm:r4(warm/n),cold:r4(cold/n),
    flat:r4(flat/Math.max(1,(w/Math.max(1,Math.round(w/800)))*(h/Math.max(1,Math.round(w/800))))),edge:r4(edges/n),hueFamilies:hueShares.filter(x=>x.share>=0.02),
    subject:{share:r4(subj/n),bbox:subj?{x0:r4(x0),y0:r4(y0),x1:r4(x1),y1:r4(y1)}:null,
      cx:subj?r4((x0+x1)/2):null,cy:subj?r4((y0+y1)/2):null},
    hero:(()=>{if(!heroRgb)return null;
      // 稳健 bbox:1-99 百分位抗倒影/花瓣/噪点离群,rawBbox 保留全集
      const pct=(a,q)=>a.length?a[Math.min(a.length-1,Math.floor(q*a.length))]:null;
      heroXs.sort((a,b)=>a-b);heroYs.sort((a,b)=>a-b);
      const bx0=pct(heroXs,0.01),bx1=pct(heroXs,0.99),by0=pct(heroYs,0.01),by1=pct(heroYs,0.99);
      return{share:r4(heroN/n),
      bbox:heroN?{x0:r4(bx0),y0:r4(by0),x1:r4(bx1),y1:r4(by1)}:null,
      rawBbox:heroN?{x0:r4(hx0),y0:r4(hy0),x1:r4(hx1),y1:r4(hy1)}:null,
      width:heroN?r4(bx1-bx0):0,height:heroN?r4(by1-by0):0,
      bboxArea:heroN?r4((bx1-bx0)*(by1-by0)):0,
      cx:heroN?r4((bx0+bx1)/2):null,cy:heroN?r4((by0+by1)/2):null,
      margin:heroN?r4(Math.min(bx0,by0,1-bx1,1-by1)):null,
      // hero 色唯一性(茶馆教训: 红砖/红木并入 bbox 宽 0.97 测全场同色分布):
      // 最大连通域占 hero 像素比 + 显著连通域数 + 4x4 网格有效格数(熵)
      uniqueness:(()=>{if(!heroN)return null;
        const comps=components(heroGrid,gw,gh,2);
        const totPx=comps.reduce((a,b)=>a+b.pixels,0);
        let ent=0;for(const c of heroCells){if(c>0){const p=c/heroN;ent-=p*Math.log(p);}}
        return{largestCompShare:totPx?r4(comps[0].pixels/totPx):0,
          compCount:comps.filter(c=>c.pixels>=0.01*heroN).length,
          gridCells:r4(Math.exp(ent)),
          bboxFill:(bx1>bx0&&by1>by0)?r4((heroN/n)/((bx1-bx0)*(by1-by0))):0};})()};})(),
    // 阴影墙实测: 最大暗连通域(L*<0.38)占画面比 -> ambient 分档依据
    shadowWall:(()=>{const comps=components(darkGrid,gw,gh,2);
      const share=comps.length?comps[0].pixels/n:0;
      const tier=share<0.15?'narrow':share<0.35?'band':share<0.55?'wall':'dominant';
      const t=SHADOW_TIERS[tier];
      return{darkShare:r4(dark/n),largestDarkCompShare:r4(share),
        tier,ambientRange:t.ambient,strengthRange:t.strength,
        altAmbientRange:t.alt||null,bounceFill:t.bounce,
        note:'ambient 下限按此分档, wall 档可 ambient 0.20-0.30+bounceFill 二选一'};})(),
    layers:thirds.map(t=>({meanLstar:r4(t.sumL/Math.max(1,t.n)),
      edge:r4(t.edges/Math.max(1,t.sampled))})),
    foreground:(()=>{const bandDx=fgBands.map(b=>
        +(b.dxSum/Math.max(1,b.dxN)*(w/960)).toFixed(3));
      let suffix=0;
      for(let i=19;i>=0;i--){if(bandDx[i]<=1.25)suffix++;else break;}
      return{lowDetailShare:r4(suffix/20),lowDetailBands:suffix,
        bandDx,dxThreshold:1.25,shareLimit:0.35,
        note:'自底连续低横向梯度带占比; >=0.35=前景无细节巨面 FAIL (设计负空间/等高线主体须 --foreground-ok <理由> 显式豁免并留档)'};})()};}
function targetVerdict(m){const checks=[
  ['meanLstar 0.48-0.62',m.meanLstar>=0.48&&m.meanLstar<=0.62,m.meanLstar],
  ['mid band >=0.38',m.bands.mid>=0.38,m.bands.mid],
  ['dark band <=0.30',m.bands.dark<=0.30,m.bands.dark],
  ['neutral 0.15-0.40',m.neutral>=0.15&&m.neutral<=0.40,m.neutral],
  ['hiSat 0.03-0.15',m.hiSat>=0.03&&m.hiSat<=0.15,m.hiSat],
  ['flat <=0.48',m.flat<=0.48,m.flat],
  ['hue families <=5',m.hueFamilies.length<=5,m.hueFamilies.length],
  ['subject share 0.05-0.98',m.subject.share>=0.05&&m.subject.share<=0.98,m.subject.share]];
  return checks.map(([name,ok,value])=>({name,ok,value}));}

/* ---------- lint ---------- */
// FAIL rules (negative-control locked by lint --self-test + tests/gates):
//  a. code swallowed by trailing comment (recurred 9x): comment starts
//     with ident++/--, assignment form, call form, "; stmt;" shape, or
//     closing brace; counter (++/+=) present only in comment.
//     Descriptive prose ("x=1 说明", "place() 负责放置") does not match:
//     code shapes must end at ; / } / end-of-comment. Full-line comments
//     are documentation and exempt; "lint-ok" in a comment or on the
//     offending line is the visible per-line exemption for every rule.
//  b. GLSL preprocessor directive not at line start (inside a shader
//     string, "#include" after code on the same line never expands).
//     Line-start allows indentation, a string opener, or a \n escape.
//  c. GLSL reserved-word declaration (patch/sample/filter/... table)
//     inside GLSL-looking string literals or .glsl/.frag/.vert files.
//  d. THREE.Mesh*Material outside the PBR allowlist.
//  e. .count = <computed> without Math.min capacity clamp (numeric
//     literal and .length-derived RHS are bounded by construction).
//  f. ShaderMaterial output chunk + OutputPass/EffectComposer in one
//     file: double output transform (tonemap/colorspace applied twice).
// WARN rules: bare literal .repeat.set(x,y) with no surfaceMeters /
// tileMeters basis in file; sRGB canvas written with linear Color
// components (.r*255 family, double-conversion); plus the pre-existing
// output-ownership / roughness-map / canvas-base warnings.
const OPERAND = '(?:-?\\d+(?:\\.\\d+)?' +
  '|[A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)*(?:\\([^)]*\\))?' +
  '|\\[[^\\]]*\\]|\\([^)]*\\))';
const ASSIGN = '[A-Za-z_$][\\w$.[\\]]*\\s*(?:\\+=|-=|\\*=|\\/=|=(?!=))\\s*' +
  OPERAND + '(?:\\s*[-+*/%<>&|?:=]+\\s*' + OPERAND + ')*';
const CODE_IN_COMMENT = new RegExp([
  '^\\s*[A-Za-z_$][\\w$]*\\s*(?:\\+\\+|--)',                       // increment form
  '^\\s*(?:\\+\\+|--)[A-Za-z_$][\\w$]*\\s*(?:;|}|$)',             // prefix-increment form
  '^\\s*' + ASSIGN + '\\s*(?:;|}|$)',                             // assignment form
  '^\\s*[A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)*\\s*\\([^)]*\\)' +
    '\\s*(?:;|}|$)',                                              // call form
  ';\\s*(?:[A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)*\\s*' +
    '(?:\\([^)]*\\)|\\+\\+|--)|' + ASSIGN + ')\\s*;',              // semicolon statement form
  '^\\s*}', ';\\s*}',
].join('|'));
const GLSL_RESERVED = ['active', 'asm', 'cast', 'class', 'common', 'enum',
  'extern', 'external', 'filter', 'fixed', 'goto', 'half', 'inline',
  'input', 'interface', 'long', 'namespace', 'noinline', 'output',
  'partition', 'patch', 'public', 'resource', 'row_major', 'sample',
  'short', 'sizeof', 'static', 'superp', 'template', 'this', 'typedef',
  'union', 'unsigned', 'using', 'volatile'];
const GLSL_DECL = new RegExp('\\b(?:uniform|varying|attribute|in|out|inout' +
  '|const|invariant|precision|highp|mediump|lowp|float|int|uint|bool' +
  '|vec[234]|ivec[234]|uvec[234]|bvec[234]|mat[234](?:x[234])?' +
  '|sampler\\w+|isampler\\w+|usampler\\w+|void)\\s+' +
  '(?:(?:highp|mediump|lowp|invariant|precise)\\s+)?(' +
  GLSL_RESERVED.join('|') + ')\\b', 'g');
const MATERIAL_ALLOWLIST = new Set(['MeshStandardMaterial',
  'MeshPhysicalMaterial', 'MeshBasicMaterial', 'MeshDepthMaterial',
  'MeshDistanceMaterial']);
// Minimal JS scanner (zero deps): blanks comments / strings / template
// literals / regex literals in a same-length masked copy (newlines kept)
// so code rules never fire on prose or sample strings, and records the
// literals + line comments for the GLSL and comment-swallow rules.
function scanSource(text) {
  const masked = text.split(''), literals = [], lineComments = [];
  const blank = (a, b) => {
    for (let i = a; i < b; i++) if (masked[i] !== '\n') masked[i] = ' ';
  };
  const regexAfterWord = new Set(['return', 'typeof', 'case', 'in', 'of',
    'new', 'delete', 'void', 'instanceof', 'yield', 'await', 'do', 'else']);
  let i = 0, prevSig = '', prevWord = '';
  const n = text.length;
  while (i < n) {
    const c = text[i], d = text[i + 1] || '';
    if (c === '/' && d === '/') {
      let j = text.indexOf('\n', i); if (j < 0) j = n;
      lineComments.push({ start: i, text: text.slice(i + 2, j) });
      blank(i, j); i = j; continue;
    }
    if (c === '/' && d === '*') {
      let j = text.indexOf('*/', i + 2); j = j < 0 ? n : j + 2;
      blank(i, j); i = j; continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, depth = 0;
      while (j < n) {
        const ch = text[j];
        if (ch === '\\') { j += 2; continue; }
        if (c === '`' && ch === '$' && text[j + 1] === '{') { depth++; j += 2; continue; }
        if (c === '`' && ch === '}' && depth > 0) { depth--; j++; continue; }
        if (ch === c && depth === 0) break;
        if (c !== '`' && ch === '\n') break;
        j++;
      }
      literals.push({ quote: c, content: text.slice(i + 1, j), offset: i + 1 });
      blank(i, Math.min(n, j + 1)); i = Math.min(n, j + 1);
      prevSig = c; prevWord = ''; continue;
    }
    if (c === '/' && (prevSig === '' || '=(:,[!&|?{};+-*%<>^~'.includes(prevSig)
        || regexAfterWord.has(prevWord))) {
      let j = i + 1, inClass = false;
      while (j < n) {
        const ch = text[j];
        if (ch === '\\') { j += 2; continue; }
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) break;
        else if (ch === '\n') break;
        j++;
      }
      if (j < n && text[j] === '/') {
        let k = j + 1;
        while (k < n && /[a-z]/i.test(text[k])) k++;
        blank(i, k); i = k; prevSig = '/'; prevWord = ''; continue;
      }
    }
    if (/[\w$]/.test(c)) prevWord += c;
    else if (!/\s/.test(c)) { prevSig = c; prevWord = ''; }
    if (/[\w$]/.test(c)) prevSig = c;
    i++;
  }
  return { masked: masked.join(''), literals, lineComments };
}
function lintText(text, file) {
  const fails = [], warns = [];
  const lines = text.split('\n');
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++)
    if (text[i] === '\n') lineStarts.push(i + 1);
  const lineOf = off => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= off) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const exempt = idx => (lines[idx] || '').includes('lint-ok');
  const isGlslFile = /\.(glsl|frag|vert|vs|fs)$/i.test(file || '');
  const { masked, literals, lineComments } = isGlslFile
    ? { masked: '', literals: [{ quote: '', content: text, offset: 0 }],
        lineComments: [] }
    : scanSource(text);

  // A generated IIFE after a direct string assignment can parse as a
  // call on that string. Match only a complete assignment line and an
  // unguarded function expression on the next line. Keep templates out.
  for (const { quote, content, offset } of literals) {
    if (quote !== "'" && quote !== '"') continue;
    const end = offset + content.length;
    if (text[end] !== quote) continue;
    const idx = lineOf(end);
    if (idx !== lineOf(offset - 1) || exempt(idx)) continue;
    const left = text.slice(lineStarts[idx], offset - 1);
    if (!/^\s*(?:(?:const|let|var)\s+)?(?:[\w$]+(?:\.[\w$]+)*\s*=\s*)+$/.test(left)) continue;
    if (!/^\s*(?:\/\/.*)?\s*$/.test(lines[idx].slice(end + 1 - lineStarts[idx]))) continue;
    if (/^\s*\(\s*(?:function\b|\(\s*\)\s*=>)/.test(lines[idx + 1] || ''))
      fails.push(`${file}:${idx + 1} missing semicolon: string assignment calls the next function expression`);
  }

  // a. comment-swallowed code + counter only in comment
  for (const cm of lineComments) {
    if (cm.text.includes('lint-ok')) continue;
    const idx = lineOf(cm.start);
    const before = masked.slice(lineStarts[idx], cm.start).trim();
    if (!before) continue; // full-line comment: documentation
    const formulaDoc = (/[^\x00-\x7F]/.test(cm.text) && !cm.text.includes(';'))
      || /^\s*[A-Za-z_$][\w$]*\s*=\s*\[[A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*\]\s*$/.test(cm.text);
    if (!formulaDoc && CODE_IN_COMMENT.test(cm.text))
      fails.push(`${file}:${idx + 1} code swallowed by trailing comment: ${lines[idx].trim().slice(0, 120)}`);
    for (const m of cm.text.matchAll(/\b([A-Za-z_$][\w$]*)\s*(?:\+\+|\+=)/g))
      if (!new RegExp(`\\b${m[1]}\\s*(?:\\+\\+|\\+=)`).test(masked))
        fails.push(`${file}:${idx + 1} counter ${m[1]} incremented only in comment (count stays 0)`);
    for (const m of cm.text.matchAll(/(?:\+\+)([A-Za-z_$][\w$]*)/g))
      if (!new RegExp(`(?:\\+\\+\\s*${m[1]}\\b|\\b${m[1]}\\s*\\+\\+)`).test(masked))
        fails.push(`${file}:${idx + 1} counter ${m[1]} incremented only in comment (count stays 0)`);
  }

  // b. GLSL preprocessor directive not at line start
  const directive = /#(define|undef|ifdef|ifndef|if|elif|else|endif|include|version|extension|pragma|error|line)\b/g;
  lines.forEach((line, idx) => {
    if (exempt(idx)) return;
    for (const m of line.matchAll(directive)) {
      const prefix = line.slice(0, m.index);
      if (prefix.includes('//') || prefix.includes('/*')
          || /^\s*\*/.test(line)) continue; // inside a comment
      if (!isGlslFile) {
        const off = lineStarts[idx] + m.index;
        const literal = literals.find(l =>
          off >= l.offset && off < l.offset + l.content.length);
        if (!literal && masked[off] === ' ') continue; // regex literal
        // JS replacement chains can contain semicolons in earlier arguments.
        if (literal && /^\s*$/.test(text.slice(literal.offset, off))) continue;
      }
      if (/^\s*$/.test(prefix)) continue;   // line start (indent ok)
      if (/\\n\s*$/.test(prefix)) continue; // after \n escape in string
      const bare = prefix.replace(/['"`]\s*$/, '');
      if (/^\s*$/.test(bare)) continue;     // indented string opener
      if (!/[;{}]/.test(bare) && /[:=+(\[,]\s*$/.test(bare)) continue;
      fails.push(`${file}:${idx + 1} GLSL preprocessor #${m[1]} not at line start (directive after code never expands): ${line.trim().slice(0, 120)}`);
    }
  });

  // c. GLSL reserved-word declaration
  const glslLike = s => /\b(void\s+main|gl_FragColor|gl_Position|gl_FragDepth|uniform\s|varying\s|attribute\s|precision\s|#include|#define)\b/.test(s)
    || /\b(?:vec[234]|float|int)\s+[A-Za-z_]\w*\s*[;(=]/.test(s);
  for (const lit of literals) {
    if (!isGlslFile && !glslLike(lit.content)) continue;
    const src = lit.content
      .replace(/\/\/[^\n]*/g, s => ' '.repeat(s.length))
      .replace(/\/\*[\s\S]*?\*\//g, s => s.replace(/[^\n]/g, ' '));
    for (const m of src.matchAll(GLSL_DECL)) {
      const idx = lineOf(lit.offset + m.index);
      if (exempt(idx)) continue;
      fails.push(`${file}:${idx + 1} GLSL reserved word declared: "${m[0]}" (${m[1]} is reserved in GLSL ES; rename it)`);
    }
  }
  if (isGlslFile) return { fails, warns };

  // d. Mesh*Material allowlist (masked: comments/strings cannot fire)
  for (const m of masked.matchAll(/\bMesh[A-Za-z]+Material\b/g)) {
    if (MATERIAL_ALLOWLIST.has(m[0])) continue;
    const idx = lineOf(m.index);
    if (exempt(idx)) continue;
    fails.push(`${file}:${idx + 1} ${m[0]} outside material allowlist (${[...MATERIAL_ALLOWLIST].join('/')}; legacy Lambert/Phong/Toon/Normal/Matcap need lint-ok with reason)`);
  }

  // e. .count = computed without Math.min clamp
  for (const m of masked.matchAll(/\.count\s*=(?!=)\s*([^;,}]+)/gs)) {
    const rhs = m[1].trim();
    if (/Math\.min\s*\(/.test(rhs)) continue;
    if (/^-?\d+(?:\.\d+)?$/.test(rhs)) continue;          // literal
    if (/\.length\b/.test(rhs) && !rhs.includes('+')) continue; // bounded
    const idx = lineOf(m.index);
    if (exempt(idx)) continue;
    fails.push(`${file}:${idx + 1} .count = ${rhs.slice(0, 60)} without Math.min(capacity, n) clamp (count over allocation renders garbage)`);
  }

  // f. ShaderMaterial output chunk + post chain: double transform
  const chunkLine = lines.findIndex((l, idx) => !exempt(idx)
    && /#include\s*<(?:tonemapping|colorspace)_fragment>/.test(l)
    && !l.slice(0, l.search(/tonemapping|colorspace/)).includes('//')
    && !/^\s*(?:\/\/|\*)/.test(l));
  const hasShaderMat = /\b(?:Raw)?ShaderMaterial\b/.test(masked);
  const hasPost = /\b(?:OutputPass|EffectComposer)\b/.test(masked);
  if (hasShaderMat && chunkLine >= 0 && hasPost)
    fails.push(`${file}:${chunkLine + 1} ShaderMaterial output chunk (tonemapping/colorspace_fragment) plus OutputPass/EffectComposer in one file: double output transform; post chain owns the transform, remove the chunk (or lint-ok with reason)`);
  else if (hasShaderMat && chunkLine < 0
      && !/tonemapping_fragment|colorspace_fragment/.test(text)
      && /ACESFilmicToneMapping|toneMapping\s*=/.test(masked))
    warns.push(`${file}: ShaderMaterial without tonemap/colorspace output chunk while renderer tone mapping set (output-transform ownership)`);

  // WARN: bare literal repeat.set with no surface/tile basis
  if (!/surfaceMeters|tileMeters/.test(text))
    for (const m of masked.matchAll(/\.repeat\.set\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/g)) {
      const idx = lineOf(m.index);
      if (exempt(idx)) continue;
      warns.push(`${file}:${idx + 1} bare .repeat.set(${m[1]}, ${m[2]}) with no surfaceMeters/tileMeters basis in file (repeat must derive from surface size / tile size, not a guess)`);
    }

  // WARN: sRGB canvas written with linear Color components
  if (/SRGBColorSpace/.test(masked)
      && /createElement\(\s*['"]canvas|CanvasTexture|putImageData|createImageData/.test(text))
    lines.forEach((line, idx) => {
      if (exempt(idx) || /^\s*(?:\/\/|\*)/.test(line)) return;
      if (!/\.[rgb]\s*\*\s*255\b|\b255\s*\*\s*[A-Za-z_$][\w$]*\.[rgb]\b/.test(line)) return;
      if (/linearToSrgb|convertLinearToSRGB|srgbEncode|encodeSRGB/i.test(line)) return;
      warns.push(`${file}:${idx + 1} sRGB canvas written with linear Color component (.r/.g/.b * 255): ColorManagement-on Color components are linear, encode linear->sRGB once before writing (double conversion)`);
    });

  if (/(clearcoatRoughness|roughness)\s*:/.test(masked)
      && /(clearcoatRoughnessMap|roughnessMap)\s*:/.test(masked))
    warns.push(`${file}: roughness value + roughnessMap co-present; verify effective value = declared x map base`);
  if ((/createElement\(\s*\)/.test(masked) && /CanvasTexture|getContext/.test(masked))
      && !/fillRect/.test(masked))
    warns.push(`${file}: canvas texture without fillRect base fill; sample texel mean vs declared base colour`);
  // Director protocol checks (spec/director-protocol.md §5): placeholder
  // residue and billboard-as-subject are honesty failures, not style.
  lines.forEach((line, idx) => {
    if (exempt(idx)) return;
    if (/\b(TODO|FIXME|PLACEHOLDER|placeholder)\b/.test(line) && !/lint-ok/.test(line))
      warns.push(`${file}:${idx + 1} placeholder residue (TODO/FIXME/placeholder): two-stage placeholder zeroing required before delivery`);
    if (/\bnew\s+(?:THREE\.)?Sprite\s*\(|SpriteMaterial/.test(line) && !/billboard-ok|lint-ok/.test(line))
      warns.push(`${file}:${idx + 1} Sprite/billboard present: declare it is not impersonating the 3D subject (director-protocol true-3D rule), or mark billboard-ok with reason`);
    if (/\/\s*Math\.sqrt\(\s*[^)]*\)/.test(line) && !/Math\.max|epsilon|1e-/.test(line))
      warns.push(`${file}:${idx + 1} division by sqrt without epsilon guard: zero-NaN rule, guard denominator`);
  });
  return { fails, warns };
}

/* ---------- perf / candidates / diff ---------- */
// Budget tiers (spec/perf-tiers.md): mobile-low / mobile-mid are the
// mobile declare tiers (Low/Medium asset tiers), desktop = High,
// hero = High exception tier. Legacy 'mobile' stays as an alias of
// mobile-mid so old declare/stats files keep judging identically.
// Core caps tris/drawCalls/texMB judge always (texMB optional input);
// pixels/shadowMapSize/postPasses/transparentOverdraw are optional
// inputs judged only when declared (absent = not judged, compat).
// Caps are ceilings; starting bands (lower) live in perf-tiers.md.
const TIERS = {
  'mobile-low': { tris: 300000, drawCalls: 100, texMB: 64,
    pixels: 921600, shadowMapSize: 1024, postPasses: 3,
    transparentOverdraw: 0.5 },
  'mobile-mid': { tris: 600000, drawCalls: 150, texMB: 96,
    pixels: 1600000, shadowMapSize: 2048, postPasses: 5,
    transparentOverdraw: 1.0 },
  desktop: { tris: 1500000, drawCalls: 300, texMB: 256,
    pixels: 3700000, shadowMapSize: 4096, postPasses: 8,
    transparentOverdraw: 2.0 },
  hero: { tris: 2500000, drawCalls: 500, texMB: 512,
    pixels: 6700000, shadowMapSize: 4096, postPasses: 12,
    transparentOverdraw: 2.5 } };
TIERS.mobile = TIERS['mobile-mid'];
const PERF_OPTIONAL = ['pixels', 'shadowMapSize', 'postPasses',
  'transparentOverdraw'];
const LADDER = ['pixelRatio', 'shadowMapSize', 'farDetail', 'instanceCount', 'postPasses', 'heroDetail'];
// Mobile degrade inserts TBDR-first steps (spec/mobile-tbdr.md):
// transparent overdraw and reflection resubmission cost more per
// unit than geometry on tile GPUs, so they cut before heroDetail.
const LADDER_MOBILE = ['pixelRatio', 'transparentLayers', 'shadowMapSize',
  'reflectionScale', 'farDetail', 'instanceCount', 'postPasses',
  'heroDetail'];
function perfVerdict(s) {
  const errors = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) errors.push('stats must be an object');
  const tier = s?.tier;
  if (typeof tier !== 'string' || !Object.hasOwn(TIERS, tier)) errors.push(`unknown tier: ${JSON.stringify(tier)} (mobile-low|mobile-mid|mobile|desktop|hero)`);
  for (const k of ['tris', 'drawCalls'])
    if (!Number.isSafeInteger(s?.[k]) || s[k] < 0)
      errors.push(`${k} must be a non-negative safe integer, got ${JSON.stringify(s?.[k])}`);
  for (const k of ['texMB', ...PERF_OPTIONAL]) {
    if (s?.[k] === undefined) continue;
    if (typeof s[k] !== 'number' || !Number.isFinite(s[k]) || s[k] < 0)
      errors.push(`${k} must be a finite non-negative number, got ${JSON.stringify(s[k])}`);
    else if ((k === 'postPasses' || k === 'shadowMapSize')
        && !Number.isInteger(s[k]))
      errors.push(`${k} must be an integer, got ${JSON.stringify(s[k])}`);
  }
  const cap = Object.hasOwn(TIERS, tier) ? TIERS[tier] : TIERS.desktop;
  const ratios = {};
  for (const k of Object.keys(cap)) {
    if (PERF_OPTIONAL.includes(k) && s?.[k] === undefined) continue;
    ratios[k] = typeof s?.[k] === 'number' && Number.isFinite(s[k])
      ? +(s[k] / cap[k]).toFixed(3) : null;
  }
  // Round only displayed ratios, never the budget decision.
  const max = Math.max(...Object.keys(cap).map(k =>
    Number.isFinite(s?.[k]) ? s[k] / cap[k] : 0));
  // probeCapture (render-systems §9.2 capture-cost discipline): report
  // capture time separately; >30s is OVER, simplify/hideSmall off is
  // WARN. Absent field = no probe GI in scene, no judgement (compat).
  const warnings = [];
  let probeCapture = null, probeOver = false;
  const pc = s?.probeCapture;
  if (pc != null) {
    if (!['number', 'object'].includes(typeof pc) || Array.isArray(pc))
      errors.push('probeCapture must be a duration or object');
    const o = typeof pc === 'number' ? { ms: pc } : pc;
    const ms = o.ms ?? o.durationMs ?? o.timeMs ?? null;
    const simplify = o.simplify ?? o.simplifyMaterials ?? null;
    const hideSmall = o.hideSmall ?? o.hideSmallPieces ?? o.hide ?? null;
    probeCapture = { ms, simplify, hideSmall };
    if (ms == null)
      warnings.push('probeCapture.ms missing: capture time must be reported separately');
    else if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0)
      errors.push(`probeCapture.ms must be a finite non-negative number, got ${JSON.stringify(ms)}`);
    for (const [k, v] of [['simplify', simplify], ['hideSmall', hideSmall]])
      if (v !== null && typeof v !== 'boolean')
        errors.push(`probeCapture.${k} must be boolean, got ${JSON.stringify(v)}`);
    if (Number.isFinite(ms) && ms > 30000) {
      probeOver = true;
      warnings.push(`probeCapture ${ms}ms > 30000ms OVER: check draw count and per-piece material creation before cutting probe density`);
    }
    if (simplify !== true)
      warnings.push('probeCapture.simplify not on: capture with simplified/cached materials (Physical -> Standard) or state why not');
    if (hideSmall !== true)
      warnings.push('probeCapture.hideSmall not on: hide small pieces during capture (SH stores low frequency only) or state why not');
  }
  // 硬门 (Autonomous8): 声明了就判, 超限 OVER 禁交付, 不是 WARN。
  // ① declare 预算: T3 declare tri<600k/draw<300 实测 1.74M/604
  //    仍交付——档位顶 (desktop 1.5M) 之外 declare 自设顶同样是顶。
  // ② 资产尺度: T5 pine 按 7m 标定放大到 36m, 叶垫成巨型扁碎片;
  //    bbox 最大边/标定尺寸出 0.4-2.5x 且无 scaleJustified = OVER。
  //    单资产三角超预算顶 OVER、超半预算 WARN (T3 tree 吃掉全场)。
  // ③ 机位: T4 B 机位埋进坡体、熔岩渠被坡脊遮挡。clearanceM =
  //    机位高程 - 机位 xz 处地形高程 (groundH 同源复算), <=0 埋坡;
  //    subjectVisibleFrac = 主体可见像素/无遮挡主体像素 (ID buffer
  //    或射线采样), 低于下限 (默认 0.55, tuned) 主体被遮 FAIL。
  const fails = [];
  const numField = (v, label) => {
    if (v === undefined || v === null) return null;
    if (typeof v !== 'number' || !Number.isFinite(v))
      { errors.push(`${label} must be a finite number, got ${JSON.stringify(v)}`); return null; }
    return v;
  };
  const declaredBudget = (s?.declaredBudget && typeof s.declaredBudget === 'object')
    ? s.declaredBudget : null;
  const budgetTris = numField(declaredBudget?.tris ?? s?.budgetTris, 'declaredBudget.tris');
  const budgetDraw = numField(declaredBudget?.drawCalls ?? s?.budgetDraw, 'declaredBudget.drawCalls');
  if (budgetTris !== null && typeof s?.tris === 'number' && s.tris > budgetTris)
    fails.push(`declared budget exceeded: tris ${s.tris} > declare ${budgetTris} (OVER, no delivery; cut assets/LOD, do not raise declare after the fact)`);
  if (budgetDraw !== null && typeof s?.drawCalls === 'number' && s.drawCalls > budgetDraw)
    fails.push(`declared budget exceeded: drawCalls ${s.drawCalls} > declare ${budgetDraw} (OVER, no delivery)`);
  const assetReports = [];
  if (s?.assets !== undefined) {
    if (!Array.isArray(s.assets)) errors.push('assets must be an array');
    else for (const [ai, a] of s.assets.entries()) {
      const name = a?.name ?? `assets[${ai}]`;
      const count = numField(a?.count ?? 1, `${name}.count`) ?? 1;
      const perTris = numField(a?.trisPerInstance ?? a?.tris, `${name}.tris`);
      const totalTris = perTris === null ? null : perTris * count;
      const bbox = a?.bbox ?? a?.bboxSize ?? null;
      let scaleRatio = null;
      if (bbox !== null) {
        if (!Array.isArray(bbox) || bbox.length !== 3
            || bbox.some(v => typeof v !== 'number' || !Number.isFinite(v) || v <= 0))
          errors.push(`${name}.bbox must be [x,y,z] positive finite metres, got ${JSON.stringify(bbox)}`);
        else {
          const calibrated = numField(a?.calibratedSize
            ?? (Array.isArray(a?.calibratedBbox)
              ? Math.max(...a.calibratedBbox) : undefined),
            `${name}.calibratedSize`);
          if (calibrated !== null && calibrated > 0) {
            scaleRatio = +(Math.max(...bbox) / calibrated).toFixed(3);
            const justified = a?.scaleJustified === true
              || (typeof a?.scaleJustified === 'string' && a.scaleJustified.trim());
            if ((scaleRatio > 2.5 || scaleRatio < 0.4) && !justified)
              fails.push(`asset scale sanity: ${name} bbox max ${Math.max(...bbox)}m vs calibrated ${calibrated}m = ${scaleRatio}x outside 0.4-2.5x (detail calibrated at design size fragments/flattens when scaled; use a form built at target size or declare scaleJustified with reason)`);
          } else if (calibrated === null)
            warnings.push(`${name}: bbox declared without calibratedSize, scale sanity not judged (declare design size, e.g. pine height 7)`);
        }
      }
      const trisBudget = budgetTris ?? cap.tris;
      if (totalTris !== null && totalTris > trisBudget)
        fails.push(`asset budget: ${name} total tris ${totalTris} > budget ${trisBudget} (single asset eats the frame; LOD/prototype-clone before delivery)`);
      else if (totalTris !== null && totalTris > 0.5 * trisBudget)
        warnings.push(`${name} total tris ${totalTris} > 50% of budget ${trisBudget}: check LOD tier and clone count`);
      assetReports.push({ name, count, totalTris, scaleRatio });
    }
  }
  let cameraReport = null;
  if (s?.camera !== undefined && s.camera !== null) {
    const cam = s.camera;
    const clearanceM = numField(cam.clearanceM, 'camera.clearanceM');
    const visible = numField(cam.subjectVisibleFrac, 'camera.subjectVisibleFrac');
    const visibleMin = numField(cam.subjectVisibleMin, 'camera.subjectVisibleMin') ?? 0.55;
    cameraReport = { clearanceM, subjectVisibleFrac: visible, subjectVisibleMin: visibleMin };
    if (clearanceM !== null && clearanceM <= 0)
      fails.push(`camera buried: clearanceM ${clearanceM} <= 0 (camera at/below terrain height at its xz; foreground slope will occlude the subject - raise/move camera or re-derive from groundH)`);
    else if (clearanceM !== null && clearanceM < 0.3)
      warnings.push(`camera clearanceM ${clearanceM} < 0.3m: near-ground camera, verify foreground slope does not occlude subject`);
    if (visible !== null && (visible < 0 || visible > 1))
      errors.push(`camera.subjectVisibleFrac must be 0-1, got ${visible}`);
    else if (visible !== null && visible < visibleMin)
      fails.push(`subject occluded: subjectVisibleFrac ${visible} < ${visibleMin} (subject mostly hidden behind foreground/terrain; move camera or clear occluders, do not compensate with glow/particles)`);
  }
  const verdict = errors.length ? 'INVALID'
    : (max > 1 || probeOver || fails.length) ? 'OVER'
    : max > 0.8 ? 'TIGHT' : warnings.length ? 'WARN' : 'OK';
  return { tier, cap, ratios, verdict, errors, warnings, fails,
    declaredBudget: (budgetTris !== null || budgetDraw !== null)
      ? { tris: budgetTris, drawCalls: budgetDraw } : null,
    assets: assetReports, camera: cameraReport,
    probeCapture,
    degrade: verdict === 'OVER'
      ? [...(probeOver ? ['probeCapture:simplify+hideSmall+shadowFreeze'] : []),
         ...(String(tier).startsWith('mobile') ? LADDER_MOBILE : LADDER)
           .slice(0, Math.min(8, Math.ceil(Math.log2(Math.max(max, 1.01)) * 2)))]
      : [] };
}
const RUBRIC = { hook: 0.2, composition: 0.2, light: 0.2, material: 0.25, motion: 0.15 };
const REVIEWER_ROLES = new Set(['independent', 'reviewer', 'independent-reviewer', '独立评审', '评审']);

function validScores(scores, applicable, label, partialReasons) {
  if (!scores || typeof scores !== 'object' || Array.isArray(scores)) {
    partialReasons.push(label + ' scores must be an object');
    return false;
  }
  const before = partialReasons.length;
  for (const k of Object.keys(scores)) {
    if (!Object.hasOwn(RUBRIC, k)) partialReasons.push(label + ' unknown score dim: ' + k);
  }
  for (const k of applicable) {
    const value = scores[k];
    if (!Number.isFinite(value) || value < 1 || value > 5) {
      partialReasons.push(label + ' dim ' + k + ' missing/invalid (need finite 1-5); declare N/A in advance');
    }
  }
  return partialReasons.length === before;
}

const roundScore = value => +value.toFixed(3);
const spread = values => roundScore(Math.max(...values) - Math.min(...values));
const weighted = (scores, dims) =>
  dims.reduce((sum, k) => sum + scores[k] * RUBRIC[k], 0)
  / dims.reduce((sum, k) => sum + RUBRIC[k], 0);

function readCandidateReviews(candidate, dims, label, partialReasons, roles) {
  const reviews = new Map();
  if (Array.isArray(candidate?.reviews)) {
    for (const review of candidate.reviews) {
      const id = typeof review?.id === 'string' ? review.id.trim().toLowerCase() : '';
      const role = typeof review?.role === 'string' ? review.role.trim().toLowerCase() : '';
      if (!id || !REVIEWER_ROLES.has(role) || review.blind !== true) {
        partialReasons.push(label + ' review requires a stable id, independent role and blind:true');
        continue;
      }
      if (reviews.has(id)) {
        partialReasons.push(label + ' duplicate reviewer id: ' + id);
        continue;
      }
      if (validScores(review.scores, dims, label + ' reviewer ' + id, partialReasons)) {
        reviews.set(id, review.scores);
        roles.add(role);
      }
    }
  }
  if (reviews.size < 2) {
    partialReasons.push(label + ' needs two independent blind reviews with raw scores');
  }
  return reviews;
}

function screen(cands, meta = {}) {
  const warnings = [], partialReasons = [];
  if (!Array.isArray(cands)) { cands = []; partialReasons.push('candidates must be an array'); }
  // Pre-declared not-applicable dims only: meta.notApplicableDims
  // (aliases naDims) + reason. Undeclared missing dim = PARTIAL.
  const naRaw = meta.notApplicableDims ?? meta.naDims ?? [];
  const naDims = Array.isArray(naRaw) ? naRaw : [naRaw];
  for (const d of naDims)
    if (!Object.hasOwn(RUBRIC, d))
      partialReasons.push(`notApplicableDims contains unknown dim: ${JSON.stringify(d)}`);
  if (naDims.length && !(typeof meta.notApplicableReason === 'string'
      && meta.notApplicableReason.trim()))
    partialReasons.push('notApplicableDims requires notApplicableReason (pre-declared)');
  const applicable = Object.keys(RUBRIC).filter(k => !naDims.includes(k));
  if (!applicable.length) partialReasons.push('all rubric dims declared not-applicable');
  const seenIds = new Set(), roles = new Set();
  const rows = cands.map((c, ci) => {
    const id = c?.id;
    if (id === undefined || id === null || String(id).trim() === '')
      partialReasons.push(`candidate[${ci}] missing id`);
    else if (seenIds.has(String(id)))
      partialReasons.push(`duplicate candidate id: ${id}`);
    else seenIds.add(String(id));
    const label = `candidate ${id ?? ci}`;
    const reviews = readCandidateReviews(c, applicable, label, partialReasons, roles);
    const ballots = [...reviews.values()];
    // Keep legacy aggregate scores readable as a provisional ranking.
    const scores = ballots.length
      ? Object.fromEntries(applicable.map(k => [k,
        ballots.reduce((sum, ballot) => sum + ballot[k], 0) / ballots.length]))
      : c?.scores;
    const hasScores = applicable.length > 0
      && (ballots.length > 0 || validScores(scores, applicable, label, partialReasons));
    const floorDim = hasScores
      ? applicable.reduce((a, b) => scores[b] < scores[a] ? b : a)
      : null;
    const disagreement = ballots.length >= 2 && applicable.length
      ? { dims: Object.fromEntries(applicable.map(k => [k, spread(ballots.map(s => s[k]))])),
        weighted: spread(ballots.map(s => weighted(s, applicable))) }
      : null;
    return { id: id ?? null, score: hasScores ? roundScore(weighted(scores, applicable)) : null,
      floorDim, floor: floorDim ? scores[floorDim] : 0, reviewers: [...reviews.keys()], disagreement };
  });
  const scored = rows.filter(r => r.score !== null);
  const ranked = scored.sort((a, b) => b.score - a.score);
  const mean = scored.length ? scored.reduce((a, r) => a + r.score, 0) / scored.length : null;
  const winner = ranked.find(r => r.floor >= 3.0) ?? null;
  if (cands.length !== 3)
    warnings.push(`candidate count ${cands.length} != 3 (default 3 candidates; fewer/more needs a stated reason)`);
  const reviewers = new Set(rows.flatMap(row => row.reviewers)).size;
  const submittedReviews = cands.flatMap(c => Array.isArray(c?.reviews) ? c.reviews : []);
  if (!cands.length) partialReasons.push('no candidates');
  const verdict = partialReasons.length ? 'PARTIAL'
    : winner ? 'SELECTED' : 'ALL_BELOW_FLOOR';
  const established = verdict === 'SELECTED' && !!winner && winner.score >= 3.5;
  return { ranking: ranked, winner,
    candidateMean: mean == null ? null : roundScore(mean),
    screeningGain: verdict === 'SELECTED' ? roundScore(winner.score - mean) : null,
    verdict, partialReasons, warnings, established,
    establishedNote: established ? 'winner >= 3.5: established'
      : verdict !== 'SELECTED' ? `verdict ${verdict}: not established`
      : 'winner < 3.5: not established (一稿未成立)',
    floorGate: winner ? 'OK' : 'ALL_BELOW_FLOOR',
    applicableDims: applicable, notApplicableDims: naDims,
    scorer: { reviewers, roles: [...roles],
      blind: submittedReviews.length > 0 && submittedReviews.every(review => review?.blind === true) } };
}
// Bypass / fake-mechanism check: two PNGs, MAD + changed fraction +
// mean difference. With --expect-change, changedFrac near zero means
// the mechanism under test changed nothing on screen: FAIL.
function diffMetrics(a, b, pixelThreshold = 8) {
  if (a.width !== b.width || a.height !== b.height)
    throw new Error(`diff size mismatch: ${a.width}x${a.height} vs ${b.width}x${b.height} (capture both at the same size)`);
  const n = a.width * a.height;
  let absSum = 0, changed = 0, maxDiff = 0;
  const meanA = [0, 0, 0], meanB = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let pixelMax = 0;
    for (let c = 0; c < 3; c++) {
      const va = a.rgb[i * 3 + c], vb = b.rgb[i * 3 + c];
      meanA[c] += va; meanB[c] += vb;
      const d = Math.abs(va - vb);
      absSum += d; if (d > pixelMax) pixelMax = d;
    }
    if (pixelMax > pixelThreshold) changed++;
    if (pixelMax > maxDiff) maxDiff = pixelMax;
  }
  const r4 = v => +v.toFixed(4), r2 = v => +v.toFixed(2);
  const mad = absSum / (n * 3);
  return { width: a.width, height: a.height, pixels: n, pixelThreshold,
    mad: r4(mad), madNorm: r4(mad / 255),
    changedFrac: r4(changed / n), changedPixels: changed, maxDiff,
    meanA: meanA.map(v => r2(v / n)), meanB: meanB.map(v => r2(v / n)),
    meanDiff: meanA.map((v, c) => r2((meanB[c] - v) / n)) };
}

/* ---------- CLI ---------- */
const [cmd, ...args] = process.argv.slice(2);
const jsonOut = args.includes('--json');
function emit(obj, lines) {
  if (jsonOut) console.log(JSON.stringify(obj, null, 2));
  else lines.forEach(l => console.log(l));
}
// --opt value | --opt=value | --flag | --optional [value]
// Unknown options are ignored for backward compatibility.
function parseArgs(list, spec) {
  const opts = {}, pos = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('=');
    const name = eq > 0 ? a.slice(2, eq) : a.slice(2);
    const val = eq > 0 ? a.slice(eq + 1) : undefined;
    if ((spec.flag || []).includes(name))
      opts[name] = val === undefined ? true : val !== 'false';
    else if ((spec.value || []).includes(name)) {
      opts[name] = val ?? list[++i];
      if (opts[name] === undefined) throw new Error(`option --${name} needs a value`);
    } else if ((spec.optional || []).includes(name)) {
      const next = list[i + 1];
      if (val !== undefined) opts[name] = val;
      else if (next && !next.startsWith('--') && !/\.png$/i.test(next)
          && (spec.optionalValueOk ? spec.optionalValueOk(name, next) : true))
        opts[name] = list[++i];
      else opts[name] = true;
    }
  }
  return { opts, pos };
}
const numOpt = (opts, name) => {
  if (opts[name] === undefined) return undefined;
  const v = Number(opts[name]);
  if (!Number.isFinite(v)) throw new Error(`option --${name} must be a number, got ${opts[name]}`);
  return v;
};
try {
  if (cmd === 'target' || cmd === 'form') {
    // form 主角实测:--hero-color rrggbb [--hero-tol 90] [--hero-width a-b]
    //   [--hero-share a-b] [--bleed] [--hero-series]; no hero in scene:
    //   --no-hero <reason> (reason required). Neither -> PARTIAL exit 1:
    //   an undeclared hero means the form gate did not run.
    // form ambient 复核:--ambient n [--strength n] [--bounce-fill]
    //   judged against the measured shadowWall tier band.
    // target MISS exits 1; --advisory downgrades target to exit 0.
    const { opts, pos } = parseArgs(args, {
      value: ['hero-color', 'hero-tol', 'hero-width', 'hero-share',
        'hero-box', 'ambient', 'strength'],
      flag: ['json', 'bleed', 'hero-series', 'advisory'],
      optional: ['no-hero', 'bounce-fill', 'foreground-ok'],
      optionalValueOk: (name, next) =>
        name !== 'bounce-fill' || /^(true|false|yes|no)$/i.test(next),
    });
    const file = pos[0];
    if (!file) throw new Error('usage: target|form <shot.png> [--hero-color rrggbb | --hero-box x0,y0,x1,y1 | --no-hero <reason>] [--hero-width a-b --hero-share a-b] [--ambient n --strength n --bounce-fill] [--advisory]');
    const heroHex = opts['hero-color']?.replace(/^#/, '');
    let heroBox = null;
    if (opts['hero-box'] !== undefined) {
      const p = String(opts['hero-box']).split(',').map(Number);
      if (p.length !== 4 || !p.every(Number.isFinite)
        || p.some(v => v < 0 || v > 1) || p[0] >= p[2] || p[1] >= p[3])
        throw new Error(`--hero-box must be x0,y0,x1,y1 normalized 0-1 with x0<x1 and y0<y1, got ${opts['hero-box']}`);
      heroBox = p;
    }
    const range = s => s ? s.split('-').map(Number) : null;
    const m = imageMetrics(decodePng(readFileSync(file)), {
      heroColor: heroHex ? [heroHex.slice(0, 2), heroHex.slice(2, 4), heroHex.slice(4, 6)] : null,
      heroTol: numOpt(opts, 'hero-tol') });
    const checks = targetVerdict(m);
    const layerSpread = Math.max(...m.layers.map(l => l.meanLstar))
      - Math.min(...m.layers.map(l => l.meanLstar));
    const formChecks = [
      ['subject share >=0.15 (hero readable)', m.subject.share >= 0.15, m.subject.share],
      ['edge density >=0.01 (silhouette detail)', m.edge >= 0.01, m.edge],
      ['value bands all present', m.bands.dark > 0.03 && m.bands.mid > 0.2 && m.bands.bright > 0.03,
        `${m.bands.dark}/${m.bands.mid}/${m.bands.bright}`],
      ['depth layers spread >=0.06', layerSpread >= 0.06, +layerSpread.toFixed(4)],
      ['background layer present (top edge>=0.02 or |top-mid L*|>=0.06)',
        m.layers[0].edge >= 0.02 || Math.abs(m.layers[0].meanLstar - m.layers[1].meanLstar) >= 0.06,
        `topEdge=${m.layers[0].edge} topL=${m.layers[0].meanLstar} midL=${m.layers[1].meanLstar}`]];
    // 前景无细节巨面门 (Autonomous8 T7 前景水面占半幅 B 回退 -0.5、
    // T4 B 机位埋坡前景坡面横贯): 自底连续低边缘带 >0.35 FAIL。
    // 设计负空间豁免须 --foreground-ok <理由> 显式声明并留档,
    // 无理由的 --foreground-ok 不豁免 (同 --no-hero 纪律)。
    const foregroundOkReason = typeof opts['foreground-ok'] === 'string'
      && opts['foreground-ok'].trim() ? opts['foreground-ok'].trim() : null;
    formChecks.push([
      'foreground low-detail plane <0.35 of frame'
        + (foregroundOkReason ? ` (waived: ${foregroundOkReason})` : ''),
      m.foreground.lowDetailShare < 0.35 || !!foregroundOkReason,
      m.foreground.lowDetailShare]);
    if (heroHex) {
      const hw = range(opts['hero-width']), hs = range(opts['hero-share']);
      formChecks.push(['hero present share>=0.005', m.hero.share >= 0.005, m.hero.share]);
      // 主体占幅带必填: 只测存在不测占幅 = 主体被前景挤成窄带也
      // PASS (T7 主体压成中部窄带)。declare 占幅带经 --hero-width
      // 或 --hero-share 至少给一个, 缺失 MISS。
      formChecks.push(['hero occupancy band declared (--hero-width or --hero-share)',
        !!(hw || hs), hw ? `width ${hw[0]}-${hw[1]}`
          : hs ? `share ${hs[0]}-${hs[1]}` : 'missing']);
      if (hw) formChecks.push([`hero bbox width ${hw[0]}-${hw[1]}`,
        m.hero.width >= hw[0] && m.hero.width <= hw[1], m.hero.width]);
      if (hs) formChecks.push([`hero pixel share ${hs[0]}-${hs[1]}`,
        m.hero.share >= hs[0] && m.hero.share <= hs[1], m.hero.share]);
      if (!opts.bleed)
        formChecks.push(['hero margin >=0.02 (not clipped)', (m.hero.margin ?? 0) >= 0.02, m.hero.margin]);
      const u = m.hero.uniqueness, series = !!opts['hero-series'];
      if (u) formChecks.push([series
        ? 'hero uniqueness (series: largest>=0.12, comps<=16, gridCells<=8, fill>=0.18)'
        : 'hero uniqueness (largestComp>=0.45, gridCells<=6, fill>=0.20)',
        series ? (u.largestCompShare >= 0.12 && u.compCount <= 16 && u.gridCells <= 8 && u.bboxFill >= 0.18)
               : (u.largestCompShare >= 0.45 && u.gridCells <= 6 && u.bboxFill >= 0.20),
        `largest=${u.largestCompShare} comps=${u.compCount} gridCells=${u.gridCells} fill=${u.bboxFill}`]);
    }
    if (heroBox) {
      // declared-box 对账（黄昏暖染同相场景的代理兜底，2026-12-20）：
      // 只核声明框几何与 declare 带的一致性，色相代理让位；像素级分离
      // 质量不在本门判定，见 subject-separation 门的 declared 框硬判。
      const bw = heroBox[2] - heroBox[0], bh = heroBox[3] - heroBox[1];
      const hw2 = range(opts['hero-width']), hs2 = range(opts['hero-share']);
      if (!heroHex) formChecks.push(['hero occupancy band declared (--hero-width or --hero-share)',
        !!(hw2 || hs2), hw2 ? `box width ${hw2[0]}-${hw2[1]}`
          : hs2 ? `box area ${hs2[0]}-${hs2[1]}` : 'missing']);
      if (hw2) formChecks.push([`hero box width (declared) ${hw2[0]}-${hw2[1]}`,
        bw >= hw2[0] && bw <= hw2[1], +bw.toFixed(4)]);
      if (hs2) formChecks.push([
        `hero box area >= share band low ${hs2[0]} (declared upper bound delegated)`,
        bw * bh >= hs2[0], +(bw * bh).toFixed(4)]);
      if (!opts.bleed) formChecks.push(['hero box margin >=0.02 (not clipped)',
        Math.min(heroBox[0], heroBox[1], 1 - heroBox[2], 1 - heroBox[3]) >= 0.02,
        +Math.min(heroBox[0], heroBox[1], 1 - heroBox[2], 1 - heroBox[3]).toFixed(4)]);
      formChecks.push(['hero color uniqueness (declared-box mode: delegated to subject-separation-gate)',
        true, 'delegated']);
    }
    // ambient / strength against measured shadowWall tier
    const ambient = numOpt(opts, 'ambient'), strength = numOpt(opts, 'strength');
    const bounceFill = opts['bounce-fill'] === true
      || /^(true|yes)$/i.test(String(opts['bounce-fill'] ?? ''));
    let ambientInfo = null;
    if (cmd === 'form' && (ambient !== undefined || strength !== undefined)) {
      const tier = SHADOW_TIERS[m.shadowWall.tier];
      ambientInfo = { tier: m.shadowWall.tier,
        shadowWallShare: m.shadowWall.largestDarkCompShare,
        ambient: ambient ?? null, ambientRange: tier.ambient,
        altAmbientRange: tier.alt || null, bounceFill,
        strength: strength ?? null, strengthRange: tier.strength };
      if (ambient !== undefined) {
        const inBand = ambient >= tier.ambient[0] && ambient <= tier.ambient[1];
        const altOk = !!tier.alt && bounceFill
          && ambient >= tier.alt[0] && ambient <= tier.alt[1];
        const bounceOk = tier.bounce !== 'mandatory' || bounceFill;
        formChecks.push([
          `ambient in ${m.shadowWall.tier} shadowWall band ${tier.ambient[0]}-${tier.ambient[1]}`
            + (tier.alt ? ` (or ${tier.alt[0]}-${tier.alt[1]} + bounceFill)` : '')
            + (tier.bounce === 'mandatory' ? ' + bounceFill mandatory' : ''),
          (inBand || altOk) && bounceOk,
          `ambient=${ambient} bounceFill=${bounceFill} shadowWall=${m.shadowWall.largestDarkCompShare}`]);
      }
      if (strength !== undefined)
        formChecks.push([
          `strength in ${m.shadowWall.tier} shadowWall band ${tier.strength[0]}-${tier.strength[1]}`,
          strength >= tier.strength[0] && strength <= tier.strength[1], strength]);
    }
    const noHeroReason = typeof opts['no-hero'] === 'string'
      && opts['no-hero'].trim() ? opts['no-hero'].trim() : null;
    const heroState = heroHex ? 'declared' : heroBox ? 'declared-box'
      : noHeroReason ? 'no-hero' : 'missing';
    const partial = cmd === 'form' && heroState === 'missing';
    const use = cmd === 'form'
      ? formChecks.map(([name, ok, value]) => ({ name, ok, value }))
      : checks;
    const miss = !use.every(c => c.ok);
    const verdict = partial ? 'PARTIAL' : miss ? 'CHECK' : 'PASS';
    emit({ file, metrics: m, checks: use, verdict,
        advisory: !!opts.advisory,
        gate: { hero: heroState, heroBox, noHeroReason, ambient: ambientInfo,
          foregroundOkReason } },
      [`${cmd} ${file} ${verdict}${opts.advisory ? ' (advisory)' : ''}`,
       ...(partial ? ['  PARTIAL: no --hero-color and no --no-hero <reason>: hero not declared, form gate did not run'] : []),
       JSON.stringify(m, null, 2),
       ...use.map(c => `  ${c.ok ? 'OK  ' : 'MISS'} ${c.name} = ${c.value}`)]);
    if (cmd === 'form' && (partial || miss)) process.exit(1);
    if (cmd === 'target' && miss && !opts.advisory) process.exit(1);
  } else if (cmd === 'lint') {
    if (args.includes('--self-test')) {
      // Negative controls: every bad sample must FAIL, every warn
      // sample must WARN without FAIL, every good sample must be clean.
      const bad = [
        "g.lineJoin=g.lineCap='round'\n(()=>{ draw() })()",
        'let gi=0; arr.forEach(()=>{ place(); // gi++; });',
        'ctx.fillStyle="#c8401e"; // base fill; ctx.fillRect(0,0,9,9);',
        'mesh.count=0; // si++; setCount();',
        'place(); // count = placed;',
        'place(); // x=1',
        'place(); // update(dt);',
        'items.forEach(() => { place(); // gi += 1; });',
        'const frag = `void main(){ #include <tonemapping_fragment> }`;', // lint-ok negative-control sample
        'const frag = `uniform float patch; void main(){ gl_FragColor = vec4(patch); }`;', // lint-ok negative-control sample
        'const frag = `varying vec2 vUv; float sample = 1.0; void main(){ gl_FragColor = vec4(sample); }`;', // lint-ok negative-control sample
        'const frag = `uniform sampler2D map; vec3 filter(vec2 uv){ return texture2D(map, uv).rgb; } void main(){ gl_FragColor = vec4(filter(vUv), 1.0); }`;', // lint-ok negative-control sample
        'const m = new THREE.MeshPhongMaterial({ color: 0xff0000 });',
        'const m = new THREE.MeshLambertMaterial({ color: 0xff0000 });',
        'mesh.count = placed;',
        'const m = new THREE.ShaderMaterial({ fragmentShader: frag });\nconst frag = `\n#include <tonemapping_fragment>\n`;\nconst c = new EffectComposer(renderer);',
      ];
      const warnBad = [
        'tex.repeat.set(4, 4);',
        "const c = document.createElement('canvas'); const g = c.getContext('2d'); g.fillRect(0,0,9,9); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const col = new THREE.Color(0xf06414); img.data[0] = col.r * 255;",
      ];
      const good = [
        "g.lineJoin=g.lineCap='round';\n(()=>{ draw() })()",
        'let gi=0; gi++; // counter increments per instance',
        '// note: value; see spec section 3',
        'const x=1; // lint-ok example: y++;',
        'const x = 1; // x=1 说明\nplace(); // place() 负责放置\ngi += step; // 累计 gi += step',
        "s=s.replace('#include <a>', '#include <a>\\nfloat x;').replace('#include <b>', '#include <b>');",
        "shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\\n#define WF_X 1');",
        'const frag = `\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n`;',
        'const frag = `uniform float sampleCount; vec3 patchColor; void main(){ gl_FragColor = vec4(patchColor, sampleCount); }`;',
        'const a = new THREE.MeshStandardMaterial({}); const b = new THREE.MeshPhysicalMaterial({}); const c = new THREE.MeshBasicMaterial({}); const d = new THREE.MeshDepthMaterial();',
        'mesh.count = Math.min(capacity, placed);\nmesh2.count = pts.length;',
        'tex.repeat.set(surfaceMeters[0] / tileMeters, surfaceMeters[1] / tileMeters);',
        'const m = new THREE.ShaderMaterial({ fragmentShader: frag });\nconst frag = `\n#include <tonemapping_fragment>\n`;',
        'const c = new EffectComposer(renderer); c.addPass(new OutputPass());',
        "const c = document.createElement('canvas'); const g = c.getContext('2d'); g.fillRect(0,0,9,9); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const col = new THREE.Color(0xf06414); img.data[0] = linearToSrgb(col.r) * 255;",
      ];
      const badResults = bad.map((t, i) => lintText(t, 'bad' + i));
      const warnResults = warnBad.map((t, i) => lintText(t, 'warn' + i));
      const goodResults = good.map((t, i) => lintText(t, 'good' + i));
      const missed = [
        ...badResults.flatMap((r, i) => r.fails.length ? [] : ['bad' + i]),
        ...warnResults.flatMap((r, i) =>
          r.warns.length && !r.fails.length ? [] : ['warn' + i]),
        ...goodResults.flatMap((r, i) =>
          !r.fails.length && !r.warns.length ? [] : ['good' + i]),
      ];
      const badFails = badResults.flatMap(r => r.fails);
      const goodFails = goodResults.flatMap(r => r.fails);
      const ok = missed.length === 0;
      emit({ verdict: ok ? 'PASS' : 'FAIL', badFails, goodFails,
          badWarns: warnResults.flatMap(r => r.warns),
          goodWarns: goodResults.flatMap(r => r.warns), missed },
        [`lint self-test ${ok ? 'PASS' : 'FAIL'} bad-caught=${bad.length - missed.filter(x => x.startsWith('bad')).length}/${bad.length} warn-caught=${warnBad.length - missed.filter(x => x.startsWith('warn')).length}/${warnBad.length} good-false=${goodFails.length}`,
         ...(missed.length ? ['  missed: ' + missed.join(', ')] : []),
         ...badFails.map(f => '  ' + f)]);
      process.exit(ok ? 0 : 1);
    }
    const files = args.filter(a => !a.startsWith('--'));
    if (!files.length) throw new Error('usage: lint <file...> | lint --self-test');
    let fails = [], warns = [];
    for (const f of files) {
      const r = lintText(readFileSync(f, 'utf8'), f);
      fails.push(...r.fails); warns.push(...r.warns);
    }
    emit({ verdict: fails.length ? 'FAIL' : 'PASS', fails, warns },
      [`lint ${fails.length ? 'FAIL' : 'PASS'} files=${files.length}`,
       ...fails.map(f => '  FAIL ' + f), ...warns.map(w => '  WARN ' + w)]);
    process.exit(fails.length ? 1 : 0);
  } else if (cmd === 'diff') {
    // diff <a.png> <b.png> [--expect-change [minChangedFrac]]
    //   [--pixel-threshold n]: MAD / changedFrac / mean difference.
    //   --expect-change with changedFrac under the threshold (default
    //   0.001) is a fake mechanism: FAIL exit 1.
    const { opts, pos } = parseArgs(args, {
      value: ['pixel-threshold'], flag: ['json'],
      optional: ['expect-change'],
      optionalValueOk: (name, next) => Number.isFinite(Number(next)),
    });
    if (pos.length < 2)
      throw new Error('usage: diff <a.png> <b.png> [--expect-change [minChangedFrac]] [--pixel-threshold n]');
    const d = diffMetrics(decodePng(readFileSync(pos[0])),
      decodePng(readFileSync(pos[1])),
      numOpt(opts, 'pixel-threshold') ?? 8);
    const expect = opts['expect-change'] !== undefined;
    const minChanged = expect
      ? (opts['expect-change'] === true ? 0.001 : Number(opts['expect-change']))
      : null;
    if (expect && !Number.isFinite(minChanged))
      throw new Error('--expect-change threshold must be a number');
    const fake = expect && d.changedFrac < minChanged;
    const verdict = fake ? 'FAIL' : expect ? 'PASS'
      : d.mad === 0 ? 'IDENTICAL' : 'DIFFERENT';
    emit({ a: pos[0], b: pos[1], ...d, expectChange: expect,
        minChangedFrac: minChanged, verdict },
      [`diff ${verdict} mad=${d.mad} changedFrac=${d.changedFrac} meanDiff=${JSON.stringify(d.meanDiff)} maxDiff=${d.maxDiff}`,
       ...(fake ? [`  FAIL fake mechanism: --expect-change but changedFrac ${d.changedFrac} < ${minChanged} (mechanism changed nothing on screen)`] : [])]);
    process.exit(fake ? 1 : 0);
  } else if (cmd === 'perf') {
    const s = JSON.parse(readFileSync(args.find(a => !a.startsWith('--')), 'utf8'));
    const v = perfVerdict(s);
    emit(v, [`perf ${v.verdict} tier=${v.tier} ratios=${JSON.stringify(v.ratios)}`,
      ...(v.probeCapture ? [`  probeCapture ms=${v.probeCapture.ms} simplify=${v.probeCapture.simplify} hideSmall=${v.probeCapture.hideSmall}`] : []),
      ...(v.errors || []).map(e => '  INVALID ' + e),
      ...(v.fails || []).map(f => '  FAIL ' + f),
      ...v.warnings.map(w => '  WARN ' + w),
      ...(v.degrade.length ? ['  degrade: ' + v.degrade.join(' -> ')] : [])]);
    process.exit(v.verdict === 'OVER' || v.verdict === 'INVALID' ? 1 : 0);
  } else if (cmd === 'candidates') {
    const c = JSON.parse(readFileSync(args.find(a => !a.startsWith('--')), 'utf8'));
    const v = screen(Array.isArray(c) ? c : c?.candidates || [],
      Array.isArray(c) ? {} : (c ?? {}));
    emit(v, [`candidates ${v.verdict} winner=${v.winner?.id} score=${v.winner?.score} mean=${v.candidateMean} gain=${v.screeningGain} established=${v.established}`,
      ...(v.established ? [] : ['  ' + v.establishedNote]),
      ...v.partialReasons.map(r => '  PARTIAL ' + r),
      ...(v.errors || []).map(e => '  INVALID ' + e),
      ...v.warnings.map(w => '  WARN ' + w),
      ...v.ranking.map(r => `  ${r.id} score=${r.score} floor=${r.floorDim}:${r.floor} reviewers=${r.reviewers.length} disagreement=${r.disagreement?.weighted ?? 'N/A'}`)]);
    process.exit(v.verdict === 'SELECTED' && v.established ? 0 : 1);
  } else {
    console.error('usage: first-draft-gate.mjs target|form <png> [--hero-color rrggbb|--hero-box x0,y0,x1,y1|--no-hero <reason>] [--ambient n --strength n --bounce-fill] [--advisory] | lint <files|--self-test> | diff <a.png> <b.png> [--expect-change [minChangedFrac]] | perf <stats.json> | candidates <scores.json> [--json]');
    process.exit(2);
  }
} catch (e) { console.error('error:', e.message); process.exit(2); }
