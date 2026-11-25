import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';

const [run,out]=process.argv.slice(2);
if(!run||!out)throw Error('Usage: node scripts/export-role-baseline.mjs data/role-comparison-v1 lib/models/lolps-role-shared-v1.json');
const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const saved=read(resolve(run,'models.json')),report=read(resolve(run,'report.json'));
const source=read('data/lolps-expanded/labels.json');
const training=source.records.filter(r=>report.split.trainingIds.includes(r.matchId));
if(training.length!==55||report.split.trainingIds.length!==55||report.split.holdoutIds.length!==10||new Set([...report.split.trainingIds,...report.split.holdoutIds]).size!==65)throw Error('실험의 55/10 분할을 확인하지 못했습니다.');
const compile=resolve('.sites-runtime/role-baseline-export');mkdirSync(compile,{recursive:true});
for(const file of ['evaluation','preference-model','role-preference-experiment','role-baseline-model']){
 const code=ts.transpileModule(readFileSync(`lib/${file}.ts`,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/(from ['"]\.\/[^'"]+)(['"])/g,'$1.mjs$2');
 writeFileSync(`${compile}/${file}.mjs`,code);
}
const {fitRoleReference,rolePreferenceVectors}=await import(pathToFileURL(`${compile}/role-preference-experiment.mjs`));
const {fitPreferenceWeights}=await import(pathToFileURL(`${compile}/preference-model.mjs`));
const {parseRoleBaselineModel}=await import(pathToFileURL(`${compile}/role-baseline-model.mjs`));
const matches=training.map(r=>r.match),reference=fitRoleReference(matches);
const rebuilt=fitPreferenceWeights(training.map(r=>({...r,synthetic:false})),match=>rolePreferenceVectors(match,fitRoleReference(matches,match.metadata.matchId)));
if(JSON.stringify(reference)!==JSON.stringify(saved.reference)||JSON.stringify(rebuilt)!==JSON.stringify(saved.roleModel))throw Error('저장된 실험 모델을 원본에서 재현하지 못했습니다.');
// Publish only independently sorted numeric distributions, never match rows.
for(const columns of Object.values(reference))for(const values of columns)values.sort((a,b)=>a-b);
const version='lolps-role-shared-55-v1';
const artifact={schemaVersion:1,version,kind:'pairwise-logistic-v1',featureTransform:'same-position-percentile-v1',features:saved.featureNames,labelSource:'lol.ps',...rebuilt,referenceVersion:version,reference,
 limitations:['단일 계정 중심의 소량 표본으로 학습한 실험 모델','포지션별 백분위와 공통 가중치 사용: 포지션별 조정 및 개인 정정 미적용','챔피언·티어·패치별 분포 보정 없음','역할 기준 순위용 점수이며 확률이나 보정된 실력 점수가 아님']};
parseRoleBaselineModel(artifact);
mkdirSync(dirname(resolve(out)),{recursive:true});writeFileSync(resolve(out),JSON.stringify(artifact,null,2)+'\n');
console.log(JSON.stringify({version,trainingMatches:rebuilt.trainingMatches,artifactSha256:createHash('sha256').update(JSON.stringify(artifact)).digest('hex'),output:resolve(out)},null,2));
