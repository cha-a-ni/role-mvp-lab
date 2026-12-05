# Google 로그인

Google 계정 인증 후 서버가 확인한 계정 ID로 정정 기록과 개인 모델을 D1에 저장한다. 서버 저장은 로컬 환경에서 검증했으며 실제 호스팅·운영 DB 배포는 별도다. [계정별 서버 저장](server-workspace.md)을 참고한다. 소환사 검색은 로그인 없이 계속 사용할 수 있다. 검색하는 Riot ID와 로그인한 Google 사용자는 별개다.

## 최초 설정

1. [Google Cloud Console](https://console.cloud.google.com/)에서 프로젝트를 만들거나 선택한다.
2. Google Auth Platform의 Branding에서 앱 이름 `ROLE.GG LAB`, 지원 이메일, 개발자 연락처를 설정한다. Audience는 개인 Google 계정도 쓸 수 있는 External로 설정한다. Testing 상태라면 사용할 계정을 테스트 사용자로 등록한다.
3. Clients에서 **웹 애플리케이션** OAuth 클라이언트를 만든다.
4. 승인된 리디렉션 URI에 아래 주소를 정확히 등록한다. 서버에서 인증 코드 흐름을 사용하므로 JavaScript origin 등록은 이 구현의 필수 조건이 아니다.

   ```text
   http://127.0.0.1:5173/api/auth/callback/google
   ```

5. 발급한 Client ID와 Client secret을 Git에서 제외한 `.dev.vars`에 저장한다. 채팅이나 GitHub에는 올리지 않는다.

   ```dotenv
   GOOGLE_CLIENT_ID=발급한_Client_ID
   GOOGLE_CLIENT_SECRET=발급한_Client_secret
   AUTH_ORIGIN=http://127.0.0.1:5173
   AUTH_SECRET=32바이트_난수의_base64url_값
   ```

   `AUTH_SECRET`은 Google에서 발급하는 값이 아니라 우리 앱의 쿠키 암호화 키다. 다음 명령으로 생성한다. 이미 있다면 유지한다.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

6. 개발 서버를 재시작하고 `http://127.0.0.1:5173/login`에서 로그인한다. `localhost`와 `127.0.0.1`은 서로 다른 주소·브라우저 저장소이므로 섞어 쓰지 않는다. localhost를 사용할 경우 `AUTH_ORIGIN`과 승인된 URI를 모두 일치시킨다.

배포 시에는 배포 호스트의 비밀 환경 변수에 네 값을 설정한다. `AUTH_ORIGIN`은 실제 HTTPS 사이트 origin으로 바꾸고, Google에도 해당 callback URI를 등록한다. Google 심사·공개 상태 요구사항은 실제 공개 범위와 요청 권한에 따라 확인한다. 이 코드 변경은 사이트 배포나 Google 앱 등록을 수행하지 않는다.

## 이동과 저장

```text
브라우저 → /api/auth/google → Google 계정 선택·동의
Google → /api/auth/callback/google (일회용 code + state)
우리 서버 → Google 토큰 엔드포인트 (code, PKCE verifier, client secret)
우리 서버 → Google 공개 키로 ID token 검증
우리 서버 → 암호화한 HttpOnly 세션 쿠키 발급 → 원래 화면
브라우저 → /api/auth/session → 표시 이름과 앱 사용자 ID
브라우저 → /api/workspace → 인증한 사용자의 D1 기록 조회·저장
브라우저 → 계정 캐시 → 정정·학습·추천 (변경사항 서버 동기화)
```

- OAuth 처리는 `oauth4webapi`를 사용한다. state, nonce, PKCE S256, 발급자·수신자·만료·서명을 확인한다.
- 요청 범위는 `openid profile`이다. 이메일, Gmail, Drive 접근 권한은 요청하지 않는다.
- 사용자 ID는 변경 가능한 이름·이메일 대신 Google `sub`의 SHA-256 해시를 사용한다. ID는 익명화 보장이 아니라 계정 연결용 식별자다.
- Google 토큰은 콜백 처리 중 서버 메모리에서만 사용하며 저장하거나 클라이언트에 보내지 않는다. 세션에는 앱 ID, 표시 이름, 발급·만료 시각만 담는다.
- 세션 쿠키는 AES-GCM으로 보호하고 HttpOnly·SameSite=Lax를 설정한다. HTTPS에서는 Secure도 설정한다. 7일 후 재로그인한다. OAuth 흐름 쿠키는 10분 후 만료되며 성공·실패 시 삭제한다.
- 세션 확인 응답은 캐시하지 않는다. 로그아웃은 같은 origin에서 보낸 POST만 허용하며 앱 쿠키를 삭제한다. Google 계정 전체를 로그아웃하거나 연동 동의를 철회하지 않는다.
- DB 기반 세션 폐기 기능은 없다. 로그아웃은 현재 브라우저 쿠키를 지우며, 이미 복사된 세션을 서버에서 즉시 폐기하는 기능이나 전체 기기 로그아웃은 후속 범위다.

## 기존 데이터와 계정 분리

게스트는 기존 `role-mvp-workspace-v1`과 `role-mvp-preferences-v1`을 그대로 쓴다. 로그인한 계정은 서버 저장과 `role-mvp-server-workspace-v1:account:<사용자 ID>` 캐시를 사용한다. 이전 계정별 개별 키의 기록은 같은 계정의 서버 최초 기록으로 이전하며 원본 키는 보존한다. 실험실의 수동 가중치는 계정별 로컬 설정으로 분리한다.

기존 게스트 기록은 자동으로 특정 계정에 귀속시키지 않으며 삭제하지 않는다. 로그아웃하면 다시 게스트 기록이 보인다. 계정 A와 B는 서로의 정정·개인 모델을 추천에 쓰지 않는다. 다른 탭에서 계정이 바뀌면 포커스 시 및 주기적으로 상태를 확인하고 페이지를 새로고침한다. 세션 확인 실패 시에는 임의의 게스트 저장소로 전환하지 않고 저장·학습을 중지한다.

브라우저 저장소는 이 기기 사용자가 개발자 도구로 볼 수 있다. 계정별 키는 데이터 혼용 방지를 위한 구분이며 서버의 접근 통제를 대신하지 않는다. 서버 API는 요청마다 인증 쿠키와 데이터 소유자를 검증하며, 브라우저의 사용자 ID만 믿고 접근을 허용하지 않는다. 백업에는 현재 계정 공간의 데이터만 포함한다.

## 검증 범위

자동 검증: 정상 OIDC 콜백과 세션 읽기, 잘못된 state·nonce·audience·issuer·서명·만료 거부, 쿠키 변조 거부, 외부 redirect 거부, 로그아웃 origin·메서드 검사, 설정 누락 처리, 게스트·두 계정 저장소 분리. 가짜 공급자 응답과 테스트용 RSA 키로 검증하며 실제 Google 사용자 인증 성공을 의미하지 않는다.

실제 Google 로그인 완료는 OAuth 클라이언트 등록·로컬 환경 변수 설정 후 별도로 확인해야 한다.

공식 참고: [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect), [OAuth 웹 서버 흐름](https://developers.google.com/identity/protocols/oauth2/web-server).
