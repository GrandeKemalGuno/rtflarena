import { useEffect, useMemo, useRef } from "react";

/* ---------------- Zamanlama ve Limitler ---------------- */
export const VF_CYCLE_MS = 3 * 60 * 1000; // 3 dakikalık döngü
export const VF_BET_MS = 2 * 60 * 1000;   // İlk 2 dakika bahisler açık
export const VF_PLAY_MS = 60 * 1000;      // 1 dakika maç animasyonu
export const VF_MAX_STAKE = 500;
export const VF_MAX_SELECTIONS = 6;

export type MarketKey = "1" | "X" | "2" | "over" | "under" | "btts_yes" | "btts_no";
export type VfEvent = { min: number; side: "h" | "a" };
export type VfTeam = { id: string; name: string; logo: string | null; rating: number };
export type VfFixture = {
  m: number;
  home: VfTeam;
  away: VfTeam;
  odds: Record<MarketKey, number>;
  result: { hs: number; as: number; events: VfEvent[]; seed: number } | null;
};
export type VfBet = {
  round: number;
  m: number;
  key: MarketKey;
  stake: number;
  odd: number;
  home: string;
  away: string;
  rh: number;
  ra: number;
};

export function vfRound(now: number): number {
  return Math.floor(now / VF_CYCLE_MS);
}
export function vfStartsAt(round: number): number {
  return round * VF_CYCLE_MS + VF_BET_MS;
}

export type VfState = "betting" | "playing" | "finished";
export function vfState(now: number): VfState {
  const startsAt = vfStartsAt(vfRound(now));
  if (now < startsAt) return "betting";
  if (now < startsAt + VF_PLAY_MS) return "playing";
  return "finished";
}

export function defaultRating(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return 50 + Math.abs(h % 41);
}

export function lambdas(rh: number, ra: number) {
  const diff = (rh - ra) / 30;
  const h = Math.max(0.4, Math.min(3.5, 1.4 + diff * 0.6));
  const a = Math.max(0.3, Math.min(3.0, 1.0 - diff * 0.5));
  return { h, a };
}

export function marketOdds(rh: number, ra: number): Record<MarketKey, number> {
  const diff = (rh - ra) / 30;
  const homeProb = 0.45 + diff * 0.15;
  const awayProb = 0.28 - diff * 0.12;
  const drawProb = 0.27;
  const clampOdd = (p: number) => Math.max(1.1, Math.min(12.0, Math.round((0.92 / Math.max(0.08, p)) * 100) / 100));
  return {
    "1": clampOdd(homeProb),
    "X": clampOdd(drawProb),
    "2": clampOdd(awayProb),
    "over": 1.85,
    "under": 1.85,
    "btts_yes": 1.75,
    "btts_no": 1.95,
  };
}

export function marketWins(key: string, hs: number, as: number): boolean {
  if (key === "1") return hs > as;
  if (key === "X") return hs === as;
  if (key === "2") return as > hs;
  if (key === "over") return hs + as > 2.5;
  if (key === "under") return hs + as < 2.5;
  if (key === "btts_yes") return hs > 0 && as > 0;
  if (key === "btts_no") return hs === 0 || as === 0;
  return false;
}

/* ---------------- Saha Görseli (Pitch) ---------------- */
const W = 800;
const H = 460;
const PAD = 36;

function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hue = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 360;
};

const FORMATION = [
  [0.04, 0.5],
  [0.2, 0.15], [0.17, 0.38], [0.17, 0.62], [0.2, 0.85],
  [0.38, 0.25], [0.34, 0.5], [0.38, 0.75],
  [0.58, 0.18], [0.62, 0.5], [0.58, 0.82],
] as const;

type Phase = { from: number; to: number; side: "h" | "a"; x: number; y: number };

function buildPhases(seed: number, strongH: number, events: VfEvent[]): Phase[] {
  const rand = seeded(seed);
  const phases: Phase[] = [];
  let m = 0;
  while (m < 90) {
    const len = 2 + Math.floor(rand() * 3);
    const goal = events.find((e) => e.min > m && e.min <= m + len);
    const side: "h" | "a" = goal ? goal.side : rand() < strongH ? "h" : "a";
    phases.push({ from: m, to: m + len, side, x: 0.55 + rand() * 0.35, y: 0.2 + rand() * 0.6 });
    m += len;
  }
  return phases;
}

export function FootballPitch({
  seed,
  events,
  strongHome,
  homeId,
  awayId,
  minute,
  hs,
  as,
}: {
  seed: number;
  events: VfEvent[];
  strongHome: number;
  homeId: string;
  awayId: string;
  minute: () => number;
  hs: () => number;
  as: () => number;
}) {
  const playerRefs = useRef<(SVGGElement | null)[]>([]);
  const ballRef = useRef<SVGGElement | null>(null);
  const bannerRef = useRef<SVGGElement | null>(null);
  const bannerText = useRef<SVGTextElement | null>(null);
  const clockRef = useRef<SVGTextElement | null>(null);
  const scoreRef = useRef<SVGTextElement | null>(null);
  const phases = useMemo(() => buildPhases(seed, strongHome, events), [seed, strongHome, events]);
  const hh = hue(homeId);
  const ah = (hue(awayId) + (Math.abs(hue(awayId) - hh) < 40 ? 120 : 0)) % 360;

  useEffect(() => {
    let raf = 0;
    const fx = (v: number) => PAD + v * (W - 2 * PAD);
    const fy = (v: number) => PAD + v * (H - 2 * PAD);
    const frame = (now: number) => {
      const min = minute();
      const cur = phases.find((p) => min >= p.from && min < p.to) ?? phases[phases.length - 1];
      if (cur) {
        const prog = Math.min(1, (min - cur.from) / (cur.to - cur.from));
        const attackX = cur.side === "h" ? cur.x : 1 - cur.x;
        const midX = 0.5;
        const goalNow = events.find((e) => min >= e.min - 0.6 && min <= e.min + 1.6);
        let bx = midX + (attackX - midX) * Math.min(1, prog * 1.4);
        let by = 0.5 + (cur.y - 0.5) * Math.sin(prog * Math.PI) + Math.sin(now / 160) * 0.02;
        if (goalNow) {
          const gx = goalNow.side === "h" ? 0.985 : 0.015;
          const k = Math.min(1, Math.max(0, (min - (goalNow.min - 0.6)) / 0.9));
          bx = bx + (gx - bx) * k;
          by = by + (0.5 - by) * k;
        }
        ballRef.current?.setAttribute("transform", `translate(${fx(bx).toFixed(1)} ${fy(by).toFixed(1)})`);
        const shift = (bx - 0.5) * 0.36;
        for (let t = 0; t < 2; t++) {
          const dir = t === 0 ? 1 : -1;
          FORMATION.forEach(([px, py], i) => {
            const el = playerRefs.current[t * 11 + i];
            if (!el) return;
            const baseX = t === 0 ? px * 0.82 + 0.02 : 1 - (px * 0.82 + 0.02);
            const x = Math.min(0.97, Math.max(0.03, baseX + shift * (i === 0 ? 0.2 : 1)));
            const toBallY = (by - py) * 0.12 * (i === 0 ? 0.3 : 1);
            const wob = Math.sin(now / 420 + i * 1.7 + t) * 0.012 * dir;
            el.setAttribute("transform", `translate(${fx(x + wob).toFixed(1)} ${fy(py + toBallY).toFixed(1)})`);
          });
        }
        const goal = events.find((e) => min >= e.min && min <= e.min + 2.2);
        if (bannerRef.current) bannerRef.current.style.opacity = goal ? "1" : "0";
        if (goal && bannerText.current) bannerText.current.textContent = goal.side === "h" ? "GOOOL! ⚽" : "GOOOL! ⚽";
      }
      if (clockRef.current) clockRef.current.textContent = `${Math.min(90, Math.floor(min))}'`;
      if (scoreRef.current) scoreRef.current.textContent = `${hs()} - ${as()}`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [phases, events, minute, hs, as]);

  const lines = "#ffffffcc";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl" role="img" aria-label="Futbol sahası">
      <defs>
        <pattern id="stripes" width="80" height={H} patternUnits="userSpaceOnUse">
          <rect width="40" height={H} fill="#15803d" />
          <rect x="40" width="40" height={H} fill="#16a34a" />
        </pattern>
        <radialGradient id="pitchFlood" cx="50%" cy="50%" r="60%">
          <stop offset="60%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.45" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="#0b1020" />
      <rect x={PAD - 14} y={PAD - 14} width={W - 2 * PAD + 28} height={H - 2 * PAD + 28} fill="url(#stripes)" rx="6" />
      <g fill="none" stroke={lines} strokeWidth="2.2">
        <rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} />
        <line x1={W / 2} y1={PAD} x2={W / 2} y2={H - PAD} />
        <circle cx={W / 2} cy={H / 2} r="52" />
        <rect x={PAD} y={H / 2 - 100} width="110" height="200" />
        <rect x={PAD} y={H / 2 - 50} width="42" height="100" />
        <rect x={W - PAD - 110} y={H / 2 - 100} width="110" height="200" />
        <rect x={W - PAD - 42} y={H / 2 - 50} width="42" height="100" />
        <path d={`M${PAD + 110} ${H / 2 - 40} A52 52 0 0 1 ${PAD + 110} ${H / 2 + 40}`} />
        <path d={`M${W - PAD - 110} ${H / 2 - 40} A52 52 0 0 0 ${W - PAD - 110} ${H / 2 + 40}`} />
      </g>
      <rect x={PAD - 14} y={H / 2 - 30} width="14" height="60" fill="#ffffff22" stroke="#fff" strokeWidth="2" />
      <rect x={W - PAD} y={H / 2 - 30} width="14" height="60" fill="#ffffff22" stroke="#fff" strokeWidth="2" />
      <rect width={W} height={H} fill="url(#pitchFlood)" pointerEvents="none" />
      {[0, 1].flatMap((t) =>
        FORMATION.map((_, i) => (
          <g key={`${t}-${i}`} ref={(el) => { playerRefs.current[t * 11 + i] = el; }}>
            <circle r="8.5" fill={`hsl(${t === 0 ? hh : ah} 80% ${i === 0 ? 30 : 52}%)`} stroke="#0b1020" strokeWidth="1.5" />
            <circle r="3" cy="-1" fill="#fff" fillOpacity="0.5" />
          </g>
        )),
      )}
      <g ref={ballRef}>
        <ellipse cy="8" rx="6" ry="2.2" fill="#000" fillOpacity="0.35" />
        <circle r="6.2" fill="#fff" stroke="#111" strokeWidth="1.2" />
        <circle r="2.2" fill="#111" />
      </g>
      <g>
        <rect x={W / 2 - 62} y="4" width="124" height="28" rx="8" fill="#0f172a" fillOpacity="0.92" stroke="#fbbf24" strokeWidth="1.4" />
        <text ref={scoreRef} x={W / 2 - 8} y="23" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff">0 - 0</text>
        <text ref={clockRef} x={W / 2 + 40} y="23" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fbbf24">0'</text>
      </g>
      <g ref={bannerRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 170} y={H / 2 - 28} width="340" height="56" rx="14" fill="#000" fillOpacity="0.72" stroke="#fde047" strokeWidth="2" />
        <text ref={bannerText} x={W / 2} y={H / 2 + 9} textAnchor="middle" fontSize="24" fontWeight="900" fill="#fde047">GOOOL!</text>
      </g>
    </svg>
  );
}
