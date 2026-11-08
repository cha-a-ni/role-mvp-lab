import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';

const [labels,pilot,out]=process.argv.slice(2);
if(!labels||!pilot||!out)throw Error('Usage: npm run experiment:role-weights -- <expanded labels.json> <original labels.json> data/<run>');
const output=resolve(out),rel=relative(resolve('data'),output);
if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Output must be inside ignored data/.');
const compile=resolve('.sites-runtime/role-weight-experiment');mkdirSync(compile,{recursive:true});
for(const file of ['evaluation','preference-model','lolps-labels','role-preference-experiment','role-weight-experiment']){
 const source=readFileSync(`lib/${file}.ts`,'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/(from ['"]\.\/[^'"]+)(['"])/g,'$1.mjs$2');
 writeFileSync(`${compile}/${file}.mjs`,compiled);
}
const load=file=>import(pathToFileURL(`${compile}/${file}.mjs`));
const {parseLolpsDataset}=await load('lolps-labels'),{splitRoleExperiment}=await load('role-preference-experiment');
const {compareRoleWeights}=await load('role-weight-experiment'),{roles,roleNames}=await load('evaluation');
const read=file=>parseLolpsDataset(JSON.parse(readFileSync(resolve(file),'utf8').replace(/^\uFEFF/,'')));
const original=read(pilot).records,records=read(labels).records.map(({matchId,match,selectedParticipantId})=>({matchId,match,selectedParticipantId,synthetic:false}));
const byId=new Map(records.map(r=>[r.matchId,r]));
if(original.some(r=>byId.get(r.matchId)?.selectedParticipantId!==r.selectedParticipantId))throw Error('기존 경기와 lol.ps MVP 라벨이 일치하지 않습니다.');
const {training,holdout}=splitRoleExperiment(records,original.map(r=>r.matchId));
const {offsetModel,rows:priorRows}=compareRoleWeights(training,holdout);
const ordered=[...training].sort((a,b)=>(b.match.info.gameStartTimestamp??0)-(a.match.info.gameStartTimestamp??0)||a.matchId.localeCompare(b.matchId));
const folds=Array.from({length:5},(_,fold)=>{
 const train=ordered.filter((_,i)=>i%5!==fold),held=ordered.filter((_,i)=>i%5===fold);
 return {trainingIds:train.map(r=>r.matchId),holdoutIds:held.map(r=>r.matchId),rows:compareRoleWeights(train,held).rows};
});
const cvRows=folds.flatMap(f=>f.rows);
const modes=[['within','경기 내 10명 비교'],['role','같은 포지션 + 공통 가중치'],['offset','같은 포지션 + 포지션별 조정']];
function summary(rows){
 return Object.fromEntries(modes.map(([key])=>{
  const ranks=rows.map(r=>r[key+'Rank']);
  return [key,{matches:rows.length,top1:ranks.filter(n=>n===1).length,top3:ranks.filter(n=>n<=3).length,meanRank:ranks.reduce((a,b)=>a+b,0)/ranks.length}];
 }));
}
const cv=summary(cvRows),prior=summary(priorRows);
const transitions=rows=>({changed:rows.filter(r=>r.role!==r.offset).length,offsetOnlyCorrect:rows.filter(r=>r.offsetRank===1&&r.roleRank!==1).length,sharedOnlyCorrect:rows.filter(r=>r.offsetRank!==1&&r.roleRank===1).length});
const cvChanges=transitions(cvRows),priorChanges=transitions(priorRows);
const roleCounts=Object.fromEntries(roles.map(r=>[r,{label:cvRows.filter(row=>row.labelRole===r).length,within:cvRows.filter(row=>row.withinRole===r).length,shared:cvRows.filter(row=>row.sharedRole===r).length,offset:cvRows.filter(row=>row.offsetRole===r).length}]));
const effective=Object.fromEntries(roles.map(r=>[r,offsetModel.shared.map((w,i)=>w+offsetModel.adjustments[r][i])]));
const names=['분당 골드','분당 챔피언 피해','생존','킬 관여율','분당 시야','분당 CS','분당 피해 경감','분당 아군 회복·보호막','분당 CC','분당 오브젝트 피해'];
function describe(row,id){
 const p=byId.get(row.matchId).match.info.participants.find(p=>p.participantId===id);
 return `${p.championName} (${roleNames[p.teamPosition]??'미분류'})`;
}
const describeRow=r=>`| ${r.matchId} | ${describe(r,r.label)} | ${describe(r,r.role)} | ${describe(r,r.offset)} |`;
const md=['# 공통 가중치 + 포지션별 조정 실험','',
 '10개 지표는 동일하게 사용했다. 같은 포지션 백분위에서 50백분위를 빼고, 각 지표에 공통 가중치와 해당 포지션의 조정값을 더한 가중치를 적용한다. 점수 차이로 쌍대 학습하며, 포지션 조정값에는 공통 가중치보다 10배 큰 L2 규제(0.2 vs 0.02)를 고정했다. 포지션마다 지표를 선택하거나 별도 모델을 학습하지 않았다.','',
 '## lol.ps MVP 일치 결과','',
 '| 방식 | 개발용 5분할 교차 검증 1위 | 개발용 상위 3명 | 이미 본 10경기 1위 | 이미 본 10경기 상위 3명 |','|---|---:|---:|---:|---:|',
 ...modes.map(([k,label])=>`| ${label} | ${cv[k].top1}/${cv[k].matches} | ${cv[k].top3}/${cv[k].matches} | ${prior[k].top1}/${prior[k].matches} | ${prior[k].top3}/${prior[k].matches} |`),'',
 `공통 가중치에서 역할별 조정으로 변경한 경우: 개발용 ${cvChanges.changed}경기에서 추천이 달라졌고, 조정 후에만 정답 ${cvChanges.offsetOnlyCorrect}경기, 공통 가중치만 정답 ${cvChanges.sharedOnlyCorrect}경기였다. 이미 본 10경기의 변경은 ${priorChanges.changed}건이었다.`,'',
 '개발용 55경기를 경기 단위로 다섯 부분으로 나누어 매회 44경기를 학습하고 11경기를 검증했다. 모든 기준 분포는 해당 분할의 학습 경기로만 만들었고, 학습 중에도 비교 대상 경기는 기준 분포에서 제외했다. 기존 10경기는 분할 과정에도 포함하지 않았다. 같은 계정의 데이터를 재사용한 탐색 실험이며, 시간순 검증이나 새 계정 검증 결과가 아니다.','',
 '## 개발용 검증에서 추천된 포지션','',
 '| 포지션 | lol.ps | 경기 내 비교 | 역할별 비교 | 역할별 조정 |','|---|---:|---:|---:|---:|',
 ...roles.map(r=>`| ${roleNames[r]} | ${roleCounts[r].label} | ${roleCounts[r].within} | ${roleCounts[r].shared} | ${roleCounts[r].offset} |`),'',
 '## 55경기 학습 후 실제 적용되는 지표별 가중치','',
 '| 지표 | 공통 | '+roles.map(r=>roleNames[r]).join(' | ')+' |','|---|---:|'+roles.map(()=>'---:|').join(''),
 ...names.map((name,i)=>`| ${name} | ${offsetModel.shared[i].toFixed(3)} | ${roles.map(r=>effective[r][i].toFixed(3)).join(' | ')} |`),'',
 '## 개발용 검증에서 추천이 바뀐 경기','',
 '| 경기 | lol.ps | 같은 포지션 + 공통 | 같은 포지션 + 역할별 조정 |','|---|---|---|---|',
 ...cvRows.filter(r=>r.role!==r.offset).map(describeRow),'',
 '## 기존 10경기 비교','',
 '| 경기 | lol.ps | 같은 포지션 + 공통 | 같은 포지션 + 역할별 조정 |','|---|---|---|---|',
 ...priorRows.map(describeRow),'',
 '개인 정정은 학습에 사용하지 않았다. 실험 결과는 앱의 모델을 바꾸는 근거로 단독 사용하지 않는다. 새 계정의 경기로 확인이 필요하다.',''];
mkdirSync(output,{recursive:true});
writeFileSync(`${output}/comparison.md`,md.join('\n'));
writeFileSync(`${output}/report.json`,JSON.stringify({cv,prior,cvChanges,priorChanges,roleCounts,folds,priorRows,priorTrainingIds:training.map(r=>r.matchId)},null,2));
writeFileSync(`${output}/model.json`,JSON.stringify({...offsetModel,effective},null,2));
console.log(JSON.stringify({cv,prior,cvChanges,priorChanges,roleCounts,output},null,2));
