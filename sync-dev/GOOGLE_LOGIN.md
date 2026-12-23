# pennymap — Google 계정 기반 동기화 개발판

2026-12-23 · 새 브랜치 `feature/google-oauth-dev` · 가상 데이터 전용. 기존 main·cloud-sync-dev·daycirclet 및 금융 기록은 그대로 유지하였다. 기존 hosted 검증 40개는 이메일 방식의 선행 검증이며 Google 실인증은 아직 아니다.

## 설계
- daycirclet develop의 server/public-worker.mjs와 sync/public-client.mjs를 읽고 동일한 서버 PKCE, Secure·HttpOnly·SameSite=Lax 쿠키, 계정 연속성 검사를 적용했다. daycirclet의 데이터베이스/키/프로젝트는 사용하지 않는다.
- 기존 pennymap의 mc_pull_snapshot / mc_apply_batch RPC를 호출한다. 사용자 ID는 실제 Supabase Auth user endpoint에서 얻으며 계정 헤더는 현재 인증 사용자와 일치하는지 검증하는 용도로만 쓰인다. 개발 Supabase ref를 고정했다. Secret/service-role 키는 사용하지 않는다.
- OAuth 로그인/콜백/갱신/로그아웃은 Worker에서 처리하고 서비스 키·Google secret·인증 토큰을 브라우저 JavaScript에 전달하지 않는다. 쓰기에는 동일 origin 검사를 적용한다.
- 기존 금융 계산, 원본 저장 키, UI, 애니메이션 및 동기화 프로토콜 유지. 서버에 기존 기록이 있을 때 먼저 읽고, 빈 계정에는 초기 빈 설정만 생성한다. 게스트 거래는 자동 이전되지 않는다. JSON 백업·충돌·오프라인 pending 처리 유지. 디바이스의 localStorage는 암호화 저장소가 아니며 실제 데이터 사용 전 별도 검토 필요.
- 웹앱 제목, favicon, apple-touch-icon, manifest에 선택한 민트 지도·샴페인 골드 동전 아이콘 적용. 새로운 개발 도메인에서만 배포한다. 오프라인 새로 열기 시 온라인 재인증 필요; 로그인한 열린 탭의 오프라인 변경은 저장 후 재연결 때 처리된다.

## 실제 Google 로그인 준비 (아직 미설정)
- Cloudflare Workers & Pages에서 별도 Worker를 만들고 이 저장소의 `feature/google-oauth-dev` 브랜치를 선택한다. 운영 Worker의 설정은 변경하지 않는다.
- Root directory: `sync-dev`, Build command: `npm ci && npm run build`, Deploy command: `npx wrangler deploy --config wrangler.google-dev.toml`. Worker 이름은 pennymap-sync-dev. 실제 발급된 HTTPS 주소를 확인한다.
- Cloudflare 개발 Worker 변수 `SUPABASE_PUBLISHABLE_KEY`에는 MoneyCal-sync-dev의 publishable key만 사용한다. Google Client Secret은 Google Cloud에서 생성 후 Supabase의 Google Provider에 직접 보관한다. GitHub/채팅에는 넣지 않는다.
- Google Cloud에서 새 OAuth 웹 애플리케이션 client와 pennymap 이름/아이콘, 테스트 audience를 설정한다. Google에 등록할 redirect URI: `https://okcmjirxahzoedkkmgzc.supabase.co/auth/v1/callback`. 필요한 Google scope는 openid, email, profile뿐이다. Google Calendar/Drive 권한은 요청하지 않는다.
- 해당 Supabase 프로젝트 Authentication > Providers에서 Google을 설정한다. URL Configuration에는 실제 개발 Worker URL 및 정확한 `https://<실제-dev-host>/api/auth/callback`을 허용한다. 운영 주소나 daycirclet 주소를 수정하지 않는다.
- 두 Google 테스트 계정 및 아이폰/아이패드/PC에서 확인: 동일 계정 새로 열기, 다른 계정 접근 거부, 두 기기 내역 변경, 충돌, 오프라인 복귀, 로그아웃·계정 변경, 백업 복원, 홈 화면 아이콘. 실제 개인 데이터 가져오기 전 기존 백업 및 정책/보안 검토 필요. 외부 공개 Google OAuth는 consent/branding 설정·검증 여부 확인 후 별도 결정.

## 검증
- 기존 Node/PGlite 24개 + Google Worker 및 클라이언트 모의 검사 6개 = 30개 통과. 검증 내용: OAuth PKCE URL, 원본 복귀, 쿠키 속성, 익명/non-Google 계정 차단, 계정 불일치 차단, 동일 origin 검사, batch 형식, 사용자 JWT로 RPC 전달.
- 390px Chromium, 두 독립 synthetic API 세션: 가상 JSON 가져오기, 동일 계정 거래 조회, 오프라인 실제 거래 입력 및 복귀, 달력/내역/통계, 기존 원본 저장소 sentinel 유지, 브라우저 타이틀/아이콘 링크 확인. 실제 Google, Cloudflare dev 배포 및 실기기는 아직 검증하지 않았다.
- 빌드: `cd sync-dev && npm ci && npm test && npm run build`. 모의 브라우저: `node google-browser-smoke.mjs` (Playwright Chromium 설치 필요; CHROMIUM_PATH로 지정 가능).
- 참고: https://supabase.com/docs/guides/auth/social-sign-in/auth-google · https://supabase.com/docs/guides/auth/sessions/pkce-flow · https://supabase.com/docs/guides/auth/redirect-urls

운영 이전은 하지 않았다. 개별 계정 간 쿠키 갱신 동시성, XSS/CSP, 인증 세션 만료, 백업, 보안 어드바이저 경고, iOS 홈 화면 웹앱 동작과 장기 오프라인 데이터 저장을 실제 테스트해야 한다.

## Cloudflare 개발 배포 진행 기록 (2026-12-23)
- 사용자가 실제 데이터 없이 초기 빈 템플릿 배포에 사용한 기존 Worker를 `pennymap-sync-dev`로 변경했다. 별도 GitHub 개발 브랜치의 빌드 설정을 적용하도록 안내했다. 기존 main 및 개인 파일은 수정하지 않는다.
- 배포 URL: https://pennymap-sync-dev.hyobinim18.workers.dev (사용자 대시보드에 표시된 주소). 빌드 성공과 실제 서비스 동작은 확인 대기 중이다.
- 정적 파일 직접 업로드 메뉴는 서버 OAuth/RPC 라우팅을 배포하지 못하므로, 이 문서 커밋으로 연결된 개발 브랜치의 Cloudflare 자동 빌드를 요청한다. 런타임 변수는 Settings 최상단 Variables and secrets에서 설정한다.


## 2026-12-23 — 월별 예산 및 카드 현금 정산
- 월별 예산: 기본값과 해당 월 전용 설정을 분리. 기존 데이터는 자동 변경하지 않음.
- 카드 정산: 결제수단별 정산 계좌와 적용 시작월을 사용자가 설정한 후 적용. 기존 거래 원본은 그대로 유지하고 정산 확인 기록만 별도 저장.
- 소비·예산 통계와 실제 정산 기준 현금 지출을 구분. 정산 예정은 자동 계산되지만 출금 확정은 사용자가 직접 입력하며 은행 연동은 아님.
- 확인된 거래의 수정·삭제 보호 및 정산 취소 제공. 분할 정산은 지원하지 않음. 과거 거래에는 소급 적용하지 않으며, 이미 수동으로 출금 내역을 따로 기록한 경우 이중 기록을 주의.
- QA: npm run build, npm test (30 tests), Google browser smoke, card browser smoke. 가상 데이터 및 모의 인증/서버 환경에서 테스트. 실제 사용자 데이터 접근 또는 변경 없음.
- 실서비스 배포 및 다기기 실제 계정 재검증은 별도 확인 필요.
