'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useSessionStore } from '@/stores/session-store';
import { buildNameMap, describeEvent, roleOf, timeKo, TONE_TEXT } from '@/lib/describe';
import { L, useLang } from '@/lib/i18n';

/** 일어난 일을 시간순 한국어 문장으로 보여 주는 실시간 기록 */
export function ActivityFeed() {
  const events = useSessionStore(s => s.events);
  const boxRef = useRef<HTMLDivElement>(null);
  const lang = useLang();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => {
    const names = buildNameMap(events);
    const out: { id: string; time: string; who: ReturnType<typeof roleOf>; icon: string; text: string; tone: keyof typeof TONE_TEXT }[] = [];
    for (const ev of events.slice(-200)) {
      const d = describeEvent(ev, names);
      if (!d) continue;
      const who = roleOf(names.get(ev.agent_id ?? 'main') ?? ev.agent_id ?? 'main');
      out.push({ id: ev.event_id, time: timeKo(ev.timestamp), who, icon: d.icon, text: d.text, tone: d.tone });
    }
    return out.slice(-120);
  }, [events, lang]);

  // 새 기록이 오면 아래로 (사용자가 위로 올려 보고 있을 때는 건드리지 않음)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [items.length]);

  return (
    <section className="amc-card flex flex-col" style={{ height: 380 }}>
      <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-slate-100">
        <div>
          <h3 className="amc-card-title">{L('실시간 활동', 'Live activity')}</h3>
          <p className="text-[12px] text-slate-400">{L('누가 무엇을 했는지 순서대로', 'Who did what, in order')}</p>
        </div>
        <span className="text-[12px] text-slate-400">{L(`${items.length}건 표시`, `${items.length} shown`)}</span>
      </div>
      <div ref={boxRef} className="flex-1 overflow-y-auto px-3 py-2">
        {items.length === 0 ? (
          <div className="text-slate-400 text-[13px] text-center py-10">{L('아직 기록이 없습니다', 'No activity yet')}</div>
        ) : (
          <ol className="relative">
            {items.map((it) => (
              <li key={it.id} className="amc-in flex items-start gap-3 px-2 py-1.5 rounded-lg hover:bg-slate-50">
                <span className="text-[11.5px] text-slate-400 tabular-nums w-[64px] flex-shrink-0 pt-0.5">{it.time}</span>
                <span className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11.5px] font-bold"
                  style={{ background: it.who.hex + '14', color: it.who.hex }}>
                  {it.who.emoji} {it.who.label}
                </span>
                <span className={`text-[13px] leading-5 min-w-0 break-words ${TONE_TEXT[it.tone]}`}>
                  <span className="mr-1">{it.icon}</span>{it.text}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
