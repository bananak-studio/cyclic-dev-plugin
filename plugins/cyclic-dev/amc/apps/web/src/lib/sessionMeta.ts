'use client';

// [local] 작업 기록(세션) 목록에 쓰는 세션별 요약: 마지막 활동 시각, 지금 하는 작업 이름, 내 승인을 기다리는지.
// 여러 세션을 동시에 돌릴 때, 보고 있지 않은 세션이 멈춰 있거나 승인을 기다리는 것을 놓치지 않기 위함.

import { useEffect, useState } from 'react';
import { api, type SessionSummary } from '@/lib/api-client';
import { taskLines } from '@/lib/forecast';
import type { CanonicalEvent } from '@amc/shared';

export interface SessionMeta {
  lastAt: number;        // 마지막 이벤트 시각 (없으면 0)
  waiting: boolean;      // 마지막 이벤트가 "승인/입력 필요" 알림
  task?: string;         // 마지막 [ASSIGN]의 작업 이름
}

const isNotice = (c: string) => /needs your (permission|attention)|waiting for your input/i.test(c);
const content = (e: CanonicalEvent) => String(((e.payload ?? {}) as Record<string, unknown>).content ?? '');
const MAX_SESSIONS = 12;

export function useSessionMeta(sessions: SessionSummary[]) {
  const [meta, setMeta] = useState<Record<string, SessionMeta>>({});
  const ids = sessions.slice(0, MAX_SESSIONS).map(s => s.id).join(',');

  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    let round = 0;
    const tick = async () => {
      const withTask = round++ % 3 === 0;   // 작업 이름은 덜 자주(약 30초마다)
      const list = ids.split(',');
      const results = await Promise.all(list.map(async (id) => {
        try {
          const recent = (await api.getEvents({ session_id: id, limit: 20 })) as CanonicalEvent[];
          const last = recent[recent.length - 1];
          const m: SessionMeta = {
            lastAt: last ? new Date(last.timestamp).getTime() : 0,
            waiting: !!last && last.event_type === 'agent_message_sent' && isNotice(content(last)),
          };
          if (withTask) {
            const msgs = (await api.getEvents({ session_id: id, type: 'agent_message_sent', limit: 400 })) as CanonicalEvent[];
            m.task = taskLines(msgs).at(-1)?.task;
          }
          return [id, m] as const;
        } catch { return null; }
      }));
      if (cancelled) return;
      setMeta(prev => {
        const next = { ...prev };
        for (const r of results) if (r) next[r[0]] = { ...r[1], task: r[1].task ?? prev[r[0]]?.task };
        return next;
      });
    };
    tick();
    const t = setInterval(tick, 10_000);
    return () => { cancelled = true; clearInterval(t); };
  }, [ids]);

  return meta;
}
