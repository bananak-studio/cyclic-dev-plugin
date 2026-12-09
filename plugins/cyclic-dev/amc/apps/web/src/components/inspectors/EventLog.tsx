'use client';

import { useMemo, useState } from 'react';
import { useSessionStore } from '@/stores/session-store';
import { EVENT_KO, buildNameMap, describeEvent, roleOf, timeKo } from '@/lib/describe';
import { L, useLang } from '@/lib/i18n';

const TYPE_CHIP: Record<string, string> = {
  agent_registered: 'bg-indigo-50 text-indigo-700',
  agent_completed: 'bg-emerald-50 text-emerald-700',
  agent_blocked: 'bg-rose-50 text-rose-700',
  agent_idle: 'bg-slate-100 text-slate-500',
  tool_called: 'bg-amber-50 text-amber-700',
  tool_result: 'bg-amber-50/60 text-amber-600',
  file_edited: 'bg-orange-50 text-orange-700',
  agent_message_sent: 'bg-sky-50 text-sky-700',
};

/** 원본 기록 전체 (거르기 가능) */
export function EventLog() {
  const events = useSessionStore((s) => s.events);
  const [filter, setFilter] = useState<string>('');
  const lang = useLang();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    const names = buildNameMap(events);
    const f = filter.trim().toLowerCase();
    const out = [];
    // [local] 실시간 활동과 같게 발생 시각 기준 최신이 위 (도착 순서와 다를 수 있음)
    const sorted = [...events].sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
    for (let i = 0; i < sorted.length && out.length < 150; i++) {
      const ev = sorted[i];
      const who = roleOf(names.get(ev.agent_id ?? 'main') ?? ev.agent_id ?? 'main');
      const d = describeEvent(ev, names);
      const typeKo = EVENT_KO[ev.event_type] ?? ev.event_type;
      const text = d?.text ?? (ev.event_type === 'tool_result' ? L('완료', 'Done') : '');
      if (f && !`${typeKo} ${ev.event_type} ${who.label} ${text}`.toLowerCase().includes(f)) continue;
      out.push({ ev, who, typeKo, text });
    }
    return out;
  }, [events, filter, lang]);

  return (
    <section className="amc-card flex flex-col" style={{ height: 380 }}>
      <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3 border-b border-slate-100">
        <div>
          <h3 className="amc-card-title">{L('전체 기록', 'Full log')}</h3>
          <p className="text-[12px] text-slate-400">{L('최근 것부터, 성공한 도구 결과까지 모두', 'Newest first, including successful tool results')}</p>
        </div>
        <input
          type="text"
          placeholder={L('찾기 (예: 개발, 실패, 메시지)', 'Search (e.g. developer, failed, message)')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="text-[13px] bg-slate-50 rounded-lg px-3 h-8 w-52 text-slate-700 placeholder-slate-400 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-300"
        />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2">
        {rows.map(({ ev, who, typeKo, text }) => (
          <div key={ev.event_id} className="text-[12.5px] px-2 py-1.5 rounded-lg flex items-center gap-2 hover:bg-slate-50">
            <span className="text-slate-400 tabular-nums w-[64px] flex-shrink-0">{timeKo(ev.timestamp)}</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold flex-shrink-0 ${TYPE_CHIP[ev.event_type] ?? 'bg-slate-100 text-slate-500'}`}>{typeKo}</span>
            <span className="font-semibold flex-shrink-0" style={{ color: who.hex }}>{who.label}</span>
            <span className="text-slate-500 truncate">{text}</span>
          </div>
        ))}
        {rows.length === 0 && (
          <div className="text-slate-400 text-[13px] text-center py-10">
            {filter ? L('찾는 기록이 없습니다', 'No matching records') : L('아직 기록이 없습니다', 'No records yet')}
          </div>
        )}
      </div>
    </section>
  );
}
