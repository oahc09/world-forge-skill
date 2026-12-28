import {test} from 'node:test';import assert from 'node:assert/strict';
import {parseGLB,buildGLB,admitExtensions,auditLight,punctualAttenuation,
 spotConeFactor,punctualIlluminance,pointCandelaFromLumens,spotCandelaFromLumens,
 dequantizeNormalized,normalizedErrorBound,rangeQuantizationError,
 auditInstancing,validateAnimationPointer,auditCompressionDeclarations,
 auditOtherDeclarations,auditFileLevel,classifyUri,EXTENSION_TIERS}
 from '../adapters/threejs/detail/gltf-extensions.js';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

test('GLB 往返: JSON 空格填充/BIN 零填充/4 对齐, 解析回原样',()=>{
 const bin=new Uint8Array([1,2,3,4,5]); // 5B 须补 3 零
 const bytes=buildGLB({asset:{version:'2.0'}},bin);
 assert.equal(bytes.length%4,0);
 const invalid=bytes.slice();
 invalid[invalid.indexOf(97,20)]=255; // JSON 键内的非法 UTF-8 不可被替换后放行
 assert.equal(parseGLB(invalid).ok,false);
 const r=parseGLB(bytes);
 assert.equal(r.ok,true,r.issues.join(';'));
 assert.equal(r.version,2);assert.equal(r.json.asset.version,'2.0');
 assert.deepEqual(r.chunks.map(c=>c.type),['JSON','BIN']);
 assert.equal(r.bin.length,8);assert.deepEqual([...r.bin.slice(0,5)],[1,2,3,4,5]);
 assert.deepEqual([...r.bin.slice(5)],[0,0,0])});
test('GLB 负对照: 坏 magic 必须拒, length 不符/JSON 非首块审计报错',()=>{
 const good=buildGLB({asset:{version:'2.0'}},null);
 const bad=new Uint8Array(good);bad[0]=0x58;
 assert.throws(()=>parseGLB(bad),/magic/);
 const trunc=new Uint8Array(good);new DataView(trunc.buffer).setUint32(8,9999,true);
 assert.equal(parseGLB(trunc).ok,false);
 assert.throws(()=>parseGLB(new Uint8Array(4)),/太短/)});
test('准入: required 缺失拒载, used 缺失只降级, required⊄used 报错',()=>{
 const g={extensionsUsed:['KHR_draco_mesh_compression','KHR_xmp_json_ld'],
   extensionsRequired:['KHR_draco_mesh_compression']};
 const no=admitExtensions(g,['KHR_xmp_json_ld']);
 assert.equal(no.ok,false);assert.deepEqual(no.reject,['KHR_draco_mesh_compression']);
 const deg=admitExtensions(g,['KHR_draco_mesh_compression']);
 assert.equal(deg.ok,true);assert.deepEqual(deg.degrade,['KHR_xmp_json_ld']);
 const broken=admitExtensions({extensionsUsed:[],extensionsRequired:['X']},['X']);
 assert.ok(broken.issues.length);assert.equal(broken.ok,false);
 assert.match(broken.verdict,/^REJECT/);
 assert.equal(admitExtensions({extensionsUsed:'X'},['X']).ok,false)});
test('点光衰减: 纯 1/d², range 窗口平滑到零, 量测曲线单调',()=>{
 near(punctualAttenuation(1),1);near(punctualAttenuation(2),0.25);
 near(punctualAttenuation(10),0.01);
 near(punctualAttenuation(5,10),(1-0.5**4)/25);
 near(punctualAttenuation(10,10),0);near(punctualAttenuation(20,10),0);
 let prev=Infinity;
 for(const d of[0.5,1,2,4,8]){const a=punctualAttenuation(d,10);
  assert.ok(a<prev);prev=a}
 assert.throws(()=>punctualAttenuation(0),/distance/)});
test('spot 锥: 内锥全亮/外锥外全暗/中点 t², 灯审计负对照',()=>{
 const inner=0.2,outer=0.6;
 near(spotConeFactor(Math.cos(0.1),inner,outer),1);
 near(spotConeFactor(Math.cos(0.7),inner,outer),0);
 const mid=Math.cos((inner+outer)/2);
 const t=(mid-Math.cos(outer))/(Math.cos(inner)-Math.cos(outer));
 near(spotConeFactor(mid,inner,outer),t*t);
 assert.equal(auditLight({type:'directional',intensity:3,range:5}).ok,false);
 assert.equal(auditLight({type:'spot',spot:{innerConeAngle:0.6,outerConeAngle:0.2}}).ok,false);
 assert.equal(auditLight({type:'point'}).unit,'candela');
 assert.equal(auditLight({type:'directional'}).unit,'lux')});
test('照度与单位换算: directional 不衰减, 点光 cd/d², lumens 换算',()=>{
 near(punctualIlluminance({type:'directional',intensity:100000},999),100000);
 near(punctualIlluminance({type:'point',intensity:100},2),25);
 near(punctualIlluminance({type:'spot',intensity:100,spot:{innerConeAngle:0,outerConeAngle:0.5}},2,1),25);
 near(pointCandelaFromLumens(4*Math.PI),1);
 near(spotCandelaFromLumens(2*Math.PI*(1-Math.cos(0.5)),0.5),1);
 assert.throws(()=>punctualIlluminance({type:'spot',intensity:1},2),/cosTheta/)});
test('量化: normalized 反量化/误差界, 区间量化误差随 bits 减半',()=>{
 near(dequantizeNormalized(255,5121),1);near(dequantizeNormalized(0,5121),0);
 near(dequantizeNormalized(-128,5120),-1); // 负端钳 -1
 near(dequantizeNormalized(127,5120),1);
 near(normalizedErrorBound(5121).maxError,1/510);
 near(normalizedErrorBound(5123).maxError,1/131070);
 const e8=rangeQuantizationError(-1,1,8),e16=rangeQuantizationError(-1,1,16);
 assert.ok(e16.maxError<e8.maxError/200);
 assert.throws(()=>dequantizeNormalized(1,5126),/componentType/)});
test('instancing 审计: count 一致才过, 类型/前缀负对照',()=>{
 const acc=[{type:'VEC3',count:100},{type:'VEC4',count:100},{type:'SCALAR',count:99}];
 assert.equal(auditInstancing({attributes:{TRANSLATION:0,ROTATION:1}},acc).instanceCount,100);
 assert.equal(auditInstancing({attributes:{TRANSLATION:0,_ID:2}},acc).ok,false);
 assert.equal(auditInstancing({attributes:{ROTATION:0}},acc).ok,false);
 assert.equal(auditInstancing({attributes:{}},acc).ok,false)});
test('animation_pointer: 合法路径过, 越界/坏转义/未知根拒',()=>{
 const g={nodes:[{},{}]};
 assert.equal(validateAnimationPointer('/nodes/1/rotation',g).ok,true);
 assert.equal(validateAnimationPointer('/extensions/KHR_lights_punctual/lights/0/intensity',g).ok,true);
 assert.equal(validateAnimationPointer('/nodes/9/rotation',g).ok,false);
 assert.equal(validateAnimationPointer('/nodes/0/bogus',g).ok,false);
 assert.equal(validateAnimationPointer('nodes/0/rotation',g).ok,false);
 assert.equal(validateAnimationPointer('/nodes/~2/rotation',g).ok,false)});
test('压缩声明审计: 只审结构明报 BLOCKED, 不假装解码',()=>{
 const g={meshes:[{primitives:[{extensions:{KHR_draco_mesh_compression:
   {bufferView:0,attributes:{POSITION:0}}}}]}],
  bufferViews:[{extensions:{EXT_meshopt_compression:
   {buffer:0,byteLength:10,byteStride:12,count:3,mode:'ATTRIBUTES',filter:'COLOR'}}}],
  textures:[{extensions:{KHR_texture_basisu:{source:0}}},
            {extensions:{EXT_texture_webp:{source:1}}},
            {extensions:{MSFT_texture_dds:{}}}]};
 const r=auditCompressionDeclarations(g);
 assert.equal(r.length,5);
 assert.ok(r[0].decoder.includes('BLOCKED'));
 assert.ok(r[1].issues.some(s=>s.includes('COLOR')));
 assert.ok(r[2].decoder.includes('BLOCKED'));
 assert.ok(r[4].issues.length)});
test('其余声明+文件级: visibility/xmp/ibl/gaussian/3dtiles, URI/target/asset',()=>{
 const g={asset:{version:'2.0',generator:'test',copyright:'c'},extras:{a:1},
  nodes:[{extensions:{KHR_node_visibility:{visible:false}}}],
  extensions:{KHR_xmp_json_ld:{packets:[{}]},
    EXT_lights_image_based:{lights:[{}]},
    EXT_structural_metadata:{propertyTables:[{}]}},
  meshes:[{primitives:[{mode:0,extensions:{KHR_gaussian_splatting:{},
    EXT_mesh_features:{featureIds:[{}]}}}]}],
  bufferViews:[{target:34962},{target:34963},{target:999}],
  buffers:[{uri:'data:application/octet-stream;base64,AA=='}],
  images:[{uri:'tex/a%20b.png'},{uri:'https://x.example/a.png'}]};
 const other=auditOtherDeclarations(g);
 assert.equal(other.find(o=>o.ext==='KHR_node_visibility').visible,false);
 assert.ok(other.some(o=>o.ext==='EXT_mesh_features'));
 const f=auditFileLevel(g);
 assert.deepEqual(f.bvTargets.slice(0,2),['ARRAY_BUFFER','ELEMENT_ARRAY_BUFFER']);
 assert.equal(f.ok,false); // target 999 非法
 assert.equal(f.uris[0].kind,'data-uri');assert.equal(f.uris[1].kind,'relative');
 assert.equal(f.uris[2].kind,'absolute-url');assert.equal(f.hasExtras,true);
 assert.equal(classifyUri(undefined).kind,'none')});
test('档位登记完整: 任务分母逐个在表, 压缩类标拒载',()=>{
 for(const n of['KHR_lights_punctual','KHR_draco_mesh_compression',
  'EXT_meshopt_compression','KHR_texture_basisu','EXT_texture_webp',
  'MSFT_texture_dds','KHR_mesh_quantization','EXT_mesh_gpu_instancing',
  'KHR_node_visibility','KHR_animation_pointer','KHR_xmp_json_ld',
  'EXT_lights_image_based','KHR_gaussian_splatting',
  'EXT_structural_metadata','EXT_mesh_features','KHR_materials_variants'])
  assert.ok(EXTENSION_TIERS[n],n+' 缺登记');
 assert.equal(EXTENSION_TIERS.KHR_draco_mesh_compression.tier,'reject');
 assert.equal(EXTENSION_TIERS.MSFT_texture_dds.status,'vendor');
 assert.equal(EXTENSION_TIERS.EXT_structural_metadata.status,'3d-tiles')});
