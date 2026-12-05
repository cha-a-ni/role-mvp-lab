'use client';
import type {BrowserPersonalModel} from '../lib/browser-personal-model';
export function PersonalModelPanel({ready,busy,supported,active,model,compatible,count,pending,needsTraining,error,status,onTrain,onUsePersonal}:{ready:boolean;busy:boolean;supported:boolean;active:boolean;model:BrowserPersonalModel|null;compatible:boolean;count:number;pending:number;needsTraining:boolean;error:string;status:string;onTrain:()=>void;onUsePersonal:(enabled:boolean)=>void}){
 return <section className="panel personal-model-panel" aria-label="내 선택 학습"><div className="personal-model-heading"><div><div className="eyebrow">MY MVP MODEL</div><h2>내 선택을 다음 추천에 반영</h2></div><span className="pill">{!ready?'저장 정보 확인 중':active?'내 학습 모델 사용 중':'기본 모델 사용 중'}</span></div>
  <p className="personal-model-summary">{ready?`실제 경기 선택 ${count}개 · 새로 반영할 선택 ${pending}개`:'브라우저의 선택 기록과 개인 모델을 확인하고 있습니다.'}{model&&compatible&&` · 학습 완료 ${model.trainingMatches}개`}</p>
  {model&&!compatible&&<p className="preference-error">기본 모델의 기준이 바뀌었습니다. 저장한 선택을 다시 반영하면 새 개인 모델을 만듭니다.</p>}
  <div className="personal-model-actions"><button type="button" className="button primary" disabled={!ready||busy||!supported||!count||!needsTraining} onClick={onTrain}>{busy?'학습하고 저장하는 중…':'내 선택 반영하기'}</button>{model&&compatible&&<button type="button" className="button secondary" disabled={!ready||busy} onClick={()=>onUsePersonal(!active)}>{active?'기본 모델 사용':'학습 모델 사용'}</button>}<span>{!count?'실제 경기에서 MVP를 선택하면 학습할 수 있어요.':!needsTraining?'저장된 최신 선택을 모두 학습했습니다.':'학습이 끝나면 다른 경기의 AI 추천 계산에도 사용합니다.'}</span></div>
  {status&&<p className="preference-status" role="status">{status}</p>}{error&&<p className="preference-error" role="alert">{error}</p>}
  <p className="review-footnote">로그인하면 정정 기록과 개인 모델을 서버에 동기화합니다. 게스트는 이 브라우저에 저장하며, 예시 경기는 학습에서 제외합니다. 기록과 모델은 ‘내 정정 기록’에서 함께 백업할 수 있습니다.</p>
 </section>;
}
