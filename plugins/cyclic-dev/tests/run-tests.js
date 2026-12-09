#!/usr/bin/env node
'use strict';
// Deterministic tests for wf.js state machine and wf-hook.js. Runs in isolated temp dirs.
const fs = require('fs'); const path = require('path'); const os = require('os');
const { spawnSync } = require('child_process');
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const WF = path.join(PLUGIN_ROOT, 'scripts', 'wf.js');
const HOOK = path.join(PLUGIN_ROOT, 'hooks', 'wf-hook.js');
let pass = 0, fail = 0; const results = [];
function t(name, fn) { try { fn(); pass++; results.push(['PASS', name]); } catch (e) { fail++; results.push(['FAIL', name + ' :: ' + e.message]); } }
function eq(a, b, m) { if (a !== b) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); }
function ok(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
function mkProj(name) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `cdt-${name}-`));
  fs.mkdirSync(path.join(d, '.git')); // project boundary marker
  return d;
}
const REJ_FILL = ['--location', 'x.js:1', '--evidence', 'probe', '--impact', 'local', '--fix', 'fix it', '--reverify', 'tests'];
function wf(cwd, ...a) { if (a[0] === 'reject' && !a.includes('--location')) a = a.concat(REJ_FILL); const r = spawnSync(process.execPath, [WF, ...a], { cwd, encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; }
function hook(ev, input) { if (ev === 'user-prompt' && !('hook_event_name' in input)) input = { hook_event_name: 'UserPromptSubmit', ...input }; const r = spawnSync(process.execPath, [HOOK, ev], { input: JSON.stringify(input), encoding: 'utf8' }); return { code: r.status, out: r.stdout || '', err: r.stderr || '' }; }
function state(d) { return JSON.parse(fs.readFileSync(path.join(d, '.claude', 'workflow-state', 'STATE.json'), 'utf8')); }
const happy = d => {
  wf(d, 'init', '--task', 'T1', '--title', 'demo', '--mode', 'standard');
  wf(d, 'plan', '--by', 'planner', '--reason', 'initial detail');
  wf(d, 'dev-done', '--by', 'developer', '--files', 'a.js');
};

// ---------- wf.js state machine ----------
t('init creates 6 state files', () => {
  const d = mkProj('init'); const r = wf(d, 'init', '--task', 'T1', '--title', 'x', '--mode', 'light'); eq(r.code, 0, r.out);
  for (const f of ['STATE.json', 'CURRENT_TASK.md', 'PLAN.md', 'DECISIONS.md', 'REVIEW_REPORT.md', 'QC_REPORT.md']) ok(fs.existsSync(path.join(d, '.claude/workflow-state', f)), f);
  eq(wf(d, 'init', '--task', 'T2', '--title', 'y', '--mode', 'light').code, 1, 'second active init refused');
});
t('K: complete refused without review/qc', () => {
  const d = mkProj('k'); happy(d); const r = wf(d, 'complete'); eq(r.code, 1); ok(/Review 게이트 미실행/.test(r.out) && /QC 게이트 미실행/.test(r.out), r.out);
  eq(state(d).status, 'active');
});
t('A: happy path completes', () => {
  const d = mkProj('a'); happy(d);
  eq(wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'diff ok').code, 0);
  eq(wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'npm test 5/5 passed', '--tests-run', '5', '--tests-failed', '0').code, 0);
  const r = wf(d, 'complete'); eq(r.code, 0, r.out); eq(state(d).status, 'completed');
  eq(wf(d, 'archive').code, 0); ok(fs.existsSync(path.join(d, '.claude/workflow-state/archive/T1/STATE.json')));
});
t('independence: author cannot record review/qc gate', () => {
  const d = mkProj('ind'); happy(d);
  const r = wf(d, 'gate', 'review', '--result', 'pass', '--by', 'developer', '--evidence', 'self'); eq(r.code, 1); ok(/독립성/.test(r.out));
});
t('qc pass with failed tests refused', () => {
  const d = mkProj('qcf'); happy(d);
  eq(wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'x', '--tests-run', '5', '--tests-failed', '1').code, 1);
});
t('D: code change after gates makes them STALE (re-verify forced)', () => {
  const d = mkProj('d'); happy(d);
  wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'ok');
  wf(d, 'gate', 'qc', '--result', 'fail', '--by', 'qc', '--evidence', '2 failed', '--tests-run', '5', '--tests-failed', '2');
  const rj = wf(d, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'calc', '--severity', 'major', '--summary', 'sum wrong');
  eq(rj.code, 0, rj.out); eq(state(d).phase, 'development'); eq(state(d).gates.review, null, 'review gate invalidated');
  wf(d, 'dev-done', '--by', 'developer'); wf(d, 'resolve', 'REJ-001', '--note', 'fixed');
  const r = wf(d, 'complete'); eq(r.code, 1); ok(/Review 게이트 미실행/.test(r.out), r.out);
});
t('open rejection blocks completion', () => {
  const d = mkProj('open'); happy(d);
  wf(d, 'reject', '--from', 'reviewer', '--to', 'developer', '--cause', 'x', '--severity', 'minor', '--summary', 's');
  wf(d, 'dev-done', '--by', 'developer');
  wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'ok');
  wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'npm test ran: all ok', '--tests-run', '1');
  const r = wf(d, 'complete'); eq(r.code, 1); ok(/미해결 반려/.test(r.out), r.out);
  wf(d, 'resolve', 'REJ-001', '--note', 'done'); eq(wf(d, 'complete').code, 0);
});
t('B: plan change bumps version and invalidates gates', () => {
  const d = mkProj('b'); happy(d);
  wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'ok');
  wf(d, 'reject', '--from', 'developer', '--to', 'planner', '--cause', 'plan-gap', '--severity', 'major', '--summary', 'missing case');
  eq(state(d).phase, 'planning');
  wf(d, 'plan', '--by', 'planner', '--reason', 'add case'); eq(state(d).plan_version, 3); eq(state(d).gates.review, null);
  ok(/## v3/.test(fs.readFileSync(path.join(d, '.claude/workflow-state/PLAN.md'), 'utf8')));
  ok(/REJ-001 — developer → planner/.test(fs.readFileSync(path.join(d, '.claude/workflow-state/DECISIONS.md'), 'utf8')));
});
t('E: 4th rejection of same cause escalates (exit 3) and blocks further work', () => {
  const d = mkProj('e'); happy(d); let r;
  for (let i = 1; i <= 4; i++) r = wf(d, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'flaky', '--severity', 'major', '--summary', 'fail ' + i);
  eq(r.code, 3, r.out); eq(state(d).status, 'escalated');
  eq(wf(d, 'dev-done', '--by', 'developer').code, 1, 'work blocked while escalated');
  eq(wf(d, 'complete').code, 1);
  eq(wf(d, 'resume', '--reason', 'user chose new approach').code, 0); eq(state(d).status, 'active');
});
t('E: identical fix attempt rejected (exit 4)', () => {
  const d = mkProj('e2'); happy(d);
  wf(d, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'c', '--severity', 'major', '--summary', 's', '--attempt', 'Add retry');
  const r = wf(d, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'c', '--severity', 'major', '--summary', 's', '--attempt', 'add  RETRY'); eq(r.code, 4, r.out);
});
t('F: LIGHT may skip review but never QC; risk flag forbids skip', () => {
  const d = mkProj('f'); wf(d, 'init', '--task', 'L', '--title', 'typo', '--mode', 'light'); wf(d, 'dev-done', '--by', 'developer');
  eq(wf(d, 'gate', 'review', '--result', 'skipped', '--by', 'orchestrator', '--evidence', 'typo only').code, 0);
  eq(wf(d, 'gate', 'qc', '--result', 'skipped', '--by', 'qc', '--evidence', 'x').code, 1);
  wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'rendered page shows fixed text', '--no-tests-reason', 'no test suite; manual render check');
  eq(wf(d, 'complete').code, 0);
  const d2 = mkProj('f2'); wf(d2, 'init', '--task', 'L2', '--title', 'auth', '--mode', 'light', '--risk', 'security'); wf(d2, 'dev-done', '--by', 'developer');
  eq(wf(d2, 'gate', 'review', '--result', 'skipped', '--by', 'orchestrator', '--evidence', 'x').code, 1);
});
t('H: overlapping file claims refused', () => {
  const d = mkProj('h'); happy(d);
  eq(wf(d, 'claim', '--agent', 'dev-a', '--paths', 'src/api/**').code, 0);
  eq(wf(d, 'claim', '--agent', 'dev-b', '--paths', 'src/ui/**').code, 0);
  eq(wf(d, 'claim', '--agent', 'dev-c', '--paths', 'src/api/orders.ts').code, 1);
});
t('approval required blocks completion until approved', () => {
  const d = mkProj('ap'); happy(d); wf(d, 'require-approval', '--item', 'db-migration');
  wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'ok');
  wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'npm test ran: all ok', '--tests-run', '3');
  eq(wf(d, 'complete').code, 1); hook('user-prompt', { cwd: d, prompt: '확인했습니다. 승인 db-migration' }); eq(wf(d, 'complete').code, 0);
});
t('concurrent writers do not corrupt STATE.json (lock)', () => {
  const d = mkProj('lock'); happy(d);
  const N = 8;
  const driver = `const {spawn}=require('child_process');let n=0;for(let i=0;i<${N};i++){spawn(process.execPath,[${JSON.stringify(WF)},'decide','--title','t'+i,'--decision','d','--basis','b'],{cwd:${JSON.stringify(d)}}).on('exit',()=>{if(++n===${N})process.exit(0)})}`;
  spawnSync(process.execPath, ['-e', driver], { encoding: 'utf8' });
  const s = state(d); eq(s.history.filter(h => h.event === 'decide').length, N, 'all concurrent writes kept');
});

t('AMC: active flag true while running/paused/escalated, false when completed/aborted', () => {
  const d = mkProj('amc'); happy(d); eq(state(d).active, true, 'after init/dev');
  wf(d, 'pause', '--reason', 'wait'); eq(state(d).active, true, 'paused');
  wf(d, 'resume', '--reason', 'go'); eq(state(d).active, true, 'resumed');
  wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'ok');
  wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'npm test ran: all ok', '--tests-run', '1');
  wf(d, 'complete'); eq(state(d).active, false, 'completed');
  const d2 = mkProj('amc2'); happy(d2);
  for (let i = 0; i < 4; i++) wf(d2, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'x', '--severity', 'major', '--summary', 's');
  eq(state(d2).status, 'escalated'); eq(state(d2).active, true, 'escalated awaits user');
  wf(d2, 'abort', '--reason', 'user stop'); eq(state(d2).active, false, 'aborted');
});
t('AMC: amc-forward isWorkflowActive agrees with wf state', () => {
  const amc = path.join(PLUGIN_ROOT, 'hooks', 'amc-forward.mjs').replace(/\\/g, '/');
  if (!fs.existsSync(amc)) throw new Error('amc-forward.mjs not found');
  const d = mkProj('amc3'); happy(d);
  const probe = dir => spawnSync(process.execPath, ['--input-type=module', '-e', `import {isWorkflowActive} from ${JSON.stringify(require('url').pathToFileURL(amc).href)}; console.log(isWorkflowActive(${JSON.stringify(dir)}, {}))`], { encoding: 'utf8' }).stdout.trim();
  eq(probe(d), 'true', 'active task');
  wf(d, 'abort', '--reason', 'stop'); eq(probe(d), 'false', 'aborted task');
  eq(probe(mkProj('amc4')), 'false', 'no workflow');
});

// ---------- hooks ----------
t('hook: no workflow => everything allowed', () => {
  const d = mkProj('nohook');
  eq(hook('pre-tool', { cwd: d, tool_name: 'Bash', tool_input: { command: 'git push --force' } }).code, 0);
  eq(hook('stop', { cwd: d, last_assistant_message: 'WORKFLOW_RESULT: COMPLETED' }).out, '');
  eq(hook('session-start', { cwd: d, source: 'startup' }).out, '');
});
t('hook K: Stop blocks false COMPLETED claim, allows ESCALATED/normal stop', () => {
  const d = mkProj('stop'); happy(d);
  const r = hook('stop', { cwd: d, session_id: 's1', last_assistant_message: '끝났습니다.\nWORKFLOW_RESULT: COMPLETED' });
  const j = JSON.parse(r.out); eq(j.decision, 'block'); ok(/QC 게이트 미실행/.test(j.reason));
  eq(hook('stop', { cwd: d, session_id: 's1', last_assistant_message: 'WORKFLOW_RESULT: ESCALATED' }).out, '');
  eq(hook('stop', { cwd: d, session_id: 's1', last_assistant_message: '계획 v2 작성 중입니다. 질문이 있습니다.' }).out, '');
});
t('hook K: no infinite loop (stop_hook_active + per-session cap)', () => {
  const d = mkProj('loop'); happy(d);
  eq(hook('stop', { cwd: d, session_id: 's2', stop_hook_active: true, last_assistant_message: 'WORKFLOW_RESULT: COMPLETED' }).out, '');
  let blocks = 0; for (let i = 0; i < 6; i++) if (hook('stop', { cwd: d, session_id: 's3', last_assistant_message: 'WORKFLOW_RESULT: COMPLETED' }).out) blocks++;
  eq(blocks, 3, 'cap');
});
t('hook: Stop allows COMPLETED after valid wf complete', () => {
  const d = mkProj('stopok'); happy(d);
  wf(d, 'gate', 'review', '--result', 'pass', '--by', 'reviewer', '--evidence', 'ok');
  wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'npm test ran: all ok', '--tests-run', '2'); wf(d, 'complete');
  eq(hook('stop', { cwd: d, session_id: 's', last_assistant_message: 'WORKFLOW_RESULT: COMPLETED' }).out, '');
});
t('hook: dangerous commands blocked only while active, allowed after approval', () => {
  const d = mkProj('danger'); happy(d);
  for (const c of ['git push --force origin main', 'git reset --hard HEAD~1', 'git clean -fdx', 'rm -rf /', 'psql -c "DROP TABLE users"', 'sqlcmd -Q "DELETE FROM orders;"', 'kubectl apply -f prod.yaml', 'npm publish', 'Remove-Item -Recurse -Force C:\\'])
    eq(hook('pre-tool', { cwd: d, tool_name: c.startsWith('Remove') ? 'PowerShell' : 'Bash', tool_input: { command: c } }).code, 2, c);
  for (const c of ['git push origin feature/x', 'npm test', 'rm -rf ./dist', 'git commit -m "deploy notes for production"', 'sqlcmd -Q "DELETE FROM orders WHERE id=1"'])
    eq(hook('pre-tool', { cwd: d, tool_name: 'Bash', tool_input: { command: c } }).code, 0, c);
  hook('user-prompt', { cwd: d, prompt: '승인 git-force-push' });
  eq(hook('pre-tool', { cwd: d, tool_name: 'Bash', tool_input: { command: 'git push --force' } }).code, 0);
});
t('hook: STATE.json direct edit always denied', () => {
  const d = mkProj('se');
  eq(hook('pre-tool', { cwd: d, tool_name: 'Edit', tool_input: { file_path: path.join(d, '.claude', 'workflow-state', 'STATE.json') } }).code, 2);
  eq(hook('pre-tool', { cwd: d, tool_name: 'Write', tool_input: { file_path: path.join(d, '.claude', 'workflow-state', 'PLAN.md') } }).code, 0);
});
t('plugin: namespaced agent types (cyclic-dev:<role>) map to roles', () => {
  const { roleOf } = require(HOOK);
  eq(roleOf('cyclic-dev:qc'), 'qc'); eq(roleOf('cyclic-dev:reviewer'), 'reviewer');
  eq(roleOf('cyclic-dev:developer'), 'cyclic-dev:developer'); eq(roleOf('cyclic-dev:planner'), 'cyclic-dev:planner');
  const d = mkProj('ns');
  eq(hook('pre-tool', { cwd: d, agent_type: 'cyclic-dev:reviewer', tool_name: 'Write', tool_input: { file_path: path.join(d, 'src', 'a.js') } }).code, 2, 'namespaced reviewer blocked');
  eq(hook('pre-tool', { cwd: d, agent_type: 'cyclic-dev:developer', tool_name: 'Write', tool_input: { file_path: path.join(d, 'src', 'a.js') } }).code, 0, 'namespaced developer allowed');
});
t('hook C: reviewer/qc cannot modify product code', () => {
  const d = mkProj('rv');
  eq(hook('pre-tool', { cwd: d, agent_type: 'reviewer', tool_name: 'Write', tool_input: { file_path: path.join(d, 'src', 'a.js') } }).code, 2);
  eq(hook('pre-tool', { cwd: d, agent_type: 'reviewer', tool_name: 'Write', tool_input: { file_path: path.join(d, '.claude', 'workflow-state', 'REVIEW_REPORT.md') } }).code, 0);
  eq(hook('pre-tool', { cwd: d, agent_type: 'qc', tool_name: 'Write', tool_input: { file_path: path.join(os.tmpdir(), 'qc-probe.js') } }).code, 0);
  eq(hook('pre-tool', { cwd: d, agent_type: 'developer', tool_name: 'Write', tool_input: { file_path: path.join(d, 'src', 'a.js') } }).code, 0);
});
t('hook: SubagentStop requires verdict lines (once)', () => {
  const d = mkProj('ss'); happy(d);
  ok(JSON.parse(hook('subagent-stop', { cwd: d, agent_type: 'reviewer', last_assistant_message: 'looks fine' }).out).decision === 'block');
  eq(hook('subagent-stop', { cwd: d, agent_type: 'reviewer', last_assistant_message: '...\nVERDICT: REJECTED' }).out, '');
  eq(hook('subagent-stop', { cwd: d, agent_type: 'qc', stop_hook_active: true, last_assistant_message: 'x' }).out, '');
  eq(hook('subagent-stop', { cwd: d, agent_type: 'developer', last_assistant_message: 'x' }).out, '');
});
t('hook J: SessionStart injects recovery summary for live task (from subdir)', () => {
  const d = mkProj('sess'); happy(d); fs.mkdirSync(path.join(d, 'src', 'deep'), { recursive: true });
  const r = hook('session-start', { cwd: path.join(d, 'src', 'deep'), source: 'resume' });
  ok(/T1/.test(r.out) && /phase=review/.test(r.out) && /재개/.test(r.out), r.out);
});
t('hook: malformed stdin / corrupt state fail-open', () => {
  const d = mkProj('bad'); fs.mkdirSync(path.join(d, '.claude', 'workflow-state'), { recursive: true });
  fs.writeFileSync(path.join(d, '.claude', 'workflow-state', 'STATE.json'), '{not json');
  eq(hook('stop', { cwd: d, last_assistant_message: 'WORKFLOW_RESULT: COMPLETED' }).code, 0);
  const r = spawnSync(process.execPath, [HOOK, 'stop'], { input: 'garbage', encoding: 'utf8' }); eq(r.status, 0);
});

// ---------- STEP 9 final-review regressions (REJ-002..007) ----------
const RP = ['--by', 'reviewer', '--evidence', 'diff reviewed: ok'];
const QP = ['--by', 'qc', '--evidence', 'npm test ran: all ok', '--tests-run', '2'];
const pre = (d, command, agent_type) => hook('pre-tool', { cwd: d, agent_type, tool_name: 'Bash', tool_input: { command } }).code;
t('F1: escalating reject (limit exceeded) invalidates gates; resume+resolve cannot complete', () => {
  const d = mkProj('f1'); happy(d);
  for (let i = 1; i <= 3; i++) { wf(d, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'c1', '--severity', 'major', '--summary', 'bug', '--attempt', 'a' + i); wf(d, 'resolve', 'REJ-00' + i, '--by', 'developer', '--note', 'fixed'); wf(d, 'dev-done', '--by', 'developer', '--files', 'a.js'); }
  wf(d, 'gate', 'review', '--result', 'pass', ...RP); wf(d, 'gate', 'qc', '--result', 'pass', ...QP);
  const r = wf(d, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'c1', '--severity', 'major', '--summary', 'bug', '--attempt', 'a4'); eq(r.code, 3, r.out);
  const s = state(d); ok(!s.gates.review && !s.gates.qc, 'gates reset: ' + JSON.stringify(s.gates));
  wf(d, 'resume', '--reason', 'user said continue'); wf(d, 'resolve', 'REJ-004', '--by', 'developer', '--note', 'x');
  eq(wf(d, 'complete').code, 1);
});
t('F1b: reject requires location/evidence/impact/fix/reverify', () => {
  const d = mkProj('f1b'); happy(d);
  const r = spawnSync(process.execPath, [WF, 'reject', '--from', 'qc', '--to', 'developer', '--cause', 'c', '--severity', 'minor', '--summary', 'x'], { cwd: d, encoding: 'utf8' });
  eq(r.status, 1, r.stdout + r.stderr);
});
t('F2: danger detection — bypass variants blocked', () => {
  const d = mkProj('f2'); happy(d);
  for (const c of ['git -C . push --force origin main', 'git push origin +main', 'git push --force-with-lease=main origin main', 'git push -fu origin main',
    'git checkout .', 'git clean --force -d', 'rm -rf ~/', 'rm -rf /*', 'Remove-Item C:\\ -Recurse -Force', 'git reset --hard HEAD~1', 'git push origin :main', 'git stash clear', 'npm publish'])
    eq(pre(d, c, 'developer'), 2, c);
});
t('F2: danger detection — no false positives', () => {
  const d = mkProj('f2b'); happy(d);
  for (const c of ["grep -ri 'drop table' src", 'cat deploy-production.md', 'rm -rf ./dist', 'git push origin feature/x', 'git status', 'npm test', 'git checkout -b feat/y'])
    eq(pre(d, c, 'developer'), 0, c);
});
t('F2: danger blocked while paused too, not after abort', () => {
  const d = mkProj('f2c'); happy(d); wf(d, 'pause', '--reason', 'break');
  eq(pre(d, 'git push --force', 'developer'), 2, 'paused');
  wf(d, 'resume', '--reason', 'go'); wf(d, 'abort', '--reason', 'stop');
  eq(pre(d, 'git push --force'), 0, 'aborted -> not live');
});
t('F3: approvals only from user prompt; single-use; wf approve refused without TTY', () => {
  const d = mkProj('f3'); happy(d);
  eq(wf(d, 'approve', '--item', 'git-force-push', '--note', 'self').code, 1, 'non-tty approve refused');
  eq(pre(d, 'git push --force'), 2);
  hook('user-prompt', { cwd: d, prompt: '네 승인 git-force-push 해요' });
  eq(pre(d, 'git push --force'), 0, 'approved once');
  eq(pre(d, 'git push --force'), 2, 'consumed');
});
t('F4: gate commands guarded by agent_type in hook', () => {
  const d = mkProj('f4'); happy(d); const W = `node "${WF}"`;
  eq(pre(d, `${W} gate qc --result pass --by qc --evidence x`), 2, 'main records qc');
  eq(pre(d, `${W} gate qc --result pass --by qc --evidence x`, 'developer'), 2, 'developer records qc');
  eq(pre(d, `${W} gate qc --result pass --by qc --evidence x`, 'qc'), 0, 'qc records qc');
  eq(pre(d, `${W} gate review --result pass --by reviewer`, 'developer'), 2, 'developer records review');
  eq(pre(d, `${W} gate review --result pass --by reviewer`, 'reviewer'), 0);
  eq(pre(d, `${W} gate review --result skipped --by orchestrator`), 0, 'main may skip review (validated later)');
  eq(pre(d, `node -e "require('${PLUGIN_ROOT.replace(/\\/g, '/')}/scripts/wf-lib.js')"`, 'developer'), 2, 'wf-lib require');
});
t('F4: qc pass needs tests-run>0 or reason; mode downgrade needs user approval', () => {
  const d = mkProj('f4b'); happy(d);
  eq(wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'looked at it carefully').code, 1, 'no tests no reason');
  eq(wf(d, 'gate', 'qc', '--result', 'pass', '--by', 'qc', '--evidence', 'ok', '--tests-run', '3').code, 1, 'evidence too short');
  eq(wf(d, 'mode', 'light', '--reason', 'faster').code, 1, 'downgrade refused');
  hook('user-prompt', { cwd: d, prompt: '승인 mode-downgrade' });
  eq(wf(d, 'mode', 'light', '--reason', 'faster').code, 0, 'downgrade with approval');
  eq(wf(d, 'mode', 'standard', '--reason', 'up').code, 0); eq(wf(d, 'mode', 'light', '--reason', 'again').code, 1, 'approval consumed');
  const d2 = mkProj('f4c'); eq(wf(d2, 'init', '--task', 'X', '--title', 'y', '--mode', 'light', '--max-rework', 'abc').code, 1, 'NaN limit');
});
const hasGit = spawnSync('git', ['--version']).status === 0;
t('F5: change after gates (no dev-done) blocks complete via git fingerprint', () => {
  if (!hasGit) throw new Error('git not available');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cdt-f5-'));
  const g = (...a) => spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: d, encoding: 'utf8' });
  g('init', '-q'); fs.writeFileSync(path.join(d, 'a.js'), '1'); g('add', '.'); g('commit', '-qm', 'i');
  happy(d); fs.writeFileSync(path.join(d, 'a.js'), '2');
  wf(d, 'gate', 'review', '--result', 'pass', ...RP); wf(d, 'gate', 'qc', '--result', 'pass', ...QP);
  fs.writeFileSync(path.join(d, 'a.js'), '3 (unreviewed)');
  const r = wf(d, 'complete'); eq(r.code, 1, r.out);
  const so = hook('stop', { cwd: d, session_id: 'f5', last_assistant_message: 'done\nWORKFLOW_RESULT: COMPLETED' }).out;
  ok(so && JSON.parse(so).decision === 'block', 'stop blocks: ' + so);
  fs.writeFileSync(path.join(d, 'a.js'), '2');
  eq(wf(d, 'complete').code, 0, 'reverting to verified content completes');
});
t('Stop hook uses the LAST WORKFLOW_RESULT line', () => {
  const d = mkProj('last'); happy(d);
  const o = hook('stop', { cwd: d, session_id: 'lm', last_assistant_message: 'example: WORKFLOW_RESULT: PAUSED\n...\nWORKFLOW_RESULT: COMPLETED' }).out;
  ok(o && JSON.parse(o).decision === 'block', 'last=COMPLETED must be checked: ' + o);
});
t('F6: cyclic-dev-auto has iteration backstop and synthesizes issues for empty REJECTED', () => {
  const src = fs.readFileSync(path.join(PLUGIN_ROOT, 'workflows', 'cyclic-dev-auto.js'), 'utf8');
  ok(/iterations\s*>\s*MAX_CYCLES/.test(src), 'backstop'); ok(/issues[^\n]*length/.test(src), 'empty issues handling');
});
t('teammate names map to roles (agent_type = teammate name)', () => {
  const d = mkProj('role'); happy(d); const W = `node "${WF}"`;
  eq(pre(d, `${W} gate qc --result pass --by qc --evidence x`, 'final-qc-2'), 0, 'final-qc-2 is qc');
  eq(pre(d, `${W} gate review --result pass --by r`, 'final-reviewer-2'), 0, 'final-reviewer-2 is reviewer');
  eq(pre(d, `${W} gate qc --result pass --by qc --evidence x`, 'dev-a'), 2, 'dev-a is not qc');
  eq(pre(d, `${W} gate qc --result pass --by qc --evidence x`, 'quickfix'), 2, 'no substring false match');
  eq(hook('pre-tool', { cwd: d, agent_type: 'final-reviewer-2', tool_name: 'Write', tool_input: { file_path: path.join(d, 'src', 'a.js') } }).code, 2, 'named reviewer cannot edit code');
  ok(JSON.parse(hook('subagent-stop', { cwd: d, agent_type: 'rev-reviewer', last_assistant_message: 'fine' }).out).decision === 'block');
});
// ---------- FINAL-REVIEW-2 regressions (REJ-008..011) ----------
t('REJ-008: agents cannot run the hook script to forge approvals', () => {
  const d = mkProj('r8'); happy(d); const H = HOOK.replace(/\\/g, '/');
  for (const c of [`echo '{}' | node "${H}" user-prompt`, `node ${HOOK} user-prompt < x.json`, `$h="${H}"; node $h user-prompt`])
    for (const a of [undefined, 'developer']) eq(pre(d, c, a), 2, c + ' / ' + a);
  for (const c of [`cat "${H}"`, `grep -n roleOf ${H}`]) eq(pre(d, c, 'developer'), 0, 'read-only mention allowed: ' + c);
  // a forged direct call without the real event name records nothing
  hook('user-prompt', { hook_event_name: 'Bogus', cwd: d, prompt: '승인 git-force-push' });
  eq(pre(d, 'git push --force'), 2, 'forged event ignored');
});
t('REJ-009: gate guard is order/quote/space independent', () => {
  const d = mkProj('r9'); const W = `node "${WF}"`;
  happy(d);
  for (const c of [`${W} --by qc gate qc --result pass`, `${W} "gate" qc --result pass`, `${W} gate "qc" --result pass`,
    `${W} --root "C:/Users/a b/proj" gate qc --result pass`, `${W} --evidence x gate review --result pass`, `W="${WF}"; node $W gate qc --result pass`])
    for (const a of [undefined, 'developer']) eq(pre(d, c, a), 2, c + ' / ' + a);
  eq(pre(d, `${W} --root "C:/Users/a b/proj" gate qc --result pass --by q`, 'qc-1'), 0, 'qc with spaced root');
  eq(pre(d, `${W} reject --to developer --summary "gate qc failed"`, 'qc'), 0, 'gate words in values are not a gate call');
  eq(pre(d, `${W} reject --summary "the gate review was wrong" --to developer`, 'developer'), 0);
});
t('REJ-010: fingerprint is content-based (staged edits detected, no-op commit tolerated)', () => {
  if (!hasGit) throw new Error('git not available');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cdt-r10-'));
  const g = (...a) => spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: d, encoding: 'utf8' });
  g('init', '-q'); fs.mkdirSync(path.join(d, 'bin')); fs.writeFileSync(path.join(d, 'a.js'), '1'); fs.writeFileSync(path.join(d, 'bin', 'cli.js'), 'c1'); g('add', '.'); g('commit', '-qm', 'i');
  happy(d); fs.writeFileSync(path.join(d, 'a.js'), '2'); g('add', 'a.js');
  wf(d, 'gate', 'review', '--result', 'pass', ...RP); wf(d, 'gate', 'qc', '--result', 'pass', ...QP);
  g('commit', '-qm', 'verified content'); // content unchanged → still complete-able
  fs.writeFileSync(path.join(d, 'a.js'), '3'); g('add', 'a.js'); // staged unreviewed change
  eq(wf(d, 'complete').code, 1, 'staged change detected');
  g('checkout', '-q', 'HEAD', '--', 'a.js');
  fs.writeFileSync(path.join(d, 'bin', 'cli.js'), 'c2'); eq(wf(d, 'complete').code, 1, 'bin/ change detected');
  fs.writeFileSync(path.join(d, 'bin', 'cli.js'), 'c1');
  const r = wf(d, 'complete'); eq(r.code, 0, 'no-op commit tolerated: ' + r.out);
});
t('REJ-011: quoted/PowerShell root-home deletes and checkout/switch/restore discards blocked; push segment scoped', () => {
  const d = mkProj('r11'); happy(d);
  for (const c of ['rm -rf "$HOME"', 'rm -rf "/"', 'rm -rf ${HOME}', 'rm --recursive --force /', 'Remove-Item -Recurse -Force "$HOME\\*"', 'Remove-Item -Recurse -Force ~\\*',
    'Remove-Item -Recurse -Force "$env:USERPROFILE\\*"', 'Remove-Item -Path C:\\Users\\bob -Recurse', 'rd /s /q C:\\', 'git checkout HEAD -- .', 'git switch -f main', 'git switch --discard-changes main',
    'git restore --source=HEAD --staged --worktree .', 'cd x && rm -rf ~'])
    eq(pre(d, c, 'developer'), 2, c);
  for (const c of ['git push origin main && rm -f x', 'git push && docker compose up -d', 'rm -rf "./dist"', 'Remove-Item -Recurse -Force .\\build', 'rm -rf /tmp/cdt-x', 'git restore src/a.js', 'git switch main'])
    eq(pre(d, c, 'developer'), 0, c);
});

for (const [s, n] of results) console.log(`${s}  ${n}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
