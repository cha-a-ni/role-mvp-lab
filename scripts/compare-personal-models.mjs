import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import ts from 'typescript';

const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const [action,run,answers]=process.argv.slice(2);
if(!['prepare','score'].includes(action)||!run)throw Error('Usage: npm run experiment:personal -- prepare data/<run> | score data/<run> "1-3, 2-8, ..."');
const output=resolve(run),rel=relative(resolve('data'),output);
if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Output must be inside ignored data/.');
const write=(name,value)=>writeFileSync(resolve(output,name),JSON.stringify(value,null,2)+'\n');
const hash=text=>createHash('sha256').update(text).digest('hex');
const predictionPath=resolve(output,'sealed-predictions.json');
if(action==='score'){
 const frozen=read(predictionPath),raw=String(answers??'').trim();
 if(hash(readFileSync(resolve(output,'blind-review.md'),'utf8'))!==frozen.reviewSha256)throw Error('검증 자료가 추천을 고정한 시점과 다릅니다.');
 const tokens=raw.split(/[\s,;]+/),selected=new Map();
 for(const token of tokens){
  const match=/^(\d+)-(\d+)$/.exec(token);
  if(!match)throw Error('선택은 1-3, 2-8처럼 경기 번호-선수 번호로 입력해 주세요.');
  const [game,player]=match.slice(1).map(Number),row=frozen.predictions.find(r=>r.game===game);
  if(!row||!row.baseline.includes(player)||selected.has(game))throw Error('잘못된 경기·선수 번호 또는 중복 선택입니다.');
  selected.set(game,player);
 }
 if(selected.size!==frozen.predictions.length)throw Error('검증 경기마다 한 명씩 골라 주세요.');
 const rows=frozen.predictions.map(r=>{const choice=selected.get(r.game);return {game:r.game,choice,baseline:r.baseline[0],personalized:r.personalized[0],baselineRank:r.baseline.indexOf(choice)+1,personalizedRank:r.personalized.indexOf(choice)+1};});
 const summarize=key=>({top1:rows.filter(r=>r[key]===1).length,top3:rows.filter(r=>r[key]<=3).length,meanRank:rows.reduce((n,r)=>n+r[key],0)/rows.length});
 const result={matchCount:rows.length,baseline:summarize('baselineRank'),personalized:summarize('personalizedRank'),personalizedOnly:rows.filter(r=>r.personalizedRank===1&&r.baselineRank!==1).length,baselineOnly:rows.filter(r=>r.baselineRank===1&&r.personalizedRank!==1).length,rows};
 write('personal-evaluation.json',result);
 console.log(JSON.stringify(result,null,2));
}else{
 const compile=resolve('.sites-runtime/personal-experiment');mkdirSync(compile,{recursive:true});
 for(const file of ['evaluation','preference-model','lolps-labels','role-preference-experiment','personal-preference-experiment']){
  const code=ts.transpileModule(readFileSync(`lib/${file}.ts`,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/(from ['"]\.\/[^'"]+)(['"])/g,'$1.mjs$2');
  writeFileSync(`${compile}/${file}.mjs`,code);
 }
 const load=file=>import(pathToFileURL(`${compile}/${file}.mjs`));
 const {parseLolpsDataset}=await load('lolps-labels'),{preparePersonalExperiment,fitPersonalExperiment}=await load('personal-preference-experiment');
 const {roleNames}=await load('evaluation');
 const records=parseLolpsDataset(read('data/lolps-expanded/labels.json')).records.map(({matchId,match,selectedParticipantId})=>({matchId,match,selectedParticipantId,synthetic:false}));
 const original=parseLolpsDataset(read('data/lolps-pilot/labels.json')).records;
 const corrections=read('data/lolps-pilot/run/corrections.json');
 if(corrections.status!=='confirmed-not-trained'||!corrections.records.every(r=>r.reviewStatus==='confirmed'&&r.reviewDecision==='keep-personal-selection'))throw Error('사용자가 확정한 개인 수정 기록이 필요합니다.');
 const prior=read('data/role-weight-comparison-v1/report.json');
 const previous=prior.priorRows.map(r=>r.matchId),exposed=prior.folds.flatMap(f=>f.rows.filter(r=>r.role!==r.offset).map(r=>r.matchId));
 const {base,personal,holdout}=preparePersonalExperiment(records,original.map(r=>r.matchId),previous,exposed,corrections.records);
 const {baseline,personalized,predictions}=fitPersonalExperiment(base,personal,holdout);
 const labelsChanged=base.filter((r,i)=>r.selectedParticipantId!==personal[i].selectedParticipantId).length;
 const k=holdout.length,fmt=n=>typeof n==='number'?new Intl.NumberFormat('ko-KR').format(n):'—',safe=s=>String(s).replace(/[\r\n|<>]/g,' ');
 const review=['# 내 MVP 고르기','',
  `아래 ${k}경기에서 MVP를 한 명씩 골라주세요. **경기 번호-선수 번호**로 답하면 됩니다. 예: \`1-3, 2-8\`. 번호는 참가자 ID이고 순위가 아닙니다.`,'',
  'AI 추천과 lol.ps 선택을 숨겼습니다. 수치는 경기 전체 합계입니다. 정글 CS가 포함된 CS를 표시하고, 아군 회복과 보호막 둘 중 하나라도 기록이 없으면 —로 표시합니다.',''];
 for(const [index,{match}] of holdout.entries()){
  const m=match.info,minutes=Math.floor(m.gameDuration/60),seconds=String(m.gameDuration%60).padStart(2,'0');
  review.push(`## 경기 ${index+1} · ${minutes}:${seconds}`,'',
   '| 선수 번호 | 팀 | 챔피언 | 포지션 | K/D/A | 골드 | 챔피언 피해 | 시야 | CS | 피해 경감 | 아군 회복+보호막 | CC초 | 오브젝트 피해 |',
   '|---:|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for(const p of [...m.participants].sort((a,b)=>a.participantId-b.participantId)){
   const team=(p.teamId===100?'블루':'레드')+(typeof p.win==='boolean'?(p.win?' 승':' 패'):'');
   const protection=typeof p.totalHealsOnTeammates==='number'&&typeof p.totalDamageShieldedOnTeammates==='number'?p.totalHealsOnTeammates+p.totalDamageShieldedOnTeammates:null;
   review.push(`| ${p.participantId} | ${team} | ${safe(p.championName)} | ${roleNames[p.teamPosition]??'미분류'} | ${p.kills}/${p.deaths}/${p.assists} | ${fmt(p.goldEarned)} | ${fmt(p.totalDamageDealtToChampions)} | ${fmt(p.visionScore)} | ${fmt(p.totalMinionsKilled+p.neutralMinionsKilled)} | ${fmt(p.damageSelfMitigated)} | ${fmt(protection)} | ${fmt(p.timeCCingOthers)} | ${fmt(p.damageDealtToObjectives)} |`);
  }
  review.push('');
 }
 const text=review.join('\n');
 const frozen={schemaVersion:1,reviewSha256:hash(text),trainingIds:base.map(r=>r.matchId),previousHoldoutIds:previous,labelsChanged,baseline,personalized,predictions};
 mkdirSync(output,{recursive:true});
 // Never replace predictions that were already frozen for an ongoing review.
 writeFileSync(predictionPath,JSON.stringify(frozen,null,2)+'\n',{flag:'wx'});
 writeFileSync(resolve(output,'blind-review.md'),text);
 console.log(JSON.stringify({trainingMatches:base.length,labelsChanged,blindMatches:k,previousHoldoutExcluded:previous.length,review:resolve(output,'blind-review.md')},null,2));
}
