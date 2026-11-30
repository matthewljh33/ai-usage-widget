# 1단계 보고서: 사용량 데이터 수집 방법

작성일: 2026-11-30 · 대상: Windows 데스크톱 위젯 (Electron)

## 요약

| 항목 | Claude | ChatGPT |
|---|---|---|
| 5시간 한도 | 있음 (`five_hour`) | 있음 (Codex `primary_window`, 18000초) |
| 주간 한도 | 있음 (`seven_day`, 추가로 `seven_day_sonnet`) | 있음 (Codex `secondary_window`, 604800초) |
| 공식 공개 API | 없음 (비공식 내부 엔드포인트) | 없음 (비공식 내부 엔드포인트) |
| 다중 계정 | 가능: 계정마다 분리된 로그인 세션 | 가능: 계정마다 분리된 로그인 세션 |
| 추천 방식 | 앱 안 로그인 창 + 쿠키 세션 | 앱 안 로그인 창 + 세션 토큰 |

결론: **두 서비스 모두 5시간/주간 한도를 계정별로 읽어올 수 있습니다.** 다만 공식 API가 아니어서 서비스 측 변경에 대비해 공급자(provider) 모듈을 분리하고, 실패 시 "마지막 값 + 오류 표시"로 동작하도록 설계합니다.

중요한 한계: ChatGPT의 5시간/주간 한도는 **Codex 사용량 기준**입니다. 일반 ChatGPT 채팅의 메시지 한도(예: 모델별 메시지 수)는 서버가 수치로 제공하지 않아 표시할 수 없습니다.

## Claude

### 방식 A (추천): claude.ai 웹 세션
- 요청: `GET https://claude.ai/api/organizations/{org_id}/usage`
- 인증: claude.ai 로그인 쿠키. `org_id`는 `lastActiveOrg` 쿠키에서 얻음.
- 응답 필드: `five_hour`, `seven_day`, `seven_day_sonnet`(선택), `extra_usage`(선택). 각 기간은 `utilization`(0~100+ %), `resets_at`(ISO 시각, null 가능).
- 다중 계정: 계정마다 Electron `session.fromPartition('persist:claude-<id>')`로 분리된 로그인 창을 띄워 로그인. 요청은 그 세션 안(숨은 창)에서 실행해 브라우저와 동일한 쿠키와 보안 검사를 통과.

### 방식 B (보조): Claude Code OAuth 토큰
- 요청: `GET https://api.anthropic.com/api/oauth/usage`
- 헤더: `Authorization: Bearer <token>`, `anthropic-beta: oauth-2025-04-20`
- 토큰 위치: `%USERPROFILE%\.claude\.credentials.json` 또는 환경변수 `CLAUDE_CODE_OAUTH_TOKEN`
- 응답 필드는 방식 A와 같은 형태.
- 한계: PC에 로그인된 Claude Code 계정 1개만 자동 감지. "Claude Code 계정 자동 가져오기" 옵션으로만 제공.

## ChatGPT (Codex 한도)

### 방식 A (추천): chatgpt.com 웹 세션
- 1) 계정별 분리된 로그인 창에서 chatgpt.com 로그인
- 2) 세션에서 접근 토큰 획득 (`/api/auth/session`의 `accessToken`, 1단계 실기기 검증 필요)
- 3) 요청: `GET https://chatgpt.com/backend-api/wham/usage`
- 헤더: `Authorization: Bearer <access_token>`, `ChatGPT-Account-Id: <account_id>`(팀/워크스페이스 구분)
- 응답 필드: `plan_type`, `rate_limit.primary_window`, `rate_limit.secondary_window`, 각 창은 `used_percent`, `limit_window_seconds`, `reset_at`(Unix 초), `reset_after_seconds`. `additional_rate_limits`, `credits`(선택).
- 창 구분: `limit_window_seconds`가 18000이면 5시간, 604800이면 주간. 짧은 쪽을 5시간으로 처리.

### 방식 B (보조): Codex CLI 토큰
- 토큰 위치: `%USERPROFILE%\.codex\auth.json`의 `tokens.access_token`, `tokens.account_id`
- 한계: PC에 로그인된 Codex 계정 1개만. 토큰 만료 시 Codex CLI가 갱신해야 함.

## 앱 설계에 반영할 점

1. **공급자 플러그인 구조**: `providers/claude`, `providers/chatgpt`처럼 분리. 각 공급자는 `login()`, `fetchUsage() → { fiveHour, weekly, extras }` 같은 공통 형태를 반환. 새 AI는 이 형태만 구현하면 추가됨.
2. **표준 데이터 모델**: `{ usedPercent, resetsAt, windowLabel }`. Claude의 `utilization`, ChatGPT의 `used_percent`를 같은 형태로 변환.
3. **갱신 주기**: 기본 5분, 설정에서 1~30분. 실패 시 지수 백오프, 위젯에 "마지막 갱신 n분 전" 표시.
4. **세션 만료 처리**: 401/403이면 해당 계정 카드에 "다시 로그인" 버튼.
5. **보안**: 쿠키와 토큰은 계정별 Electron 파티션과 Windows 자격 증명 보호(safeStorage)에만 저장. 외부 서버로 전송하지 않음.
6. **실패 대비**: 엔드포인트 응답 형태가 바뀌어도 앱이 멈추지 않게 필드 누락을 허용하고 오류만 표시.

## 아직 검증하지 않은 것 (구현 중 진호님 PC에서 확인)

- 실제 계정으로 두 엔드포인트 호출 (클라우드에서는 진호님 계정에 접근할 수 없어 소스 코드와 문서로만 확인)
- chatgpt.com 세션 토큰 획득 경로
- 계정 2개 이상 동시 로그인 유지 여부

## 참고 자료 (비공식 서드파티 구현)

- [claude-usage (Rust) README](https://docs.rs/crate/claude-usage/0.2.3/source/README.md), [types.rs](https://docs.rs/crate/claude-usage/0.2.3/source/src/types.rs)
- [sehercode claude client](https://docs.rs/sehercode/0.0.23/src/seher/claude/client.rs.html)
- [codexusage codex_limits.rs](https://docs.rs/crate/codexusage/0.4.0/source/src/app/codex_limits.rs)
- [codex-profiles usage.rs](https://docs.rs/crate/codex-profiles/0.3.0/source/src/usage.rs)
- [codex-lb usage API 문서](https://mintlify.com/Soju06/codex-lb/api/codex-usage)
