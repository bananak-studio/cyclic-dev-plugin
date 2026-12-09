# 순환형 AI 개발 조직 설계 (STEP 3 산출물)

대상 환경: Claude Code 2.1.334 / Windows 11 / 사용자 전역(`~/.claude`) 설치. 2026-12-08 공식 문서 기준.

## 1. 조직 구성도
```
                         사용자
                           │ 목표·요구사항 / 승인·결정
                    ┌──────▼───────┐
                    │ Orchestrator │  (메인 세션 = Team lead)  모드 선택·배정·조율·최종 승인
                    └──┬───┬───┬───┘
        ┌──────────────┘   │   └───────────────┐
   ┌────▼───┐  ┌──────▼──┐  ┌──▼──────┐   ┌─────▼──────┐
   │ Policy │◄►│ Planner │◄►│Architect│◄─►│ Specialist*│ (FOCUS 동적 지정)
   └────▲───┘  └────▲────┘  └───▲─────┘   └─────▲──────┘
        │ 반려       │ 반려       │ 반려          │
   ┌────┴───────────┴───────────┴──────────────┴─┐
   │ Developer(s)  ── 파일 소유권(claim)/worktree   │
   └──────────────┬───────────────────────────────┘
                  ▼ dev-done (code_rev+1, 게이트 무효화)
             ┌─────────┐ 반려(원인별)  ┌──────┐ 반려(원인 분석 후)
             │Reviewer │──────────────►│  QC  │──► policy/planner/architect/developer
             └─────────┘ gate review   └──────┘ gate qc → Orchestrator → wf complete
```
Reviewer·QC는 독립 검증자(산출물 수정 금지 = Write/Edit 도구는 hook·disallowedTools 강제, Bash 경유는 지침, 구현자와 동일 이름이면 게이트 기록 거부 = wf.js 강제).

## 2. 역할 정의 파일
cyclic-dev 플러그인 `agents/{orchestrator,policy,planner,architect,developer,reviewer,qc,specialist}.md` (subagent_type `cyclic-dev:<역할>`)
- 모델: policy/planner/architect/reviewer = opus(추론 필요), qc = sonnet(실행 위주), developer/specialist/orchestrator = inherit(세션 모델).
- 같은 정의를 Subagent 타입과 Agent Teams 팀원 타입으로 모두 사용(문서상 팀원에는 `skills` 필드가 적용되지 않음 → 정의에 skills 미사용).

## 3. 협업 백엔드와 차이 (Agent Teams ≠ Subagents)
| 항목 | Agent Teams (실험 기능, env 필요) | Subagent 중계 | 저장 Workflow `/cyclic-dev:cyclic-dev-auto` |
|---|---|---|---|
| 에이전트 간 직접 메시지 | O (SendMessage, 이름으로) | X — Orchestrator가 결과를 중계 | X — 스크립트가 구조화 결과를 전달 |
| 공유 작업 목록 | O (Task 도구) | X (STATE.json/PLAN.md로 대체) | X |
| 병렬 실행 | O (팀원 동시 작업) | O (Agent 동시 호출) | O (parallel/pipeline) |
| 세션 복구 | in-process 팀원 복구 불가 → 상태 파일로 재구성 | 상태 파일로 재개 | runId resume |
| 비용 | 높음(팀원마다 독립 컨텍스트 유지) | 중간 | 중간, 결정적 |
| 사용 시점 | STANDARD/FULL, 상호 토론·반려가 많을 때 | LIGHT, 팀 비활성 시 | 사용자가 무인 자동 실행을 원할 때 |
공통 기반: 세 방식 모두 같은 `wf.js` 상태 머신과 hook 게이트를 사용하므로 품질 강제 수준은 동일.

## 4. 순환형 상태 머신 (STATE.json)
phase: intake → policy → planning → design → development → review → qc → approval → done
- `plan` → plan_version+1, `dev-done` → code_rev+1. 둘 다 review/qc 게이트를 무효화(재검토·재검증 강제).
- 게이트는 (plan_version, code_rev)에 결속. 버전 불일치(STALE) 게이트로는 complete 불가.
- `reject` → 대상 단계로 phase 복귀 + 게이트 무효화 + 원인키별 재작업 카운트 + 전체 순환 카운트.
- 한도: 원인별 3회(설정 가능 `--max-rework`), 순환 light 4 / standard 8 / full 15(`--max-cycles`). 초과 → status=escalated, exit 3, 사용자 보고. `--attempt` 해시로 동일 해결책 반복 거부(exit 4).
- complete 조건: 미해결 반려 0, review pass(위험요소 없는 LIGHT는 skipped 허용), qc pass·실패 테스트 0·근거 有·테스트 수>0 또는 불가 사유, 검토자/QC ≠ 구현자, 필수 사용자 승인 완료.

## 5. 실행 모드
| 모드 | 투입 | 게이트 |
|---|---|---|
| LIGHT | developer + qc(최소) | review 생략 가능(위험요소 없을 때만), qc 필수 |
| STANDARD | planner, developer, reviewer, qc (+architect/specialist) | review·qc 필수 |
| FULL | policy, planner, architect, developer(s), reviewer, qc, specialist(s) | review·qc 필수, 필요 시 사용자 승인 항목 |
모드 상향: `wf.js mode <m> --reason`. `--risk security,permission,payment,data` 지정 시 LIGHT라도 review 필수.

## 6. 강제 규칙 vs 프롬프트 지침
| 규칙 | 구현 | 강제 여부 |
|---|---|---|
| 미검증 완료 방지(review/qc 누락, STALE, 실패 테스트, 미해결 반려, 승인 누락) | `wf.js complete` 검증 + Stop hook(`WORKFLOW_RESULT: COMPLETED` 또는 status=completed인데 검증 실패 시 block) | **강제** |
| Hook 무한 반복 방지 | `stop_hook_active` 존중 + 세션당 block 3회 상한 + 내부 오류 시 fail-open | **강제** |
| 중단/실패 보고 허용 | ESCALATED/PAUSED/ABORTED/BLOCKED 보고는 block 안 함, 일반 턴 종료도 block 안 함 | **강제** |
| STATE.json 정상 갱신 | PreToolUse: Write/Edit로 STATE.json 직접 수정 차단 → wf.js만 | **강제**(Bash로 직접 쓰기는 프롬프트 지침) |
| 검토/QC 독립성 | PreToolUse: reviewer/qc 타입의 산출물 Write/Edit 차단 + disallowedTools(Edit) + wf.js가 구현자 이름의 게이트 기록 거부 + `gate review/qc` 명령은 hook이 agent_type(reviewer/qc)일 때만 허용 | **강제**(Bash 경유 파일 수정·node 직접 쓰기는 지침; 게이트 명령 역할 제한은 부분 강제 — REJ-014 잔여 위험) |
| QC 통과 근거 | `gate qc pass`: 실패 0, `--tests-run>0` 또는 `--no-tests-reason`, evidence 15자 이상 | **강제** |
| 게이트 이후 무단 변경 | 게이트에 git 작업트리 내용 지문(임시 index + write-tree: staged/미staged/untracked 모두 반영, 내용 불변 commit은 허용) 저장, `complete`/Stop hook에서 현재 지문과 비교 | **강제**(git 저장소에서만; 비 git 프로젝트는 code_rev 자기신고) |
| 반려 후 재검증 | `reject`(한도 초과 escalation 포함)가 항상 게이트 무효화, 11개 필드 중 핵심 6개 필수 | **강제** |
| 사용자 승인 | 채팅 `승인 <key>` → UserPromptSubmit hook 기록, 1회용. `wf.js approve`는 TTY 전용, hook 직접 실행 차단. 모드 하향은 `mode-downgrade` 승인 필요 | **부분 강제**(셸 래퍼·경로 변형 경유 hook 실행으로 위조 가능 — 사용자 위험 수용) |
| 검토/QC 판정 형식 | SubagentStop: VERDICT / QC_RESULT 줄 없으면 1회 block | **강제**(활성 워크플로에서) |
| 금지 운영 작업 | PreToolUse(Bash/PowerShell): force push(`--force*`, `-f` 조합, `+refspec`, 원격 삭제, `git -C/-c` 정규화), reset --hard, clean -f/--force, 변경 폐기(checkout ., restore ., stash drop/clear), rm -rf·Remove-Item 루트/홈, SQL 클라이언트 경유 DROP/TRUNCATE/무조건 DELETE, 운영 배포, 패키지 publish → 1회용 사용자 승인 없으면 차단 | **강제**(active/paused/escalated 상태에서, 정규식 기반 — 스크립트 파일 안에 숨긴 명령 등은 미탐 가능) |
| 재작업 한도·동일 해결책 반복 | wf.js reject | **강제**(wf.js 사용 시) |
| 파일 소유권 | wf.js claim 중복 거부 + worktree 격리 옵션 | 부분 강제(claim 시점), 편집 시점은 지침 |
| 세션 복구 컨텍스트 | SessionStart hook이 활성 작업 요약 주입 | **강제**(자동 주입) |
| 정책 존중, 추측 금지, 취향 반려 금지, 충돌 우선순위, 토큰 최적화 | 에이전트 프롬프트·SKILL | 프롬프트 지침 |
| 진행 상황 시각화 (Agent Mission Control) | async command hook `amc-forward.mjs`가 STATE.json `active`(wf.js 자동 계산)일 때만 로컬 브리지로 전달 | 관찰 전용(차단 없음, 필수 아님) |
범위 제한: 워크플로 관련 강제(Stop/SubagentStop/Bash 위험명령)는 cwd에서 위로 올라가며(.git 경계까지) 활성 STATE.json이 있을 때만 동작 → 일반 작업에 영향 없음.

## 7. 기존 구성요소 재사용
- 내장 skill: `/code-review`(reviewer 보조), `/security-review`(보안 점검), `/simplify`(리팩토링 정리), `/run`(QC 앱 실행), `frontend-design` 플러그인(UI 작업 specialist). 
- 내장 에이전트: `Explore`(planner/architect의 대규모 코드 탐색 위임), `Plan`.
- MCP: Microsoft Learn(.NET/C# 문서 조회), PDF Viewer 등 연결된 것만. dw-erp MCP는 인증 실패 상태 — 사용 시 사용자에게 토큰 재발급 요청.
- 미설치(설치 시 사용자 승인 필요, 공식 마켓 claude-plugins-official에 존재): playwright(브라우저 QC), context7(라이브러리 문서), csharp-lsp/typescript-lsp, pr-review-toolkit, security-guidance, superpowers, feature-dev, code-simplifier. 역할이 겹치는 자체 기능은 만들지 않았다.

## 8. 토큰 최적화
- 모드별 최소 투입, 팀원은 끝나면 종료. 배정 메시지는 경로·버전·요약만(전체 대화 전달 금지).
- 공통 정보는 상태 파일(PLAN.md 버전 섹션)로 공유 → 중복 분석 방지. 대규모 탐색은 Explore에 위임.
- 실행 위주 QC는 sonnet, 추론 위주(정책·계획·설계·검토)는 opus.
- 전역 CLAUDE.md는 요약 + skill 포인터만 유지, 상세는 skill/reference에서 필요할 때 로드.

## 9. 보안·승인
금지 작업 목록은 SKILL §7. 사용자 승인은 사용자가 채팅에 `승인 <key>`를 입력할 때만 UserPromptSubmit hook이 기록(1회용, 사용 시 소모). `wf.js approve`는 대화형 터미널(TTY)에서만 동작하고 hook 직접 실행은 차단되지만, 간접 실행 우회는 잔여 위험으로 남아 있다. 기존 permissions·blockReadsOutsideWorkingDirectories·관리형 정책은 변경하지 않음.

### 알려진 잔여 위험 (강제 범위 밖)
- **[사용자 위험 수용 2026-12-08, REJ-013]** 사용자 승인 위조: `env node <hook>`, `bash -c`, `cmd /c`, PowerShell `& "node.exe" <hook>`, 따옴표 연결·글롭 경로로 hook을 실행하면 "승인 <key>" 기록을 위조할 수 있다. 근본 대안: transcript의 실제 사용자 메시지 대조.
- **[사용자 위험 수용 2026-12-08, REJ-014]** 게이트 자기 인증: 확장자 없는 `scripts/wf`, `ga"te"`·`$'gate'` 같은 셸 따옴표 연결, PowerShell `--%`로 reviewer/qc가 아닌 주체가 게이트를 기록할 수 있다. 근본 대안: SubagentStop hook이 VERDICT/QC_RESULT 줄로 게이트를 기록.
- 에이전트가 스크립트 파일을 만들어 그 안에서 STATE.json·hook·wf-lib를 간접 호출하는 우회는 막지 못한다(PreToolUse는 명령 문자열만 검사). 차단되는 것은 단순한 직접 형태뿐이다(`node <hook>`처럼 명령 첫 단어가 node 등인 hook 실행, 명령 문자열에 드러난 wf-lib require, STATE.json Write/Edit).
- 위험 명령 탐지는 정규식·토큰 기반이므로 변수·별칭·스크립트 내부에 숨긴 명령은 미탐 가능.
- 역할 판정은 hook의 agent_type(팀원은 이름)에 의존 — 팀원 이름은 orchestrator가 정하므로 명명 규칙(SKILL §2)은 프롬프트 지침.
- git 저장소가 아닌 프로젝트는 지문이 없어 code_rev(자기신고)로만 결속.
- 사용자 승인 기록은 UserPromptSubmit hook 입력(hook_event_name)을 신뢰한다.
