import {roles} from './evaluation';
import type {Match,Role} from './evaluation';
import {preferenceFeatures,rankPreferenceVectors} from './preference-model';
import {rolePreferenceVectors} from './role-preference-experiment';

export type RoleBaselineModel={
 schemaVersion:1;version:string;kind:'pairwise-logistic-v1';
 featureTransform:'same-position-percentile-v1';
 features:typeof preferenceFeatures;weights:number[];trainingMatches:number;
 labelSource:'lol.ps';referenceVersion:string;reference:Record<Role,number[][]>;
};

export function parseRoleBaselineModel(input:unknown):RoleBaselineModel{
 const model=input as RoleBaselineModel;
 const fail=()=>{throw Error('역할별 비교 모델의 가중치와 기준 분포를 읽지 못했습니다.');};
 if(!model||model.schemaVersion!==1||model.kind!=='pairwise-logistic-v1'||model.featureTransform!=='same-position-percentile-v1'||model.labelSource!=='lol.ps')return fail();
 if(typeof model.version!=='string'||!model.version||model.referenceVersion!==model.version||!Number.isInteger(model.trainingMatches)||model.trainingMatches<1)return fail();
 if(JSON.stringify(model.features)!==JSON.stringify(preferenceFeatures)||!Array.isArray(model.weights)||model.weights.length!==preferenceFeatures.length||!model.weights.every(Number.isFinite))return fail();
 for(const role of roles){
  const columns=model.reference?.[role];
  if(!Array.isArray(columns)||columns.length!==preferenceFeatures.length||columns.some(col=>!Array.isArray(col)||!col.every(Number.isFinite)))return fail();
 }
 return model;
}

export function rankRoleBaseline(model:RoleBaselineModel,match:Match){
 return rankPreferenceVectors(model.weights,match,rolePreferenceVectors(match,model.reference));
}
