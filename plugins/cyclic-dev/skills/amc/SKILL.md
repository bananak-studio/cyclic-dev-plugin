---
name: amc
description: Agent Mission Control 대시보드(순환형 워크플로 진행 상황을 실시간으로 보는 화면) 시작·중지·상태 확인·재설치. "대시보드 켜 줘/꺼 줘" 요청에 사용.
argument-hint: "start | stop | status | install [--title \"제목\"]"
---

# Agent Mission Control

인자: `$ARGUMENTS` (비어 있으면 `status`).

`node "${CLAUDE_PLUGIN_ROOT}/scripts/amc.mjs" <인자>` 를 실행하고 출력을 한두 줄로 전한다.
- `install`은 npm 설치·빌드로 수 분 걸리므로 백그라운드로 실행한다.
- `start` 후 "http://127.0.0.1:3700 (첫 화면까지 15초 정도)"를 안내한다. 이벤트는 순환형 워크플로가 진행 중인 프로젝트에서만 전달된다.
- "설치되지 않았습니다"가 나오면 `/cyclic-dev:setup` 또는 `/cyclic-dev:amc install`을 안내한다.
- 대시보드는 이 PC(127.0.0.1)에서만 열리며 기록은 `~/.cyclic-dev/amc/data/`에 남는다(공유하지 말 것 — 프로젝트 경로·도구 입력 요약이 들어 있음).
