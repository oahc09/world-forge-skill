// detail/residen3d @bound PARTIAL GPU常驻/剔除/HiZ/compute光栅/烟花分型导出
// (spec/residen3d-mechanisms.md) 原创实现, 数字estimated
const v=i=>({pass:i.length===0,issues:i});
export function commandPacketAudit({bytes,budget=1024,stateReadbackBytes=0}={}){const i=[];if(!(bytes>0)||bytes>budget)i.push('命令包超预算');if(stateReadbackBytes>0)i.push('状态回读CPU:非常驻');return{...v(i),bytes}}
export function workgroupCullAudit({groups,globalAtomics,indirectZeroReadback}={}){const i=[];if(globalAtomics>groups)i.push('全局atomic超组数');if(!indirectZeroReadback)i.push('indirect需回读');return v(i)}
export function hiZAudit({seedFromPrevVisible,sameFrameNewVisible}={}){const i=[];if(!seedFromPrevVisible)i.push('未用上帧可见集播种');if(!sameFrameNewVisible)i.push('新可见延迟:popping');return v(i)}
export function rasterTier(area){if(!(area>=0))throw new TypeError('area');return area<=16?'single':area<=4096?'coop':'hardware'}
export function stateSplitAudit({totalBytes,parts,bufferLimit}={}){const i=[];if(parts.reduce((a,b)=>a+b,0)!==totalBytes)i.push('拆分字节不守恒');if(parts.some(p=>p>bufferLimit))i.push('单buffer超限');return v(i)}
export function uploadRingAudit({ringBusy,fallback}={}){return v(ringBusy&&fallback!=='writeBuffer'?['ring全忙未回退']:[])}
export function gpuTimerAudit(samples){const valid=samples.filter(s=>s&&s.end>=s.start);return{...v(valid.length===samples.length?[]:['失效样本须丢弃并报告']),valid:valid.length}}
export function dualTargetAudit({sourceHash,cpuHash,gpuHash}={}){return v(cpuHash===sourceHash&&gpuHash===sourceHash?[]:['双目标漂移'])}
export const FIREWORK_TYPES=['sphere','willow','palm','ring','saturn','crossette','multibreak','crackle','strobe','heart','star','smiley','text','fountain','fan','waterfall'];
export function fireworkCoverageAudit(types){const missing=FIREWORK_TYPES.filter(t=>!types.includes(t));return{...v(missing.length?['缺型:'+missing.join(',')]:[]),missing}}
export function spriteExportAudit({pivot,fps,filter,transparent,seedDeterministic,golden}={}){const i=[];if(!pivot)i.push('缺pivot');if(!(fps>0))i.push('缺fps');if(filter!=='nearest')i.push('像素须nearest');if(!transparent)i.push('须透明');if(!seedDeterministic)i.push('同种子须同像素');if(!golden)i.push('缺golden摘要');return v(i)}
