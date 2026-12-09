'use client';

// [local] 파스텔 픽셀 사무실. 캐릭터·비품 그림은 pixellab으로 만든 것(public/office).
// 팀원은 자기 방 자리에서 일하다가 가끔 방 안의 비품(화이트보드, 정수기, 커피 …)을 쓰러 오간다.
// 방을 옮기면(예: 쉬러 감) 복도를 따라 걸어서 이동한다.

import { useEffect, useRef } from 'react';
import { ROOMS, isFinished, roomOf, type RoomId } from '@/lib/rooms';
import { useTeam, type Member } from '@/lib/team';
import { useUIStore } from '@/stores/ui-store';
import { L, getLang } from '@/lib/i18n';

const KF = (px: number, w = 700) => `${w} ${px}px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;

// ---------------------------------------------------------------- 크기
const W = 960, H = 600, S = 2;      // 논리 크기, 2배로 그림(픽셀이 또렷하게)
const WALL = 30;                    // 방 위쪽 벽 높이
const HALL_Y = 309;                 // 가운데 복도 높이(걷는 선)

type Dir = 'south' | 'north' | 'east' | 'west';

// ---------------------------------------------------------------- 방
interface Box { x: number; y: number; w: number; h: number }
const ROOM_BOX: Record<RoomId, Box> = {
  command: { x: 16, y: 36, w: 288, h: 252 },
  plan: { x: 320, y: 36, w: 304, h: 252 },
  dev: { x: 640, y: 36, w: 304, h: 252 },
  review: { x: 16, y: 330, w: 288, h: 252 },
  qc: { x: 320, y: 330, w: 304, h: 252 },
  lounge: { x: 640, y: 330, w: 304, h: 252 },
};
const FLOOR: Record<RoomId, [string, string, string]> = {   // 바닥 A, 바닥 B, 벽
  command: ['#ecebfd', '#e4e2fb', '#c9c5f3'],
  plan: ['#fdf3e1', '#fbecd2', '#f3d7a8'],
  dev: ['#e6f1fc', '#dcebfa', '#b9d6f2'],
  review: ['#f2eafc', '#eae0fa', '#d6c4f3'],
  qc: ['#e5f6ed', '#daf1e4', '#b5e0c7'],
  lounge: ['#fdeaf0', '#fbdfe8', '#f5bfd0'],
};

// ---------------------------------------------------------------- 비품
type PropKey = 'desk' | 'coffee' | 'sofa' | 'whiteboard' | 'meeting' | 'plant' | 'cooler'
  | 'review' | 'bug' | 'command' | 'pingpong' | 'vending' | 'bookshelf' | 'massage'
  | 'desk_wood' | 'desk_stand' | 'desk_messy' | 'desk_rgb' | 'desk_minimal'
  | 'server' | 'kanban' | 'printer' | 'arcade' | 'cabinet';
const PROP_SIZE: Record<PropKey, [number, number]> = {
  desk: [64, 64], coffee: [64, 64], sofa: [96, 64], whiteboard: [64, 64], meeting: [64, 64],
  plant: [48, 48], cooler: [48, 48], review: [64, 64], bug: [64, 64], command: [64, 64],
  pingpong: [96, 64], vending: [48, 64], bookshelf: [48, 64], massage: [64, 64],
  desk_wood: [64, 64], desk_stand: [64, 64], desk_messy: [64, 64], desk_rgb: [64, 64], desk_minimal: [64, 64],
  server: [56, 56], kanban: [56, 56], printer: [48, 48], arcade: [56, 56], cabinet: [48, 48],
};
/** 방 안 비품: 위치(방 기준), 자리(seat) 여부, 쓰러 올 때 설 곳과 바라볼 방향, 머무는 동안 띄울 말 */
interface Prop { key: PropKey; x: number; y: number; seat?: boolean; use?: { dx: number; dy: number; face: Dir; say: () => string } }
const P = (key: PropKey, x: number, y: number, extra: Partial<Prop> = {}): Prop => ({ key, x, y, ...extra });
// 말은 그릴 때 지금 언어로 고른다(언어를 바꾸면 바로 반영)
const useAt = (dx: number, dy: number, face: Dir, ko: string, en: string) => ({ dx, dy, face, say: () => L(ko, en) });

const PROPS: Record<RoomId, Prop[]> = {
  command: [
    P('command', 24, 40, { seat: true }),
    P('bookshelf', 120, 34, { use: useAt(24, 72, 'north', '📚 자료 찾는 중', '📚 Looking things up') }),
    P('cooler', 214, 44, { use: useAt(24, 62, 'north', '💧 물 한 잔', '💧 Glass of water') }),
    P('plant', 16, 186),
    P('desk_wood', 112, 150, { seat: true }),
    P('printer', 222, 160, { use: useAt(24, 58, 'north', '🖨️ 출력물 챙기는 중', '🖨️ Grabbing printouts') }),
  ],
  plan: [
    P('whiteboard', 20, 36, { use: useAt(32, 76, 'north', '🖍️ 화이트보드에 끄적', '🖍️ Doodling on the board') }),
    P('meeting', 120, 110, { seat: true }),
    P('bookshelf', 232, 34, { use: useAt(24, 72, 'north', '📚 규정 찾는 중', '📚 Checking the rules') }),
    P('meeting', 210, 160, { seat: true }),
    P('plant', 20, 190),
    P('desk_minimal', 100, 30, { seat: true }),
    P('kanban', 170, 34, { use: useAt(28, 66, 'north', '📌 칸반 카드 옮기는 중', '📌 Moving kanban cards') }),
  ],
  dev: [
    P('desk', 16, 40, { seat: true }), P('desk_messy', 96, 40, { seat: true }), P('desk_rgb', 176, 40, { seat: true }),
    P('desk_stand', 16, 140, { seat: true }), P('desk_wood', 96, 140, { seat: true }), P('desk_minimal', 176, 140, { seat: true }),
    P('server', 244, 40, { use: useAt(28, 66, 'north', '🖥️ 서버 로그 보는 중', '🖥️ Reading server logs') }),
    P('cooler', 252, 120, { use: useAt(24, 62, 'north', '💧 수분 보충', '💧 Hydrating') }),
    P('plant', 252, 196),
  ],
  review: [
    P('review', 16, 40, { seat: true }), P('desk_wood', 110, 40, { seat: true }),
    P('bookshelf', 220, 34, { use: useAt(24, 72, 'north', '📖 규칙 확인', '📖 Checking the rules') }),
    P('desk_stand', 60, 140, { seat: true }),
    P('cabinet', 160, 150, { use: useAt(24, 58, 'north', '🗂️ 지난 검토 기록 찾는 중', '🗂️ Digging up old reviews') }),
    P('plant', 224, 186),
  ],
  qc: [
    P('bug', 16, 40, { seat: true }), P('desk_messy', 110, 40, { seat: true }),
    P('cooler', 214, 44, { use: useAt(24, 62, 'north', '💧 잠깐 물', '💧 Quick water break') }),
    P('desk_rgb', 60, 140, { seat: true }), P('bug', 160, 140, { seat: true }),
    P('plant', 252, 190),
  ],
  lounge: [
    P('coffee', 12, 34, { use: useAt(32, 76, 'north', '☕ 커피 내리는 중', '☕ Brewing coffee') }),
    P('vending', 84, 30, { use: useAt(24, 78, 'north', '🍫 간식 고르는 중', '🍫 Picking a snack') }),
    P('massage', 140, 34, { use: useAt(30, 60, 'south', '💆 안마 받는 중… 으어어', '💆 Getting a massage… ahh') }),
    P('arcade', 236, 30, { use: useAt(28, 64, 'north', '🕹️ 오락 한 판', '🕹️ One quick game') }),
    P('sofa', 12, 150, { use: useAt(48, 52, 'south', '🛋️ 멍때리는 중', '🛋️ Spacing out') }),
    P('pingpong', 150, 150, { use: useAt(-6, 40, 'east', '🏓 탁구 한 판', '🏓 Ping-pong match') }),
  ],
};

/** 자리(앉아서 일하는 곳) 목록: 책상 앞 */
function seatsOf(room: RoomId): { x: number; y: number; face: Dir }[] {
  const b = ROOM_BOX[room];
  const list = PROPS[room].filter(p => p.seat).map(p => {
    const [w, h] = PROP_SIZE[p.key];
    return { x: b.x + p.x + w / 2, y: b.y + p.y + h + 10, face: 'north' as Dir };
  });
  if (room === 'lounge') {
    // 라운지는 자리가 따로 없음: 바닥 여기저기
    for (let i = 0; i < 8; i++) list.push({ x: b.x + 60 + (i % 4) * 60, y: b.y + 130 + Math.floor(i / 4) * 30, face: 'south' });
  }
  return list;
}
function spotsOf(room: RoomId) {
  const b = ROOM_BOX[room];
  return PROPS[room].filter(p => p.use).map(p => ({ x: b.x + p.x + p.use!.dx, y: b.y + p.y + p.use!.dy, face: p.use!.face, say: p.use!.say }));
}

// ---------------------------------------------------------------- 그림
const CHAR_KEYS = ['lead', 'policy', 'planner', 'architect', 'developer', 'reviewer', 'qc', 'specialist'];
const DIRS: Dir[] = ['south', 'north', 'east', 'west'];
const WALK_FRAMES = 4;
const imgs = new Map<string, HTMLImageElement>();
function img(src: string) {
  let i = imgs.get(src);
  if (!i) { i = new Image(); i.src = src; imgs.set(src, i); }
  return i.complete && i.naturalWidth > 0 ? i : null;
}
// 같은 역할이 여럿이면 생김새를 바꿔 구분한다(팀원 id로 고정 선택)
const CHAR_VARIANTS: Record<string, string[]> = {
  developer: ['developer', 'developer_b', 'developer_c'],
  qc: ['qc', 'qc_b'],
  specialist: ['specialist', 'specialist_b'],
};
const ALL_CHARS = CHAR_KEYS.concat(...Object.values(CHAR_VARIANTS).map(v => v.slice(1)));
function hashId(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
const charKey = (m: Member) => {
  const base = CHAR_KEYS.includes(m.role.key) ? m.role.key : 'specialist';
  const v = CHAR_VARIANTS[base];
  return v ? v[hashId(m.id) % v.length] : base;
};
const standSrc = (k: string, d: Dir) => `/office/chars/${k}/${d}.png`;
const walkSrc = (k: string, d: Dir, f: number) => `/office/chars/${k}/walk/${d}/${f}.png`;
const IDLE_FRAMES = 4;
const idleSrc = (k: string, f: number) => `/office/chars/${k}/idle/south/${f}.png`;
const propSrc = (k: PropKey) => `/office/props/${k}.png`;

// ---------------------------------------------------------------- 걷는 사람
interface Walker {
  id: string; x: number; y: number; dir: Dir;
  path: { x: number; y: number }[];
  room: RoomId; seat: { x: number; y: number; face: Dir };
  mode: 'seat' | 'going' | 'using' | 'back';
  until: number; say: (() => string) | null; face: Dir;
}

const doorX = (r: RoomId) => ROOM_BOX[r].x + ROOM_BOX[r].w / 2;
function route(from: { x: number; y: number }, to: { x: number; y: number }, fromRoom: RoomId | null, toRoom?: RoomId) {
  if (!toRoom || fromRoom === toRoom) return [{ x: to.x, y: from.y }, to];
  // 방을 옮길 때: 내 방 문 → 복도 → 목적지 방 문 → 목적지
  const fx = fromRoom ? doorX(fromRoom) : from.x, tx = doorX(toRoom);
  return [{ x: fx, y: from.y }, { x: fx, y: HALL_Y }, { x: tx, y: HALL_Y }, { x: tx, y: to.y }, to];
}

const STATUS_DOT: Record<string, string> = { working: '#60a5fa', waiting: '#f59e0b', idle: '#94a3b8', blocked: '#f43f5e', done: '#34d399' };

// 주소 끝에 ?demo=1 을 붙이면 가짜 팀원 8명이 돌아다니는 미리 보기
const DEMO_ROLES: [string, string][] = [
  ['lead', '일 나눠 주는 사람'], ['policy', '정책 노예'], ['planner', '기획 노예'], ['architect', '설계 노예'],
  ['developer', '개발 노예 A'], ['developer', '개발 노예 B'], ['developer', '개발 노예 C'], ['developer', '개발 노예 D'],
  ['reviewer', '검토만 하는 애'], ['qc', '디버그만 하는 애'], ['qc', '디버거 2호'],
  ['specialist', '진짜 전문가'], ['specialist', 'DB 전문가'],
];
function demoMembers(t: number): Member[] {
  const phase = Math.floor(t / 20000);
  return DEMO_ROLES.map(([key, label], i) => {
    const s = (phase + i) % 6;
    const status = (s === 0 ? 'idle' : s === 5 && i % 3 === 0 ? 'waiting' : 'working') as Member['status'];
    return {
      id: `demo-${i}`, name: key, role: { key, label, emoji: '', hex: '#6366f1', soft: '' }, status,
      now: { icon: '⌨️', text: L('코드 고치는 중', 'Fixing code'), tone: 'work' }, nowAt: null, assignment: null,
      toolCalls: 0, files: [], fails: 0, lastAt: 0,
    } as Member;
  });
}

export function PastelPixelOffice() {
  const team = useTeam();
  const demo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo');
  const members = demo ? demoMembers(Date.now()) : team.members;
  const inspectAgent = useUIStore(s => s.inspectAgent);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const membersRef = useRef<Member[]>(members);
  membersRef.current = members;
  const walkers = useRef(new Map<string, Walker>());
  const hoverRef = useRef<string | null>(null);

  // 그림 미리 읽기
  useEffect(() => {
    for (const k of ALL_CHARS) for (const d of DIRS) {
      img(standSrc(k, d));
      for (let f = 0; f < WALK_FRAMES; f++) img(walkSrc(k, d, f));
    }
    for (const k of ALL_CHARS) for (let f = 0; f < IDLE_FRAMES; f++) img(idleSrc(k, f));
    (Object.keys(PROP_SIZE) as PropKey[]).forEach(k => img(propSrc(k)));
  }, []);

  useEffect(() => {
    let raf = 0, frame = 0;
    const loop = () => {
      const c = canvasRef.current;
      if (!c) { raf = requestAnimationFrame(loop); return; }
      const ctx = c.getContext('2d')!;
      ctx.setTransform(S, 0, 0, S, 0, 0);
      ctx.imageSmoothingEnabled = false;
      const now = Date.now();
      update(now);
      draw(ctx, frame, now);
      frame++;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ------------------------------------------------ 상태 갱신
  function update(now: number) {
    if (demo) membersRef.current = demoMembers(now);
    const ms = membersRef.current;
    const live = new Set<string>();
    // 방마다 자리 배정(들어온 순서)
    const taken = new Map<RoomId, number>();
    for (const m of ms) {
      const room = roomOf(m);
      if (!room) continue;
      live.add(m.id);
      const seats = seatsOf(room);
      const idx = taken.get(room) ?? 0; taken.set(room, idx + 1);
      const seat = seats[idx % seats.length];
      let w = walkers.current.get(m.id);
      if (!w) {
        w = { id: m.id, x: seat.x, y: seat.y, dir: 'south', path: [], room, seat, mode: 'seat', until: now + 4000 + Math.random() * 8000, say: null, face: seat.face };
        walkers.current.set(m.id, w);
      }
      if (w.room !== room) {               // 방이 바뀜 → 복도로 걸어감
        w.path = route(w, seat, w.room, room); w.room = room; w.seat = seat; w.mode = 'back'; w.say = null;
      } else if (w.seat.x !== seat.x || w.seat.y !== seat.y) {
        w.seat = seat; if (w.mode === 'seat') { w.path = route(w, seat, room); w.mode = 'back'; }
      }
      // 가끔 비품 쓰러 다녀오기 (쉬는 사람은 더 자주)
      if (w.mode === 'seat' && now > w.until && w.path.length === 0) {
        const spots = spotsOf(room);
        const lazy = m.status === 'idle';
        if (spots.length && Math.random() < (lazy ? 0.9 : 0.45)) {
          const s = spots[Math.floor(Math.random() * spots.length)];
          w.path = route(w, s, room); w.mode = 'going'; w.face = s.face; w.say = s.say;
        }
        w.until = now + (lazy ? 3000 + Math.random() * 5000 : 9000 + Math.random() * 14000);
      }
      if (w.mode === 'using' && now > w.until) {
        w.path = route(w, w.seat, room); w.mode = 'back'; w.say = null;
      }
    }
    for (const id of Array.from(walkers.current.keys())) if (!live.has(id)) walkers.current.delete(id);

    // 이동
    for (const w of Array.from(walkers.current.values())) {
      const t = w.path[0];
      if (!t) continue;
      const dx = t.x - w.x, dy = t.y - w.y, d = Math.hypot(dx, dy);
      const sp = 1.1;
      if (d <= sp) {
        w.x = t.x; w.y = t.y; w.path.shift();
        if (w.path.length === 0) {
          if (w.mode === 'going') { w.mode = 'using'; w.dir = w.face; w.until = now + 2500 + Math.random() * 3500; }
          else if (w.mode === 'back') { w.mode = 'seat'; w.dir = w.seat.face; w.face = w.seat.face; }
        }
      } else {
        w.x += (dx / d) * sp; w.y += (dy / d) * sp;
        w.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north');
      }
    }
  }

  // ------------------------------------------------ 그리기
  function draw(ctx: CanvasRenderingContext2D, f: number, now: number) {
    // 바깥 배경 + 복도
    ctx.fillStyle = '#f7f4ef'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#efe9df';
    for (let x = 0; x < W; x += 24) ctx.fillRect(x, HALL_Y - 1, 12, 2);

    // 방 바닥·벽
    for (const r of ROOMS) {
      const b = ROOM_BOX[r.id], [a, bb, wall] = FLOOR[r.id];
      ctx.fillStyle = 'rgba(15,23,42,0.06)'; roundRect(ctx, b.x + 2, b.y + 4, b.w, b.h, 14); ctx.fill();
      ctx.save(); roundRect(ctx, b.x, b.y, b.w, b.h, 14); ctx.clip();
      for (let y = b.y; y < b.y + b.h; y += 16) for (let x = b.x; x < b.x + b.w; x += 16) {
        ctx.fillStyle = ((x - b.x) / 16 + (y - b.y) / 16) % 2 ? a : bb; ctx.fillRect(x, y, 16, 16);
      }
      ctx.fillStyle = wall; ctx.fillRect(b.x, b.y, b.w, WALL);
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(b.x, b.y + WALL - 3, b.w, 3);
      ctx.restore();
      // 문(복도 쪽)
      ctx.fillStyle = '#f7f4ef';
      const doorY = b.y < HALL_Y ? b.y + b.h - 3 : b.y;
      ctx.fillRect(b.x + b.w / 2 - 18, doorY, 36, 3);
      // 방 이름표
      ctx.font = KF(11); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const label = `${r.emoji} ${r.name}`;
      const tw = ctx.measureText(label).width + 16;
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; roundRect(ctx, b.x + 10, b.y + 7, tw, 18, 9); ctx.fill();
      ctx.fillStyle = r.hex; ctx.fillText(label, b.x + 18, b.y + 16.5);
      ctx.font = KF(9, 500); ctx.fillStyle = 'rgba(51,65,85,0.55)';
      ctx.fillText(r.real, b.x + 18 + tw, b.y + 16.5);
    }

    // 비품과 사람을 아래쪽(발 위치) 순서로 그림
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    for (const r of ROOMS) {
      const b = ROOM_BOX[r.id];
      for (const p of PROPS[r.id]) {
        const [w, h] = PROP_SIZE[p.key];
        const x = b.x + p.x, y = b.y + p.y;
        items.push({ y: y + h - 8, draw: () => {
          const im = img(propSrc(p.key));
          if (im) ctx.drawImage(im, x, y, w, h);
          else { ctx.fillStyle = 'rgba(148,163,184,0.25)'; roundRect(ctx, x + 6, y + 10, w - 12, h - 16, 6); ctx.fill(); }
        } });
      }
    }
    const byId = new Map(membersRef.current.map(m => [m.id, m]));
    for (const w of Array.from(walkers.current.values())) {
      const m = byId.get(w.id); if (!m) continue;
      items.push({ y: w.y, draw: () => drawPerson(ctx, w, m, f, now) });
    }
    items.sort((a, b) => a.y - b.y).forEach(i => i.draw());

    // 칼퇴한 사람 수
    const done = membersRef.current.filter(isFinished).length;
    ctx.font = KF(10); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const t = L(`🏠 칼퇴 ${done}명`, `🏠 Clocked out: ${done}`);
    const tw = ctx.measureText(t).width + 16;
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; roundRect(ctx, W - 16 - tw, HALL_Y - 10, tw, 20, 10); ctx.fill();
    ctx.fillStyle = '#047857'; ctx.fillText(t, W - 24, HALL_Y + 0.5);
    if (walkers.current.size === 0) {
      ctx.font = KF(13); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(71,85,105,0.7)';
      ctx.fillText(L('지금은 아무도 출근하지 않았어요', 'Nobody has clocked in yet'), W / 2, HALL_Y + 0.5);
    }
  }

  function drawPerson(ctx: CanvasRenderingContext2D, w: Walker, m: Member, f: number, now: number) {
    const k = charKey(m);
    const moving = w.path.length > 0;
    // 걷는 중 → 걷기 동작, 앞(south)을 보고 서 있으면 숨쉬는 동작, 그 외 → 정지 그림
    const im = moving ? img(walkSrc(k, w.dir, Math.floor(f / 9) % WALK_FRAMES)) ?? img(standSrc(k, w.dir))
      : w.dir === 'south' ? img(idleSrc(k, Math.floor((f + hashId(w.id) % 40) / 14) % IDLE_FRAMES)) ?? img(standSrc(k, w.dir))
      : img(standSrc(k, w.dir));
    const bob = !moving && m.status === 'working' && w.mode === 'seat' ? Math.round(Math.sin(f / 12)) : 0;
    const x = Math.round(w.x - 24), y = Math.round(w.y - 44) + bob;
    // 그림자
    ctx.fillStyle = 'rgba(15,23,42,0.13)'; ctx.beginPath(); ctx.ellipse(w.x, w.y + 2, 12, 4, 0, 0, Math.PI * 2); ctx.fill();
    if (hoverRef.current === w.id) { ctx.strokeStyle = m.role.hex; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(w.x, w.y + 2, 15, 5.5, 0, 0, Math.PI * 2); ctx.stroke(); }
    if (im) ctx.drawImage(im, x, y, 48, 48);
    else { ctx.fillStyle = m.role.hex; roundRect(ctx, w.x - 9, w.y - 30, 18, 30, 8); ctx.fill(); }

    // 이름표
    ctx.font = KF(8.5); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const name = m.role.label;
    const nw = ctx.measureText(name).width + 14;
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; roundRect(ctx, w.x - nw / 2, w.y + 6, nw, 13, 6.5); ctx.fill();
    ctx.fillStyle = STATUS_DOT[m.status] ?? '#94a3b8'; ctx.beginPath(); ctx.arc(w.x - nw / 2 + 6, w.y + 12.5, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.fillText(name, w.x + 2, w.y + 13);

    // 말풍선: 비품 쓰는 중이면 그 말, 자리에서 일하는 중이면 마지막 한 일(30초 안)
    let say: string | null = null;
    if (w.mode === 'using' || w.mode === 'going') say = w.say ? w.say() : null;
    else if (!moving && m.now && m.nowAt && now - new Date(m.nowAt).getTime() < 30000) say = `${m.now.icon} ${m.now.text}`;
    if (m.status === 'waiting') say = L('🙋 승인 기다리는 중', '🙋 Waiting for approval');
    if (m.status === 'blocked') say = L('😵 막혔어요', '😵 Stuck');
    if (say) {
      const max = getLang() === 'en' ? 32 : 24;   // 영어는 글자가 좁아 조금 더 허용
      const text = say.length > max ? say.slice(0, max - 1) + '…' : say;
      ctx.font = KF(9, 600);
      const bw = ctx.measureText(text).width + 14, bh = 17;
      const bx = w.x - bw / 2, by = y - 16 + Math.round(Math.sin(f / 30));
      ctx.fillStyle = 'rgba(15,23,42,0.08)'; roundRect(ctx, bx + 1, by + 2, bw, bh, 8); ctx.fill();
      ctx.fillStyle = '#ffffff'; roundRect(ctx, bx, by, bw, bh, 8); ctx.fill();
      ctx.beginPath(); ctx.moveTo(w.x - 4, by + bh); ctx.lineTo(w.x, by + bh + 4); ctx.lineTo(w.x + 4, by + bh); ctx.fill();
      ctx.strokeStyle = m.status === 'blocked' ? '#fda4af' : m.status === 'waiting' ? '#fcd34d' : m.role.hex + '55';
      ctx.lineWidth = 1; roundRect(ctx, bx, by, bw, bh, 8); ctx.stroke();
      ctx.fillStyle = '#1e293b'; ctx.textAlign = 'center'; ctx.fillText(text, w.x, by + bh / 2 + 0.5);
    } else if (!moving && m.status === 'working' && w.mode === 'seat') {
      // 타자 치는 점 세 개
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = `rgba(99,102,241,${0.35 + 0.5 * (((f / 10 + i) % 3) < 1 ? 1 : 0)})`;
        ctx.beginPath(); ctx.arc(w.x - 6 + i * 6, y - 4, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // ------------------------------------------------ 마우스
  function hit(e: React.MouseEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!; const r = c.getBoundingClientRect();
    const scale = Math.min(r.width / W, r.height / H);
    const ox = (r.width - W * scale) / 2, oy = (r.height - H * scale) / 2;
    const mx = (e.clientX - r.left - ox) / scale, my = (e.clientY - r.top - oy) / scale;
    let best: string | null = null, bd = 1e9;
    for (const w of Array.from(walkers.current.values())) {
      const d = Math.hypot(mx - w.x, my - (w.y - 20));
      if (d < 28 && d < bd) { bd = d; best = w.id; }
    }
    return best;
  }

  return (
    <div className="w-full rounded-3xl overflow-hidden ring-1 ring-slate-200/80 shadow-[0_10px_30px_-14px_rgba(15,23,42,0.25)] bg-[#f7f4ef]">
      <canvas ref={canvasRef} width={W * S} height={H * S}
        onClick={e => { const id = hit(e); if (id) inspectAgent(id); }}
        onMouseMove={e => { const id = hit(e); hoverRef.current = id; e.currentTarget.style.cursor = id ? 'pointer' : 'default'; }}
        onMouseLeave={() => { hoverRef.current = null; }}
        style={{ width: '100%', height: 'auto', aspectRatio: `${W} / ${H}`, display: 'block', imageRendering: 'auto' }} />
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
