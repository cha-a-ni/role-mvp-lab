import weights from './models/lolps-base-v1.json';
import {rankPreference} from './preference-model';
import type {PreferenceModel} from './preference-model';
import type {Match} from './evaluation';
import type {MvpRecommendation} from './preferences';

// Frozen, previously trained 15-match teacher model. The newly collected 50
// games and personal corrections are deliberately not fitted on page load.
export const activeMvpModel={version:'lolps-base-15-v1',labelSource:'lol.ps',trainingMatches:15} as const;
export function predictMvp(match:Match){
 const ranking=rankPreference(weights as unknown as PreferenceModel,match);
 const winner=ranking[0];
 const recommendation:MvpRecommendation={kind:'learned-ranking',modelVersion:activeMvpModel.version,participantId:winner.participantId,score:winner.score};
 return {recommendation,ranking};
}
