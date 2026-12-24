<p align="center"><img src="docs/pennymap-icon.webp" width="128" alt="pennymap — 민트 글래스 지도와 샴페인 골드 동전"></p>

# pennymap — 내 돈의 흐름을 보여주는 지도

Excel MVP에서 시작해 매일 실제 사용하는 개인 맞춤형 금융관리 웹앱으로 발전시킨 AI 협업 프로젝트입니다. 작은 돈(penny)의 기록을 모아 나만의 금융 지도(map)를 만듭니다.

**[최신 제품 소개 사이트 · 공개 체험](https://flow-mauve-finance.actualstone33.chatgpt.site)** · [가상 데이터 체험 · 로그인 불필요](https://flow-mauve-finance.actualstone33.chatgpt.site/demo/) · [빈 템플릿 실행 · 로그인 불필요](https://flow-mauve-finance.actualstone33.chatgpt.site/template/) · [Notion 포트폴리오](https://app.notion.com/p/43d6a51db6198150a6cacda2e9ec6036)

**이전 공개 사이트 v16 (2026.12.23)** · Google 로그인 및 기기 간 동기화 실사용 소개, 로그인 없는 빈 템플릿 실행 경로 추가. 기존 반영: 브랜드 심벌, 실제 웹앱 직접 조작, 선택 시연, 단계별 설정 가이드, CSV 미리보기 복귀, 모바일 시연 영역 높이 보완, 향후 개선 계획. 기존 독립 실행 HTML은 유지하고, 계정 연동 개인 실사용 앱은 아래 별도 주소로 제공합니다.

## 왜 pennymap인가 — 기록에서 계획으로

토스를 즐겨 사용하면서도 몇 달 뒤 예상 수입과 지출을 직접 입력하고 수중에 얼마가 남을지 미리 확인하고 싶었습니다. 예상치가 실제와 달라지더라도 계획을 세우는 과정이 소비 습관을 돌아보고 불필요한 지출을 줄이는 데 도움이 됐습니다. Excel에서 시작한 이 습관을 미래 거래, 월별 개별 예산, 카드 결제일과 월말 예상 자산의 이월을 연결하는 웹앱으로 발전시켰습니다.

기존 금융앱을 대체하거나 경쟁 서비스의 기능이 부족하다고 주장하는 것이 아니라, 미래의 돈을 직접 설계하고 싶은 사용 목적에 맞춘 보완 도구입니다. 은행·카드사 직접 연동과 예상 잔액의 정확성 보장은 제공하지 않으며, 절약 효과나 시장 수요는 정량적으로 검증하지 않았습니다.

**최신 소개사이트 v19** — 제품 기획 의도 반영 및 [포트폴리오용 축소 미리보기](https://flow-mauve-finance.actualstone33.chatgpt.site/portfolio-preview/). 기존 기능과 애니메이션 유지. 12/24 실제 앱 날짜·입력 UX 개선 및 이전 자동 검사 31개 통과 기록은 [변경 이력](CHANGELOG.md)을 참고하세요.

## 제품에서 해결한 실제 불편

| 문제 | 설계 및 구현 |
| --- | --- |
| 생활비와 별도 목적의 계좌가 합산됨 | 계좌별 잔액·총자산 포함 여부를 직접 설정 |
| 구매일과 카드 대금일이 달라 미래 지출 파악이 어려움 | 결제일 1–31일 및 할부, 출금 계좌 연결 시 결제일에 가계부 잔액 자동 차감. 구매 즉시 차감 방식도 선택 가능하며 소비 통계는 거래 기준 유지 |
| 월마다 예정 지출이 달라짐 | 기본 예산과 해당 월의 개별 예산 분리, 기본값으로 복원 |
| 반복 지출 수정이 번거로움 | 일·주·월·년 맞춤 간격, 평일·주말·매일 및 복수 요일, 종료일, 단건/이후 모두/전체 수정 |
| 모바일 달력에서 거래명이 잘림 | 날짜별 요약 달력과 상세 내역, 홈/가계부/통계 탐색 |
| 여러 터치가 필요한 금액·분류 입력 | 0 플레이스홀더, 자동 콤마, 빠른 금액 추가·지우기, 최근 거래 추천 |
| 고정비와 생활비·투자 정보를 구분하기 어려움 | 반복·할부 예산 포함 선택, 카테고리별 잔액, 지출·투자·월간 자산 흐름 |

홈 카운트업, 슬라이딩 탭, 생활비 진행률, 날짜 상세 드로어, 월 전환, 통계 도넛과 비율 막대에 목적에 맞는 마이크로 인터랙션을 적용했습니다.

## 실행 및 공개 자료

- **[가상 데이터 체험판](https://flow-mauve-finance.actualstone33.chatgpt.site/demo/)** — 로그인 없이 바로 실행. 가상 거래 32건, 결제수단 4종, 투자 5종, 예산 6개. [독립 HTML 소스](index.html)
- **[빈 템플릿 실행](https://flow-mauve-finance.actualstone33.chatgpt.site/template/)** — 로그인 없이 시작. 신규 브라우저에서는 자산 0원, 거래 없음. [독립 HTML 소스](blank.html)
- **[정식 개인 실사용 앱](https://pennymap-sync-dev.hyobinim18.workers.dev/)** — Google 로그인으로 기기 간 자동 동기화. 공개 체험판과 별도 저장이며 실제 금융정보는 공개되지 않는다.
- **[변경 이력](CHANGELOG.md)** · **[제품 소개 사이트 개발 기록](docs/FLOW_WEBSITE.md)** · **[브랜드 결정 기록](docs/PENNYMAP_BRAND.md)**
- 독립 HTML은 Tailwind CSS·Chart.js를 내장합니다. 파일 미리보기가 JavaScript를 제한할 경우 다운로드 후 Safari/Chrome에서 엽니다. 예시 파일과 빈 템플릿은 별도 저장 키를 사용합니다.

<details>
<summary>이전 개발 단계의 실제 화면 (홈, 모바일, 달력·내역, 통계)</summary>

아래 캡처는 초기 포트폴리오의 가상 데이터 화면으로, 개발 과정 비교를 위해 보존했다. 최신 UI와 실제 모션은 위 최신 HTML에서 실행할 수 있다.
### 홈
![홈 대시보드](screenshots/final-home.png)

### 홈 · 모바일 (390px)
<p>
  <img src="screenshots/final-mobile-home.png" width="330" alt="모바일 홈 자산과 계좌">
  <img src="screenshots/final-mobile-budget.png" width="330" alt="모바일 홈 예산과 자산 흐름">
</p>

### 가계부 · 달력
![달력](screenshots/final-ledger-calendar.png)

### 가계부 · 내역
![거래 목록](screenshots/final-ledger-list.png)

### 통계
![통계](screenshots/final-stats.png)

</details>

## 개발 및 검증

Excel 4개월 → 13개월 → 모바일 반응형 웹앱 → 계좌·반복·할부·예산 확장 → 입력 및 모션 개선 → 실제 조작 가능한 소개 사이트

| 가상 입력 | 확인 결과 |
| --- | --- |
| 총자산 제외 계좌 50만원에서 7천원 지출 | 독립 잔액 493,000원, 전체 자산 2,759,000원 유지 |
| 12만원 / 3개월 / 결제일 14일 | 다음 3개월에 4만원씩 생성 |
| 10일 간격의 맞춤 반복 | 지정한 종료일까지 12/27, 1/6, 1/16 생성 |
| 반복·할부 75,000원 예산 포함 여부 변경 | 생활비 잔액 510,000원 ↔ 435,000원 |

- 초기 렌더링과 예산의 런타임 오류는 가상 데이터 및 DOM 스모크 테스트로 확인·수정.
- 390px·1200px Chromium에서 네트워크 차단 상태의 독립 HTML 동작을 확인한 기존 검증 기록이 있음.
- 소개 사이트는 스크롤 연동·재생 중단·사용자 제어를 중심으로 개선. 시연 프레임 높이를 명시하고 앱 스크롤 영역과 탭바를 분리했으며, 데스크톱 브라우저에서 높이와 스크롤을 확인. iPad 실기기 재확인은 필요.

## 클라우드 동기화 — 개인 실사용 전환 (2026.12.23)

**[pennymap 개인 실사용 웹앱](https://pennymap-sync-dev.hyobinim18.workers.dev/)** — Google 계정 로그인, 기기 간 자동 동기화, 로그아웃, JSON 백업 및 가져오기.

- 기존 로컬 저장본과 분리하여 Supabase 이메일 인증 및 RLS, 거래 버전·충돌·중복 제어, 오프라인 재시도를 개발하고 실제 서버 인증·API 검사 40건을 통과한 기록이 있습니다.
- Google 로그인 개발판을 Cloudflare에 배포한 뒤 사용자가 iPhone과 iPad에서 동일 계정의 동기화를 직접 확인했습니다. 기존 주소·인증·저장 키를 그대로 유지하면서 개인 실사용 화면으로 전환했습니다. 기존 실제 데이터는 가져오거나 삭제하지 않았습니다.
- 승인된 UX: 상단 계정 카드 대신 하단 텍스트형 동기화 상태와 동기화·로그아웃·JSON 버튼, 모바일 44px 터치 영역. 기존 가계부 UI·계산·애니메이션 코드는 변경하지 않았습니다.
- 최신 회귀 검사: 자동 검사 30개, 390px/1280px Chromium 및 모의 인증 세션 2개를 사용한 동기화·오프라인 재시도·로그아웃/재로그인·원본 저장소 보호 검증 통과. 실제 배포 주소의 초기 화면과 기기 전용 모드 하단도 확인했습니다. 실제 Google 재로그인은 사용자가 확인할 항목입니다.
- 사용자별 접근 제한 및 비로그인 직접 접근 제한을 서버 권한 메타데이터에서 재확인했습니다. 개인 실사용 전환이며 불특정 다수 공개 서비스의 보안 인증을 뜻하지 않습니다. 최초 인증 및 오프라인 새 세션 시작에는 네트워크가 필요할 수 있고, 기기 저장소는 별도 암호화하지 않습니다.
- [초기 동기화 설계와 QA](https://github.com/hyobinim/personal-finance-webapp/blob/feature/cloud-sync-dev/sync-dev/README.md) · [현재 배포 브랜치](https://github.com/hyobinim/personal-finance-webapp/tree/feature/google-oauth-dev) · [실사용 UX 변경](https://github.com/hyobinim/personal-finance-webapp/commit/c15052942ad4ceedc46487fcd2715f56a72099a4) · [회귀 검사](https://github.com/hyobinim/personal-finance-webapp/commit/0e953ebc97c2890889454aa132856afbc7507094)

## 향후 개선 계획

- 여러 팔레트의 즉각 적용 및 테마 저장
- 장기 오프라인·다양한 기기 및 외부 사용자 공개 전 추가 보안·인증 검증
- 백업·복구 및 중복 확인 개선
- 월별 소비·자산 변화 비교와 결제 예정일 분석

소개 사이트에 계획으로 표시되며, 현재 공개 웹앱에서 모두 사용 가능한 기능이라는 의미는 아닙니다.

## 역할 · 기술 · 한계

개인 프로젝트: 문제 정의, 사용 맥락·데이터 기준 설계, UX 대안 평가, 실사용 피드백 및 검증. Gemini/ChatGPT 등 AI의 코드 구현·수정·QA 지원을 활용했습니다.

HTML · CSS/Tailwind · Vanilla JavaScript · Chart.js · localStorage · CSV · Excel / 계정 연동판: Supabase Auth·PostgreSQL·RLS·Google OAuth·Cloudflare Workers

예시 데이터는 전부 가상입니다. 실제 금융정보는 공개하지 않으며 카드 결제일은 사용자 설정 기반 시뮬레이션으로 실제 금융사와 연동되지 않습니다. 외부 사용자 성과 및 모든 기기·경계 조건의 검증을 주장하지 않습니다.
