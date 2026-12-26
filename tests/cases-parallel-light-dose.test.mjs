// cases-parallel-light-dose 单测: node tests/cases-parallel-light-dose.test.mjs
// 数据=2026-12-26 parallel案例线8例实测亮度统计(mean/dark<0.08)。
import{lightDoseAudit,lightDoseBatch}
  from'../adapters/threejs/detail/cases-parallel-light-dose.js';
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};

// R0 skill臂:6/8平均亮度倒挂或暗部塌陷,门必须抓到大多数
const r0=[
 {id:'winter',bare:{mean:.250,dark:.240},skill:{mean:.262,dark:.321},original:{mean:.497,dark:.044}},
 {id:'mecha',bare:{mean:.602,dark:.112},skill:{mean:.599,dark:.118},original:{mean:.599,dark:.012}},
 {id:'alley',bare:{mean:.337,dark:.049},skill:{mean:.262,dark:.242},original:{mean:.380,dark:.069}},
 {id:'fishing',bare:{mean:.498,dark:.024},skill:{mean:.408,dark:.323},original:{mean:.514,dark:.005}},
 {id:'grip',bare:{mean:.218,dark:.282},skill:{mean:.129,dark:.589},original:{mean:.336,dark:.043}},
 {id:'recycling',bare:{mean:.366,dark:.107},skill:{mean:.345,dark:.103},original:{mean:.360,dark:.062}},
 {id:'bay',bare:{mean:.342,dark:.181},skill:{mean:.356,dark:.446},original:{mean:.436,dark:.082}},
 {id:'blindbox',bare:{mean:.746,dark:.020},skill:{mean:.634,dark:.031},original:{mean:.861,dark:.005}},
];
const b0=lightDoseBatch(r0);
ok('r0 batch denominator 8',b0.total===8);
ok('r0 most fail (<=2 pass)',b0.pass<=2);
ok('grip mean-inversion caught',
  b0.results.find(r=>r.id==='grip').fails.includes('mean-inversion'));
ok('bay dark-collapse caught despite mean ok',
  b0.results.find(r=>r.id==='bay').fails.includes('dark-collapse'));
ok('boost suggested >1 on fail',
  b0.results.find(r=>r.id==='grip').requiredBoost>1.5);

// P1补光后:平均亮度倒挂6/8→1/8(fishing残留)(暗部仍有残留,如实FAIL不放水)
const p1means=[.376,.648,.396,.458,.239,.470,.441,.760];
const p1=r0.map((r,i)=>({...r,skill:{mean:p1means[i],dark:r.skill.dark}}));
ok('p1 mean-inversion down to 1/8 (fishing residual)',
  lightDoseBatch(p1).results.filter(
    r=>r.fails.includes('mean-inversion')).length===1);

// 正例:skill更亮且暗部受控 → PASS,boost=1
const good=lightDoseAudit({bare:{mean:.34,dark:.05},
  skill:{mean:.44,dark:.05},original:{mean:.38,dark:.07}});
ok('good pass',good.verdict==='PASS'&&good.requiredBoost===1);

// 负对照:缺统计必FAIL不误放;夜景放宽slack可过
ok('missing stats fail',lightDoseAudit({}).verdict==='FAIL');
ok('night slack override',lightDoseAudit(
  {bare:{mean:.2,dark:.3},skill:{mean:.22,dark:.34},
   original:{mean:.3,dark:.05},originalDarkSlack:.32}).verdict==='PASS');

// 终版p3回归(2026-12-26合并迭代):打磨3轮后仍有4/8过不了本门
// (mecha/fishing/bay/blind-box)——门只在R1用不够,每轮必过。
// 本断言锁住"门抓得住终版病",若有人放宽阈值凑绿当场FAIL。
const p3=[
 ['winter',{mean:.2502,dark:.2402},{mean:.3549,dark:.1936},{mean:.4971,dark:.0442}],
 ['mecha',{mean:.6016,dark:.112},{mean:.5321,dark:.1269},{mean:.5985,dark:.0124}],
 ['alley',{mean:.3367,dark:.0491},{mean:.4439,dark:.0463},{mean:.3795,dark:.0691}],
 ['fishing',{mean:.4978,dark:.0236},{mean:.4511,dark:.2603},{mean:.5135,dark:.0052}],
 ['grip',{mean:.2182,dark:.2822},{mean:.2378,dark:.1754},{mean:.3358,dark:.0433}],
 ['recycling',{mean:.3658,dark:.1069},{mean:.4753,dark:.0143},{mean:.3603,dark:.0615}],
 ['bay',{mean:.342,dark:.1805},{mean:.448,dark:.2934},{mean:.4364,dark:.0818}],
 ['blindbox',{mean:.7464,dark:.0203},{mean:.7187,dark:.0241},{mean:.8605,dark:.005}]];
const p3fails=p3.filter(([,b,sk,o])=>lightDoseAudit({bare:b,skill:sk,original:o}).verdict==='FAIL')
  .map(([n])=>n);
ok('p3 final still 4/8 FAIL caught by gate',JSON.stringify(p3fails)===JSON.stringify(['mecha','fishing','bay','blindbox']));

console.log(`cases-parallel-light-dose: ${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
