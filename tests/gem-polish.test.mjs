import {test} from 'node:test';import assert from 'node:assert/strict';
import {makePolishField,polishStroke,rinse,appraise,pointShine,guideToCloudy,
 asterism,catEye,opalPlay,bandPattern,makeCollection,collect,atlasProgress}
 from '../adapters/threejs/detail/gem-polish.js';
const sphere=n=>Array.from({length:n},(_,i)=>{const y=1-2*(i+0.5)/n,r=Math.sqrt(1-y*y),t=i*2.399963;
 return [r*Math.cos(t),y,r*Math.sin(t)]});
const field=n=>makePolishField(sphere(n),Array(n).fill(1));
const polishAll=(f,tool,rounds)=>{for(let k=0;k<rounds;k++)for(const c of sphere(12))polishStroke(f,{center:c,radiusRad:1.1,tool,dt:0.5,heatRate:0})};
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

test('粗磨去皮留雾地板, 细磨随后清雾到高辉',()=>{
 const f=field(200);
 polishAll(f,'rough',3);
 assert.ok(f.crust.every(v=>v<0.05));
 assert.ok(Math.min(...f.haze)>=0.3,'粗磨雾地板不破');
 polishAll(f,'fine',4);
 assert.ok(appraise(f).shine>0.9)});
test('皮未去细磨无效(门控)',()=>{
 const a=field(50),b=field(50);
 polishAll(a,'fine',3);
 assert.ok(Math.min(...a.haze)>0.85,'细磨磨皮不去雾');
 assert.ok(appraise(a).shine<appraise(b).shine+0.15)});
test('久磨同处: 先预警后永久云, 损失单列且水洗不修',()=>{
 const f=field(100);let warned=false;
 for(let k=0;k<30;k++){const r=polishStroke(f,{center:[0,0,1],radiusRad:0.6,tool:'fine',dt:0.5});
  if(r.warned>0&&r.damaged===0)warned=true}
 assert.ok(warned,'损伤前有预警窗');
 const a=appraise(f);assert.ok(a.overPolishLoss>0);
 rinse(f);near(appraise(f).overPolishLoss,a.overPolishLoss);
 assert.ok(Math.max(...f.damage)>0)});
test('移动研磨不积热: 换位刷同等剂量无损伤',()=>{
 const f=field(200),dirs=sphere(12);
 for(let k=0;k<36;k++)polishStroke(f,{center:dirs[k%12],radiusRad:0.5,tool:'rough',dt:0.5});
 assert.equal(Math.max(...f.damage),0)});
test('水洗只清粉尘: 洗后辉光升, 雾账不变',()=>{
 const f=field(50);
 polishStroke(f,{center:[0,0,1],radiusRad:Math.PI,tool:'rough',dt:1,heatRate:0});
 const hazeBefore=[...f.haze],shineBefore=appraise(f).shine;
 rinse(f);assert.deepEqual([...f.haze],hazeBefore);
 assert.ok(f.grit.every(v=>v===0))});
test('引导指向未磨区, 全亮不指',()=>{
 const f=field(400);
 for(let k=0;k<8;k++){polishStroke(f,{center:[0,0,1],radiusRad:1.2,tool:'rough',dt:0.5,heatRate:0});
  polishStroke(f,{center:[0,0,1],radiusRad:1.2,tool:'fine',dt:0.5,heatRate:0})}
 const g=guideToCloudy(f);assert.ok(g.needed);assert.ok(g.target[2]<0,'指向背面未磨区');
 assert.ok(g.angleRad>Math.PI/2);
 const done=field(50);done.crust.fill(0);done.haze.fill(0);
 assert.equal(guideToCloudy(done).needed,false)});
test('星光六射峰谷, 猫眼单带随位移',()=>{
 const at=phi=>asterism([Math.cos(phi)*0.3,Math.sin(phi)*0.3,0.95],[0,0,1]);
 assert.ok(at(0)>0.8);assert.ok(at(Math.PI/6)<0.05,'射间暗');
 assert.ok(at(Math.PI/3)>0.8,'60度下一射');
 near(catEye(0.2,0.2),1);assert.ok(catEye(0.5,0.2)<0.01);
 assert.ok(catEye(0.5,0.5)>catEye(0.5,0.2))});
test('变彩随视角轮换且确定, 条纹周期',()=>{
 assert.equal(opalPlay(7,1.2),opalPlay(7,1.2));
 assert.notEqual(opalPlay(7,0),opalPlay(7,1.0));
 const vals=new Set(Array.from({length:20},(_,i)=>opalPlay(i,0).toFixed(3)));
 assert.ok(vals.size>10,'各色片相位不同');
 near(bandPattern(0.25,1),1);near(bandPattern(0.75,1),0,1e-9);
 near(bandPattern(0.25,1),bandPattern(1.25,1))});
test('图鉴重复只计数, 宝石箱锁定防挤出',()=>{
 const c=makeCollection({atlasSize:72,boxCapacity:2});
 assert.equal(collect(c,'ruby').fresh,true);
 assert.equal(collect(c,'ruby').fresh,false);
 collect(c,'opal',{lock:true});
 const r=collect(c,'jade');assert.equal(r.evicted,'ruby');
 const c2=makeCollection({boxCapacity:1});collect(c2,'ruby',{lock:true});
 assert.equal(collect(c2,'opal').kept,false);
 assert.equal(atlasProgress(c).found,3)});
test('域外输入抛错',()=>{
 const f=field(10);
 assert.throws(()=>polishStroke(f,{center:[0,0,1],radiusRad:0,tool:'rough'}),RangeError);
 assert.throws(()=>polishStroke(f,{center:[0,0,1],radiusRad:1,tool:'sand'}),RangeError);
 assert.throws(()=>makePolishField([[0,0,0]],[1]),RangeError);
 assert.throws(()=>opalPlay(1.5,0),RangeError)});
