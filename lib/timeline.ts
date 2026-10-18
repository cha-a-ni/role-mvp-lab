export type Growth={gold:number|null;cs:number|null;level:number|null;xp:number|null};
export type Snapshot={minute:number;timestamp:number|null;participants:Record<string,Growth>};
export type TimelineSummary={snapshots:Snapshot[]};
const numeric=(x:unknown):number|null=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;

export function summarizeTimeline(input:unknown):TimelineSummary{
 const info=(input as {info?:{frames?:unknown[]}})?.info;
 if(!Array.isArray(info?.frames)||!info.frames.length)throw Error('Invalid timeline');
 type Frame={timestamp:number;participantFrames:Record<string,Record<string,unknown>>};
 const frames=info.frames.filter((f):f is Frame=>!!f&&typeof f==='object'&&numeric((f as Frame).timestamp)!==null&&!!(f as Frame).participantFrames&&typeof (f as Frame).participantFrames==='object').sort((a,b)=>a.timestamp-b.timestamp);
 if(!frames.length)throw Error('Invalid timeline frames');
 return {snapshots:[10,15].map(minute=>{
  const target=minute*60000;
  // Do not use the ending state as a snapshot for a time the game never reached.
  if(frames[frames.length-1].timestamp<target)return {minute,timestamp:null,participants:{}};
  // Riot's periodic frames drift slightly past the nominal minute. Prefer a
  // near-exact observation (within 2 seconds) over the previous full minute.
  const near=frames.filter(f=>Math.abs(f.timestamp-target)<=2000).sort((a,b)=>Math.abs(a.timestamp-target)-Math.abs(b.timestamp-target))[0];
  const frame=near??frames.filter(f=>f.timestamp<=target&&target-f.timestamp<=60000).at(-1);
  if(!frame)return {minute,timestamp:null,participants:{}};
  const participants:Record<string,Growth>={};
  for(const [id,p] of Object.entries(frame.participantFrames)){
   if(!p||typeof p!=='object')continue;
   const lane=numeric(p.minionsKilled),jungle=numeric(p.jungleMinionsKilled);
   participants[id]={gold:numeric(p.totalGold),cs:lane!==null&&jungle!==null?lane+jungle:null,level:numeric(p.level),xp:numeric(p.xp)};
  }
  return {minute,timestamp:frame.timestamp,participants};
 })};
}
