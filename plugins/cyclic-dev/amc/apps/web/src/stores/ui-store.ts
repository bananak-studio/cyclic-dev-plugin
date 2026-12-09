import { create } from 'zustand';

// [local] 접기·사무실 모양 설정은 브라우저에 기억해 둠
const LS = 'amc-ui';
function load(): Partial<Pick<UIState, 'sessionsOpen' | 'officeStyle'>> {
  if (typeof window === 'undefined') return {};
  try { return JSON.parse(window.localStorage.getItem(LS) ?? '{}'); } catch { return {}; }
}
function save(s: Pick<UIState, 'sessionsOpen' | 'officeStyle'>) {
  try { window.localStorage.setItem(LS, JSON.stringify({ sessionsOpen: s.sessionsOpen, officeStyle: s.officeStyle })); } catch { /* 무시 */ }
}

interface UIState {
  selectedAgentId: string | null;
  selectAgent: (id: string | null) => void;
  /** 팀원을 고르고 오른쪽 상세 패널을 연다 */
  inspectAgent: (id: string) => void;

  view: 'dashboard' | '3d' | 'split';
  setView: (view: UIState['view']) => void;

  inspectorOpen: boolean;
  toggleInspector: () => void;

  timelineOpen: boolean;
  toggleTimeline: () => void;

  /** 왼쪽 작업 기록 펼침 여부 */
  sessionsOpen: boolean;
  toggleSessions: () => void;

  /** 사무실 모양: 기본 / 레트로 픽셀 */
  officeStyle: 'modern' | 'retro';
  setOfficeStyle: (s: 'modern' | 'retro') => void;

  hydrate: () => void;
}

export const useUIStore = create<UIState>((set, get) => ({
  selectedAgentId: null,
  selectAgent: (selectedAgentId) => set({ selectedAgentId }),
  inspectAgent: (id) => set({ selectedAgentId: id, inspectorOpen: true }),

  view: '3d',
  setView: (view) => set({ view }),

  inspectorOpen: false,
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),

  timelineOpen: true,
  toggleTimeline: () => set((s) => ({ timelineOpen: !s.timelineOpen })),

  sessionsOpen: true,
  toggleSessions: () => { set((s) => ({ sessionsOpen: !s.sessionsOpen })); save(get()); },

  officeStyle: 'modern',
  setOfficeStyle: (officeStyle) => { set({ officeStyle }); save(get()); },

  // 서버 렌더와 어긋나지 않도록 화면이 뜬 뒤에 불러옴
  hydrate: () => set(load()),
}));
