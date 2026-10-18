import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
const dir=resolve('.sites-runtime/tests');mkdirSync(dir,{recursive:true});
for(const name of ['evaluation','demo','runtime-env','timeline','preferences','preference-model','lolps-labels']){const source=readFileSync('lib/'+name+'.ts','utf8');const out=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replaceAll("'./evaluation'","'./evaluation.mjs'").replaceAll("'./preferences'","'./preferences.mjs'");writeFileSync(dir+'/'+name+'.mjs',out);}
const route=ts.transpileModule(readFileSync('app/api/matches/route.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replaceAll("'../../../lib/runtime-env'","'./runtime-env.mjs'");writeFileSync(dir+'/route.mjs',route);
writeFileSync(dir+'/evaluation.test.mjs',readFileSync('tests/evaluation.test.mjs'));
writeFileSync(dir+'/timeline.test.mjs',readFileSync('tests/timeline.test.mjs'));
writeFileSync(dir+'/preferences.test.mjs',readFileSync('tests/preferences.test.mjs'));
writeFileSync(dir+'/preference-model.test.mjs',readFileSync('tests/preference-model.test.mjs'));
writeFileSync(dir+'/lolps-labels.test.mjs',readFileSync('tests/lolps-labels.test.mjs'));
const result=spawnSync(process.execPath,['--test',dir+'/evaluation.test.mjs',dir+'/timeline.test.mjs',dir+'/preferences.test.mjs',dir+'/preference-model.test.mjs',dir+'/lolps-labels.test.mjs'],{stdio:'inherit'});process.exit(result.status??1);
