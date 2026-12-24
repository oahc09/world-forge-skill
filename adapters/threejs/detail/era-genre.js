// detail/era-genre @exact
// Opus56榜单吸收: checkpoint画质进化/年代×类型双轴/嵌套材质族/活城市涌现清单/过度自检治理
export function checkpointEra(i,total){if(!Number.isInteger(i)||i<0||i>=total)throw new RangeError('checkpoint');const t=total===1?1:i/(total-1);return{t,resScale:0.25+0.75*t,polyBudget:Math.round(1000*Math.pow(100,t)),palette:t<.33?'mono':t<.66?'limited':'full',lighting:t<.5?'flat':'pbr'}}
export function eraGenreCell(era,genre,eras,genres){const e=eras.indexOf(era),g=genres.indexOf(genre);if(e<0||g<0)throw new RangeError('cell');return{era,genre,seed:e*100+g,ruleSet:`${genre}@${era}`,artSet:`${era}/${genre}`}}
export function nestedMaterial(i,mats){if(!mats.length)throw new RangeError('mats');return mats[((i*2654435761)>>>0)%mats.length]}
export function livingCityAudit(features){const need=['agents','signals','transit','landmark','daynight-event','enterable'];const missing=need.filter(n=>!features.includes(n));return{missing,score:(need.length-missing.length)/need.length,pass:missing.length===0}}
export function overcheckAudit(plan){const issues=[];if(plan.fullSuiteRuns>1)issues.push('full-suite>1');if(plan.benchmark&&!plan.asked)issues.push('unasked-benchmark');if(plan.touchedOutsideScope?.length)issues.push('scope-creep');return{issues,pass:issues.length===0}}
