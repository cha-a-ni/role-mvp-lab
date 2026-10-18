import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,sep,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
const args=process.argv.slice(2),get=(flag)=>args[args.indexOf(flag)+1];
if(!args.includes('--input')||!args.includes('--output')||!get('--input')||!get('--output')){console.error('Usage: node scripts/train-preference.mjs --input <export.json> --output data/<run-name>');process.exit(1);}
const output=resolve(get('--output')),dataRoot=resolve('data'),rel=relative(dataRoot,output);
if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)||resolve(dataRoot,rel)!==output){console.error('Choose a run folder inside ignored data/ to keep personal records out of Git.');process.exit(1);}
const compiled=resolve('.sites-runtime/training');mkdirSync(compiled,{recursive:true});
for(const file of ['evaluation','preferences','preference-model']){
 const source=readFileSync(`lib/${file}.ts`,'utf8');const compiledSource=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replaceAll("'./evaluation'","'./evaluation.mjs'").replaceAll("'./preferences'","'./preferences.mjs'");writeFileSync(`${compiled}/${file}.mjs`,compiledSource);
}
const {parsePreferenceStore}=await import(pathToFileURL(`${compiled}/preferences.mjs`));
const {trainPreferenceModel,rankPreference,evaluateLeaveOneMatchOut,preferenceFeatures}=await import(pathToFileURL(`${compiled}/preference-model.mjs`));
const parsed=JSON.parse(readFileSync(resolve(get('--input')),'utf8').replace(/^\uFEFF/,''));
if(parsed.featureSchema!=='match-summary-v1'||parsed.target!=='role-performance-mvp')throw Error('Unsupported preference export');
const store=parsePreferenceStore(JSON.stringify(parsed)),records=store.records.filter(r=>!r.synthetic);
const model=trainPreferenceModel(records),validation=evaluateLeaveOneMatchOut(records);
const trainingPredictions=records.map(r=>{const ranked=rankPreference(model,r.match);return {matchId:r.matchId,selectedParticipantId:r.selectedParticipantId,predictedParticipantId:ranked[0].participantId,selectedRank:ranked.findIndex(p=>p.participantId===r.selectedParticipantId)+1};});
const report={createdAt:new Date().toISOString(),data:{matches:records.length,candidates:records.length*10,pairs:records.length*9,independentLabels:records.length,excludedSynthetic:store.records.length-records.length,selectedRoles:records.reduce((out,r)=>{const role=r.match.info.participants.find(p=>p.participantId===r.selectedParticipantId).teamPosition;out[role]=(out[role]??0)+1;return out;},{})},method:{name:'Pairwise logistic ranking',features:preferenceFeatures,split:'Leave one complete match out',featureInputsExcluded:['display names','PUUID','champion identity','participant ID','win/loss','user reason text'],modelScope:'Shared feature weights; role-specific weights are not learned with this pilot'},validation,trainingPredictions,trainingAgreement:trainingPredictions.filter(p=>p.selectedRank===1).length/records.length,interpretation:'소량 표본에서 파이프라인을 확인하는 탐색 결과입니다. 검증 수치를 일반적인 예측 정확도로 해석하지 마세요. 같은 경기의 후보 10명과 비교쌍 9개는 독립 라벨 10개/9개가 아닙니다.'};
mkdirSync(output,{recursive:true});
writeFileSync(`${output}/model.json`,JSON.stringify(model,null,2));writeFileSync(`${output}/report.json`,JSON.stringify(report,null,2));
const percent=x=>x===null?'측정 불가':`${(x*100).toFixed(1)}%`;
const foldRows=validation.folds.map(f=>{const m=records.find(r=>r.matchId===f.matchId).match;const champion=id=>m.info.participants.find(p=>p.participantId===id)?.championName??String(id);return `| ${f.matchId} | ${champion(f.selectedParticipantId)} | ${champion(f.predictedParticipantId)} | ${f.selectedRank}위 |`;});
writeFileSync(`${output}/report.md`,['# 첫 선호 학습 실험','',`실제 경기 ${records.length}개 / 후보 ${records.length*10}명 / 비교쌍 ${records.length*9}개. 독립 선택 라벨은 ${records.length}개입니다.`,'',`- 학습 경기 재예측 일치율: ${percent(report.trainingAgreement)} (학습 적합도, 일반화 성능 아님)`,`- 경기 단위 leave-one-out 일치율: ${percent(validation.top1)} (극소량 탐색 검증)`,`- 제외 경기에서 선택한 선수의 평균 순위: ${validation.meanSelectedRank??'측정 불가'}`,'',report.interpretation,'','## 제외 경기별 결과','','각 행의 예측은 그 경기를 제외한 별도 모델의 결과입니다. 최종 모델의 학습 경기 재예측과 구분합니다.','','| 경기 | 내 선택 | 제외 학습 모델 선택 | 내 선택 순위 |','| --- | --- | --- | --- |',...foldRows,'','포지션별 모델·텍스트 이유 해석·앱 연결은 아직 구현하지 않았습니다. 모델과 보고서는 Git에서 제외되는 로컬 data/ 아래에만 저장합니다.'].join('\n'));
console.log(JSON.stringify({matches:records.length,independentLabels:records.length,trainingAgreement:report.trainingAgreement,leaveOneMatchOutTop1:validation.top1,meanSelectedRank:validation.meanSelectedRank,artifacts:output},null,2));
