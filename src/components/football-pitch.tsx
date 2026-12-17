import { useEffect, useMemo, useRef } from "react";

import { VF_TEAM_SIZE, type VfEvent } from "@/lib/vfootball";

const W = 1200;
const H = 720;
const PAD = 52;
/** Kale çizgisinin saha kenarından ne kadar dışarı taştığı (kale direkleri + ağ burada çizilir). */
const GOAL_W = 26;
const GOAL_H = 112;

function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

const hue = (id: string) => hashStr(id) % 360;

// 7'ye 7 için 1-3-2-1 dizilişi (kaleci + 3 defans + 2 orta saha + 1 forvet). 0 = kendi kalesi, 1 = rakip kalesi. y: 0–1 enine.
const FORMATION = [
  [0.04, 0.5],
  [0.22, 0.18], [0.2, 0.5], [0.22, 0.82],
  [0.44, 0.32], [0.44, 0.68],
  [0.64, 0.5],
] as const;

const SKIN_TONES = ["#e3ab76", "#f0c99a", "#caa06b", "#8d5a3b", "#6b3f23"];
const HAIR_COLORS = ["#2b2117", "#5b3a1e", "#1c1c1c", "#8b4a2b", "#d9b45c", "#4a3728"];
type HairStyle = "cap" | "spiky" | "curly" | "bald";
const HAIR_STYLES: HairStyle[] = ["cap", "spiky", "curly", "bald"];

/** Her oyuncuya takımına ve sırasına göre sabit ama farklı bir görünüm (ten, saç, saç tipi) verir. */
function playerLook(key: string) {
  const h = hashStr(key);
  return {
    skin: SKIN_TONES[h % SKIN_TONES.length] as string,
    hair: HAIR_COLORS[(h >> 3) % HAIR_COLORS.length] as string,
    hairStyle: HAIR_STYLES[(h >> 7) % HAIR_STYLES.length] as HairStyle,
  };
}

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

/** Kaleci dışındaki oyuncular: şut çeker gibi sabit bir vuruş pozu (pixel-art ilhamlı, bloklu çizim). */
function OutfieldSprite({ jersey, trim, skin, hair, hairStyle, number }: {
  jersey: string;
  trim: string;
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  number: number;
}) {
  return (
    <>
      {/* Gölge */}
      <ellipse cy="31" rx="13" ry="3.8" fill="#000" fillOpacity="0.33" />
      {/* Arka (destek) bacak */}
      <rect x="-8" y="6" width="7.5" height="11" fill={skin} stroke="#0b1020" strokeWidth="1.5" />
      <rect x="-8" y="17" width="7.5" height="7" fill="#f8fafc" stroke="#0b1020" strokeWidth="1.5" />
      <rect x="-9.5" y="24" width="10.5" height="5.5" fill="#15181f" stroke="#0b1020" strokeWidth="1" />
      {/* Ön (vuran) bacak: kalçadan öne doğru döndürülmüş, şut vuruşu pozu */}
      <g transform="rotate(-42 3 7)">
        <rect x="0" y="7" width="7.5" height="11" fill={skin} stroke="#0b1020" strokeWidth="1.5" />
        <rect x="0" y="18" width="7.5" height="7" fill="#f8fafc" stroke="#0b1020" strokeWidth="1.5" />
        <rect x="-1.5" y="25" width="10.5" height="5.5" fill="#15181f" stroke="#0b1020" strokeWidth="1" />
      </g>
      {/* Vuruş hareket çizgileri */}
      <g stroke="#ffffff90" strokeWidth="1.4" strokeLinecap="round">
        <line x1="13" y1="30" x2="20" y2="27" />
        <line x1="12" y1="34" x2="19" y2="33" />
      </g>
      {/* Şort */}
      <rect x="-8.5" y="2" width="17" height="6.5" fill={trim} stroke="#0b1020" strokeWidth="1.6" />
      {/* Denge için arka kol */}
      <g transform="rotate(25 -9 -6)">
        <rect x="-11.5" y="-9.5" width="4.4" height="10" fill={skin} stroke="#0b1020" strokeWidth="1.3" />
      </g>
      {/* Öne savrulan kol */}
      <g transform="rotate(-55 8 -6)">
        <rect x="7" y="-9.5" width="4.4" height="10" fill={skin} stroke="#0b1020" strokeWidth="1.3" />
      </g>
      {/* Forma (gövde) */}
      <rect x="-9" y="-12" width="18" height="15.5" fill={jersey} stroke="#0b1020" strokeWidth="1.8" />
      <rect x="-9" y="-12" width="18" height="3.4" fill={trim} />
      <text y="2" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" style={{ pointerEvents: "none" }}>
        {number}
      </text>
      {/* Kafa (bloklu) */}
      <rect x="-6.5" y="-25" width="13" height="13" fill={skin} stroke="#0b1020" strokeWidth="1.5" />
      <rect x="-1.5" y="-21" width="1.8" height="1.8" fill="#1c1c1c" />
      <rect x="1.5" y="-21" width="1.8" height="1.8" fill="#1c1c1c" />
      {/* Saç tipi */}
      {hairStyle === "bald" ? null : (
        <rect x="-7" y="-27.5" width="14" height={hairStyle === "cap" ? 5.5 : 6.5} fill={hair} stroke="#0b1020" strokeWidth="1.2" />
      )}
      {hairStyle === "spiky" && (
        <g fill={hair} stroke="#0b1020" strokeWidth="1">
          <path d="M-6 -27 L-8 -31 L-4 -27 Z" />
          <path d="M-1.5 -27.5 L-2 -32 L1.5 -27.5 Z" />
          <path d="M4 -27 L7 -31 L5.5 -27 Z" />
        </g>
      )}
      {hairStyle === "curly" && (
        <g fill={hair}>
          <circle cx="-6" cy="-27.5" r="3" />
          <circle cx="0" cy="-29" r="3.4" />
          <circle cx="6" cy="-27.5" r="3" />
        </g>
      )}
    </>
  );
}

/** Kaleci: kolları iki yana açılmış, çömelmiş "kurtarış" pozu — forması takımdan bağımsız parlak renkte. */
function KeeperSprite({ skin, hair, hairStyle }: { skin: string; hair: string; hairStyle: HairStyle }) {
  const kit = "#16a34a";
  const trim = "#0b1020";
  return (
    <>
      <ellipse cy="29" rx="15" ry="3.8" fill="#000" fillOpacity="0.33" />
      {/* Geniş, çömelmiş bacaklar */}
      <g transform="rotate(16 -2 5)">
        <rect x="-11" y="6" width="7.5" height="10" fill={skin} stroke={trim} strokeWidth="1.5" />
        <rect x="-11" y="16" width="7.5" height="6.5" fill="#fff" stroke={trim} strokeWidth="1.5" />
        <rect x="-12.5" y="22.5" width="10.5" height="5.5" fill="#15181f" stroke={trim} strokeWidth="1" />
      </g>
      <g transform="rotate(-16 2 5)">
        <rect x="3.5" y="6" width="7.5" height="10" fill={skin} stroke={trim} strokeWidth="1.5" />
        <rect x="3.5" y="16" width="7.5" height="6.5" fill="#fff" stroke={trim} strokeWidth="1.5" />
        <rect x="2" y="22.5" width="10.5" height="5.5" fill="#15181f" stroke={trim} strokeWidth="1" />
      </g>
      {/* Şort */}
      <rect x="-9" y="1" width="18" height="6.5" fill="#111827" stroke={trim} strokeWidth="1.6" />
      {/* Kollar iki yana açık (kurtarış pozu), eldivenler */}
      <g transform="rotate(-92 -9 -5)">
        <rect x="-11.5" y="-9.5" width="4.6" height="12" fill={kit} stroke={trim} strokeWidth="1.4" />
      </g>
      <circle cx="-9" cy="-19" r="3.6" fill="#facc15" stroke={trim} strokeWidth="1.3" />
      <g transform="rotate(92 9 -5)">
        <rect x="7" y="-9.5" width="4.6" height="12" fill={kit} stroke={trim} strokeWidth="1.4" />
      </g>
      <circle cx="9" cy="-19" r="3.6" fill="#facc15" stroke={trim} strokeWidth="1.3" />
      {/* Forma */}
      <rect x="-9.5" y="-12" width="19" height="15.5" fill={kit} stroke={trim} strokeWidth="1.8" />
      <rect x="-9.5" y="-12" width="19" height="3.4" fill="#facc15" />
      <text y="2" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" style={{ pointerEvents: "none" }}>
        K
      </text>
      {/* Kafa */}
      <rect x="-6.5" y="-25" width="13" height="13" fill={skin} stroke={trim} strokeWidth="1.5" />
      <rect x="-1.5" y="-21" width="1.8" height="1.8" fill="#1c1c1c" />
      <rect x="1.5" y="-21" width="1.8" height="1.8" fill="#1c1c1c" />
      {hairStyle !== "bald" && <rect x="-7" y="-27.5" width="14" height="5.5" fill={hair} stroke={trim} strokeWidth="1.2" />}
    </>
  );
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
        // Hücum eden takımın oyuncuları topa doğru ileri koşar, savunan takım kendi yarı sahasında toparlanır.
        const shooting = goalNow !== undefined || missNow;
        const lastIdx = FORMATION.length - 1;
        for (let t = 0; t < 2; t++) {
          const dir = t === 0 ? 1 : -1;
          const isAttack = (t === 0 && cur.side === "h") || (t === 1 && cur.side === "a");
          FORMATION.forEach(([px, py], i) => {
            const el = playerRefs.current[t * VF_TEAM_SIZE + i];
            if (!el) return;
            const baseX = t === 0 ? px * 0.82 + 0.02 : 1 - (px * 0.82 + 0.02);
            let x: number;
            if (isAttack) {
              // Kaleci az, ön oyuncular topa doğru çok daha fazla ilerler (gerçek bir hücum gibi).
              const pull = i === 0 ? 0.04 : 0.22 + (i / lastIdx) * 0.62;
              x = baseX + (bx - baseX) * pull;
              if (shooting && i === lastIdx) x = baseX + (bx - baseX) * 0.92; // şutu çeken forvet topa yapışır
            } else {
              // Savunan takım kendi yarısına çekilir, sadece hafifçe baskı yapar.
              const press = i === 0 ? 0.02 : 0.1;
              x = baseX + (bx - baseX) * press;
            }
            x = Math.min(0.97, Math.max(0.03, x));
            const isDivingKeeper = !isAttack && i === 0 && shooting;
            const toBallY = (by - py) * (isDivingKeeper ? 0.85 : isAttack ? 0.22 : 0.1) * (i === 0 && !isDivingKeeper ? 0.25 : 1);
            const wob = Math.sin(now / 420 + i * 1.7 + t) * 0.01 * dir;
            const rot = isDivingKeeper ? (by > 0.5 ? 16 : -16) : 0;
            el.setAttribute(
              "transform",
              `translate(${fx(x + wob).toFixed(1)} ${fy(py + toBallY).toFixed(1)}) rotate(${rot})`,
            );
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
        <pattern id="stripes" width="100" height={H} patternUnits="userSpaceOnUse">
          <rect width="50" height={H} fill="#15803d" />
          <rect x="50" width="50" height={H} fill="#16a34a" />
        </pattern>
        <radialGradient id="pitchFlood" cx="50%" cy="50%" r="60%">
          <stop offset="60%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.45" />
        </radialGradient>
        <pattern id="net" width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 0 L10 10 M10 0 L0 10" stroke="#ffffff70" strokeWidth="1.1" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="#0b1020" />
      <rect x={PAD - 18} y={PAD - 18} width={W - 2 * PAD + 36} height={H - 2 * PAD + 36} fill="url(#stripes)" rx="8" />
      <g fill="none" stroke={lines} strokeWidth="3">
        <rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} />
        <line x1={W / 2} y1={PAD} x2={W / 2} y2={H - PAD} />
        <circle cx={W / 2} cy={H / 2} r="80" />
        <circle cx={W / 2} cy={H / 2} r="2.6" fill={lines} />
        {/* Ceza sahaları */}
        <rect x={PAD} y={H / 2 - 152} width="168" height="304" />
        <rect x={PAD} y={H / 2 - 72} width="64" height="144" />
        <rect x={W - PAD - 168} y={H / 2 - 152} width="168" height="304" />
        <rect x={W - PAD - 64} y={H / 2 - 72} width="64" height="144" />
        {/* Penaltı noktaları ve yayları */}
        <circle cx={PAD + 120} cy={H / 2} r="2.6" fill={lines} />
        <circle cx={W - PAD - 120} cy={H / 2} r="2.6" fill={lines} />
        <path d={`M${PAD + 168} ${H / 2 - 64} A80 80 0 0 1 ${PAD + 168} ${H / 2 + 64}`} />
        <path d={`M${W - PAD - 168} ${H / 2 - 64} A80 80 0 0 0 ${W - PAD - 168} ${H / 2 + 64}`} />
        {/* Köşe yayları */}
        <path d={`M${PAD} ${PAD + 18} A18 18 0 0 0 ${PAD + 18} ${PAD}`} />
        <path d={`M${PAD} ${H - PAD - 18} A18 18 0 0 1 ${PAD + 18} ${H - PAD}`} />
        <path d={`M${W - PAD} ${PAD + 18} A18 18 0 0 1 ${W - PAD - 18} ${PAD}`} />
        <path d={`M${W - PAD} ${H - PAD - 18} A18 18 0 0 0 ${W - PAD - 18} ${H - PAD}`} />
      </g>

      {/* Kaleler: direk + üst direk çerçevesi, içinde gerçekçi file deseni, derinlikli yan ağlar */}
      <g>
        <path
          d={`M${PAD} ${H / 2 - GOAL_H / 2} L${PAD - GOAL_W} ${H / 2 - GOAL_H / 2 - 6} L${PAD - GOAL_W} ${H / 2 + GOAL_H / 2 + 6} L${PAD} ${H / 2 + GOAL_H / 2} Z`}
          fill="url(#net)"
          fillOpacity="0.85"
        />
        <rect x={PAD - GOAL_W} y={H / 2 - GOAL_H / 2} width={GOAL_W} height={GOAL_H} fill="url(#net)" fillOpacity="0.9" />
        <rect
          x={PAD - GOAL_W}
          y={H / 2 - GOAL_H / 2}
          width={GOAL_W}
          height={GOAL_H}
          fill="none"
          stroke="#f8fafc"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <line x1={PAD} y1={H / 2 - GOAL_H / 2} x2={PAD} y2={H / 2 + GOAL_H / 2} stroke="#f8fafc" strokeWidth="4.5" />
      </g>
      <g>
        <path
          d={`M${W - PAD} ${H / 2 - GOAL_H / 2} L${W - PAD + GOAL_W} ${H / 2 - GOAL_H / 2 - 6} L${W - PAD + GOAL_W} ${H / 2 + GOAL_H / 2 + 6} L${W - PAD} ${H / 2 + GOAL_H / 2} Z`}
          fill="url(#net)"
          fillOpacity="0.85"
        />
        <rect x={W - PAD} y={H / 2 - GOAL_H / 2} width={GOAL_W} height={GOAL_H} fill="url(#net)" fillOpacity="0.9" />
        <rect
          x={W - PAD}
          y={H / 2 - GOAL_H / 2}
          width={GOAL_W}
          height={GOAL_H}
          fill="none"
          stroke="#f8fafc"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        <line x1={W - PAD} y1={H / 2 - GOAL_H / 2} x2={W - PAD} y2={H / 2 + GOAL_H / 2} stroke="#f8fafc" strokeWidth="4.5" />
      </g>
      <rect width={W} height={H} fill="url(#pitchFlood)" pointerEvents="none" />

      {/* Oyuncular */}
      {[0, 1].flatMap((t) =>
        FORMATION.map((_, i) => {
          const roster = t === 0 ? homePlayers : awayPlayers;
          const label = roster?.[i] ?? `Oyuncu ${i + 1}`;
          const teamId = t === 0 ? homeId : awayId;
          const look = playerLook(`${teamId}:${i}`);
          const jersey = `hsl(${t === 0 ? hh : ah} 75% 38%)`;
          const trim = t === 0 ? "#f8fafc" : "#111827";
          return (
            <g
              key={`${t}-${i}`}
              ref={(el) => {
                playerRefs.current[t * VF_TEAM_SIZE + i] = el;
              }}
            >
              <title>{label}</title>
              {i === 0 ? (
                <KeeperSprite skin={look.skin} hair={look.hair} hairStyle={look.hairStyle} />
              ) : (
                <OutfieldSprite
                  jersey={jersey}
                  trim={trim}
                  skin={look.skin}
                  hair={look.hair}
                  hairStyle={look.hairStyle}
                  number={i}
                />
              )}
              <text
                y="45"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill="#fff"
                stroke="#0b1020"
                strokeWidth="3"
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
        <ellipse cy="9" rx="7.5" ry="2.6" fill="#000" fillOpacity="0.35" />
        <circle r="7.6" fill="#fff" stroke="#111" strokeWidth="1.4" />
        <circle r="2.6" fill="#111" />
      </g>

      {/* Skor tabelası */}
      <g>
        <rect x={W / 2 - 74} y="6" width="148" height="34" rx="9" fill="#0f172a" fillOpacity="0.92" stroke="#fbbf24" strokeWidth="1.6" />
        <text ref={scoreRef} x={W / 2 - 10} y="29" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff">
          0 - 0
        </text>
        <text ref={clockRef} x={W / 2 + 48} y="29" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fbbf24">
          0'
        </text>
      </g>
      <g ref={bannerRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 200} y={H / 2 - 32} width="400" height="64" rx="16" fill="#000" fillOpacity="0.72" stroke="#fde047" strokeWidth="2.4" />
        <text ref={bannerText} x={W / 2} y={H / 2 + 10} textAnchor="middle" fontSize="27" fontWeight="900" fill="#fde047">
          GOOOL!
        </text>
      </g>
      <g ref={missRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 175} y={H / 2 - 27} width="350" height="54" rx="13" fill="#000" fillOpacity="0.68" stroke="#f87171" strokeWidth="2.2" />
        <text ref={missText} x={W / 2} y={H / 2 + 9} textAnchor="middle" fontSize="21" fontWeight="800" fill="#f87171">
          ŞUT KAÇTI!
        </text>
      </g>
    </svg>
  );
}
