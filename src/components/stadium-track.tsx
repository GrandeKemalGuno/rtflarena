import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";

import { HORSES } from "@/lib/horses";

const LANE_COLORS = ["#ef4444", "#22d3ee", "#facc15", "#a855f7", "#f97316", "#4ade80"];

/** Pist ölçüleri (SVG birimi). */
const W = 800;
const H = 420;
const CX = W / 2;
const CY = H / 2;
const STRAIGHT = 360;
const R0 = 70;
const LANE_W = 16;
const laneR = (i: number) => R0 + i * LANE_W;

/** Yarışın en hızlı atı için süresi (ms). Diğerleri geride bitirir. */
export const RACE_BASE_MS = 28000;

function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Atların bitiş süreleri: sıralamaya göre, aralarında küçük farklarla (fotofiniş hissi). */
export function raceDurations(order: number[], seed: number): number[] {
  const rand = seeded(seed * 7919 + 13);
  const d = new Array<number>(HORSES.length).fill(RACE_BASE_MS);
  let t = RACE_BASE_MS;
  order.forEach((h, rank) => {
    if (rank > 0) t += 250 + rand() * 650;
    d[h] = t;
  });
  return d;
}
export function raceTotalMs(order: number[], seed: number): number {
  return Math.max(...raceDurations(order, seed));
}

/** Şeritte, turun oransal konumu (0–1+) → ekrandaki nokta ve yön. */
function pointOnLane(lane: number, p: number) {
  const r = laneR(lane);
  const half = STRAIGHT / 2;
  const perimeter = 2 * STRAIGHT + 2 * Math.PI * r;
  let s = ((p % 1) + 1) % 1 * perimeter;
  if (s < half) return { x: CX + s, y: CY + r, a: 0 };
  s -= half;
  if (s < Math.PI * r) {
    const a = s / r;
    return { x: CX + half + r * Math.sin(a), y: CY + r * Math.cos(a), a: -a };
  }
  s -= Math.PI * r;
  if (s < STRAIGHT) return { x: CX + half - s, y: CY - r, a: Math.PI };
  s -= STRAIGHT;
  if (s < Math.PI * r) {
    const a = s / r;
    return { x: CX - half - r * Math.sin(a), y: CY - r * Math.cos(a), a: Math.PI - a };
  }
  s -= Math.PI * r;
  return { x: CX - half + s, y: CY + r, a: 0 };
}

const stadiumPath = (r: number) =>
  `M${CX - STRAIGHT / 2} ${CY + r} H${CX + STRAIGHT / 2} A${r} ${r} 0 0 0 ${CX + STRAIGHT / 2} ${CY - r} H${CX - STRAIGHT / 2} A${r} ${r} 0 0 0 ${CX - STRAIGHT / 2} ${CY + r} Z`;

export type StadiumHandle = {
  /** Yarışı başlatır; bitince (atlar çizgiyi geçip yavaşlayınca) çözülür. */
  start(opts: { order: number[]; seed: number; elapsedMs?: number }): Promise<void>;
  reset(): void;
};

export const StadiumTrack = forwardRef<
  StadiumHandle,
  { onCommentary?: (text: string) => void; highlight?: number | null }
>(function StadiumTrack({ onCommentary, highlight }, ref) {
  const horseRefs = useRef<(SVGGElement | null)[]>([]);
  const tagRefs = useRef<(SVGGElement | null)[]>([]);
  const boardRefs = useRef<(SVGTextElement | null)[]>([]);
  const dotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const raf = useRef<number | null>(null);
  const commentary = useRef(onCommentary);
  commentary.current = onCommentary;

  const crowd = useMemo(() => {
    const rand = seeded(2026);
    const shirts = ["#ef4444", "#f8fafc", "#facc15", "#38bdf8", "#a855f7", "#fb923c", "#f472b6", "#4ade80"];
    const mk = (y0: number, rows: number) => {
      const out: { x: number; y: number; c: string; g: number }[] = [];
      for (let row = 0; row < rows; row++) {
        for (let x = 12; x < W - 8; x += 9) {
          out.push({ x: x + (row % 2) * 4, y: y0 + row * 8, c: shirts[Math.floor(rand() * shirts.length)] ?? "#fff", g: Math.floor(rand() * 3) });
        }
      }
      return out;
    };
    return { top: mk(5, 4), bottom: mk(H - 38, 4) };
  }, []);

  function place(h: number, p: number, t: number) {
    const el = horseRefs.current[h];
    const tag = tagRefs.current[h];
    if (!el || !tag) return;
    const pt = pointOnLane(h, p);
    const bob = 1 + 0.09 * Math.sin(t / 70 + h);
    el.setAttribute("transform", `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)}) rotate(${((pt.a * 180) / Math.PI).toFixed(1)}) scale(1 ${bob.toFixed(3)})`);
    tag.setAttribute("transform", `translate(${pt.x.toFixed(2)} ${(pt.y - 13).toFixed(2)})`);
  }

  function reset() {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    for (let h = 0; h < HORSES.length; h++) place(h, 0, 0);
    boardRefs.current.forEach((el, i) => {
      if (el) el.textContent = `${i + 1}. ${HORSES[i]?.name ?? ""}`;
    });
    dotRefs.current.forEach((el, i) => el?.setAttribute("fill", LANE_COLORS[i] ?? "#fff"));
  }

  useEffect(() => {
    reset();
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    reset,
    start({ order, seed, elapsedMs = 0 }) {
      if (raf.current) cancelAnimationFrame(raf.current);
      const dur = raceDurations(order, seed);
      const total = Math.max(...dur);
      // Her atın hız dalgalanması: ilerleme eğrisi tek yönlüdür, başı ve sonu sabittir.
      const curves = HORSES.map((_, h) => {
        const rand = seeded(seed * 31 + h);
        const a1 = 0.2 + rand() * 0.25;
        const a2 = 0.05 + rand() * 0.15;
        const k1 = 1 + Math.floor(rand() * 2);
        const k2 = 2 + Math.floor(rand() * 2);
        // Türev 1 + a1·cos + a2·cos ≥ 0.1: at hiç geri gitmez, sadece hızlanıp yavaşlar.
        return (x: number) =>
          x + (a1 * Math.sin(2 * Math.PI * k1 * x)) / (2 * Math.PI * k1) + (a2 * Math.sin(2 * Math.PI * k2 * x)) / (2 * Math.PI * k2);
      });
      const started = performance.now() - elapsedMs;
      let leader = -1;
      let announcedFinal = false;
      let announcedClose = false;
      let lastBoard = 0;
      commentary.current?.("Kapılar açıldı, yarış başladı! 🏁");

      return new Promise<void>((resolve) => {
        const frame = (now: number) => {
          const t = now - started;
          const prog: number[] = [];
          for (let h = 0; h < HORSES.length; h++) {
            const D = dur[h] ?? RACE_BASE_MS;
            const x = Math.min(1, Math.max(0, t / D));
            let p = (curves[h] ?? ((v: number) => v))(x);
            p = Math.min(1, Math.max(0, p));
            if (t > D) {
              const y = Math.min(1, (t - D) / 2600);
              p = 1 + 0.07 * (1 - (1 - y) * (1 - y));
            }
            prog[h] = p;
            place(h, p, t);
          }
          // Sıralama: bitirenler bitiş sırasıyla, diğerleri ilerlemeye göre.
          const rankKey = (h: number) => (t > (dur[h] ?? 0) ? 10 - order.indexOf(h) * 0.1 : (prog[h] ?? 0));
          const ranking = HORSES.map((_, h) => h).sort((a, b) => rankKey(b) - rankKey(a));
          const top = ranking[0] ?? 0;
          const second = ranking[1] ?? 0;
          if (t < total && top !== leader) {
            commentary.current?.(leader === -1 ? `${HORSES[top]?.name} kapıdan hızlı çıktı!` : `${HORSES[top]?.name} öne geçti! 🔥`);
            leader = top;
          }
          if (!announcedFinal && (prog[top] ?? 0) > 0.8 && t < total) {
            announcedFinal = true;
            commentary.current?.("Son düzlüğe girildi! 🔥");
          }
          if (!announcedClose && (prog[top] ?? 0) > 0.9 && Math.abs((prog[top] ?? 0) - (prog[second] ?? 0)) < 0.012 && t < total) {
            announcedClose = true;
            commentary.current?.(`${HORSES[top]?.name} ve ${HORSES[second]?.name} kafa kafaya! 😱`);
          }
          if (now - lastBoard > 250) {
            lastBoard = now;
            ranking.forEach((h, pos) => {
              const el = boardRefs.current[pos];
              if (el) el.textContent = `${pos + 1}. ${HORSES[h]?.name ?? ""}`;
              dotRefs.current[pos]?.setAttribute("fill", LANE_COLORS[h] ?? "#fff");
            });
          }
          if (t < total + 2800) {
            raf.current = requestAnimationFrame(frame);
          } else {
            raf.current = null;
            const w = order[0] ?? 0;
            commentary.current?.(`🏁 Kazanan: ${HORSES[w]?.name}!`);
            resolve();
          }
        };
        raf.current = requestAnimationFrame(frame);
      });
    },
  }));

  const outer = laneR(HORSES.length - 1) + LANE_W / 2;
  const inner = R0 - LANE_W / 2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl" role="img" aria-label="Stadyumda at yarışı pisti">
      <defs>
        <radialGradient id="flood" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff7d6" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#fff7d6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14532d" />
          <stop offset="100%" stopColor="#166534" />
        </linearGradient>
        <pattern id="checker" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#fff" />
          <rect width="4" height="4" fill="#111" />
          <rect x="4" y="4" width="4" height="4" fill="#111" />
        </pattern>
        <style>{`
          @keyframes cheerA{0%,100%{transform:translateY(0)}50%{transform:translateY(-2.5px)}}
          @keyframes cheerB{0%,100%{transform:translateY(-2px)}50%{transform:translateY(0)}}
          .cheer-0{animation:cheerA .7s ease-in-out infinite}
          .cheer-1{animation:cheerB .55s ease-in-out infinite}
          .cheer-2{animation:cheerA .9s ease-in-out infinite}
          @media (prefers-reduced-motion: reduce){.cheer-0,.cheer-1,.cheer-2{animation:none}}
        `}</style>
      </defs>

      {/* Tribünler */}
      <rect width={W} height={H} fill="#0b1020" />
      <rect x="0" y="0" width={W} height="42" fill="#1e293b" />
      <rect x="0" y={H - 42} width={W} height="42" fill="#1e293b" />
      {(["top", "bottom"] as const).flatMap((side) =>
        crowd[side].map((c, i) => (
          <circle key={`${side}${i}`} cx={c.x} cy={c.y + 3} r="3.1" fill={c.c} className={`cheer-${c.g}`} />
        )),
      )}

      {/* Saha ve pist */}
      <rect x="0" y="42" width={W} height={H - 84} fill="url(#grass)" />
      <path d={stadiumPath((outer + inner) / 2)} fill="none" stroke="#a16a3b" strokeWidth={outer - inner + 8} />
      {Array.from({ length: HORSES.length + 1 }, (_, i) => (
        <path
          key={i}
          d={stadiumPath(R0 - LANE_W / 2 + i * LANE_W)}
          fill="none"
          stroke="#fff"
          strokeOpacity={i === 0 || i === HORSES.length ? 0.9 : 0.35}
          strokeWidth={i === 0 || i === HORSES.length ? 2 : 1}
          strokeDasharray={i === 0 || i === HORSES.length ? undefined : "6 6"}
        />
      ))}
      <path d={stadiumPath(inner - 2)} fill="#15803d" stroke="#14532d" strokeWidth="3" />

      {/* Saha içi: logo ve canlı sıralama tabelası */}
      <image href="/logo.png" x={CX - 175} y={CY - 32} width="64" height="64" opacity="0.9" />
      <rect x={CX - 95} y={CY - 52} width="190" height="104" rx="8" fill="#0f172a" fillOpacity="0.88" stroke="#fbbf24" strokeWidth="1.5" />
      <text x={CX} y={CY - 36} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fbbf24">
        CANLI SIRALAMA
      </text>
      {HORSES.map((_, i) => (
        <g key={i}>
          <circle
            ref={(el) => {
              dotRefs.current[i] = el;
            }}
            cx={CX - 82}
            cy={CY - 22 + i * 13}
            r="3.5"
            fill={LANE_COLORS[i]}
          />
          <text
            ref={(el) => {
              boardRefs.current[i] = el;
            }}
            x={CX - 74}
            y={CY - 18.5 + i * 13}
            fontSize="10"
            fill="#f8fafc"
          >
            {`${i + 1}. ${HORSES[i]?.name ?? ""}`}
          </text>
        </g>
      ))}

      {/* Bitiş çizgisi */}
      <rect x={CX - 3} y={CY + inner} width="6" height={outer - inner} fill="url(#checker)" />
      <text x={CX} y={CY + outer + 11} textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" stroke="#0b1020" strokeWidth="2.5" paintOrder="stroke">
        BİTİŞ
      </text>

      {/* Projektörler */}
      {[
        [30, 60],
        [W - 30, 60],
        [30, H - 60],
        [W - 30, H - 60],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="60" fill="url(#flood)" />
      ))}

      {/* Atlar */}
      {HORSES.map((h, i) => (
        <g key={h.name}>
          <g
            ref={(el) => {
              horseRefs.current[i] = el;
            }}
          >
            <ellipse rx="11" ry="4.6" fill="#5b3418" />
            <circle cx="12" r="3.1" fill="#5b3418" />
            <ellipse cx="-12" rx="3" ry="1.6" fill="#3b210f" />
            <ellipse cx="-1" rx="5.2" ry="4.2" fill={LANE_COLORS[i]} stroke="#111" strokeWidth="0.6" />
            <circle cx="1.5" r="2.3" fill="#f5d0a9" stroke="#111" strokeWidth="0.5" />
          </g>
          <g
            ref={(el) => {
              tagRefs.current[i] = el;
            }}
          >
            <circle r="5.6" fill={LANE_COLORS[i]} stroke={highlight === i ? "#fff" : "#111"} strokeWidth={highlight === i ? 2 : 0.8} />
            <text textAnchor="middle" y="3" fontSize="8" fontWeight="800" fill="#111">
              {i + 1}
            </text>
          </g>
        </g>
      ))}
    </svg>
  );
});
