# 프로젝트 CLAUDE.md 최소 추가 블록

기존 프로젝트 CLAUDE.md를 교체하지 말고, 아래 블록이 없을 때만 끝에 추가한다. `<...>`는 분석 결과로 채우되 모르면 "확인 필요"로 둔다(추측 금지). 이미 같은 정보가 CLAUDE.md에 있으면 중복 작성하지 말고 해당 위치를 참조만 한다.

```markdown
## 순환형 개발 워크플로 (cyclic-development)
- 목적/기술 스택/아키텍처: <요약 또는 "위 섹션 참조">
- 빌드·테스트·실행 명령: <예: npm run build / npm test / dotnet test>
- QC 기준: <필수 테스트, 회귀 범위, 수동 확인 항목>
- 업무 정책·제약: <DB/API 사용 규칙, 운영 환경 접근 금지 등>
- 상태 파일: `.claude/workflow-state/` (STATE.json은 `wf.js`로만 갱신)
- 미완료 작업 복구: 세션 시작 시 `node "$HOME/.cyclic-dev/bin/wf.js" status` → `/cyclic-dev:cyclic-development resume`
```
