// Node production boundary. Renderers are injected; only this process runs the gates.
import {readFileSync,writeFileSync,appendFileSync,mkdtempSync} from 'node:fs';
import {basename,join} from 'node:path';
import {entry,taskTrace,update} from './trace.mjs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
function gate(tool,...args){
  const r=spawnSync(process.execPath,[join(root,'tools',tool+'.mjs'),...args,'--json'],
    {encoding:'utf8',timeout:90000,maxBuffer:8*1024*1024});
  let data;
  try{data=JSON.parse(r.stdout)}catch{throw Error(tool+' failed: '+(r.error||r.stderr||r.stdout?.slice(-200)))}
  return {code:r.status,data};
}

// One candidate of a Standard static plan. Concept selection and final review
// belong to the caller. The mechanical result alone never awards DONE.
export function produceStatic({out,declare,primary,adapters,render,sceneEntry,repairStructure,arm='candidate'}){
  if(!out)throw Error('pass the launch directory as out');
  if(!Array.isArray(primary)||!primary.length||!Array.isArray(adapters)||!adapters.length||
    !declare?.id||typeof render!=='function')throw Error('declare.id, primary specs, adapters and render required');
  const core=['spec/routing.md','spec/visual-design.md','spec/object-analysis.md','spec/render-quality.md'];
  const specsRead=[...new Set([...core,...primary])];
  const totalBytes=specsRead.reduce((sum,p)=>{
    if(!/^spec\/[\w-]+\.md$/.test(p))throw Error('invalid spec '+p);
    return sum+readFileSync(join(root,p)).length;
  },0);
  const plan={tier:'Standard',prototype:'static',claim:'effect',armLabel:'skill',
    renderPipeline:'threejs',representation:'3d',concepts:3,variants:3,
    stagesPlanned:['1','1.5','1.6','2','3','4','5','6','7','8','9','10','11'],
    specsRead,adaptersPlanned:adapters,specLoad:{core,primary,onDemand:[],totalBytes,budgetBytes:256*1024},
    gatesPlanned:['prompt-fidelity','material-floor','frame','verify']};
  return produce({caseId:declare.id,arm,out,declare:{...declare,specsRead},plan,sceneEntry,repairStructure,
    renderGray:ctx=>render('gray',ctx),generate:ctx=>render('candidate',ctx)});
}

// One fresh directory per case/arm. Never reuse a previous pass on an exception.
export async function produce({caseId,arm,plan,declare,out,sceneEntry,renderGray,repairStructure,
    generate,trigger={mode:'script'},maxRepairs=1}){
  if(!caseId||!arm||!Number.isInteger(maxRepairs)||maxRepairs<0||maxRepairs>2)
    throw Error('caseId, arm and 0..2 repair rounds required');
  const task=taskTrace(out,{prototype:plan?.prototype,tier:plan?.tier,tierReason:plan?.tierReason},'production-backfill');
  out=task.dir;
  const dir=mkdtempSync(join(out,'case-'));
  const save=(name,data)=>{
    const p=join(dir,name);
    writeFileSync(p,Buffer.isBuffer(data)?data:JSON.stringify(data,null,2),{flag:'wx'});
    return p;
  };
  const runId=basename(out);
  let seq=0,phase='trigger';
  const log=(stage,detail)=>appendFileSync(join(dir,'events.jsonl'),
    JSON.stringify({runId,caseId,arm,seq:++seq,at:new Date().toISOString(),stage,detail})+'\n');
  const stop=(verdict,reason)=>{
    log('stop',{verdict,reason,phase});
    if(task.owned)update(out,'end',verdict,phase);
    return {caseId,arm,dir,runId,verdict,reason};
  };
  try{
    log('trigger',{...trigger,entry,mode:task.mode,source:task.source,route:{tier:plan?.tier,prototype:plan?.prototype}});
    phase='read';
    const docs=new Map();
    for(const f of new Set(['SKILL.md',...plan.specsRead])){
      if(!/^(SKILL|(?:spec|catalog|adapters\/threejs)(?:\/[\w-]+)+)\.md$/.test(f))throw Error('invalid spec '+f);
      const bytes=readFileSync(join(root,f));
      docs.set(f,bytes.toString());
      log('read',{f,bytes:bytes.length,sha256:sha(bytes)});
    }
    phase='preflight';
    const t=gate('verify','trigger',save('plan.json',plan));
    log('preflight',t.data);
    if(t.code!==0||t.data.verdict!=='PASS'||plan.armLabel!=='skill')return stop('BLOCKED','trigger');
    phase='declare';
    const d=save('declare.json',declare);
    if(String(declare.id)!==String(caseId))return stop('BLOCKED','case mismatch');
    const declared=gate('verify','declare',d);
    log('declare',declared.data);
    if(declared.code!==0||!declared.data.ok||!declare.subjectBox||!declare.heroWidth)
      return stop('BLOCKED','declare');
    const box=declare.subjectBox.join(','),width=declare.heroWidth.join('-');
    const bands=['--hero-box',box,'--hero-width',width];
    if(declare.heroShare)bands.push('--hero-share',declare.heroShare.join('-'));
    const limit=Math.min(maxRepairs,declare.budget?.repairRounds??maxRepairs);
    if(!Number.isInteger(limit)||limit<0)throw Error('invalid repair budget');
    const capture=(frame,label)=>{
      const {png,calls,stats}=frame;
      if(frame.id!=null && String(frame.id)!==String(caseId))throw Error('wrong frame id');
      if(!Buffer.isBuffer(png)||!Number.isFinite(stats?.tris)||stats.tris<=0||
        !Number.isFinite(stats.drawCalls)||stats.drawCalls<=0) throw Error('invalid render metrics');
      const shot=save(label+'.png',png),digest=sha(png);
      let measured=stats;
      if(frame.rendererInfo){
        if(frame.rendererInfo.triangles!==stats.tris||frame.rendererInfo.calls!==stats.drawCalls)
          throw Error('renderer.info mismatch '+label);
        const evidence=save(label+'-renderer.json',{digest,render:frame.rendererInfo});
        measured={...stats,evidence};
      }
      const statsPath=save(label+'-stats.json',measured);
      if(frame.hash && frame.hash!==digest)throw Error('frame digest mismatch');
      log('render',{label,sha256:digest,calls,stats,device:frame.device,files:frame.files});
      if(!Object.entries(calls??{}).some(([k,n])=>
        Number.isInteger(n)&&n>0&&plan.adaptersPlanned.includes(k.split('#')[0].replace(/\.js$/,''))))
        throw Error('missing planned adapter call '+label);
      return {shot,statsPath,digest};
    };
    let gray;
    for(let round=0;round<=limit;round++){
      phase=round?'gray-retest':'gray';
      log('begin',{phase,round});
      const frame=await renderGray({caseId,arm,round,docs});
      const {shot,statsPath,digest}=capture(frame,'gray-'+round);
      const gates={
        frame:gate('frame-gate',shot),
        form:gate('first-draft-gate','form',shot,...bands),
        separation:gate('subject-separation-gate',shot,'--subject',box),
        perf:gate('first-draft-gate','perf',statsPath)
      };
      save('gray-'+round+'-gates.json',gates);
      const failed=Object.entries(gates).filter(([,g])=>g.code!==0||
        !['PASS','WARN','OK'].includes((g.data[0]??g.data).verdict)).map(([k])=>k);
      const caps=declare.declaredBudget;
      if(frame.stats.tris>caps?.tri || frame.stats.drawCalls>caps?.draw)failed.push('declared-budget');
      log(round?'gray-retest':'gray',{round,digest,failed});
      if(!failed.length){
        const statuses=Object.entries(gates).map(([k,g])=>[k,(g.data[0]??g.data).verdict]);
        gray={caseId,arm,round,digest,shot,failed,gates:Object.fromEntries(statuses)};
        break;
      }
      log('return-structure',{round,failed});
      if(round===limit||!repairStructure)return stop('FAIL','structure');
      phase='repair';
      log('begin',{phase,round});
      const change=await repairStructure({caseId,arm,round,failed,gates,shot});
      if(!change?.trim())return stop('FAIL','no structural change');
      log('repair',{round,change});
    }
    if(!generate){
      log('release-gray',gray);
      if(task.owned)update(out,'end','PARTIAL','gray-only');
      return {...gray,dir,runId};
    }
    phase='candidate';
    log('begin',{phase});
    const frame=await generate({caseId,arm,gray,docs});
    const {shot,statsPath,digest}=capture(frame,'candidate');
    if(digest===gray.digest)return stop('FAIL','unchanged gray');
    if(frame.density?.tris!==frame.stats.tris || !frame.material?.pieces?.length)
      return stop('BLOCKED','missing or inconsistent scene evidence');
    const material=save('material.json',frame.material);
    const density=save('density.json',frame.density);
    log('evidence',{digest,material:sha(readFileSync(material)),density:sha(readFileSync(density))});
    phase='verify';
    log('begin',{phase});
    const report=gate('verify','--level','smoke','--skip','L0,L2,L3','--skip-reason',
      'single scene probe; package, library and reviews separate','--declare',d,'--shot',shot,
      ...(sceneEntry?['--entry',sceneEntry]:[]),'--trace',out,'--form-hero-box','--stats',statsPath,'--material',material,'--density',density,'--out',join(dir,'verify'));
    const items=report.data.items;
    log('verify',{digest,code:report.code,verdict:report.data.verdict,
      gates:items.map(({name,status})=>({name,status}))});
    return stop(report.data.verdict==='FAIL'||items.some(i=>i.status==='FAIL')?'FAIL':
      items.some(i=>i.status==='BLOCKED')?'BLOCKED':'PARTIAL','scene gates only');
  }catch(e){return stop('BLOCKED',String(e.message))}
}
