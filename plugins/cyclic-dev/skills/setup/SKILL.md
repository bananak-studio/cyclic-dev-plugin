---
name: setup
description: cyclic-dev 플러그인 첫 설정 — 필수 도구 확인, 상태 CLI 준비, (선택) Agent Teams 켜기·권한 허용·전역 CLAUDE.md 안내 추가, Agent Mission Control 대시보드 설치, 자동 테스트. 플러그인을 처음 설치했거나 다시 맞출 때 사용.
argument-hint: "[--title \"대시보드 제목\"] [--skip-amc]"
disable-model-invocation: true
---

# cyclic-dev 첫 설정

사용자가 이 명령을 실행했다. 아래 순서로 진행하고, 각 단계 결과를 한 줄씩 보고한다. **사용자 설정 파일을 바꾸는 단계(3~5)는 반드시 무엇을 바꾸는지 보여 주고 승인을 받은 뒤** 백업을 만들고 진행한다. 이미 되어 있으면 "이미 됨"으로 넘어간다. 인자: `$ARGUMENTS`

플러그인 위치: `${CLAUDE_PLUGIN_ROOT}` (업데이트마다 바뀜). 안정 위치: `~/.cyclic-dev/` (상태 CLI·문서·대시보드).

## 1. 필수 도구
- `node --version` → 20 이상이어야 한다. 없거나 낮으면 https://nodejs.org 의 LTS 설치를 안내하고 중단.
- `git --version` → 없어도 진행 가능(워크플로의 변경 감지가 git 기반이라 git 없는 프로젝트는 백업 폴더 방식으로 대신한다고 알림).

## 2. 상태 CLI 준비
`node "${CLAUDE_PLUGIN_ROOT}/hooks/sync-bin.js"` 를 실행한 뒤 `node "$HOME/.cyclic-dev/bin/wf.js" help` 가 동작하는지 확인한다. (새 세션마다 SessionStart hook이 자동으로 다시 맞춘다.)

## 3. (선택) Agent Teams 켜기 — 사용자 승인 필요
STANDARD/FULL 모드에서 팀원끼리 직접 대화하게 하려면 `~/.claude/settings.json`의 `env`에 `"CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1"` 이 필요하다(플러그인은 환경변수를 설정할 수 없음). 꺼져 있으면 Subagent 중계 모드로 동작하므로 필수는 아니다.
- 이미 있으면 넘어감. 없으면 사용자에게 묻고, 승인하면 `settings.json`을 `settings.json.bak-cyclic-<날짜시각>`으로 백업한 뒤 **`env` 항목만** 추가한다(다른 키·hook은 건드리지 않음, JSON이 깨져 있으면 중단하고 알림).

## 4. (선택) 권한 허용 — 사용자 승인 필요
상태 CLI 호출마다 권한 확인이 뜨지 않게 `~/.claude/settings.json`의 `permissions.allow`에 `Bash(node "$HOME/.cyclic-dev/bin/wf.js" *)` 추가를 제안한다. 승인 시 3과 같은 방식(백업 후 해당 항목만 추가, 중복이면 생략).

## 5. (선택) 전역 CLAUDE.md 안내 — 사용자 승인 필요
플러그인의 CLAUDE.md는 로드되지 않으므로, 원하면 `~/.claude/CLAUDE.md` 끝에 아래 절을 추가한다(같은 제목이 이미 있으면 생략, 백업 후 추가):

```markdown
## 순환형 AI 개발 조직 (cyclic-dev 플러그인)
- "순환형 워크플로로 …해 줘" 또는 `/cyclic-dev:cyclic-development [auto|light|standard|full|resume|status] <목표>` 요청 시 그 스킬 절차를 따른다. 그 외 일반 작업에는 강제하지 않는다.
- 메인 세션은 Orchestrator로서 위임·조율·최종 승인만 하고, 역할 에이전트(`cyclic-dev:policy|planner|architect|developer|reviewer|qc|specialist`)를 LIGHT/STANDARD/FULL 규모에 맞게 필요한 만큼만 투입한다.
- 완료 기준: 독립 Reviewer·QC 게이트 통과(실제 실행 근거) + `wf.js complete` 성공 전에는 완료를 선언하지 않는다.
- 작업 상태는 `<project>/.claude/workflow-state/`에 두고 STATE.json은 `node "$HOME/.cyclic-dev/bin/wf.js"`로만 갱신한다. 세션 재시작 시 SessionStart hook이 주입하는 요약을 보고 중단된 단계부터 재개한다.
```

## 6. Agent Mission Control 대시보드 설치 (인자에 `--skip-amc`가 있으면 생략)
- 제목: 인자에 `--title "…"`가 있으면 그 값, 없으면 사용자에게 대시보드 제목을 물어본다(빈 값이면 기본 "AI Agent 개발 팀").
- `node "${CLAUDE_PLUGIN_ROOT}/scripts/amc.mjs" install --title "<제목>"` 를 **백그라운드로** 실행(npm 설치·빌드에 수 분). 끝나면 결과를 확인한다. 실패하면 출력 마지막 부분을 보여 주고 원인(네트워크·프록시·Node 버전)을 안내.
- 시작은 사용자가 원할 때 `/cyclic-dev:amc start`. 대시보드는 127.0.0.1에서만 열린다.

## 7. 자동 테스트
`node "${CLAUDE_PLUGIN_ROOT}/tests/run-tests.js"` → 마지막 줄 `N passed, 0 failed` 확인. 실패가 있으면 실패 항목을 그대로 보여 준다(숨기지 않음).

## 8. 마무리 안내
- 설정(3·4)을 바꿨다면 Claude Code를 다시 시작해야 반영된다.
- 사용법: `/cyclic-dev:cyclic-development light <작은 작업>` 으로 먼저 시험. 무인 실행은 `/cyclic-dev:cyclic-dev-auto`.
- 프로젝트별 규칙(빌드 명령·QC 기준·버전 관리)은 프로젝트 CLAUDE.md에 적는다 — 예시: `${CLAUDE_PLUGIN_ROOT}/skills/cyclic-development/reference/PROJECT_CLAUDE_SECTION.md`.
