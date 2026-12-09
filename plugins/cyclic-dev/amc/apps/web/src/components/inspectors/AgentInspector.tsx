'use client';

import { useMemo } from 'react';
import type { WorldState } from '@amc/simulation-engine';
import { useUIStore } from '@/stores/ui-store';
import { useSessionStore } from '@/stores/session-store';
import { describeEvent, STATUS_KO, timeKo, TONE_TEXT } from '@/lib/describe';
import { useTeam } from '@/lib/team';
import { L, N, useLang } from '@/lib/i18n';

interface AgentInspectorProps {
  worldState: WorldState;
}

/** 팀원 한 명의 상세: 상태, 맡은 일, 최근에 한 일 */
export function AgentInspector(_props: AgentInspectorProps) {
  const selectedAgentId = useUIStore((s) => s.selectedAgentId);
  const events = useSessionStore((s) => s.events);
  const { members, names } = useTeam();
  const m = members.find(x => x.id === selectedAgentId);
  const lang = useLang();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recent = useMemo(() => {
    if (!selectedAgentId) return [];
    const out = [];
    for (let i = events.length - 1; i >= 0 && out.length < 40; i--) {
      const ev = events[i];
      if (ev.agent_id !== selectedAgentId) continue;
      const d = describeEvent(ev, names);
      if (d) out.push({ id: ev.event_id, time: timeKo(ev.timestamp), d });
    }
    return out;
  }, [events, names, selectedAgentId, lang]);

  if (!selectedAgentId || !m) {
    return (
      <div className="p-6 text-center">
        <div className="text-3xl mb-2">👈</div>
        <div className="text-[14px] font-semibold text-slate-600">{L('팀원을 골라 주세요', 'Pick a team member')}</div>
        <div className="text-[12px] text-slate-400 mt-1">{L('가운데의 팀원 카드를 누르면 여기에 자세히 나옵니다.', 'Click a member card in the middle to see details here.')}</div>
      </div>
    );
  }

  const st = STATUS_KO[m.status];
  return (
    <div className="flex flex-col h-full">
      <div className="p-5 border-b border-slate-100" style={{ borderTop: `4px solid ${m.role.hex}` }}>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center text-[24px]" style={{ background: m.role.hex + '14' }}>{m.role.emoji}</div>
          <div className="min-w-0 flex-1">
            <div className="text-[17px] font-extrabold text-slate-800">{m.role.label}</div>
            <div className="text-[12px] text-slate-400 truncate">{m.name}</div>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ring-1 ${st.chip}`}>{st.label}</span>
        </div>
        {m.assignment && <div className="mt-3 text-[13px] text-slate-600">{L('맡은 일', 'Task')} · <b className="text-slate-800">{m.assignment}</b></div>}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Mini label={L('도구 사용', 'Tool calls')} value={L(`${m.toolCalls}회`, `${m.toolCalls}`)} />
          <Mini label={L('고친 파일', 'Files edited')} value={N(m.files.length, '개', 'file')} />
          <Mini label={L('실패', 'Failures')} value={L(`${m.fails}회`, `${m.fails}`)} warn={m.fails > 0} />
        </div>
        {m.files.length > 0 && (
          <div className="mt-3 text-[12px] text-slate-500 break-words">📝 {m.files.join(', ')}</div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <h4 className="text-[13px] font-bold text-slate-700 mb-2">{L('최근에 한 일', 'Recent activity')}</h4>
        <ol className="space-y-1">
          {recent.map(r => (
            <li key={r.id} className="flex gap-2 text-[12.5px] px-2 py-1.5 rounded-lg hover:bg-slate-50">
              <span className="text-slate-400 tabular-nums w-[62px] flex-shrink-0">{r.time}</span>
              <span className={`${TONE_TEXT[r.d.tone]} break-words min-w-0`}>{r.d.icon} {r.d.text}</span>
            </li>
          ))}
          {recent.length === 0 && <li className="text-slate-400 text-[13px]">{L('아직 기록이 없습니다', 'No activity yet')}</li>}
        </ol>
      </div>
    </div>
  );
}

function Mini({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 py-2">
      <div className={`text-[14px] font-bold ${warn ? 'text-rose-600' : 'text-slate-800'}`}>{value}</div>
      <div className="text-[11px] text-slate-400">{label}</div>
    </div>
  );
}
