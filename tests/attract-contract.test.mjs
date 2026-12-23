// attract-contract 纯核单测: 相位/watchdog/接管/demo同规则/
// 覆盖窗/bot分离/种子账。判据=解析真值/负对照。
// node tests/attract-contract.test.mjs
import { attractPhase, watchdogVerdict, takeoverAudit, demoRulesAudit,
  mechanismCoverage, botSeparationVerdict, seedSearchAudit }
  from '../adapters/threejs/detail/attract-contract.js';
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : (fail++, console.log('FAIL', n, e)); };
const throws = (n, fn) => { try { fn(); ok(n, false, 'no throw'); } catch { ok(n, true); } };

{
  const a = attractPhase({ now: 100, lastInputAt: null, idleReturnSec: 10, attractLoopSec: 60 });
  ok('never input attract', a.phase === 'attract' && a.inputSource === 'bot' && a.loopT === 40);
  const p = attractPhase({ now: 100, lastInputAt: 95, idleReturnSec: 10, attractLoopSec: 60 });
  ok('recent input play', p.phase === 'play' && p.returnInSec === 5 && p.loopT === null);
  const r = attractPhase({ now: 100, lastInputAt: 90, idleReturnSec: 10, attractLoopSec: 60 });
  ok('idle boundary returns', r.phase === 'attract');
  throws('future input', () => attractPhase({ now: 1, lastInputAt: 2, idleReturnSec: 10, attractLoopSec: 60 }));
  throws('NaN now', () => attractPhase({ now: NaN, idleReturnSec: 10, attractLoopSec: 60 }));
}
{
  ok('watchdog pass', watchdogVerdict([{ t: 0, progress: 0 }, { t: 3, progress: 1 }, { t: 6, progress: 2 }], 6).pass);
  const stall = watchdogVerdict([{ t: 0, progress: 0 }, { t: 2, progress: 1 }, { t: 20, progress: 1 }], 6);
  ok('watchdog catches tail stall', !stall.pass && stall.maxStallSec === 18);
  const mid = watchdogVerdict([{ t: 0, progress: 0 }, { t: 10, progress: 0 }, { t: 11, progress: 1 }], 6);
  ok('watchdog catches mid stall', !mid.pass && mid.stalls[0].durSec === 11);
  throws('watchdog unordered', () => watchdogVerdict([{ t: 2, progress: 0 }, { t: 1, progress: 1 }], 6));
}
{
  ok('takeover clean', takeoverAudit({ score: 10, inputSource: 'bot' }, { score: 10, inputSource: 'player' }).pass);
  const dirty = takeoverAudit({ score: 10, inputSource: 'bot' }, { score: 0, inputSource: 'player' });
  ok('takeover catches reset', !dirty.pass && dirty.issues[0].key === 'score');
}
{
  ok('demo same rules', demoRulesAudit({ enemySpeed: 1, lives: 3 }, { enemySpeed: 1, lives: 3 }).pass);
  const cheat = demoRulesAudit({ enemySpeed: 1 }, { enemySpeed: 0.5 });
  ok('demo cheat caught', !cheat.pass && cheat.undeclared[0].key === 'enemySpeed');
  const declared = demoRulesAudit({ enemySpeed: 1 }, { enemySpeed: 0.5 },
    [{ key: 'enemySpeed', reason: 'tutorial pacing, declared' }]);
  ok('demo declared diff ok', declared.pass && declared.declaredDiffs.length === 1);
  throws('declared needs reason', () => demoRulesAudit({ a: 1 }, { a: 2 }, [{ key: 'a' }]));
}
{
  const cov = mechanismCoverage(
    [{ mechanism: 'jump', t: 5 }, { mechanism: 'dash', t: 70 }, { mechanism: 'jump', t: 2 }],
    ['jump', 'dash', 'boss'], 60);
  ok('coverage missing+late', !cov.pass && cov.missing[0] === 'boss' && cov.late[0].mechanism === 'dash');
  ok('coverage pass', mechanismCoverage([{ mechanism: 'a', t: 1 }], ['a'], 60).pass);
}
{
  ok('bot separation pass', botSeparationVerdict(
    [{ name: 'easy', score: 10 }, { name: 'mid', score: 30 }, { name: 'hard', score: 55 }], 5).pass);
  const flat = botSeparationVerdict([{ name: 'easy', score: 30 }, { name: 'hard', score: 31 }], 5);
  ok('bot separation catches flat', !flat.pass && flat.issues.length === 1);
  ok('bot inverted caught', !botSeparationVerdict([{ score: 50 }, { score: 20 }], 0).pass);
}
{
  const s = seedSearchAudit([{ seed: 1, ok: true }, { seed: 2, ok: false, note: 'stuck' }, { seed: 3, ok: true }]);
  ok('seed audit', !s.pass && s.failures[0].seed === 2 && Math.abs(s.passRate - 2 / 3) < 1e-9);
  throws('duplicate seed', () => seedSearchAudit([{ seed: 1, ok: true }, { seed: 1, ok: true }]));
}
console.log(`attract-contract: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
