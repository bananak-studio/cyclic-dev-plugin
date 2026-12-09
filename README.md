# cyclic-dev — 순환형 AI 개발 조직 플러그인 for Claude Code

계획 → 설계 → 개발 → **독립 검토** → **독립 QC**를 역할별 에이전트가 나눠 맡고, 문제가 나오면 원인 단계로 반려해 재작업·재검증하는 Claude Code 플러그인입니다. 진행 상황은 실시간 대시보드(Agent Mission Control)로 볼 수 있습니다.

A Claude Code plugin that runs a cyclic AI development team — policy, planning, design, implementation, independent review and independent QC — with rework loops back to the stage that caused a problem, gates enforced by hooks, and a live dashboard.

## 무엇이 들어 있나

| 구성 | 내용 |
|---|---|
| 스킬 `/cyclic-dev:cyclic-development` | Orchestrator 플레이북. 작업 규모를 LIGHT / STANDARD / FULL로 판단해 필요한 역할만 투입 |
| 에이전트 `cyclic-dev:*` | `orchestrator`, `policy`, `planner`, `architect`, `developer`, `reviewer`, `qc`, `specialist` |
| 워크플로 `/cyclic-dev:cyclic-dev-auto` | 무인 실행 루프 (반려·재작업 포함, 원인별 최대 3회) |
| 상태 CLI `wf.js` | `<project>/.claude/workflow-state/STATE.json` 관리 — 단계, 반려 횟수, 검토·QC 게이트, 승인 |
| hooks | 검토자·QC의 코드 수정 차단, 게이트 위조 차단, 위험 명령 차단, 완료 선언 검증, 세션 재시작 시 상태 요약 주입 |
| 대시보드 `/cyclic-dev:amc` | Agent Mission Control — 팀원 카드, 예상 남은 시간, 누가 누구와 이야기했나, 사무실 화면 (127.0.0.1 전용) |

역할별 기본 모델: planner·architect·policy·specialist·orchestrator는 세션 모델을 따르고(`inherit`), developer와 reviewer는 `opus`, qc는 `sonnet`입니다. 고성능 추론이 필요한 계획·설계는 세션을 더 강한 모델로 열면 됩니다.

## 설치

필요: Claude Code, Node.js 20+, (권장) git.

```text
/plugin marketplace add bananak-studio/cyclic-dev-plugin
/plugin install cyclic-dev@cyclic-dev-plugin
```

설치 후 Claude Code를 다시 시작하고 첫 설정을 실행합니다.

```text
/cyclic-dev:setup
```

첫 설정이 하는 일: Node 확인 → 상태 CLI를 `~/.cyclic-dev/bin`에 준비 → (묻고 나서) Agent Teams 켜기, 권한 허용, 전역 CLAUDE.md 안내 추가 → 대시보드 설치(npm 설치·빌드) → 자동 테스트. 사용자 설정 파일은 백업 후 필요한 항목만 추가하며, 바꾸기 전에 항상 확인을 받습니다.

> 예전에 파일을 직접 복사해 설치한 적이 있다면(`~/.claude/agents`, `~/.claude/skills/cyclic-development`, `settings.json`에 등록한 `wf-hook.js`·`amc-forward.mjs` hook), 플러그인과 겹쳐 hook이 두 번 실행됩니다. 플러그인을 쓰기 전에 그 파일과 hook 항목을 백업 후 지우세요.

## 사용

```text
/cyclic-dev:cyclic-development light 로그인 화면 문구 수정
/cyclic-dev:cyclic-development standard 주문 목록에 기간 검색 추가
/cyclic-dev:cyclic-development status
/cyclic-dev:cyclic-development resume
/cyclic-dev:amc start        # 대시보드 → http://127.0.0.1:3700
/cyclic-dev:amc stop
```

"순환형 워크플로로 …해 줘"라고 말해도 됩니다. 기존 프로젝트 유지보수에 쓸 때는 프로젝트 CLAUDE.md에 빌드 명령·QC 기준·버전 관리 규칙을 적어 두세요. 예시: `plugins/cyclic-dev/skills/cyclic-development/reference/PROJECT_CLAUDE_SECTION.md`.

## 동작 방식 요약

- 메인 세션이 Orchestrator로서 위임·조율·최종 승인만 합니다.
- 반려는 원인 단계로 돌아갑니다(정책 → policy, 요구·계획 → planner, 설계 → architect, 구현 → developer). 같은 원인으로 3회를 넘으면 멈추고 사용자에게 보고합니다.
- 완료는 독립 Reviewer·QC 게이트 통과(실제 실행 근거)와 `wf.js complete` 성공이 있어야만 선언됩니다.
- 대시보드 이벤트는 **워크플로가 진행 중인 프로젝트에서만** 전달되며, 큰 값(파일 내용·명령 결과)은 잘라서 보냅니다. 브리지는 127.0.0.1에만 열립니다.

## 파일 위치

- 플러그인: Claude Code가 관리 (`~/.claude/plugins/...`, 업데이트마다 바뀜)
- 상태 CLI·문서 사본: `~/.cyclic-dev/bin`, `~/.cyclic-dev/reference` (세션 시작 때 자동 동기화)
- 대시보드: `~/.cyclic-dev/amc` (기록은 `~/.cyclic-dev/amc/data/` — 프로젝트 경로와 도구 입력 요약이 들어 있으니 공유하지 마세요)
- 작업 상태: 각 프로젝트의 `.claude/workflow-state/`

## 업데이트·제거

```text
/plugin update cyclic-dev@cyclic-dev-plugin
/plugin uninstall cyclic-dev@cyclic-dev-plugin
```

제거 후 남는 것: `~/.cyclic-dev/` 폴더, 첫 설정에서 추가한 `settings.json` 항목과 CLAUDE.md 절(백업 파일이 함께 있음). 필요 없으면 직접 지우세요.

## 테스트

```text
node plugins/cyclic-dev/tests/run-tests.js
```

## 라이선스

MIT. 대시보드(`plugins/cyclic-dev/amc`)는 [glglak/agent-mission-control](https://github.com/glglak/agent-mission-control) (MIT)을 바탕으로 수정한 것입니다 — 자세한 내용은 `LICENSE`와 `plugins/cyclic-dev/amc/NOTICE.md`.
