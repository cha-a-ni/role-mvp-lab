# ROLE.GG LAB

**최근 전적의 AI MVP를 확인하고, 의견이 다른 경기만 내 기준으로 정정하는 개인 프로젝트.**

사용자가 별도 학습 파일을 만드는 방식에서, 전적 검색 안에서 피드백을 남기는 방식으로 전환하고 있습니다. 최종 목표는 기본 MVP 모델에 사용자별 정정을 학습해 이후 경기의 선정에 반영하는 것입니다. 현재는 **모델 추론과 정정 수집까지 연결**했고, 자동 재학습·개인화 모델 적용은 후속 단계입니다.

## 현재 구현

- Riot ID 검색 → 최근 솔로 랭크 5건 조회 → 유효한 경기마다 AI MVP 표시. 이전 경기 5건씩 추가 조회합니다. 5분 미만 등의 유효성 조건에 맞지 않는 경기는 제외합니다.
- 비교 데이터 업로드 없이 10명 후보를 학습된 순위 모델로 평가합니다.
- ‘MVP 정정하기’에서 다른 선수와 이유(선택 사항)를 저장하면 경기 목록과 상세 화면에 ‘내 MVP’를 바로 표시합니다.
- 정정 당시 AI 선택과 모델 버전을 사용자 선택과 분리해 보존합니다. 정정해도 현재 AI 순위나 다른 경기의 예측은 바뀌지 않습니다.
- 내 정정 기록, 같은 경기의 재선택·AI 선택으로 되돌리기, JSON 백업, 저장 오류 처리를 지원합니다.
- 기존 v1 선택 기록을 읽으며 예시 선택은 실제 정정 목록·학습용 백업에서 제외합니다.
- 양 팀 정글러의 최종 기록과 10/15분 성장 비교를 상세 보기에서 확인할 수 있습니다.
- 기존 백분위·역할 가중치·비교 표본 실험은 `/lab`에 보존합니다.

## 연결한 모델과 데이터

기본 모델은 **쌍대 로지스틱 순위 모델(Pairwise Logistic Ranking)**입니다. 골드/분, 챔피언 피해/분, 생존, 킬 관여, 시야/분, CS/분, 피해 경감/분, 아군 회복·보호막/분, CC/분, 오브젝트 피해/분의 10개 특징을 경기 내 백분위로 변환합니다. 순위 점수는 확률이나 보정된 실력 점수가 아닙니다. 생성형 AI나 장면 이해 모델은 아닙니다.

현재 앱은 이전에 **lol.ps MVP 15경기로 학습한 `lolps-base-15-v1`**을 사용합니다. 학습 코드는 `lib/preference-model.ts`, 연결된 파라미터는 `lib/models/lolps-base-v1.json`입니다. 학습 경기와 개인 정보 대신 파라미터만 앱에 포함합니다. lol.ps와 동일한 결과를 보장하거나 객관적인 MVP 정답이라고 주장하지 않습니다. 포지션별 가중치는 아직 따로 학습하지 않았습니다.

로컬에서 검증한 lol.ps 라벨은 기존 15건과 추가 50건, 총 65건입니다. 명시적인 MVP 배지만 사용했고 ACE는 제외했습니다. 경기 시간과 10명 전원의 Riot ID·KDA로 Riot 기록과 대조했으며, 사이트에서 경기 ID를 직접 확인한 방식은 아닙니다. 추가 50건 및 확정 개인 수정 8건은 이번 앱 연결에서 재학습하지 않았습니다. 과거 15건의 경기 단위 제외 검증 8/15는 작은 표본의 탐색 결과이며 일반화 성능이 아닙니다.

자세한 구현 범위와 후속 계획: [전적 안에서 MVP 정정](docs/in-app-feedback.md), [단계별 진행](docs/roadmap.md), [라벨 출처와 개인 수정](docs/lolps-personalization.md).

역할별 평가를 위한 오프라인 실험은 [포지션별 비교 기준](docs/role-comparison-experiment.md)과 [공통 가중치와 포지션별 조정](docs/role-weight-experiment.md)에 정리했습니다. 같은 계정의 개발용 55경기 교차 검증에서 lol.ps MVP 1위 일치는 경기 내 비교 31건, 같은 포지션 비교 38건, 포지션별 가중치 조정까지 적용한 경우 38건이었습니다. 앱에 연결한 모델과 개인 정정 기록에는 변화가 없습니다.

## 실행

Node.js 22.13 이상이 필요합니다.

```sh
npm ci
npm run dev
```

기본 로컬 주소는 `http://127.0.0.1:5173/`입니다. API 키 없이 예시 경기에서 모델 추론과 정정 동작을 확인할 수 있습니다. 실제 검색에는 무시되는 로컬 `.dev.vars` 파일에 `RIOT_API_KEY=...`를 설정합니다. 키는 서버 환경에서만 읽고 클라이언트에 전달하지 않습니다. 개발용 키가 만료되면 갱신해야 합니다.

```sh
npm run typecheck
npm test
npm run build
```

이전 오프라인 학습 실험은 다음 명령으로 실행합니다. 개인화 자동 학습 작업은 아닙니다.

```sh
npm run train:preference -- --input preferences.json --output data/example-run
npm run train:lolps -- --labels data/lolps-pilot/labels.json --personal preferences.json --output data/lolps-pilot/run
```

## 저장과 개인화의 경계

정정은 `localStorage`의 `role-mvp-preferences-v1`에 저장합니다. 현재 사용자 범위는 브라우저 하나이며 로그인이나 서버 동기화는 없습니다. 검색 대상 소환사와 정정하는 사용자는 별개입니다. 브라우저 데이터 삭제나 기기 변경에 대비해 JSON으로 백업할 수 있습니다. 백업에는 참가자 표시 이름과 직접 작성한 이유가 포함됩니다.

경기 스냅샷은 필요한 지표만 명시적으로 추려 저장하고, 원본 PUUID와 API 키는 제외합니다. 로컬 원본·학습 결과·수집 근거는 Git에서 무시되는 `data/`, 테스트 스크린샷과 탐색 스크립트는 `outputs/`에 보관합니다. 실제 사용자의 저장소를 변경하지 않는 별도 브라우저 컨텍스트에서 검증합니다.

다음 단계는 사용자별 서버 저장, 경기 전체를 분리한 고정 검증 세트, 새 정정이 쌓였을 때 자동 학습, 검증된 모델의 버전 전환입니다. 새 모델 적용 전까지는 피드백을 ‘학습 대기’로 표시합니다. 정정한 경기의 표시 변경을 모델 학습 성능으로 평가하지 않습니다. lol.ps 일치율과 개인 기준 일치율도 별도로 평가합니다.

## 한계와 검증

- 현재 모델은 소량·단일 계정 중심 자료로 학습했습니다. 패치·티어·포지션별 일반화와 개인화 효과는 검증 전입니다.
- 집계 지표로는 플레이 의도, 스킬 사용의 적절성, 희생의 가치를 직접 판단하지 못합니다.
- 같은 경기의 선수나 선수쌍을 학습과 검증 양쪽에 넣지 않습니다. 새 50건은 후속 학습 전에 일부를 검증용으로 분리해야 합니다.
- 검색 결과는 새로고침 시 다시 조회하며, API 오류 시 기존 표시와 저장된 정정을 지우지 않습니다.
- 타입 검사와 49개 단위 테스트를 통과했습니다. 실제 API 검색·MVP 정정·취소·새로고침·다른 경기 이동·백업·저장 실패·예시 제외·모바일 가로 넘침을 별도 브라우저에서 확인했습니다.
- 배포 환경의 실제 API 연결은 별도 검증이 필요합니다.
- 현재 Windows 환경에서 `npm run build`는 시작 메시지 이후 오류 설명 없이 종료 코드 1로 중단됩니다. 권한을 허용한 실행과 상세 로그에서도 동일했으므로 프로덕션 빌드 성공·배포 완료로 보고하지 않습니다. 개발 서버의 실제 검색과 정정 흐름은 위와 같이 별도 검증했습니다.

## 구조

- `app/page.tsx`: 최근 전적, 모델별 MVP, 내 정정 기록
- `components/mvp-review.tsx`: AI 선정과 사용자 정정의 분리 표시·저장
- `lib/mvp-prediction.ts`, `lib/models/`: 고정 버전 기본 모델 추론
- `lib/preferences.ts`: 호환되는 정정 저장·검증·백업
- `lib/preference-model.ts`: 순위 모델 특징·학습·검증
- `app/api/matches/route.ts`: 서버 전용 Riot API 연결
- `app/lab/page.tsx`: 과거 통계·백분위 실험
- `tests/`, `docs/`: 검증과 설계 의사결정 기록

기술: TypeScript, React, Vinext/Vite, Cloudflare Workers, Sites.

Riot 공식 자료: [API](https://developer.riotgames.com/apis/), [LoL 문서](https://developer.riotgames.com/docs/lol), [키 안내](https://developer.riotgames.com/docs/portal).

ROLE.GG is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
