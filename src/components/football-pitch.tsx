import { useEffect, useMemo, useRef } from "react";

import { VF_TEAM_SIZE, type VfEvent } from "@/lib/vfootball";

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

// 7'ye 7 için 1-3-2-1 dizilişi (kaleci + 3 defans + 2 orta saha + 1 forvet). 0 = kendi kalesi, 1 = rakip kalesi. y: 0–1 enine.
const FORMATION = [
  [0.04, 0.5],
  [0.22, 0.18], [0.2, 0.5], [0.22, 0.82],
  [0.44, 0.32], [0.44, 0.68],
  [0.64, 0.5],
] as const;

type Pt = { x: number; y: number };
type PhaseKind = "goal" | "miss" | "build";
type Phase = { from: number; to: number; side: "h" | "a"; kind: PhaseKind; pts: Pt[]; shotAt?: number };

const ease = (t: number) => t * t * (3 - 2 * t);
/** Dizili noktalar üzerinde yumuşak geçişli (pas pas ilerleyen) bir konum bulur. */
function pathPoint(points: Pt[], t: number): Pt {
  const segs = points.length - 1;
  const segT = Math.min(0.999999, Math.max(0, t)) * segs;
  const idx = Math.min(segs - 1, Math.floor(segT));
  const local = ease(segT - idx);
  const a = points[idx] as Pt;
  const b = points[idx + 1] as Pt;
  return { x: a.x + (b.x - a.x) * local, y: a.y + (b.y - a.y) * local };
}

/**
 * Topun oynanış planı: her evrede takım orta sahadan başlayıp birkaç pasla hücum eder.
 * Evre gol dakikasına denk geliyorsa sonunda gol olur; bazı evreler kaleyi bulamayan bir şutla biter
 * (top kaleye yaklaşır, sonra sekip geri çıkar); diğerleri sadece topu dolaştıran, şutsuz hücumlardır.
 */
function buildPhases(seed: number, strongH: number, events: VfEvent[]): Phase[] {
  const rand = seeded(seed);
  const phases: Phase[] = [];
  let m = 0;
  while (m < 90) {
    const len = 7 + Math.floor(rand() * 7); // 7–13 dakikalık, iyice sakin tempolu hücum evreleri
    const goal = events.find((e) => e.min > m && e.min <= m + len);
    const side: "h" | "a" = goal ? goal.side : rand() < strongH ? "h" : "a";
    const dir = side === "h" ? 1 : -1;

    let kind: PhaseKind = "build";
    let shotAt: number | undefined;
    if (goal) {
      kind = "goal";
      shotAt = goal.min;
    } else if (rand() < 0.5) {
      kind = "miss";
      shotAt = m + len * (0.55 + rand() * 0.35);
    }

    // Orta sahadan başlayıp 5-7 pasla hücum alanına ilerleyen nokta dizisi (evre uzun olduğu için daha çok pas).
    const n = 5 + Math.floor(rand() * 3);
    const pts: Pt[] = [{ x: 0.5, y: 0.42 + rand() * 0.16 }];
    for (let k = 0; k < n; k++) {
      const prog = (k + 1) / n;
      const maxDepth = kind === "build" ? 0.3 : 0.46;
      const depth = 0.08 + prog * maxDepth * (0.7 + rand() * 0.5);
      pts.push({ x: 0.5 + dir * Math.min(0.46, depth), y: 0.14 + rand() * 0.72 });
    }
    phases.push({ from: m, to: m + len, side, kind, pts, shotAt });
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
  homePlayers,
  awayPlayers,
  minute,
  hs,
  as,
}: {
  seed: number;
  events: VfEvent[];
  strongHome: number;
  homeId: string;
  awayId: string;
  /** 7 oyunculuk kadro isimleri; verilmezse "Oyuncu 1..7" gösterilir. */
  homePlayers?: string[];
  awayPlayers?: string[];
  /** Anlık maç dakikası (0–90); sunucu saatine göre dışarıdan verilir. */
  minute: () => number;
  hs: () => number;
  as: () => number;
}) {
  const playerRefs = useRef<(SVGGElement | null)[]>([]);
  const ballRef = useRef<SVGGElement | null>(null);
  const bannerRef = useRef<SVGGElement | null>(null);
  const bannerText = useRef<SVGTextElement | null>(null);
  const missRef = useRef<SVGGElement | null>(null);
  const missText = useRef<SVGTextElement | null>(null);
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
      let missNow = false;
      if (cur) {
        const prog = Math.min(1, Math.max(0, (min - cur.from) / (cur.to - cur.from)));
        // Top orta sahadan hücum alanına doğru 3-4 pasla ilerler (ease'li, düz bir çizgide değil).
        let { x: bx, y: by } = pathPoint(cur.pts, prog);
        by += Math.sin(now / 280) * 0.012;

        const goalNow = events.find((e) => min >= e.min - 0.6 && min <= e.min + 1.6);
        if (goalNow) {
          // Gol anı: top kesin olarak ağlara gider.
          const gx = goalNow.side === "h" ? 0.985 : 0.015;
          const k = Math.min(1, Math.max(0, (min - (goalNow.min - 0.6)) / 0.9));
          bx = bx + (gx - bx) * k;
          by = by + (0.5 - by) * k;
        } else if (cur.kind === "miss" && cur.shotAt !== undefined) {
          // Kaçan şut: top kaleye yaklaşır, kaleciye/dışarı çarpıp hızla geri sekiyor.
          const gx = cur.side === "h" ? 0.95 : 0.05;
          const approachStart = cur.shotAt - 0.9;
          if (min >= approachStart && min <= cur.shotAt) {
            const k = Math.min(1, Math.max(0, (min - approachStart) / 0.9));
            bx = bx + (gx - bx) * ease(k);
          } else if (min > cur.shotAt && min <= cur.shotAt + 2) {
            const back = cur.side === "h" ? 0.68 : 0.32;
            const k2 = Math.min(1, (min - cur.shotAt) / 2);
            bx = gx + (back - gx) * ease(k2);
            missNow = min <= cur.shotAt + 1.3;
          }
        }

        ballRef.current?.setAttribute("transform", `translate(${fx(bx).toFixed(1)} ${fy(by).toFixed(1)})`);
        // Takımlar topa doğru kayar.
        const shift = (bx - 0.5) * 0.36;
        for (let t = 0; t < 2; t++) {
          const dir = t === 0 ? 1 : -1;
          FORMATION.forEach(([px, py], i) => {
            const el = playerRefs.current[t * VF_TEAM_SIZE + i];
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
        if (goal && bannerText.current) {
          const who = goal.player ? `${goal.player} ⚽` : "GOOOL! ⚽";
          bannerText.current.textContent = goal.side === "h" ? `${who} (EV SAHİBİ)` : `${who} (DEPLASMAN)`;
        }
        if (missRef.current) missRef.current.style.opacity = !goal && missNow ? "1" : "0";
        if (missNow && missText.current && cur) {
          const label = cur.side === "h" ? "ŞUT KAÇTI! (EV SAHİBİ)" : "ŞUT KAÇTI! (DEPLASMAN)";
          missText.current.textContent = label;
        }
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
      {/* Kaleler */}
      <rect x={PAD - 14} y={H / 2 - 30} width="14" height="60" fill="#ffffff22" stroke="#fff" strokeWidth="2" />
      <rect x={W - PAD} y={H / 2 - 30} width="14" height="60" fill="#ffffff22" stroke="#fff" strokeWidth="2" />
      <rect width={W} height={H} fill="url(#pitchFlood)" pointerEvents="none" />

      {/* Oyuncular */}
      {[0, 1].flatMap((t) =>
        FORMATION.map((_, i) => {
          const roster = t === 0 ? homePlayers : awayPlayers;
          const label = roster?.[i] ?? `Oyuncu ${i + 1}`;
          return (
            <g
              key={`${t}-${i}`}
              ref={(el) => {
                playerRefs.current[t * VF_TEAM_SIZE + i] = el;
              }}
            >
              <title>{label}</title>
              <circle r="8.5" fill={`hsl(${t === 0 ? hh : ah} 80% ${i === 0 ? 30 : 52}%)`} stroke="#0b1020" strokeWidth="1.5" />
              <circle r="3" cy="-1" fill="#fff" fillOpacity="0.5" />
              <text
                y="19"
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="700"
                fill="#fff"
                stroke="#0b1020"
                strokeWidth="2.5"
                paintOrder="stroke"
                style={{ pointerEvents: "none" }}
              >
                {label}
              </text>
            </g>
          );
        }),
      )}

      {/* Top */}
      <g ref={ballRef}>
        <ellipse cy="8" rx="6" ry="2.2" fill="#000" fillOpacity="0.35" />
        <circle r="6.2" fill="#fff" stroke="#111" strokeWidth="1.2" />
        <circle r="2.2" fill="#111" />
      </g>

      {/* Skor tabelası */}
      <g>
        <rect x={W / 2 - 62} y="4" width="124" height="28" rx="8" fill="#0f172a" fillOpacity="0.92" stroke="#fbbf24" strokeWidth="1.4" />
        <text ref={scoreRef} x={W / 2 - 8} y="23" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff">
          0 - 0
        </text>
        <text ref={clockRef} x={W / 2 + 40} y="23" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fbbf24">
          0'
        </text>
      </g>
      <g ref={bannerRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 170} y={H / 2 - 28} width="340" height="56" rx="14" fill="#000" fillOpacity="0.72" stroke="#fde047" strokeWidth="2" />
        <text ref={bannerText} x={W / 2} y={H / 2 + 9} textAnchor="middle" fontSize="24" fontWeight="900" fill="#fde047">
          GOOOL!
        </text>
      </g>
      <g ref={missRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 150} y={H / 2 - 24} width="300" height="48" rx="12" fill="#000" fillOpacity="0.68" stroke="#f87171" strokeWidth="2" />
        <text ref={missText} x={W / 2} y={H / 2 + 8} textAnchor="middle" fontSize="19" fontWeight="800" fill="#f87171">
          ŞUT KAÇTI!
        </text>
      </g>
    </svg>
  );
}
