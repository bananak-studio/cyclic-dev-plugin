'use client';

import { useEffect, useRef } from 'react';
import { WSClient } from '@/lib/ws-client';
import { useSessionStore } from '@/stores/session-store';
import { api } from '@/lib/api-client';
import type { CanonicalEvent } from '@amc/shared';

export function useWebSocket() {
  const clientRef = useRef<WSClient | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // [local] 선택자로 필요한 것만 구독 (전체를 구독하면 이벤트가 올 때마다 화면 전체가 다시 그려짐)
  const setConnected = useSessionStore(s => s.setConnected);
  const addEvents = useSessionStore(s => s.addEvents);
  const loadEvents = useSessionStore(s => s.loadEvents);
  const activeSessionId = useSessionStore(s => s.activeSessionId);
  const isLive = useSessionStore(s => !!s.sessions.find(x => x.id === s.activeSessionId && !x.ended_at));
  const activeRef = useRef(activeSessionId);
  activeRef.current = activeSessionId;

  // WebSocket connection
  useEffect(() => {
    const client = new WSClient();
    clientRef.current = client;
    const unsub = client.subscribe((msg) => {
      if (msg.type === 'event') {
        const event = msg.data as CanonicalEvent;
        if (activeRef.current && event.session_id !== activeRef.current) return;
        buffer.push(event);   // [local] 1초에 한 번 모아서 넣음
      }
    });
    const buffer: CanonicalEvent[] = [];
    const flush = setInterval(() => { if (buffer.length) addEvents(buffer.splice(0)); }, 1000);
    const interval = setInterval(() => setConnected(client.connected), 1000);
    client.connect();
    return () => { unsub(); clearInterval(interval); clearInterval(flush); client.disconnect(); };
  }, [setConnected, addEvents]);

  // Session change + polling
  // [local] 예전에는 세션 목록이 1.5초마다 새로 오면서 이 효과가 매번 다시 돌아 전체 이벤트를 다시 읽었고,
  //         이벤트 개수로 새 것을 고르는 방식이라 5000건을 넘는 세션은 새 이벤트를 못 받았음
  //         → "몇 시간째 활동 없음"이 떴다 사라졌다 함. 이제 세션이 바뀔 때만 다시 읽고, 새 이벤트는 마지막 시각 이후만 받음.
  useEffect(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (!activeSessionId) return;
    let cancelled = false;
    let lastTs = '';
    const track = (evs: CanonicalEvent[]) => { for (const e of evs) if (e.timestamp > lastTs) lastTs = e.timestamp; };

    api.getEvents({ session_id: activeSessionId, limit: 5000 }).then((events) => {
      if (cancelled) return;
      const typed = events as CanonicalEvent[];
      track(typed);
      loadEvents(typed);
    }).catch((err) => console.warn('AMC: fetch failed', err.message));

    if (isLive) {
      pollRef.current = setInterval(() => {
        if (!lastTs) return;
        api.getEvents({ session_id: activeSessionId, from: lastTs, limit: 2000 }).then((events) => {
          if (cancelled) return;
          const typed = events as CanonicalEvent[];
          if (typed.length) addEvents(typed);   // event_id로 중복을 거름, 한 번에 갱신
          track(typed);
        }).catch((err) => console.warn('AMC: fetch failed', err.message));
      }, 1500);
    }

    return () => {
      cancelled = true;
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
  }, [activeSessionId, isLive, loadEvents, addEvents]);

  return clientRef;
}
