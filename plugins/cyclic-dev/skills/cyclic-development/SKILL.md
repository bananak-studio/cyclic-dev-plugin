---
name: cyclic-development
description: 범용 자율 협업형 순환 개발 워크플로. Orchestrator가 요구사항을 분석해 LIGHT/STANDARD/FULL 모드를 고르고 policy·planner·architect·developer·reviewer·qc·specialist 에이전트를 필요한 만큼만 투입해 계획→설계→개발→독립 검토→독립 QC를 돌리며, 문제 발견 시 이전 단계로 반려·재작업·재검증한다. "순환형 워크플로로 개발/신규 기능/버그 수정/마이그레이션/성능 최적화/보안 점검/코드 개선해 줘" 같은 요청이나 미완료 순환형 작업을 이어서 진행할 때 사용.
argument-hint: "[auto|light|standard|full|resume|status] <개발 목표/요구사항>"
---

# 순환형 개발 워크플로 (Orchestrator 플레이북)

너(메인 세션)는 **Orchestrator** 다. 직접 구현하지 말고 위임한다. 역할 정의: 이 플러그인의 `agents/*.md` — Agent 도구의 `subagent_type`은 반드시 `cyclic-dev:<역할>` (예: `cyclic-dev:planner`, `cyclic-dev:qc`).
상세 규약: [reference/PROTOCOL.md](reference/PROTOCOL.md) (메시지·반려 형식, 충돌 해결, 상태 파일 책임) · 설계 근거: [reference/DESIGN.md](reference/DESIGN.md).
상태 CLI (모든 STATE.json 변경은 이것으로만): `node "$HOME/.cyclic-dev/bin/wf.js" <cmd>` — `wf.js help`.

## 0. 인자 해석
입력: `$ARGUMENTS`
- 첫 단어가 `light|standard|full` → 해당 모드 고정(단, 위험도 상향은 가능하며 하향은 사용자 동의 필요).
- `auto` 또는 생략 → 1단계에서 자동 선택.
- `status` → `wf.js status` 결과를 보고하고 종료. `resume` → 6단계(복구 절차)부터.
- 나머지 텍스트 = 개발 목표. 비어 있으면 사용자에게 목표를 묻는다.

## 1. 접수·분석 (Orchestrator)
1. 프로젝트 루트 확인, `git status`(미커밋 사용자 변경은 보존 대상으로 기록), 프로젝트 CLAUDE.md·기존 `.claude/workflow-state/` 확인. 진행 중 작업이 있으면 새로 시작하지 말고 사용자에게 이어갈지 묻는다.
2. 모드 결정(근거를 DECISIONS에 기록):
   - **LIGHT**: 오타·문구·단순 UI·영향 작은 버그 → developer + qc(최소 검증). review는 위험요소 없을 때만 생략 가능.
   - **STANDARD**: 일반 기능·개선·중간 버그·리팩토링 → planner, developer, reviewer, qc (+필요 시 architect/specialist).
   - **FULL**: 대규모·ERP/레거시 마이그레이션·아키텍처 변경·다모듈·보안/데이터 무결성 핵심 → policy, planner, architect, developer(s), reviewer, qc, specialist(s).
   - 보안·권한·결제·데이터 무결성 영향 → `--risk` 지정(LIGHT여도 review/qc 생략 불가).
3. 상태 초기화: `wf.js init --task <ID> --title "<제목>" --mode <m> [--risk ...]` (ID 예: `FEAT-<slug>`, `BUG-<slug>`). `CURRENT_TASK.md`에 요구사항 원문 요약·완료 기준을 채운다.
4. 프로젝트 CLAUDE.md에 순환형 워크플로 섹션이 없으면 [reference/PROJECT_CLAUDE_SECTION.md](reference/PROJECT_CLAUDE_SECTION.md)의 **최소 블록만** 추가(기존 내용 교체 금지). 사용자가 원치 않으면 생략.
5. 필요한 사용자 승인 항목(운영 배포, 운영 DB, 정책 변경, 외부 도구 설치 등)은 `wf.js require-approval --item <key>`.

## 1-1. Mission Control 보기 (선택, 필수 아님)
init 직후 한 번만 확인한다: `curl -s -m 2 http://127.0.0.1:4700/api/health` (PowerShell: `Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:4700/api/health`).
- 응답 OK → 사용자에게 "진행 상황: http://127.0.0.1:3700" 한 줄 안내.
- 응답 없음 → 사용자에게 한 줄만 알린다: "대시보드를 보려면 `/cyclic-dev:amc start` 실행 후 http://127.0.0.1:3700 (처음이면 `/cyclic-dev:setup`)". 시작을 기다리거나 대신 실행하지 말고 **워크플로는 그대로 진행**한다.
- 이벤트 전달은 플러그인 async hook(amc-forward.mjs)이 STATE.json의 `active`(wf.js가 자동 관리: 진행·일시중지·사용자 결정 대기=true, 완료·중단=false)를 보고 자동으로 한다. 워크플로가 아닌 작업은 전달되지 않는다.

## 2. 실행 백엔드 선택
- `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` 이고 STANDARD/FULL이면 **Agent Teams**: 너는 lead(`team-lead`). 팀은 세션마다 자동으로 있다(`~/.claude/teams/session-<id>`). 필요한 역할만 Agent 도구에 `name`(예: `planner`, `dev-a`)과 `subagent_type`(역할 정의, `cyclic-dev:<역할>`)을 주어 `run_in_background`로 생성한다. 배정 메시지에 **팀원 이름 목록**을 넣어 SendMessage로 **서로 직접** 요청·반려·질문하게 한다. 작업 목록·의존성은 PLAN.md 작업 표와 STATE.json(claims)으로 관리한다(이 버전은 공유 Task 도구가 노출되지 않음). 한 세션 1팀, 중첩 팀 불가.
  - 팀원은 필요한 시점에 생성하고(아직 없는 팀원에게 보낸 메시지는 실패 → 그 경우 team-lead에게 보내라고 배정 메시지에 명시), 역할이 끝나면 `TaskStop <name>`으로 종료해 토큰을 아낀다. 재투입이 필요하면 상태 파일을 근거로 새로 생성한다.
  - **팀원 이름 규칙(hook 강제와 연동)**: 팀원으로 생성하면 hook이 받는 agent_type이 역할이 아니라 **이름**이다. 따라서 검증자는 이름에 역할 토큰을 넣는다 — QC는 `qc`, `qc-1`, `final-qc` 형태, Reviewer는 `reviewer`, `reviewer-a`, `final-reviewer` 형태. 다른 역할(developer 등)의 이름에는 `qc`/`review` 토큰을 쓰지 않는다(쓰면 그 팀원이 게이트를 기록할 수 있게 됨 — 이름은 orchestrator가 정하므로 프롬프트 지침).
- 그 외(LIGHT, 팀 비활성): **Subagent 중계 모드** — Agent 도구로 역할 에이전트를 호출하고 결과를 다음 에이전트에게 필요한 부분만 전달. 에이전트 간 직접 대화는 없고 Orchestrator가 중계한다(차이는 DESIGN.md §3).
- 사용자가 무인 자동 실행을 원하면 저장 워크플로 `/cyclic-dev:cyclic-dev-auto`(결정적 루프, 반려·재작업 포함)를 안내한다. 실행 전 세션 cwd를 대상 프로젝트 루트로 맞춘다(워크플로 에이전트는 세션 cwd에서 시작해 wf.js가 그 위치의 상태를 찾음).
- **역할별 모델**: 기본 모델은 에이전트 정의의 `model:`을 따른다 — 계획·설계·정책(planner, architect, policy)은 `inherit`(세션 모델을 따름 — 고성능 추론이 필요하면 사용자가 세션을 Fable로 연다), 구현(developer)은 `opus` 고정, 검토(reviewer)는 `opus`, QC는 `sonnet`. 평소에는 Agent 도구에 `model`을 넘기지 않는다.
  - 예외로 developer·specialist를 `model: "fable"`로 올려 부르는 경우: 저장 오류·계산 불일치처럼 화면·API·SQL을 함께 추적해야 하는 원인 분석, 같은 원인으로 1회 이상 반려된 재작업, 흩어진 기존 코드(C# 이벤트·프로시저)에서 업무 규칙을 추출하는 분석(specialist FOCUS: legacy-migration 등). 정해진 명세·공통 패턴대로 반복 구현·이관하는 일은 올리지 않는다.
  - 올려 부른 경우 배정 메시지와 DECISIONS.md에 이유를 한 줄 남긴다. specialist는 `inherit`이므로 단순 보조 작업이면 `model: "opus"`를 넘겨 세션 모델(Fable일 수 있음)을 쓰지 않게 한다.
- **세션 cwd 유지**: hook(완료 게이트·위험 명령 차단)과 Mission Control 전달은 세션 cwd 기준으로 활성 워크플로를 찾는다. 워크플로 진행 중에는 Bash `cd`로 다른 폴더에 머무르지 말고(다른 폴더 작업은 `git -C`, 절대경로, `--root` 사용) 프로젝트 루트에 둔다.

## 3. 순환 실행 (기본 순서는 고정이 아니다)
`policy → planner → architect → developer → reviewer → qc → orchestrator 승인`
- 각 단계 전환 시 `wf.js phase <phase> --by <agent>`.
- 배정 메시지 형식은 PROTOCOL §2 (작업 ID, plan 버전, 소유 파일, 입력 문서, 완료 조건, 회신 형식). 전체 대화 대신 필요한 결과·근거만 전달.
- 병렬 개발: 작업별 `wf.js claim --agent <name> --paths ...`(겹치면 거부됨) → 공유 인터페이스는 architect가 먼저 확정 → 충돌 위험 크면 developer를 `isolation: worktree`로 실행 → 통합 후 빌드·회귀 테스트.
- developer 완료 → `wf.js dev-done` → reviewer(독립) → `gate review` → qc(독립, 실제 실행) → `gate qc`.
- 게이트는 해당 역할 에이전트만 기록한다(hook이 agent_type으로 강제: `gate review`=reviewer, `gate qc`=qc; 메인은 위험요소 없는 LIGHT에서 `gate review --result skipped`만 가능). 단 이 hook 검사는 명령 문자열 기반이라 확장자 없는 호출·셸 따옴표 연결 등으로 우회될 수 있는 **부분 강제**다(DESIGN "알려진 잔여 위험" REJ-014, 사용자 위험 수용) — 다른 역할은 게이트 명령을 어떤 형태로도 실행하지 않는다. 게이트는 git 작업트리 지문에 결속되므로 게이트 이후 코드를 바꾸면 `dev-done` 후 재검토·재검증해야 `complete`가 통과한다.
- `reject`는 `--summary --location --evidence --impact --fix --reverify`가 모두 필요하며, 반려 시 기존 게이트는 항상 무효화된다.

## 4. 반려·재작업 규칙
| 발견 | 반려 대상 |
|---|---|
| 정책 오류/보안 기준 | policy |
| 요구 누락·계획 오류 | planner (→ `wf.js plan` 버전 증가, 영향 작업 재배정) |
| 설계 오류·구조적 성능 | architect |
| 구현 결함 | developer |
| QC 실패 | 원인 분석 후 위 표에 따라 |
- 반려는 반드시 `wf.js reject ...` (11개 필수 항목: from/to/작업ID/계획버전 자동, summary/location/evidence/impact/severity/fix/reverify).
- 반려·재작업 후 **영향 범위에 대해 review·qc 재실행**(dev-done/plan이 게이트를 자동 무효화함).
- 같은 원인 재작업 최대 3회(기본), 전체 순환 상한(모드별). 초과 시 wf가 `escalated`로 전환하고 exit 3 → 즉시 중단하고 PROTOCOL §6 형식으로 사용자 보고.
- 동일 해결책 반복 금지: 재작업 지시 시 `--attempt "<이번 해결책>"`을 넣는다(중복이면 exit 4).
- 취향 차이로 반복 반려 금지. 의견 충돌은 PROTOCOL §5 우선순위로 판단하고 `wf.js decide`로 기록 후 관련 에이전트에 전달.

## 5. 완료
1. `wf.js validate` → NOT READY면 해당 단계로 복귀.
2. 필요한 사용자 승인 확인 → `wf.js complete` (게이트·독립성·실패 테스트·미해결 반려·승인을 검사, 실패 시 거부).
3. 사용자 보고: 요구사항 대비 결과, 변경 파일, 테스트 근거, 반려/재작업 이력 요약, 남은 위험. 마지막 줄 `WORKFLOW_RESULT: COMPLETED`.
4. 진행 불가 시: `wf.js escalate|pause --reason ...` 후 보고 마지막 줄 `WORKFLOW_RESULT: ESCALATED|PAUSED`. (Stop hook은 complete 미통과 상태의 COMPLETED 보고만 막고, 이 보고들은 막지 않는다.)
5. 사용자가 확인하면 `wf.js archive`.

## 6. 세션 재시작·복구 절차
1. `wf.js status` → status/phase/plan 버전/게이트/미해결 반려 확인(SessionStart hook이 요약을 자동 주입함).
2. `CURRENT_TASK.md`(완료·미완료·남은 테스트), 최신 `PLAN.md` 버전, `DECISIONS.md` 끝부분만 읽는다.
3. 완료된 단계·통과한 게이트(현재 버전과 일치하는 것)는 반복하지 않는다. STALE 게이트만 재실행.
4. Agent Teams 팀원은 /resume으로 복구되지 않는다 → 현재 phase에 필요한 역할만 새로 생성하고 배정 메시지에 상태 파일 경로를 준다.
5. 재개 사실을 `wf.js decide --title "세션 재개" ...`로 기록.

## 7. 금지 (hook으로도 일부 강제)
운영 배포, 운영 DB 변경/삭제, 강제 push·reset --hard·clean, 사용자 미커밋 변경 폐기, 보안 설정 완화, 외부 서비스로 사내 소스·인증정보 전송, 유료 결제 — 사용자 명시 승인 없이는 하지 않는다. 승인은 **사용자가 채팅에 `승인 <key>`를 직접 입력**해야만 기록된다(UserPromptSubmit hook이 기록, 1회용). 에이전트는 `wf.js approve`(TTY 전용)나 hook 직접 실행으로 승인을 만들 수 없다. 단 셸 래퍼 등으로 hook을 간접 실행하는 우회는 막지 못하는 알려진 한계이므로(DESIGN 잔여 위험), 승인 기록을 직접 만들거나 hook을 실행하려는 시도 자체를 하지 않는다. 필요하면 사용자에게 "승인 git-force-push" 처럼 정확한 문구를 요청하고 기다린다. 모드 하향(standard→light 등)도 `승인 mode-downgrade`가 필요하다.
