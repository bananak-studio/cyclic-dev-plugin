#!/usr/bin/env node
'use strict';
// cyclic-development workflow state CLI.  Usage: node ~/.cyclic-dev/bin/wf.js <command> [--key value ...]
// Single entry point for every STATE.json mutation (hooks deny direct edits of STATE.json).
// Exit codes: 0 ok, 1 usage/validation error, 3 rework limit reached (escalated), 4 repeated identical fix rejected.
const fs = require('fs');
const path = require('path');
const L = require('./wf-lib');

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const n = argv[i + 1];
      if (n === undefined || n.startsWith('--')) out[k] = true; else { out[k] = n; i++; }
    } else out._.push(a);
  }
  return out;
}
function die(msg, code = 1) { process.stderr.write('wf: ' + msg + '\n'); process.exit(code); }
function need(a, ...keys) { for (const k of keys) if (a[k] === undefined || a[k] === true) die(`--${k} 값이 필요합니다`); }
function list(v) { return v && v !== true ? String(v).split(',').map(s => s.trim()).filter(Boolean) : []; }
function int(v, name, min, def) {
  if (v === undefined) return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) die(`--${name}는 ${min} 이상의 정수여야 합니다 (입력: ${v})`);
  return n;
}
const MODE_RANK = { light: 0, standard: 1, full: 2 };
function ev(state, event, detail) { state.history.push({ at: L.nowIso(), event, detail }); }

const HELP = `cyclic-development state CLI
  init --task ID --title T --mode light|standard|full [--risk security,data,permission,payment] [--root DIR] [--max-rework 3] [--max-cycles N]
  status [--json]                     validate                    (exit 1 if not completable)
  phase <phase> [--by A]              mode <light|standard|full> --reason R
  plan --reason R [--by planner]      (plan_version+1, gates invalidated)
  dev-done --by AGENT [--files a,b] [--summary S]   (code_rev+1, gates invalidated)
  reject --from A --to B --cause KEY --severity critical|major|minor --summary S
         [--location L] [--evidence E] [--impact I] [--fix F] [--reverify R] [--attempt "planned fix"]
  resolve <REJ-ID> --note N [--by A]
  gate review|qc --result pass|fail|skipped --by A --evidence E [--tests-run N --tests-failed M] [--no-tests-reason R]
  claim --agent A --paths p1,p2       release --agent A
  require-approval --item KEY         approve --item KEY --note "user said ..."
  decide --title T --decision D --basis B [--by orchestrator]   (append to DECISIONS.md)
  complete                            pause|resume|escalate|abort --reason R
  archive                             (move finished task to workflow-state/archive/<TASK>)
Phases: ${L.PHASES.join(', ')}`;

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0];
if (!cmd || cmd === 'help' || args.help) { console.log(HELP); process.exit(0); }

const root = path.resolve(args.root && args.root !== true ? args.root : process.cwd());

if (cmd === 'init') {
  need(args, 'task', 'title', 'mode');
  if (!L.MODES.includes(args.mode)) die('mode는 light|standard|full 중 하나');
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(args.task)) die('task ID 형식: 영문/숫자/._- 최대 64자');
  const dir = path.join(root, L.STATE_DIR_REL);
  fs.mkdirSync(dir, { recursive: true });
  const sp = path.join(dir, 'STATE.json');
  if (fs.existsSync(sp)) {
    const cur = L.readState(dir);
    if (['active', 'paused', 'escalated'].includes(cur.status)) die(`진행 중인 작업 ${cur.task_id}(${cur.status})이 있습니다. 먼저 complete/abort 후 archive 하세요.`);
    die(`종료된 작업 ${cur.task_id}이 남아 있습니다. 'wf archive' 후 init 하세요.`);
  }
  const t = L.nowIso();
  const state = {
    schema: L.SCHEMA, task_id: args.task, title: args.title, mode: args.mode, status: 'active', phase: 'intake',
    plan_version: 1, code_rev: 0, risk_flags: list(args.risk), cycles: 0,
    limits: {
      max_rework_per_cause: int(args['max-rework'], 'max-rework', 1, L.DEFAULT_LIMITS.max_rework_per_cause),
      max_cycles: int(args['max-cycles'], 'max-cycles', 1, L.DEFAULT_LIMITS.max_cycles[args.mode]),
    },
    rework: {}, rejections: [], gates: { review: null, qc: null }, authors: [], claims: [],
    approvals: [], required_approvals: [], history: [], created_at: t, updated_at: t,
  };
  ev(state, 'init', `${args.mode} ${args.title}`);
  L.writeStateAtomic(dir, state);
  const files = {
    'CURRENT_TASK.md': `# ${args.task} — ${args.title}\n\n- 실행 모드: ${args.mode}\n- 위험 요소: ${state.risk_flags.join(', ') || '없음'}\n- 시작: ${t}\n\n## 사용자 요구사항(원문 요약)\n\n## 완료 기준\n\n## 진행 단계 / 완료 작업\n\n## 미완료 작업 · 남은 테스트\n\n## 변경 파일 목록\n`,
    'PLAN.md': `# PLAN — ${args.task}\n\n## v1 (${t})\n\n`,
    'DECISIONS.md': `# DECISIONS — ${args.task}\n\n`,
    'REVIEW_REPORT.md': `# REVIEW REPORT — ${args.task}\n\n`,
    'QC_REPORT.md': `# QC REPORT — ${args.task}\n\n`,
  };
  for (const [f, c] of Object.entries(files)) { const p = path.join(dir, f); if (!fs.existsSync(p)) fs.writeFileSync(p, c, 'utf8'); }
  console.log(`initialized ${args.task} at ${dir}`);
  process.exit(0);
}

const dir = L.findStateDir(root);
if (!dir) die(`workflow-state를 찾을 수 없습니다 (from ${root}). 먼저 'wf init' 하세요.`);

if (cmd === 'status') {
  const s = L.readState(dir);
  if (args.json) console.log(JSON.stringify({ state: s, completion: L.validateCompletion(s), dir }, null, 2));
  else console.log(L.summarize(s, dir));
  process.exit(0);
}
if (cmd === 'validate') {
  const v = L.validateCompletion(L.readState(dir));
  console.log(v.ok ? 'COMPLETABLE' : 'NOT READY:\n- ' + v.problems.join('\n- '));
  process.exit(v.ok ? 0 : 1);
}
if (cmd === 'archive') {
  const s = L.readState(dir);
  if (!['completed', 'aborted'].includes(s.status)) die(`status=${s.status} 작업은 archive 불가 (completed/aborted만)`);
  const dest = path.join(dir, 'archive', s.task_id);
  fs.mkdirSync(dest, { recursive: true });
  for (const f of ['STATE.json', 'CURRENT_TASK.md', 'PLAN.md', 'DECISIONS.md', 'REVIEW_REPORT.md', 'QC_REPORT.md']) {
    const p = path.join(dir, f); if (fs.existsSync(p)) fs.renameSync(p, path.join(dest, f));
  }
  console.log(`archived to ${dest}`);
  process.exit(0);
}

let exitCode = 0; let out = '';
L.withLock(dir, () => {
  const s = L.readState(dir);
  if (s.schema !== L.SCHEMA) die('STATE.json 스키마 불일치');
  const terminal = ['completed', 'aborted'].includes(s.status);
  const by = args.by && args.by !== true ? String(args.by) : 'orchestrator';
  if (terminal && !['status'].includes(cmd)) die(`작업이 이미 ${s.status} 상태입니다.`);
  if (s.status === 'escalated' && !['resume', 'abort', 'approve', 'decide', 'pause'].includes(cmd)) die('escalated 상태: 사용자 결정 후 resume 또는 abort 하세요.');
  const resetGates = why => { if (s.gates.review || s.gates.qc) ev(s, 'gates-invalidated', why); s.gates = { review: null, qc: null }; };

  switch (cmd) {
    case 'phase': {
      const p = args._[1]; if (!L.PHASES.includes(p)) die('phase: ' + L.PHASES.join('|'));
      if (p === 'done') die("'done'은 'wf complete'로만 전이됩니다.");
      if (p === 'approval') { const rv = s.gates.review, qc = s.gates.qc; if (!rv || !qc) die('approval 단계는 review/qc 게이트 기록 후 진입'); }
      s.phase = p; ev(s, 'phase', `${p} by ${by}`); out = `phase=${p}`; break;
    }
    case 'mode': {
      const m = args._[1]; if (!L.MODES.includes(m)) die('mode: light|standard|full'); need(args, 'reason');
      if (MODE_RANK[m] < MODE_RANK[s.mode]) {
        // Downgrade lowers verification requirements → needs a real user approval (single use).
        const ap = L.findApproval(s, 'mode-downgrade');
        if (!ap) die(`모드 하향(${s.mode}→${m})은 사용자 승인이 필요합니다. 사용자에게 채팅으로 "승인 mode-downgrade"를 입력해 달라고 요청하세요.`);
        ap.uses_left = 0;
      }
      ev(s, 'mode', `${s.mode}->${m}: ${args.reason}`);
      s.mode = m; s.limits.max_cycles = Math.max(s.limits.max_cycles, L.DEFAULT_LIMITS.max_cycles[m]);
      L.appendMd(dir, 'DECISIONS.md', `\n## [${L.nowIso()}] 실행 모드 변경 → ${m}\n- 사유: ${args.reason}\n`);
      out = `mode=${m}`; break;
    }
    case 'plan': {
      need(args, 'reason');
      s.plan_version += 1; resetGates('plan changed');
      ev(s, 'plan', `v${s.plan_version} by ${by}: ${args.reason}`);
      L.appendMd(dir, 'PLAN.md', `\n## v${s.plan_version} (${L.nowIso()}) — by ${by}\n- 변경 사유: ${args.reason}\n`);
      out = `plan_version=${s.plan_version}`; break;
    }
    case 'dev-done': {
      need(args, 'by');
      s.code_rev += 1; if (!s.authors.includes(by)) s.authors.push(by); resetGates('code changed');
      s.phase = 'review';
      ev(s, 'dev-done', `rev ${s.code_rev} by ${by} files=${list(args.files).join(',')} ${args.summary || ''}`);
      out = `code_rev=${s.code_rev} (review/qc gates reset)`; break;
    }
    case 'reject': {
      need(args, 'from', 'to', 'cause', 'severity', 'summary', 'location', 'evidence', 'impact', 'fix', 'reverify');
      if (!L.SEVERITIES.includes(args.severity)) die('severity: critical|major|minor');
      const to = String(args.to).toLowerCase(); if (!L.TARGET_PHASE[to]) die('to: ' + Object.keys(L.TARGET_PHASE).join('|'));
      const cause = String(args.cause).toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
      const rw = s.rework[cause] || (s.rework[cause] = { count: 0, attempts: [] });
      if (args.attempt && args.attempt !== true) {
        const h = L.hash(args.attempt);
        if (rw.attempts.includes(h)) { exitCode = 4; out = `거부: 원인 '${cause}'에 대해 이전과 동일한 해결책이 이미 시도되었습니다. 다른 접근을 제시하세요.`; return; }
        rw.attempts.push(h);
      }
      rw.count += 1; s.cycles += 1;
      const id = `REJ-${String(s.rejections.length + 1).padStart(3, '0')}`;
      const r = { id, from: args.from, to, cause, severity: args.severity, summary: args.summary, plan_version: s.plan_version, code_rev: s.code_rev, status: 'open', at: L.nowIso() };
      s.rejections.push(r);
      L.appendMd(dir, 'DECISIONS.md', [
        `\n## [${r.at}] 반려 ${id} — ${args.from} → ${to}`,
        `- 작업 ID: ${s.task_id} / 계획 버전: v${s.plan_version} / 코드 rev: ${s.code_rev}`,
        `- 문제: ${args.summary}`, `- 발견 위치: ${args.location || '-'}`, `- 근거: ${args.evidence || '-'}`,
        `- 예상 영향 범위: ${args.impact || '-'}`, `- 심각도: ${args.severity}`, `- 권장 수정 방향: ${args.fix || '-'}`,
        `- 재검증 필요 항목: ${args.reverify || '-'}`, `- 원인 키: ${cause} (재작업 ${rw.count}/${s.limits.max_rework_per_cause}, 전체 순환 ${s.cycles}/${s.limits.max_cycles})`,
      ].join('\n'));
      resetGates(`rejected ${id}`); // always: a rejection means prior verification no longer stands
      if (rw.count > s.limits.max_rework_per_cause || s.cycles > s.limits.max_cycles) {
        s.status = 'escalated';
        ev(s, 'escalated', `limit reached cause=${cause} count=${rw.count} cycles=${s.cycles}`);
        L.appendMd(dir, 'DECISIONS.md', `\n## [${L.nowIso()}] ⚠ ESCALATED — 최대 재작업 도달 (${cause}: ${rw.count}회, 순환 ${s.cycles}회)\n- 사용자 보고 필요: 미해결 문제/재작업 횟수/시도한 방법/실패 원인/완료 결과물/필요한 결정/추천 방향\n`);
        exitCode = 3; out = `ESCALATED: 원인 '${cause}' 재작업 ${rw.count}회 / 순환 ${s.cycles}회 — 작업을 중단하고 사용자에게 보고하세요.`;
      } else {
        s.phase = L.TARGET_PHASE[to];
        ev(s, 'reject', `${id} ${args.from}->${to} ${cause} ${args.severity}`);
        out = `${id} 등록. phase=${s.phase}. 재작업 ${rw.count}/${s.limits.max_rework_per_cause}`;
      }
      break;
    }
    case 'resolve': {
      const id = args._[1]; need(args, 'note');
      const r = s.rejections.find(x => x.id === id); if (!r) die('반려 ID 없음: ' + id);
      r.status = 'resolved'; r.resolved_note = args.note; r.resolved_by = by; r.resolved_at = L.nowIso();
      L.appendMd(dir, 'DECISIONS.md', `- [${r.resolved_at}] ${id} 해결 by ${by}: ${args.note}`);
      ev(s, 'resolve', id); out = `${id} resolved`; break;
    }
    case 'gate': {
      const kind = args._[1]; if (!['review', 'qc'].includes(kind)) die('gate review|qc');
      need(args, 'result', 'by', 'evidence');
      if (!['pass', 'fail', 'skipped'].includes(args.result)) die('result: pass|fail|skipped');
      if (s.authors.includes(args.by)) die(`독립성 위반: ${args.by}는 이번 작업의 구현자입니다. 다른 에이전트가 ${kind}를 수행해야 합니다.`);
      if (kind === 'qc' && args.result === 'skipped') die('QC는 생략할 수 없습니다 (LIGHT 모드도 최소 검증 필요).');
      if (args.result === 'skipped' && !(s.mode === 'light' && !s.risk_flags.length)) die('review 생략은 위험요소 없는 LIGHT 모드에서만 허용');
      const tr = int(args['tests-run'], 'tests-run', 0, 0), tf = int(args['tests-failed'], 'tests-failed', 0, 0);
      const ntr = args['no-tests-reason'] && args['no-tests-reason'] !== true ? String(args['no-tests-reason']) : null;
      if (kind === 'qc' && args.result === 'pass') {
        if (tf > 0) die(`실패 테스트 ${tf}건이 있으면 QC pass로 기록할 수 없습니다.`);
        if (!(tr > 0) && !ntr) die('QC pass에는 실제 실행한 테스트 수(--tests-run N>0) 또는 테스트 불가 사유(--no-tests-reason)와 대체 검증 근거가 필요합니다.');
        if (String(args.evidence).trim().length < 15) die('QC evidence가 너무 짧습니다: 실행한 명령과 결과 수치를 적으세요.');
      }
      const g = { result: args.result, by: args.by, plan_version: s.plan_version, code_rev: s.code_rev, fp: L.fingerprint(L.projectRootOf(dir)), evidence: String(args.evidence), tests_run: tr, tests_failed: tf, no_tests_reason: ntr, at: L.nowIso() };
      s.gates[kind] = g;
      L.appendMd(dir, kind === 'qc' ? 'QC_REPORT.md' : 'REVIEW_REPORT.md', `\n> GATE ${kind.toUpperCase()} = ${g.result} by ${g.by} @ plan v${g.plan_version}/rev ${g.code_rev} (${g.at}) tests ${tr} run/${tf} failed — evidence: ${g.evidence}`);
      if (args.result === 'pass' || args.result === 'skipped') s.phase = kind === 'review' ? 'qc' : 'approval';
      ev(s, 'gate', `${kind}=${g.result} by ${g.by}`); out = `gate ${kind}=${g.result}`; break;
    }
    case 'claim': {
      need(args, 'agent', 'paths');
      const paths = list(args.paths).map(p => p.replace(/\\/g, '/'));
      const overlap = s.claims.filter(c => c.agent !== args.agent && c.paths.some(p => paths.some(q => q === p || q.startsWith(p.replace(/\*+$/, '')) || p.startsWith(q.replace(/\*+$/, '')))));
      if (overlap.length) die(`파일 소유권 충돌: ${overlap.map(c => `${c.agent}[${c.paths.join(',')}]`).join('; ')} — 작업 범위를 분리하거나 순차 실행하세요.`);
      s.claims = s.claims.filter(c => c.agent !== args.agent).concat([{ agent: args.agent, paths, at: L.nowIso() }]);
      ev(s, 'claim', `${args.agent}: ${paths.join(',')}`); out = 'claimed'; break;
    }
    case 'release': { need(args, 'agent'); s.claims = s.claims.filter(c => c.agent !== args.agent); ev(s, 'release', args.agent); out = 'released'; break; }
    case 'require-approval': { need(args, 'item'); if (!s.required_approvals.includes(args.item)) s.required_approvals.push(args.item); ev(s, 'require-approval', args.item); out = 'required: ' + args.item; break; }
    case 'approve': {
      need(args, 'item', 'note');
      // Agents run without a TTY; only a human in an interactive terminal may use this path.
      // In Claude Code the user approves by typing "승인 <item>" in chat (UserPromptSubmit hook).
      if (!(process.stdin.isTTY && process.stdout.isTTY)) die(`승인은 사용자만 기록할 수 있습니다. 사용자에게 채팅으로 "승인 ${args.item}"을 입력해 달라고 요청하세요.`);
      s.approvals.push({ item: args.item, note: args.note, source: 'terminal', uses_left: 1, at: L.nowIso() });
      L.appendMd(dir, 'DECISIONS.md', `\n## [${L.nowIso()}] 사용자 승인: ${args.item}\n- 근거: ${args.note}\n`);
      ev(s, 'approve', args.item); out = 'approved: ' + args.item; break;
    }
    case 'decide': {
      need(args, 'title', 'decision', 'basis');
      L.appendMd(dir, 'DECISIONS.md', `\n## [${L.nowIso()}] 결정: ${args.title} (by ${by})\n- 결정: ${args.decision}\n- 근거: ${args.basis}\n${args.alternatives ? '- 검토한 대안: ' + args.alternatives + '\n' : ''}`);
      ev(s, 'decide', args.title); out = 'recorded'; break;
    }
    case 'complete': {
      const v = L.validateCompletion(s, L.fingerprint(L.projectRootOf(dir)));
      if (!v.ok) { exitCode = 1; out = 'COMPLETE 거부 — 완료 조건 미충족:\n- ' + v.problems.join('\n- '); return; }
      s.status = 'completed'; s.phase = 'done'; s.claims = []; ev(s, 'complete', 'validated'); out = 'COMPLETED'; break;
    }
    case 'pause': case 'escalate': case 'abort': case 'resume': {
      need(args, 'reason');
      const to = { pause: 'paused', escalate: 'escalated', abort: 'aborted', resume: 'active' }[cmd];
      if (cmd === 'resume' && !['paused', 'escalated'].includes(s.status)) die('resume은 paused/escalated에서만');
      if (cmd === 'resume' && s.status === 'escalated') { s.limits.max_cycles += 2; }
      s.status = to; if (cmd === 'abort') s.claims = [];
      L.appendMd(dir, 'DECISIONS.md', `\n## [${L.nowIso()}] 상태 변경 → ${to}\n- 사유: ${args.reason}\n`);
      ev(s, cmd, args.reason); out = 'status=' + to; break;
    }
    default: die('알 수 없는 명령: ' + cmd + '\n' + HELP);
  }
  L.writeStateAtomic(dir, s);
});
if (out) (exitCode ? process.stderr : process.stdout).write(out + '\n');
process.exit(exitCode);
