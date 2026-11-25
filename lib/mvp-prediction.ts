import weights from './models/lolps-base-v1.json';
import roleWeights from './models/lolps-role-shared-v1.json';
import {rankPreference} from './preference-model';
import {parseRoleBaselineModel,rankRoleBaseline} from './role-baseline-model';
import type {PreferenceModel} from './preference-model';
import type {Match} from './evaluation';
import type {MvpRecommendation} from './preferences';
import {personalWeights} from './browser-personal-model';
import type {BrowserPersonalModel} from './browser-personal-model';

const roleModel=parseRoleBaselineModel(roleWeights);
export const availableMvpModels={
 'lolps-base-15-v1':{version:'lolps-base-15-v1',labelSource:'lol.ps',trainingMatches:15,comparison:'경기 내 10명 비교'},
 'lolps-role-shared-55-v1':{version:roleModel.version,labelSource:'lol.ps',trainingMatches:roleModel.trainingMatches,comparison:'같은 포지션 기준 백분위 + 공통 가중치'},
} as const;
export type MvpModelVersion=keyof typeof availableMvpModels;
// Rollback changes this one selector; both frozen artifacts remain available.
export const activeMvpModelVersion:MvpModelVersion='lolps-role-shared-55-v1';
export const activeMvpModel=availableMvpModels[activeMvpModelVersion];
export function getPersonalLearningBase(){
 return activeMvpModelVersion==='lolps-role-shared-55-v1'?roleModel:null;
}
export function predictMvp(match:Match,version:MvpModelVersion=activeMvpModelVersion,personalModel?:BrowserPersonalModel|null){
 if(!Object.hasOwn(availableMvpModels,version))throw Error('지원하지 않는 MVP 모델 버전입니다.');
 if(personalModel&&version!=='lolps-role-shared-55-v1')throw Error('이 기본 모델은 개인 가중치를 지원하지 않습니다.');
 const ranking=personalModel?rankRoleBaseline({...roleModel,weights:personalWeights(personalModel,roleModel)},match):version==='lolps-role-shared-55-v1'?rankRoleBaseline(roleModel,match):rankPreference(weights as unknown as PreferenceModel,match);
 const winner=ranking[0];
 const recommendation:MvpRecommendation={kind:'learned-ranking',modelVersion:personalModel?.version??availableMvpModels[version].version,participantId:winner.participantId,score:winner.score};
 return {recommendation,ranking};
}
