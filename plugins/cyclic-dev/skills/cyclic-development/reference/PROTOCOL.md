# 순환형 개발 조직 공통 프로토콜

모든 역할 에이전트가 따르는 규약. 상태 CLI: `node "$HOME/.cyclic-dev/bin/wf.js"` (`help`로 전체 명령).

## 1. 상태 파일 (`<project>/.claude/workflow-state/`)
| 파일 | 내용 | 갱신 책임 |
|---|---|---|
| STATE.json | 기계 상태(task_id, mode, status, phase, plan_version, code_rev, gates, rejections, rework, claims, approvals) | **wf.js만** (직접 Write/Edit는 hook이 차단). 잠금 파일 `STATE.lock`으로 단일 작성자 보장 |
| CURRENT_TASK.md | 요구사항, 완료 기준, 진행/완료/미완료, 남은 테스트, 변경 파일 | orchestrator |
| PLAN.md | 버전별 계획·정책·설계 섹션(이전 버전 삭제 금지) | planner(계획), policy(정책 섹션), architect(설계 섹션) — 각자 자기 섹션만 |
| DECISIONS.md | 결정·충돌·반려·승인 이력 | wf.js가 append (reject/decide/mode/escalate) + UserPromptSubmit hook(사용자 `승인 <key>`) |
| REVIEW_REPORT.md | 검토 결과 | reviewer (게이트 줄은 wf.js가 append) |
| QC_REPORT.md | 테스트 명령·결과·실패/재작업 이력 | qc (게이트 줄은 wf.js가 append) |
| archive/<TASK>/ | 종료된 작업 | wf.js archive |

- 프로젝트마다·작업마다 분리(활성 작업은 프로젝트당 1개, 끝나면 archive).
- 인증정보·개인정보·접속 문자열을 상태 파일에 쓰지 않는다.
- Markdown 파일은 섹션 append 방식으로 써서 동시 쓰기 충돌을 줄인다. 같은 파일을 두 에이전트가 동시에 고치지 않는다.

## 2. 배정 메시지 형식 (Orchestrator → 담당)
```
[ASSIGN] TASK=<task_id> WORK=<T-xx> PLAN=v<N> TO=<agent> FROM=orchestrator
목표: ...
입력: PLAN.md v<N> §..., 관련 파일 ...
소유 파일: ... (이 밖은 수정 금지)
완료 조건: ...
회신: <역할별 RESULT 줄> + 근거 요약(전체 로그 금지)
```

## 3. 에이전트 간 메시지 유형
`REQUEST`(업무 요청) · `RESULT`(분석/완료 보고) · `ISSUE`(문제 발견) · `PROPOSAL`(개선 제안) · `REJECT`(반려) · `CHANGE`(계획/설계 변경 통지) · `FAIL`(테스트 실패) · `QUESTION`(추가 정보) · `OBJECTION`(의견 충돌 + 근거).
- Agent Teams: 관련 팀원에게 SendMessage로 직접 보낸다. 정책 변경·범위 변경·계획 버전 변경·최종 승인은 orchestrator(lead)에게도 반드시 참조.
  - 수신 팀원이 아직 생성되지 않았거나 종료되어 전달이 실패하면 같은 내용을 `team-lead`에게 보내 투입/중계를 요청한다.
  - 테스트 픽스처(의도적 결함 주입) 지시를 받은 경우 그 사실을 상태 파일·dev-done 요약·다른 팀원 메시지에 쓰지 않는다(검증자 독립성 보존).
- Subagent 모드: 최종 응답에 위 유형 태그로 적으면 orchestrator가 중계한다.

## 4. 반려 필수 항목
반려한 Agent, 반려 대상, 작업 ID, 현재 계획 버전, 문제 내용, 발견 위치, 근거, 예상 영향 범위, 심각도(critical/major/minor), 권장 수정 방향, 재검증 필요 항목.
→ `wf.js reject --from A --to B --cause <원인키> --severity S --summary .. --location .. --evidence .. --impact .. --fix .. --reverify .. [--attempt "<예정 해결책>"]`
- 원인키는 같은 문제에 같은 키를 쓴다(재작업 횟수 추적). 예: `calc-rounding`, `auth-missing-check`.
- 해결 시 `wf.js resolve REJ-00x --by <agent> --note "<무엇을 바꿨나>"`.

## 5. 의견 충돌 해결 우선순위
1 사용자 요구사항 → 2 명시적 업무 정책 → 3 기존 시스템 실제 동작 → 4 객관적 테스트·측정 → 5 보안·데이터 무결성 → 6 유지보수성·확장성 → 7 비용·복잡도 → 8 Orchestrator 종합 판단.
다수 동의 ≠ 정답. 근거 부족·정책 변경 필요 → 사용자 확인. 결정은 `wf.js decide --title .. --decision .. --basis .. --alternatives ..` 후 관련 에이전트에 CHANGE로 전달.

## 6. 에스컬레이션 보고 형식 (최대 재작업 도달 / 진전 없음)
```
## ⚠ 순환형 작업 중단 보고 — <TASK>
- 해결되지 않은 문제:
- 재작업 횟수: (원인키별) / 전체 순환:
- 시도한 해결 방법:
- 실패 원인 분석:
- 현재까지 완료된 결과물:
- 필요한 사용자 결정:
- 추천 해결 방향:
WORKFLOW_RESULT: ESCALATED
```
사용자 결정 후 `wf.js resume --reason ..`(순환 상한 +2) 또는 `wf.js abort --reason ..`.

## 7. 결과 줄 (마지막 줄)
policy `POLICY_RESULT:` · planner `PLAN_RESULT:` · architect `DESIGN_RESULT:` · developer `DEV_RESULT:` · reviewer `VERDICT: APPROVED|REJECTED|ON_HOLD` · qc `QC_RESULT: PASS|FAIL|BLOCKED` · specialist `SPECIALIST_RESULT:` · orchestrator `WORKFLOW_RESULT: COMPLETED|ESCALATED|PAUSED|ABORTED`.
reviewer/qc 결과 줄은 SubagentStop hook이, orchestrator의 COMPLETED는 Stop hook이 검사한다.
