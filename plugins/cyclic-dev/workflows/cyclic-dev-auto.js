export const meta = {
  name: 'cyclic-dev-auto',
  description: '순환형 개발 무인 실행: 계획→(설계)→개발→독립 검토→독립 QC, 실패 시 원인 단계로 반려·재작업(원인별 최대 3회)',
  whenToUse: '/cyclic-dev:cyclic-development로 wf.js init을 마친 뒤 사용자가 무인 자동 실행을 원할 때. args: {goal, mode: light|standard|full, root, task_id, maxRework?, maxCycles?}',
  phases: [
    { title: 'Policy' }, { title: 'Plan' }, { title: 'Design' }, { title: 'Develop' }, { title: 'Review' }, { title: 'QC' },
  ],
}

const A = typeof args === 'string' ? { goal: args } : (args || {})
const goal = A.goal
if (!goal) throw new Error('args.goal (개발 목표) 가 필요합니다')
const mode = ['light', 'standard', 'full'].includes(A.mode) ? A.mode : 'standard'
const root = A.root || '(현재 작업 디렉터리)'
const TASK = A.task_id || '(STATE.json의 task_id)'
const MAX_REWORK = A.maxRework || 3
const MAX_CYCLES = A.maxCycles || { light: 4, standard: 8, full: 15 }[mode]
const WF = 'node "$HOME/.cyclic-dev/bin/wf.js"'
const CTX = `프로젝트 루트: ${root}\n작업: ${TASK} (mode=${mode})\n상태 파일: ${root}/.claude/workflow-state/ (STATE.json은 ${WF} 로만 갱신)\n개발 목표:\n${goal}\n`

const ISSUE = { type: 'object', properties: {
  target: { type: 'string', enum: ['policy', 'planner', 'architect', 'developer'] },
  cause: { type: 'string', description: '원인키(같은 문제는 같은 키)' },
  severity: { type: 'string', enum: ['critical', 'major', 'minor'] },
  summary: { type: 'string' }, location: { type: 'string' }, fix: { type: 'string' },
}, required: ['target', 'cause', 'severity', 'summary'] }
const PLAN_S = { type: 'object', properties: {
  plan_version: { type: 'number' },
  tasks: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, desc: { type: 'string' }, files: { type: 'array', items: { type: 'string' } } }, required: ['id', 'desc', 'files'] } },
  blocking_questions: { type: 'array', items: { type: 'string' } },
}, required: ['plan_version', 'tasks', 'blocking_questions'] }
const DEV_S = { type: 'object', properties: {
  status: { type: 'string', enum: ['done', 'upstream_issue'] }, issue: ISSUE,
  files_changed: { type: 'array', items: { type: 'string' } }, tests: { type: 'string' },
}, required: ['status', 'files_changed'] }
const REV_S = { type: 'object', properties: { verdict: { type: 'string', enum: ['APPROVED', 'REJECTED', 'ON_HOLD'] }, issues: { type: 'array', items: ISSUE }, note: { type: 'string' } }, required: ['verdict', 'issues'] }
const QC_S = { type: 'object', properties: { result: { type: 'string', enum: ['PASS', 'FAIL', 'BLOCKED'] }, tests_run: { type: 'number' }, tests_failed: { type: 'number' }, evidence: { type: 'string' }, issues: { type: 'array', items: ISSUE } }, required: ['result', 'tests_run', 'tests_failed', 'evidence', 'issues'] }

const rework = {}
let cycles = 0
const history = []
function escalate(why) { return { outcome: 'ESCALATED', why, cycles, rework, history } }
// returns null to continue, or an escalation object
function count(issue) {
  const k = `${issue.target}:${issue.cause}`
  rework[k] = (rework[k] || 0) + 1; cycles++
  history.push({ cycle: cycles, ...issue })
  log(`반려 → ${issue.target} (${issue.cause}, ${rework[k]}/${MAX_REWORK}, 순환 ${cycles}/${MAX_CYCLES})`)
  if (rework[k] > MAX_REWORK) return escalate(`원인 ${k} 재작업 한도 초과`)
  if (cycles > MAX_CYCLES) return escalate('전체 순환 한도 초과')
  return null
}
const fmt = i => `- [${i.severity}] ${i.cause}: ${i.summary} @ ${i.location || '-'} → ${i.fix || '-'}`
const prior = k => history.filter(h => `${h.target}:${h.cause}` === k).map(h => h.fix).filter(Boolean)

if (mode === 'full') {
  phase('Policy')
  await agent(`${CTX}\n정책·완료 기준(DoD)을 수립해 PLAN.md에 기록하라.`, { agentType: 'cyclic-dev:policy', phase: 'Policy', label: 'policy' })
}

let plan = null, feedback = ''
async function makePlan() {
  plan = await agent(`${CTX}\n${feedback ? '반영해야 할 반려/피드백:\n' + feedback + '\n계획을 수정하고 `' + WF + ' plan --by planner --reason ...`로 버전을 올려라.\n' : '계획 v1을 작성하라.\n'}작업 단위는 소유 파일이 겹치지 않게 나눠라.`, { agentType: 'cyclic-dev:planner', phase: 'Plan', label: `planner#${cycles}`, schema: PLAN_S })
  feedback = ''
  if (!plan) throw new Error('planner 실패')
  if (mode !== 'light') await agent(`${CTX}\nPLAN.md v${plan.plan_version} 기준 설계를 작성/갱신하라(공유 인터페이스 우선).`, { agentType: 'cyclic-dev:architect', phase: 'Design', label: `architect#${cycles}` })
}
phase('Plan')
await makePlan()
if (plan.blocking_questions.length) return { outcome: 'NEEDS_USER_DECISION', questions: plan.blocking_questions }

let devNote = ''
let iterations = 0
while (true) {
  // hard backstop independent of issue bookkeeping (each loop = one dev→review(→qc) pass)
  if (++iterations > MAX_CYCLES + 1) return escalate(`반복 상한(${MAX_CYCLES + 1}회 개발 패스) 도달`)
  // ---- Develop: disjoint-file tasks run in parallel
  phase('Develop')
  const devs = (await parallel(plan.tasks.map(t => () => agent(
    `${CTX}\n[ASSIGN] WORK=${t.id} PLAN=v${plan.plan_version}\n${t.desc}\n소유 파일: ${t.files.join(', ')}\n${devNote}\n계획/설계 오류를 발견하면 구현하지 말고 status=upstream_issue로 반환하라. 완료 시 \`${WF} dev-done --by developer-${t.id}\` 를 실행하라.`,
    { agentType: 'cyclic-dev:developer', phase: 'Develop', label: `dev ${t.id}`, schema: DEV_S })))).filter(Boolean)
  devNote = ''
  const up = devs.find(d => d.status === 'upstream_issue' && d.issue)
  if (up) {
    const e = count(up.issue); if (e) return e
    feedback = fmt(up.issue)
    phase('Plan'); await makePlan(); continue
  }
  // ---- Review (independent)
  const rv = await agent(`${CTX}\nplan v${plan.plan_version} 구현을 독립 검토하라. 변경 파일: ${devs.flatMap(d => d.files_changed).join(', ')}. 승인 시 \`${WF} gate review --result pass --by reviewer ...\`, 반려 시 \`${WF} reject --from reviewer ...\`.`, { agentType: 'cyclic-dev:reviewer', phase: 'Review', label: `review#${cycles}`, schema: REV_S })
  if (!rv) return escalate('reviewer 실행 실패')
  if (rv.verdict === 'ON_HOLD') return { outcome: 'NEEDS_USER_DECISION', note: rv.note, cycles, history }
  if (rv.verdict === 'REJECTED') {
    const major = rv.issues.filter(i => i.severity !== 'minor')
    const issues = major.length ? major : rv.issues.length ? rv.issues
      : [{ target: 'developer', cause: 'review-rejected-unspecified', severity: 'major', summary: rv.note || 'reviewer가 근거 없이 반려(issues 비어 있음)' }]
    for (const i of issues) { const e = count(i); if (e) return e }
    const up2 = issues.filter(i => i.target !== 'developer')
    if (up2.length) { feedback = up2.map(fmt).join('\n'); phase('Plan'); await makePlan() }
    devNote = '검토 반려 수정사항:\n' + issues.map(fmt).join('\n') + '\n이전에 실패한 해결책은 반복하지 말 것: ' + JSON.stringify(issues.map(i => prior(`${i.target}:${i.cause}`)))
    continue
  }
  // ---- QC (independent, real execution)
  const qc = await agent(`${CTX}\nplan v${plan.plan_version} 결과를 실제 실행으로 검증하라(빌드/테스트/회귀/요구사항). 결과를 \`${WF} gate qc ...\`로 기록하고 실패 시 원인 분석 후 \`${WF} reject --from qc ...\`.`, { agentType: 'cyclic-dev:qc', phase: 'QC', label: `qc#${cycles}`, schema: QC_S })
  if (!qc) return escalate('qc 실행 실패')
  if (qc.result === 'PASS' && qc.tests_failed === 0) {
    return { outcome: 'READY_FOR_APPROVAL', plan_version: plan.plan_version, qc, cycles, rework, history,
      next: `Orchestrator: ${WF} validate → ${WF} complete → 사용자 보고` }
  }
  if (qc.result === 'BLOCKED') return { outcome: 'NEEDS_USER_DECISION', qc, cycles, history }
  const issues = qc.issues.length ? qc.issues : [{ target: 'developer', cause: 'qc-failure', severity: 'major', summary: qc.evidence }]
  for (const i of issues) { const e = count(i); if (e) return e }
  const up3 = issues.filter(i => i.target !== 'developer')
  if (up3.length) { feedback = up3.map(fmt).join('\n'); phase('Plan'); await makePlan() }
  devNote = 'QC 실패 수정사항:\n' + issues.map(fmt).join('\n')
}
