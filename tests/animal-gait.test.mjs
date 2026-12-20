// animal-gait 纯函数核单测: node tests/animal-gait.test.mjs
import { GAITS, footfalls, slipCheck, bodyBob, neckPhase }
  from '../adapters/threejs/detail/animal-gait.js';
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const throws=f=>{let t=false;try{f();}catch{t=true;}return t;};

// ---- 相位表/占空比真值 ----
ok('quad duty table', GAITS.walk.duty===.65&&GAITS.trot.duty===.5
  &&GAITS.gallop.duty===.3&&GAITS.bound.duty===.35);
ok('footfalls walk order', JSON.stringify(footfalls('walk').map(f=>f.leg))
  ==='["LF","RF","LH","RH"]'&&footfalls('walk')[0].down===0
  &&footfalls('walk')[0].up===.65);
ok('footfalls unknown', footfalls('fly').verdict==='UNKNOWN');
ok('slipCheck verdicts', slipCheck(1,1).verdict==='GRIP'
  &&slipCheck(1.2,1).verdict==='SKATING');

// ---- 回归(2026-12-19 第2轮D组 §15.1):命名空间别名 quad.* ----
// 别名与裸键同对象(非副本);footfalls/bodyBob/neckPhase 两套键名都收;
// quad.gallop 的 bob 次数须为 1/周期(旧版按裸名判,前缀名误判 2 次);
// 未知步态 bodyBob/neckPhase 明确抛错(旧版 TypeError/静默)
ok('quad.* alias keys same object',
  ['walk','trot','gallop','bound'].every(k=>GAITS['quad.'+k]===GAITS[k]));
ok('quad.* footfalls == bare',
  JSON.stringify(footfalls('quad.walk'))===JSON.stringify(footfalls('walk'))
  &&JSON.stringify(footfalls('quad.trot'))===JSON.stringify(footfalls('trot')));
ok('quad.* bodyBob == bare incl gallop bob count',
  bodyBob('quad.gallop',.25,1)===bodyBob('gallop',.25,1)
  &&bodyBob('quad.bound',.25,1)===bodyBob('bound',.25,1)
  &&bodyBob('quad.walk',.25,1)===bodyBob('walk',.25,1));
ok('quad.* neckPhase == bare', neckPhase('quad.trot',.3)===neckPhase('trot',.3));
ok('unknown gait throws clear',
  throws(()=>bodyBob('leg.walk',0,1))&&throws(()=>neckPhase('fly',0)));

console.log(`animal-gait: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
