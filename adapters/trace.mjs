// Local task receipts. Host selection is reported by the caller, never inferred from a file read.
import {appendFileSync,existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const skill=readFileSync(new URL('../SKILL.md',import.meta.url));
export const entry={name:'world-forge',version:skill.toString().match(/^  version: "?([^"\s]+)/m)?.[1],
  sha256:createHash('sha256').update(skill).digest('hex')};
const file=dir=>join(dir,'events.jsonl');
const rows=dir=>readFileSync(file(dir),'utf8').trim().split(/\r?\n/).map((line,i)=>{
  const row=JSON.parse(line);
  if(row.seq!==i+1||!row.stage||!Number.isFinite(Date.parse(row.at)))throw Error('invalid event '+(i+1));
  return row;
});
const token=s=>typeof s==='string'&&/^[\w.-]{1,80}$/.test(s);
function append(dir,stage,detail,seq){
  appendFileSync(file(dir),JSON.stringify({runId:basename(dir),seq,stage,at:new Date().toISOString(),detail})+'\n');
}
export function start(mode,base='.world-forge',source='caller'){
  if(!['explicit','natural','unknown','script'].includes(mode))throw Error('invalid mode');
  mkdirSync(base,{recursive:true});
  const dir=mkdtempSync(join(resolve(base),'run-'+new Date().toISOString().slice(0,10)+'-'));
  append(dir,'entry',{...entry,mode,source},1);
  return dir;
}
function checkTier(tier,reason){
  if(tier==='Lite'&&!token(reason))throw Error('Lite requires --tier-reason <code>, otherwise use Standard');
}
export function update(dir,stage,a,b,options={}){
  const events=rows(dir),last=events.at(-1);
  if(events[0].stage!=='entry'||events[0].runId!==basename(resolve(dir))||last.stage==='end')
    throw Error('not an open task trace');
  if(stage==='route'&&last.stage==='entry'&&token(a)&&['Lite','Standard','Pro'].includes(b))
  {
    checkTier(b,options.tierReason);
    if(options.engine!==undefined&&!token(options.engine))throw Error('invalid engine');
    append(dir,stage,{prototype:a,tier:b,engine:options.engine,tierReason:options.tierReason,design:options.design||undefined},events.length+1);
  }
  else if(stage==='end'&&['DONE','PARTIAL','FAIL','BLOCKED'].includes(a)&&token(b)){
    const route=events[1]?.detail;
    const bypass=options.bypass;
    if(bypass!==undefined&&!token(bypass))throw Error('invalid bypass code');
    if(events[0].detail.source==='caller'&&['PARTIAL','DONE'].includes(a)&&!route?.design){
      const summary=report(dir);
      const task=summary.runs[0];
      if(!route||summary.errors.length)throw Error('missing route or corrupt trace');
      if(task.failed)throw Error('failed gates: repair and retest or close FAIL/BLOCKED');
      if(route.engine==='threejs'&&(!task.verified||bypass||summary.open>1))
        throw Error('Three.js production required: use produceStatic/produce or close BLOCKED');
      if(!task.production&&!bypass)throw Error('use produce({out:D,...}) or end D PARTIAL <reason> --bypass <code>');
      if(a==='DONE'&&(bypass||!task.verified||summary.open>1||task.failed))
        throw Error('incomplete production, use PARTIAL or FAIL');
    }
    append(dir,stage,{status:a,reason:b,bypass},events.length+1);
  }
  else throw Error('invalid stage, state or arguments');
}


export function launch(mode,prototype,tier='Standard',base,design=false,tierReason,engine){
  checkTier(tier,tierReason);
  if(!token(prototype)||!['Lite','Standard','Pro'].includes(tier))throw Error('invalid route');
  const dir=start(mode,base);
  update(dir,'route',prototype,tier,{design,tierReason,engine});
  if(design)update(dir,'end','DONE','design-only');
  return dir;
}

// A backfill never counts as successful initial activation.
export function taskTrace(out,route,origin){
  if(existsSync(file(out))){
    const e=rows(out),first=e[0],r=e[1]?.detail;
    if(e.length<2||e.slice(2).some(x=>x.stage!=='shot')||e[1]?.detail.design||first.stage!=='entry'||e[1].stage!=='route'||
       e.some(x=>x.runId!==basename(resolve(out)))||first.detail.sha256!==entry.sha256||
       !token(r?.prototype)||!['Lite','Standard','Pro'].includes(r.tier)||
       (route&&(r.prototype!==route.prototype||r.tier!==route.tier)))
      throw Error('trace closed, invalid, version or route mismatch');
    return {dir:resolve(out),source:first.detail.source,mode:first.detail.mode,owned:false};
  }
  if(route)checkTier(route.tier,route.tierReason);
  const dir=start('unknown',out,origin);
  if(route&&token(route.prototype)&&['Lite','Standard','Pro'].includes(route.tier))
    update(dir,'route',route.prototype,route.tier,{tierReason:route.tierReason});
  return {dir,source:origin,mode:'unknown',owned:true};
}

// Only traced verify --shot runs provide frame evidence outside production.
export function recordShot(dir,path,phase,change,verdict,items){
  if(!existsSync(file(dir)))throw Error('missing task trace');
  taskTrace(dir,null,'verify-backfill');
  const events=rows(dir);
  if(!['gray','candidate'].includes(phase))throw Error('invalid --trace-stage');
  const gray=events.findLast(e=>e.stage==='shot'&&e.detail.phase==='gray')?.detail;
  const unresolved=new Set(gray?.unresolved??[]);
  if(phase==='candidate'&&(unresolved.size||['FAIL','BLOCKED'].includes(gray?.verdict)))
    throw Error('gray failed: repair structure and retest gray before candidate');
  if(phase==='gray')for(const {name,status} of items){
    if(['FAIL','BLOCKED'].includes(status))unresolved.add(name);
    else if(status==='PASS'){
      unresolved.delete(name);
      // With --density, verify replaces the shot gate and uses the measured edge.
      if(name==='density-gate:explicit')unresolved.delete('density-gate:shot');
    }
  }
  const digest=createHash('sha256').update(readFileSync(path)).digest('hex');
  const prev=events.findLast(e=>e.stage==='shot'&&e.detail.phase===phase)?.detail;
  if(change!=null&&(!token(change)||change.startsWith('--')||!prev||prev.digest===digest))
    throw Error('--repair-code requires a changed frame and previous shot of same stage');
  append(dir,'shot',{phase,digest,previous:prev?.digest,change,verdict,unresolved:[...unresolved],
    gates:items.filter(i=>i.layer==='L1').map(({name,status})=>({name,status}))},events.length+1);
}

// Each host observation must refer to its own isolated task directory.
export function auditHost(cases){
  if(!Array.isArray(cases)||!cases.length)throw Error('host observations required');
  const seen=new Set(),ids=new Set();
  const results=cases.map(({session,skillRead,base,expectedTrace,mode})=>{
    if(!session||!base||typeof skillRead!=='boolean'||seen.has(session))throw Error('invalid host observation');
    seen.add(session);
    const r=existsSync(base)?report(base):{runs:[],errors:[]};
    const tasks=r.runs.filter(t=>t.caseId===undefined),t=tasks[0];
    let status;
    if(r.errors.length)status='CORRUPT';
    else if(!skillRead)status=r.runs.length?'UNEXPECTED_TRACE':expectedTrace?'MISSED_TRIGGER':'NO_TRIGGER';
    else if(!t)status='MISSING';
    else if(tasks.length!==1||ids.has(t.runId))status='AMBIGUOUS';
    else if(t.source!=='caller')status='BACKFILLED';
    else if(!t.route||t.status==='OPEN'||!t.reason||t.mode==='unknown')status='INCOMPLETE';
    else if(mode&&mode!==t.mode)status='WRONG_MODE';
    else status='RECORDED';
    if(t)ids.add(t.runId);
    return {session,skillRead,runId:t?.runId,status,execution:t?.execution,productionVerified:t?.verified,bypass:t?.bypass,issues:t?.issues,unexpected:expectedTrace===false&&skillRead};
  });
  const loaded=results.filter(t=>t.skillRead).length;
  const recorded=results.filter(t=>t.status==='RECORDED').length;
  const missing=results.filter(t=>t.status==='MISSING').length;
  const backfilled=results.filter(t=>t.status==='BACKFILLED').length;
  return {loaded,recorded,missing,backfilled,missRate:loaded?missing/loaded:null,
    completeRate:loaded?recorded/loaded:null,
    ok:results.every(t=>!t.unexpected&&['NO_TRIGGER','RECORDED'].includes(t.status)),results};
}

export function report(base='.world-forge'){
  const runs=[],failures=new Map(),errors=[];
  function visit(dir,depth){
    if(existsSync(file(dir))){
      try{
        const events=rows(dir),first=events[0],last=events.at(-1);
        if(!['entry','trigger'].includes(first.stage)||events.some(r=>r.runId!==first.runId||r.caseId!==first.caseId||r.arm!==first.arm))
          throw Error('inconsistent events');
        const get=k=>events.find(e=>e.stage===k)?.detail;
        const gray=events.filter(e=>['gray','gray-retest'].includes(e.stage));
        const issues=new Set(gray.flatMap(e=>e.detail.failed.map(k=>'gray/'+k)));
        for(const g of get('verify')?.gates??[])
          if(['FAIL','BLOCKED'].includes(g.status))issues.add('verify/'+g.name);
        for(const shot of events.filter(e=>e.stage==='shot'))
          for(const name of shot.detail.unresolved??[])issues.add(shot.detail.phase+'/'+name);
        if(last.stage==='stop'&&last.detail.verdict==='BLOCKED')issues.add('blocked/'+(last.detail.phase??'unknown'));
        if(last.stage==='end'&&['FAIL','BLOCKED'].includes(last.detail.status))issues.add('entry/'+last.detail.reason);
        const run={dir,runId:first.runId,caseId:first.caseId,arm:first.arm,
          source:get('entry')?.source??get('trigger')?.source,mode:get('entry')?.mode??get('trigger')?.mode??'unknown',
          entryHash:get('entry')?.sha256??get('trigger')?.entry?.sha256,
          route:get('route')??get('trigger')?.route,started:first.at,
          durationMs:Date.parse(last.at)-Date.parse(first.at),lastStage:last.stage==='begin'?last.detail.phase:last.stage,
          status:last.stage==='end'?last.detail.status:last.stage==='stop'?last.detail.verdict:
            last.stage==='release-gray'?'GRAY_RELEASED':'OPEN',
          reason:last.detail.reason,phase:last.detail.phase,
          reads:events.filter(e=>e.stage==='read').length,
          adapters:[...new Set(events.filter(e=>e.stage==='render').flatMap(e=>
            Object.entries(e.detail.calls??{}).filter(([,n])=>n>0).map(([k])=>k)))],
          repairs:events.filter(e=>e.stage==='repair'||(e.stage==='shot'&&e.detail.change)).length,
          shots:events.filter(e=>e.stage==='shot').map(e=>e.detail),
          bypass:last.detail.bypass,verified:!!get('verify'),
          grayRecovered:gray.length>1&&gray[0].detail.failed.length>0&&!gray.at(-1).detail.failed.length,
          issues:[...issues]};
        for(const k of issues)failures.set(k,(failures.get(k)??0)+1);
        runs.push(run);
      }catch(e){errors.push({dir,error:e.name==='SyntaxError'?'invalid JSONL':e.message})}
    }
    if(depth<2)for(const d of readdirSync(dir,{withFileTypes:true}))
      if(d.isDirectory()&&/^(run|case)-/.test(d.name))visit(join(dir,d.name),depth+1);
  }
  visit(resolve(base),0);
  for(const t of runs.filter(r=>r.caseId===undefined)){
    const cases=runs.filter(c=>c.caseId!==undefined&&c.runId===t.runId&&resolve(c.dir,'..')===resolve(t.dir));
    t.production=cases.length>0;
    t.verified=cases.length>0&&cases.every(c=>c.verified&&c.adapters.length&&c.lastStage==='stop'&&c.status==='PARTIAL');
    t.failed=cases.some(c=>['FAIL','BLOCKED'].includes(c.status))||['gray','candidate'].some(phase=>{
      const last=t.shots.findLast(s=>s.phase===phase);
      return last?.unresolved?.length||['FAIL','BLOCKED'].includes(last?.verdict);
    });
    if(t.failed||t.bypass)t.verified=false;
    t.adapters=[...new Set(cases.flatMap(c=>c.adapters))];
    t.repairs+=cases.reduce((n,c)=>n+c.repairs,0);
    t.reads+=cases.reduce((n,c)=>n+c.reads,0);
    t.execution=t.route?.design?'DESIGN':t.bypass?'BYPASS':t.production?'PRODUCTION':'NO_PRODUCTION';
    if(t.production&&!t.verified)t.issues.push('production-incomplete');
    if(t.route?.tier==='Lite'&&!t.route.tierReason)t.issues.push('missing-tier-reason');
    if(!t.route?.design&&!t.production&&!t.bypass&&t.status!=='OPEN')t.issues.push('missing-production');
  }
  return {tasks:runs.filter(r=>r.caseId===undefined).length,cases:runs.filter(r=>r.caseId!==undefined).length,
    open:runs.filter(r=>r.status==='OPEN').length,grayRecovered:runs.filter(r=>r.grayRecovered).length,
    failures:Object.fromEntries([...failures].sort((a,b)=>b[1]-a[1])),errors,runs};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [, ,cmd,x,y,z]=process.argv;
  try{
    const option=name=>{
      const i=process.argv.indexOf(name,3);
      if(i<0)return;
      const value=process.argv[i+1];
      if(!token(value)||value.startsWith('--'))throw Error('invalid '+name);
      return value;
    };
    if(cmd==='start')console.log(start(x,y));
    else if(cmd==='launch'||cmd==='design')console.log(launch(x,y,z,process.argv[6]?.startsWith('--')?undefined:process.argv[6],cmd==='design',option('--tier-reason'),option('--engine')));
    else if(cmd==='audit'){
      const r=auditHost(JSON.parse(readFileSync(x,'utf8')).cases);
      console.log(JSON.stringify(r,null,2));
      if(!r.ok)process.exitCode=1;
    }
    else if(cmd==='route'||cmd==='end')update(x,cmd,y,z,{engine:option('--engine'),tierReason:option('--tier-reason'),bypass:option('--bypass')});
    else if(cmd==='report'){
      const r=report(x);
      console.log(JSON.stringify(r,null,2));
      if(r.errors.length||!r.runs.length)process.exitCode=1;
    }else throw Error('usage: trace.mjs launch|design <mode> <prototype> <tier> [base] [--engine threejs] [--tier-reason code] | audit <host.json> | start <mode> [base] | route <dir> <prototype> <tier> | end <dir> <status> <reason> [--bypass code] | report [dir]');
  }catch(e){console.error(e.message);process.exitCode=2}
}
