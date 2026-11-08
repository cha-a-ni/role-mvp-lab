import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';

const [labels,pilot,out]=process.argv.slice(2);
if(!labels||!pilot||!out)throw Error('Usage: npm run experiment:roles -- <expanded labels.json> <original labels.json> data/<run>');
const output=resolve(out),rel=relative(resolve('data'),output);
if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Output must be inside ignored data/.');
const compile=resolve('.sites-runtime/role-experiment');mkdirSync(compile,{recursive:true});
for(const file of ['evaluation','preference-model','lolps-labels','role-preference-experiment']){
 const source=readFileSync(`lib/${file}.ts`,'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/(from ['"]\.\/[^'"]+)(['"])/g,'$1.mjs$2');
 writeFileSync(`${compile}/${file}.mjs`,compiled);
}
const load=file=>import(pathToFileURL(`${compile}/${file}.mjs`));
const {parseLolpsDataset}=await load('lolps-labels'),{splitRoleExperiment,compareRoleModels}=await load('role-preference-experiment');
const {roleNames}=await load('evaluation');
const read=file=>parseLolpsDataset(JSON.parse(readFileSync(resolve(file),'utf8').replace(/^\uFEFF/,'')));
const expanded=read(labels),original=read(pilot);
const labelsById=new Map(expanded.records.map(r=>[r.matchId,r.selectedParticipantId]));
if(original.records.some(r=>labelsById.get(r.matchId)!==r.selectedParticipantId))throw Error('기존 경기와 lol.ps MVP 라벨이 일치하지 않습니다.');
const records=expanded.records.map(({matchId,match,selectedParticipantId})=>({matchId,match,selectedParticipantId,synthetic:false}));
const {training,holdout}=splitRoleExperiment(records,original.records.map(r=>r.matchId));
const {withinModel,roleModel,reference,rows,withinStats,roleStats}=compareRoleModels(training,holdout);
const titles={goldPerMinute:'분당 골드',championDamagePerMinute:'분당 챔피언 피해',survival:'생존',killParticipation:'킬 관여율',visionPerMinute:'분당 시야',csPerMinute:'분당 CS',mitigationPerMinute:'분당 피해 경감',allyHealShieldPerMinute:'분당 아군 회복·보호막',ccPerMinute:'분당 CC',objectiveDamagePerMinute:'분당 오브젝트 피해'};
function describe(match,id){
 const p=match.info.participants.find(p=>p.participantId===id);
 return `${p.championName} (${roleNames[p.teamPosition]??'미분류'})`;
}
const games=rows.map((r,i)=>({...r,label:describe(holdout[i].match,r.selectedParticipantId),withinPick:describe(holdout[i].match,r.withinWinner),rolePick:describe(holdout[i].match,r.roleWinner)}));
const changes=games.filter(r=>r.changed);
const outcomes={newOnly:games.filter(r=>r.roleLabelRank===1&&r.withinLabelRank!==1).length,oldOnly:games.filter(r=>r.withinLabelRank===1&&r.roleLabelRank!==1).length};
const split={method:'newest-additional-by-start-time-then-match-id',trainingIds:training.map(r=>r.matchId),holdoutIds:holdout.map(r=>r.matchId)};
const report={split,trainingMatches:training.length,holdoutMatches:holdout.length,trainingPairs:training.length*9,withinStats,roleStats,outcomes,changed:changes.length,games};
const n=holdout.length;
const note=['# 경기 내 비교 vs 같은 포지션 비교','',
 `같은 lol.ps 라벨 ${training.length}경기(${training.length*9}쌍)로 두 모델을 학습했습니다. 학습 방식·10개 지표·설정은 같고 백분위의 비교 대상만 다릅니다. 추가 경기 중 시작 시각이 가장 최근인 ${n}경기를 선택했으며, 두 모델의 학습과 포지션별 기준에서 제외했습니다. 전체 데이터를 대상으로 한 시간순 분할은 아닙니다.`,'',
 '| 지표 | 경기 내 10명 비교 | 같은 포지션의 학습 기록 비교 |','|---|---:|---:|',
 `| lol.ps MVP 1위 일치 | ${withinStats.top1}/${n} | ${roleStats.top1}/${n} |`,
 `| lol.ps MVP가 상위 3명에 포함 | ${withinStats.top3}/${n} | ${roleStats.top3}/${n} |`,
 `| lol.ps MVP의 평균 순위 (낮을수록 높게 평가) | ${withinStats.meanLabelRank.toFixed(2)} | ${roleStats.meanLabelRank.toFixed(2)} |`,'',
 `추천 변경 ${changes.length}경기. 역할별 방식만 일치 ${outcomes.newOnly}경기, 기존 방식만 일치 ${outcomes.oldOnly}경기.`,'',
 '| 경기 | lol.ps MVP | 경기 내 비교 | 같은 포지션 비교 | 변경 |','|---|---|---|---|---|',
 ...games.map(r=>`| ${r.matchId} | ${r.label} | ${r.withinPick} | ${r.rolePick} | ${r.changed?'변경':'—'} |`),'',
 '## 추천이 바뀐 경기에서의 점수 차이','',
 '역할별 모델 안에서 새 추천 선수와 기존 추천 선수의 점수 차이를 지표별로 분해했습니다. 양수는 새 추천에, 음수는 기존 추천에 유리한 항목입니다. 게임 장면의 원인을 뜻하지 않습니다.','',
 ...changes.flatMap(r=>[`- **${r.matchId}: ${r.withinPick} → ${r.rolePick}** — ${r.roleContributions.slice(0,3).map(c=>`${titles[c.feature]} ${c.scoreDifference>=0?'+':''}${c.scoreDifference.toFixed(2)} (역할 기준 ${Math.round(c.previousWinnerPercentile*100)} → ${Math.round(c.newWinnerPercentile*100)}백분위)`).join(', ')}`]),'',
 '같은 계정 중심의 작은 표본에서 lol.ps와 일치하는 정도를 본 초기 실험입니다. 포지션별 가중치와 개인 정정은 적용하지 않았고 앱의 기본 모델도 교체하지 않았습니다.',''];
mkdirSync(output,{recursive:true});
writeFileSync(`${output}/report.json`,JSON.stringify(report,null,2));
writeFileSync(`${output}/comparison.md`,note.join('\n'));
writeFileSync(`${output}/models.json`,JSON.stringify({featureNames:Object.keys(titles),withinModel,roleModel,reference},null,2));
console.log(JSON.stringify({training:training.length,holdout:n,withinStats,roleStats,changed:changes.length,outcomes,output},null,2));
