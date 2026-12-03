# TO ME

**TO ME** (Token Meter)는 구독 중인 AI(Claude, ChatGPT 등)의 **5시간 한도와 주간 한도**를 화면 맨 위에 작게 보여주는 Windows·macOS 위젯입니다. 같은 서비스의 계정을 여러 개 동시에 볼 수 있습니다.

## 기능

- **상단 바 (기본)**: 화면 맨 위 36px만 씁니다. 칸 10개가 5시간 한도(칸당 10%), 아래 가는 선이 주간 한도입니다. 누르면 계정별 상세가 펼쳐집니다. 5시간 한도는 초기화 시각, 주간 한도는 "이번 주 목 09:00"처럼 요일로 보여줍니다.
- **레이아웃 6종**: 상단 바, 아이콘만(안쪽 테두리 5시간, 바깥 테두리 주간), 숫자 한 줄, 소형, 카드형(테두리가 주간 게이지, 누르면 상세), 세로 도킹(상세가 옆으로 펼쳐짐)
- **크기 3종**: 작게, 보통, 크게
- **이동**: 왼쪽 손잡이를 끌어 옮기고, 화면 맨 위나 가운데에 가까이 가면 붙습니다. 위치는 저장됩니다.
- **여러 계정**: 같은 서비스의 계정을 여러 개 추가할 수 있고, 계정마다 따로 로그인 상태를 보관합니다. 이름을 비워 두면 로그인 이메일의 앞부분이 이름이 되고, 작은 레이아웃에서는 같은 서비스 계정이 둘 이상일 때 이름의 첫 글자로 구분합니다.
- **갱신과 알림**: 3, 5(기본), 10, 15, 30분 중 고른 간격으로 갱신하고(상세를 열 때 1분 넘게 지났으면 바로 갱신), 남은 한도가 기준(기본 20%, 5%) 아래로 내려가면 Windows 알림을 띄웁니다. 서비스가 "요청이 너무 많다"(429)고 하면 다음 갱신까지 간격을 두 배씩(최대 1시간) 늘렸다가 성공하면 원래대로 돌아갑니다. 갱신은 사용량 숫자만 읽으므로 AI 사용량(토큰)은 줄지 않습니다.
- **트레이 아이콘**(Mac은 메뉴 막대 아이콘, 옆에 가장 적게 남은 5시간 한도 표시), 시작 시 자동 실행, 항상 위에 표시
- **새 버전 알림**: 새 버전이 나오면 설정 창과 트레이 메뉴에 "새 버전 있음"이 보이고, 누르면 내려받기 페이지가 열립니다.

모든 수치는 **남은 한도**입니다. 안 썼으면 100%이고 게이지가 꽉 차 있습니다. 색은 평소 흰색이고, 30% 이하로 남으면 주황, 10% 이하면 빨강으로 바뀝니다.

토큰이 줄 때마다 게이지가 갈리듯 부서지며 줄어드는 짧은 모션이 나옵니다("토큰이 갈린다"). 설정 > 알림의 "움직임 효과"로 끌 수 있고, Windows의 애니메이션 끄기 설정도 따릅니다.

## 지원하는 계정

설정에서 서비스(Claude 또는 ChatGPT)를 고르고 "추가"를 누르면 앱 안 로그인 창이 열립니다. 이 PC의 Claude Code / Codex에 이미 로그인되어 있다면, 그 아래 작은 링크로 그 계정을 가져올 수도 있습니다.

| 서비스 | 방식 | 보여주는 한도 |
|---|---|---|
| Claude | 앱 안 로그인 창에서 claude.ai 로그인 (기본) | 5시간, 주간, 주간(Sonnet/Opus) |
| ChatGPT | 앱 안 로그인 창에서 chatgpt.com 로그인 (기본) | Codex 5시간, Codex 주간 |
| Claude | 이 PC의 Claude Code 로그인 가져오기 (최소 5분 간격) | 5시간, 주간 |
| ChatGPT | 이 PC의 Codex 로그인 가져오기 | 5시간, 주간 |

ChatGPT의 5시간/주간 한도는 **Codex 사용량 기준**입니다. 일반 채팅의 메시지 한도는 서버가 수치로 주지 않아 표시할 수 없습니다.

사용량은 각 서비스 웹사이트가 쓰는 **비공식 경로**로 읽습니다([조사 보고서](docs/01-data-sources.md)). 서비스가 바뀌면 해당 계정에 "오류"가 표시되고, 마지막 값은 흐리게 남습니다. 로그인 정보는 이 PC의 앱 데이터 폴더에만 저장되고 다른 곳으로 보내지 않습니다.

## 설치

[Releases](https://github.com/matthewljh33/ai-usage-widget/releases/latest)에서 내려받습니다.

- **Windows**: `TO-ME-Setup-<버전>.exe`를 실행합니다. 코드 서명이 없어서 처음 실행할 때 Windows SmartScreen 경고가 뜰 수 있습니다("추가 정보 → 실행").
- **Mac (베타)** (Apple 실리콘 + Intel, macOS 12 이상): `TO-ME-<버전>-mac.dmg`를 열고 TO ME를 응용 프로그램 폴더로 끌어다 놓습니다. Apple 개발자 서명이 없어 처음 한 번은 **시스템 설정 › 개인정보 보호 및 보안 › "그래도 열기"** 가 필요합니다. [Mac 설치 안내](docs/mac-install.md)를 보세요.

## 개발

```bash
npm install
npm start          # 위젯 실행
npm test           # 응답 해석과 설정 저장 테스트
npm run dist       # Windows 설치 파일 (Windows에서 실행)
npm run dist:mac   # Mac dmg/zip, Apple 실리콘 + Intel 공용 (Mac에서 실행, ad-hoc 서명)
```

### 구조

```
src/main/main.js              창, 트레이, 로그인 창, IPC
src/main/usage.js             갱신 주기, 실패 시 간격 늘리기, 알림 판단
src/main/store.js             설정 파일 (Windows %APPDATA%, Mac ~/Library/Application Support 아래 AI Usage Widget/settings.json, 1.1.0 전 이름의 폴더를 그대로 씀)
src/main/updates.js           새 버전 확인 (GitHub 최신 릴리스와 비교, 알림만)
src/main/providers/           서비스별 사용량 가져오기
  normalize.js                서비스 응답 → 공통 형태 { fiveHour, weekly, extras, plan }
src/renderer/widget/          위젯 화면 (레이아웃 6종)
src/renderer/settings/        설정 창
```

### 새 AI 추가하기

1. `src/main/providers/`에 `claude-web.js`와 같은 모양의 모듈을 만듭니다. `fetchUsage()`가 `{ usage: { fiveHour, weekly, extras, plan }, meta }`를 돌려주면 됩니다.
2. `src/main/providers/index.js`의 목록에 추가합니다.
3. 로고를 `assets/logos/`와 `src/renderer/shared/logos.js`에 넣습니다.

## 크레딧

- Claude 로고: [Simple Icons](https://simpleicons.org) (CC0)
- OpenAI 로고: [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT)
- 글꼴: [Geist, Geist Mono](https://vercel.com/font) (SIL OFL 1.1, `assets/fonts/Geist-OFL.txt`)
- 한글 글꼴: [Pretendard](https://github.com/orioncactus/pretendard) (SIL OFL 1.1, `assets/fonts/Pretendard-OFL.txt`), 자주 쓰는 한글 2,350자로 줄여서 넣음

로고 상표는 각 회사의 것이며, 서비스를 구분하는 용도로만 씁니다. 이 앱은 개인 프로젝트이며 Anthropic, OpenAI와 관계가 없고 그 회사들이 만들거나 보증한 앱이 아닙니다. 자세한 내용은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 보세요.
