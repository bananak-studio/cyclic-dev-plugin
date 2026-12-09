import { create } from 'zustand';
import type { CanonicalEvent } from '@amc/shared';
import type { SessionSummary, AgentSummary } from '@/lib/api-client';

interface SessionState {
  // Connection
  connected: boolean;
  setConnected: (v: boolean) => void;

  // Sessions
  sessions: SessionSummary[];
  setSessions: (sessions: SessionSummary[]) => void;
  activeSessionId: string | null;
  selectSession: (id: string | null) => void;

  // Agents
  agents: AgentSummary[];
  setAgents: (agents: AgentSummary[]) => void;

  // Events
  events: CanonicalEvent[];
  addEvent: (event: CanonicalEvent) => void;
  /** [local] 여러 건을 한 번에 추가 (화면 갱신 한 번) */
  addEvents: (events: CanonicalEvent[]) => void;
  loadEvents: (events: CanonicalEvent[]) => void;
  clearEvents: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  connected: false,
  setConnected: (connected) => set({ connected }),

  sessions: [],
  setSessions: (sessions) => set({ sessions }),
  activeSessionId: null,
  selectSession: (activeSessionId) => set({ activeSessionId, events: [], agents: [] }),

  agents: [],
  setAgents: (agents) => set({ agents }),

  events: [],
  addEvent: (event) =>
    set((state) => {
      if (event.event_id && state.events.some((e) => e.event_id === event.event_id)) {
        return state;
      }
      // [local] 처음 읽는 양(5000건)과 맞춤. 1000건으로 줄이면 작업 시작 기록이 빠져 예상 시간 카드가 흔들림
      return { events: [...state.events.slice(-4999), event] };
    }),
  addEvents: (batch) =>
    set((state) => {
      const have = new Set(state.events.map((e) => e.event_id));
      const fresh = batch.filter((e) => !e.event_id || !have.has(e.event_id));
      if (fresh.length === 0) return state;
      return { events: [...state.events, ...fresh].slice(-5000) };
    }),
  loadEvents: (events) => set({ events }),
  clearEvents: () => set({ events: [] }),
}));
