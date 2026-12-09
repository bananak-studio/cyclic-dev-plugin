'use client';

import { useSessionStore } from '@/stores/session-store';
import { EVENT_KO, timeKo } from '@/lib/describe';
import { L } from '@/lib/i18n';

const DOT: Record<string, string> = {
  agent_registered: '#4f46e5',
  agent_blocked: '#e11d48',
  agent_completed: '#10b981',
  tool_called: '#f59e0b',
  file_edited: '#ea580c',
  agent_message_sent: '#0ea5e9',
};

const LEGEND = ['agent_registered', 'agent_message_sent', 'tool_called', 'file_edited', 'agent_completed', 'agent_blocked'];

/** 시간 흐름에 따라 일이 몰린 구간을 점으로 */
export function TimelineBar() {
  const events = useSessionStore((s) => s.events);

  if (events.length < 2) {
    return (
      <section className="amc-card px-5 py-4 text-[13px] text-slate-400 text-center">
        {L('기록이 쌓이면 시간 흐름이 여기에 나타납니다', 'The timeline appears here once activity builds up')}
      </section>
    );
  }

  const firstTs = new Date(events[0].timestamp).getTime();
  const lastTs = new Date(events[events.length - 1].timestamp).getTime();
  const duration = Math.max(lastTs - firstTs, 1);
  const min = Math.round(duration / 60000);

  return (
    <section className="amc-card px-5 py-4">
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <h3 className="amc-card-title">{L('시간 흐름', 'Timeline')}</h3>
        <span className="text-[12px] text-slate-400">
          {timeKo(firstTs)} ~ {timeKo(lastTs)} · {min > 0
            ? L(`약 ${min}분`, `about ${min} min`)
            : L(`약 ${Math.round(duration / 1000)}초`, `about ${Math.round(duration / 1000)} sec`)}
        </span>
        <div className="flex gap-3 ml-auto flex-wrap">
          {LEGEND.map(k => (
            <span key={k} className="inline-flex items-center gap-1 text-[11.5px] text-slate-500">
              <span className="w-2 h-2 rounded-full" style={{ background: DOT[k] }} />{EVENT_KO[k]}
            </span>
          ))}
        </div>
      </div>
      <div className="relative h-8 bg-slate-50 rounded-xl ring-1 ring-slate-100 overflow-hidden">
        {events.map((event, i) => {
          const ts = new Date(event.timestamp).getTime();
          const pct = ((ts - firstTs) / duration) * 100;
          const color = DOT[event.event_type] ?? '#cbd5e1';
          return (
            <div
              key={`${event.event_id}-${i}`}
              className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full"
              style={{ left: `calc(${pct}% - 4px)`, backgroundColor: color, opacity: 0.75 }}
              title={`${EVENT_KO[event.event_type] ?? event.event_type} · ${timeKo(event.timestamp)}`}
            />
          );
        })}
      </div>
    </section>
  );
}
