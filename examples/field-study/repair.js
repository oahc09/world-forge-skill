// Same-shot exposure recovery. Only the probe may edit exposure. The target
// is a captured five-pass reference, never a hidden "correct" parameter.
import {runDiagnosisLoop} from '../../adapters/threejs/detail/diagnosis-executor.js';
import {comparisonVerdict, regionMetrics} from '../../adapters/threejs/detail/comparison-gate.js';
import {clamp} from '../../adapters/threejs/detail/render-kernels.js';
import {shipVerdict} from '../../adapters/threejs/detail/final-audit.js';

const same = (a,b) => a.length===b.length && a.every((x,i)=>x===b[i]);
function rgb(frame) {
  const bytes=new Uint8Array(frame.width*frame.height*3);
  for(let i=0,j=0;i<frame.rgb.length;i+=4){
    bytes[j++]=frame.rgb[i]; bytes[j++]=frame.rgb[i+1]; bytes[j++]=frame.rgb[i+2];
  }
  return bytes;
}
function compare(reference, frame) {
  if(frame.width!==reference.width || frame.height!==reference.height ||
      !same(reference.objects,frame.objects)) throw Error('reference layout changed');
  const stable=channel=>same(reference[channel],frame[channel]);
  const gates=Object.fromEntries(['objectId','depth','normal','material']
    .map(channel=>[channel,stable(channel)?'PASS':'FAIL']));
  const evidence=shipVerdict(gates,Object.keys(gates));
  let sum=0,delta=0,count=0,edge=0;
  const a=reference.rgb,b=frame.rgb, stride=4*frame.width;
  for(let i=0;i<a.length;i+=4){
    if(!(frame.objectId[i]|frame.objectId[i+1]|frame.objectId[i+2]))continue;
    for(let k=i;k<i+3;k++){
      sum+=Math.abs(a[k]-b[k]); delta+=a[k]-b[k];
      if(i>=stride)edge+=Math.abs(b[k]-b[k-stride]);
    }
    count+=3;
  }
  if(!count)throw Error('empty object mask');
  return {error:sum/count,delta:delta/count,edge:edge/count,gates,stable:evidence.verdict==='SHIP'};
}

export function installRepair({probe,renderer,draw}){
  if(!probe.params.probe)return;
  let busy=false;
  const set=ev=>{
    if(!Number.isFinite(ev)||ev< -4||ev>4)throw RangeError('EV outside [-4,4]');
    renderer.toneMappingExposure=2**ev;
    draw();
  };
  probe.setExposureEV=ev=>{if(busy)throw Error('repair active');set(ev);};
  probe.repairExposure=async reference=>{
    if(busy)throw Error('repair active');
    const start=Math.log2(renderer.toneMappingExposure);
    let commit=start;
    busy=true;
    try{
      const take=ev=>{set(ev);return probe.captureEvidence();};
      const before=take(start);
      if(!reference||reference.rgb?.length!==before.rgb.length||
          !(reference.rgb instanceof Uint8Array))throw TypeError('invalid reference RGB');
      const initial=compare(reference,before);
      if(!initial.stable)return {verdict:'REFERENCE_MISMATCH',initial};
      if(initial.error<=1)return {verdict:'NO_DEFECT_DETECTED',initial};
      const {findings}=probe.locateDifferences(reference,before,{threshold:8});
      const hit=findings.filter(f=>f.region.w*f.region.h<.9).sort((a,b)=>b.pixels-a.pixels)[0];
      if(!hit||new Set(findings.map(f=>f.objectId)).size<2 ||
          Math.abs(initial.delta)<.95*initial.error)return {verdict:'INDETERMINATE',initial};
      const sign=Math.sign(initial.delta), step=clamp(start+sign,-4,4);
      const sweep=take(step), trial=compare(reference,sweep), repeat=take(start);
      const target=regionMetrics(rgb(before),rgb(sweep),rgb(repeat),before.width);
      if(!trial.stable||!compare(reference,repeat).stable||
          comparisonVerdict({target}).verdict!=='MEASURED'||
          sign*(initial.delta-trial.delta)<=0.5)
        return {verdict:'INDETERMINATE',initial,target};
      const opinion={id:'exposure',objectId:hit.objectId,region:hit.region,
        frameRef:before.frameRef,viewId:before.viewId,severity:4,dimension:'exposure',
        claim:'同机位多件物体同向偏亮或偏暗',paramPath:'scene.exposureEV'};
      const history=[], referenceEdge=compare(reference,reference).edge;
      const result=await runDiagnosisLoop({
        scene:{globals:{exposureEV:start},objects:{[hit.objectId]:{id:hit.objectId}}},
        opinions:[opinion],registry:[{path:'scene.exposureEV',min:-4,max:4,step:.05,
          dimension:'exposure',rootCause:'exposure'}],
        budget:{maxPlansPerOpinion:2,maxRounds:5,maxRenders:15},targetScore:5*(1-1/255),
        refreshOpinion:({artifact,scene})=>({suggestedValue:clamp(scene.globals.exposureEV+
          clamp(artifact.metrics.delta/(initial.delta-trial.delta)*sign,-1,1),-4,4)}),
        render(state,context){
          const ev=state.globals.exposureEV, frame=take(ev), metrics=compare(reference,frame);
          history.push({ev,error:metrics.error,phase:context.phase,frameRef:frame.frameRef});
          return {metrics,artifactRef:frame.frameRef,
            probes:{scope:'wholeFrame',exposureSweep:'scalesWithExposure',
              depth:metrics.stable?'normal':'abnormal',silhouette:metrics.stable?'normal':'abnormal'}};
        },
        evaluate({artifact:{metrics:m}}){
          const score=5*(1-m.error/255);
          return {targetScore:score,source:'mechanical',protection:{
            focus:5-Math.min(5,Math.abs(m.edge-referenceEdge)*.02),
            color:score,composition:m.stable?5:0,subjectIdentity:m.stable?5:0}};
        }
      });
      const ev=result.scene.globals.exposureEV;
      const final=compare(reference,take(ev));
      const ok=final.stable&&final.error<=1&&final.error<initial.error;
      if(ok)commit=ev;
      return {verdict:ok?'REPAIRED':'ROLLED_BACK',start,applied:commit,initial,
        candidate:final,objectId:hit.objectId,region:hit.region,history,target,ledger:result.ledger};
    }finally{busy=false;set(commit);}
  };
}
