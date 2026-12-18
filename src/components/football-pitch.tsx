import { useEffect, useId, useMemo, useRef } from "react";

import { VF_TEAM_SIZE, type VfEvent } from "@/lib/vfootball";

// Büyük, tribünlü stadyum sahası. Oyun mantığı oransal (0–1) olduğu için boyut değişse de akış aynı kalır.
const W = 1000;
const H = 640;
const PADX = 66;
const PADY = 82;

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


/* ---------- Piksel karakterler ---------- */
const PX = 3; // bir piksel = 3 SVG birimi
const SKINS = ["#f3c7a0", "#e0a878", "#b9855a", "#8d5a3a"];
const HAIRS = ["#1f1308", "#5b3418", "#d8a84a", "#8b2d12", "#111827"];

/** 10 genişliğinde, 15 yüksekliğinde sprite. H saç, S ten, J forma, j forma çizgisi, P şort, L bacak, B krampon, G eldiven. */
const BODY = [
  "...HHHH...",
  "..HHHHHH..",
  "..HSSSSS..",
  "..SSSSSSS.",
  "...SSSSS..",
  "....SSS...",
  "..JJJJJJ..",
  ".GJJJJJJG.",
  ".GJjjjjJG.",
  "..JJJJJJ..",
  "..PPPPPP..",
  "..PP..PP..",
];
const LEGS_A = ["..LL..LL..", "..LL..LL..", ".BBB..BB..", ];
const LEGS_B = ["..LL..LL..", "..LL..LL..", "..BB..BBB.", ];
// Vuruş/şut pozu: arka bacak kök salmış, ön bacak topa doğru uzanmış kramponla.
const LEGS_KICK = ["..L....LL.", ".LL....BB.", "L......BB.", ];


/** HSL → #rrggbb (her tarayıcıda aynı görünsün diye). */
function hsl(h: number, sat: number, light: number): string {
  const s = sat / 100;
  const l = light / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

type Colors = { jersey: string; jersey2: string; shorts: string; skin: string; hair: string; glove: string };

function spriteRects(rows: string[], c: Colors): { x: number; y: number; w: number; fill: string }[] {
  const map: Record<string, string> = {
    H: c.hair,
    S: c.skin,
    J: c.jersey,
    j: c.jersey2,
    P: c.shorts,
    L: c.skin,
    B: "#0b0b0b",
    G: c.glove,
  };
  const out: { x: number; y: number; w: number; fill: string }[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x] as string;
      if (ch === ".") {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w++;
      out.push({ x, y, w, fill: map[ch] ?? "#fff" });
      x += w;
    }
  });
  return out;
}

function Sprite({ rows, colors }: { rows: string[]; colors: Colors }) {
  return (
    <g shapeRendering="crispEdges">
      {spriteRects([...BODY, ...rows], colors).map((r, i) => (
        <rect key={i} x={r.x * PX - 5 * PX} y={r.y * PX - 15 * PX} width={r.w * PX} height={PX} fill={r.fill} />
      ))}
    </g>
  );
}

const PIXEL_BALL = [
  "..WWW..",
  ".WWKWW.",
  "WWKKKWW",
  "WKKWKKW",
  "WWKKKWW",
  ".WWKWW.",
  "..WWW..",
];

type Pt = { x: number; y: number };
type PhaseKind = "goal" | "miss" | "build";
type Phase = { from: number; to: number; side: "h" | "a"; kind: PhaseKind; pts: Pt[]; shotAt?: number | undefined };

const ease = (t: number) => t * t * (3 - 2 * t);

/** pathPoint ile aynı hesap, ama hangi pas bacağında olunduğunu (segment) ve o bacaktaki ham ilerlemeyi de döner —
 * pas anını (segment başlangıcı) yakalayıp oradaki oyuncuyu "vuruş" pozuna sokmak ve topa kavis vermek için. */
function pathSeg(points: Pt[], t: number): { pos: Pt; idx: number; local: number; segDist: number } {
  const segs = points.length - 1;
  const segT = Math.min(0.999999, Math.max(0, t)) * segs;
  const idx = Math.min(segs - 1, Math.floor(segT));
  const rawLocal = segT - idx;
  const local = ease(rawLocal);
  const a = points[idx] as Pt;
  const b = points[idx + 1] as Pt;
  const segDist = Math.hypot(b.x - a.x, b.y - a.y);
  return { pos: { x: a.x + (b.x - a.x) * local, y: a.y + (b.y - a.y) * local }, idx, local: rawLocal, segDist };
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
    // Top, gerçek pas mesafelerini andırsın diye her adımda önceki şeride yakın bir şeride geçer (koridor/kanat/koridor
    // gibi), tamamen rastgele bir uçtan diğerine sıçramaz; derinlik de düzenli olarak ileri gider.
    const n = 5 + Math.floor(rand() * 3);
    let prevY = 0.42 + rand() * 0.16;
    const pts: Pt[] = [{ x: 0.5, y: prevY }];
    for (let k = 0; k < n; k++) {
      const prog = (k + 1) / n;
      const maxDepth = kind === "build" ? 0.3 : 0.46;
      const depth = 0.08 + prog * maxDepth * (0.7 + rand() * 0.5);
      // Bir sonraki pasın hedefi, bir önceki şeritten en fazla ~0.3 uzağa gidebilir (gerçekçi pas mesafesi).
      const nextY = Math.min(0.86, Math.max(0.14, prevY + (rand() - 0.5) * 0.6));
      prevY = nextY;
      pts.push({ x: 0.5 + dir * Math.min(0.46, depth), y: nextY });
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
  const ballSpinRef = useRef<SVGGElement | null>(null);
  const ballShadowRef = useRef<SVGEllipseElement | null>(null);
  const bannerRef = useRef<SVGGElement | null>(null);
  const bannerText = useRef<SVGTextElement | null>(null);
  const missRef = useRef<SVGGElement | null>(null);
  const missText = useRef<SVGTextElement | null>(null);
  const clockRef = useRef<SVGTextElement | null>(null);
  const scoreRef = useRef<SVGTextElement | null>(null);
  const phases = useMemo(() => buildPhases(seed, strongHome, events), [seed, strongHome, events]);
  const hh = hue(homeId);
  const ah = (hue(awayId) + (Math.abs(hue(awayId) - hh) < 40 ? 120 : 0)) % 360;
  // Top dönüşü (yuvarlanma hızına göre sürekli spin) ve son konum, hız hesaplamak için.
  const spinRef = useRef(0);
  const lastBallPos = useRef<Pt>({ x: 0.5, y: 0.5 });
  // Hangi oyuncu şu an vuruş pozunda, ne zamana kadar (performance.now() damgası).
  const kickerRef = useRef<{ key: number; until: number } | null>(null);
  const lastSegIdx = useRef<number>(-1);

  useEffect(() => {
    let raf = 0;
    const fx = (v: number) => PADX + v * (W - 2 * PADX);
    const fy = (v: number) => PADY + v * (H - 2 * PADY);
    const frame = (now: number) => {
      const min = minute();
      // Koşu animasyonu: iki kare arasında geçiş (yaklaşık saniyede 6 adım).
      const stepB = Math.floor(now / 170) % 2 === 1;
      const kicker = kickerRef.current && kickerRef.current.until > now ? kickerRef.current.key : -1;
      playerRefs.current.forEach((el, key) => {
        if (!el) return;
        const a = el.querySelector<SVGGElement>(".frame-a");
        const b = el.querySelector<SVGGElement>(".frame-b");
        const k = el.querySelector<SVGGElement>(".frame-kick");
        if (key === kicker) {
          if (a) a.style.display = "none";
          if (b) b.style.display = "none";
          if (k) k.style.display = "";
        } else {
          if (a) a.style.display = stepB ? "none" : "";
          if (b) b.style.display = stepB ? "" : "none";
          if (k) k.style.display = "none";
        }
      });
      const cur = phases.find((p) => min >= p.from && min < p.to) ?? phases[phases.length - 1];
      let missNow = false;
      let liftNorm = 0; // topun havadaki yüksekliği (0–1 alan birimi), pas/şut kavisini simüle eder
      if (cur) {
        const prog = Math.min(1, Math.max(0, (min - cur.from) / (cur.to - cur.from)));
        // Top orta sahadan hücum alanına doğru 3-4 pasla ilerler (ease'li, düz bir çizgide değil).
        const seg = pathSeg(cur.pts, prog);
        let { x: bx, y: by } = seg.pos;
        by += Math.sin(now / 280) * 0.012;

        // Pas kavisi: her bacağın ortasında top en yüksek noktada, başında/sonunda yerde — uzun paslarda daha belirgin.
        liftNorm = Math.sin(Math.min(1, Math.max(0, seg.local)) * Math.PI) * Math.min(0.1, 0.03 + seg.segDist * 0.22);

        // Yeni bir pas bacağına girildiğinde: topu atan/karşılayan en yakın oyuncuyu kısa süreliğine vuruş pozuna sok.
        if (seg.idx !== lastSegIdx.current) {
          lastSegIdx.current = seg.idx;
          const teamOffset = cur.side === "h" ? 0 : VF_TEAM_SIZE;
          let bestKey = -1;
          let bestD = Infinity;
          for (let i = 0; i < VF_TEAM_SIZE; i++) {
            const el = playerRefs.current[teamOffset + i];
            if (!el) continue;
            const tr = el.getAttribute("transform") ?? "";
            const m2 = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(tr);
            if (!m2) continue;
            const px = Number(m2[1]);
            const py = Number(m2[2]);
            const d = Math.hypot(px - fx(bx), py - fy(by));
            if (d < bestD) {
              bestD = d;
              bestKey = teamOffset + i;
            }
          }
          if (bestKey >= 0) kickerRef.current = { key: bestKey, until: now + 220 };
        }

        const goalNow = events.find((e) => min >= e.min - 0.6 && min <= e.min + 1.6);
        if (goalNow) {
          // Gol anı: top kesin olarak ağlara gider.
          const gx = goalNow.side === "h" ? 0.985 : 0.015;
          const k = Math.min(1, Math.max(0, (min - (goalNow.min - 0.6)) / 0.9));
          bx = bx + (gx - bx) * k;
          by = by + (0.5 - by) * k;
          liftNorm = Math.sin(Math.min(1, k) * Math.PI) * 0.07; // şutun ağlara giderken çizdiği hafif kavis
        } else if (cur.kind === "miss" && cur.shotAt !== undefined) {
          // Kaçan şut: top kaleye yaklaşır, kaleciye/dışarı çarpıp hızla geri sekiyor.
          const gx = cur.side === "h" ? 0.95 : 0.05;
          const approachStart = cur.shotAt - 0.9;
          if (min >= approachStart && min <= cur.shotAt) {
            const k = Math.min(1, Math.max(0, (min - approachStart) / 0.9));
            bx = bx + (gx - bx) * ease(k);
            liftNorm = Math.sin(Math.min(1, k) * Math.PI) * 0.09; // şut havalanışı
          } else if (min > cur.shotAt && min <= cur.shotAt + 2) {
            const back = cur.side === "h" ? 0.68 : 0.32;
            const k2 = Math.min(1, (min - cur.shotAt) / 2);
            bx = gx + (back - gx) * ease(k2);
            liftNorm = Math.sin(Math.min(1, k2) * Math.PI) * 0.05; // kaleciden/direkten sekme kavisi
            missNow = min <= cur.shotAt + 1.3;
          }
        }

        const ballPxX = fx(bx);
        const ballPxY = fy(by) - liftNorm * (H - 2 * PADY);
        ballRef.current?.setAttribute("transform", `translate(${ballPxX.toFixed(1)} ${ballPxY.toFixed(1)})`);
        // Top hızına göre sürekli dönüş (yuvarlanma/şut dönüşü).
        const dx = bx - lastBallPos.current.x;
        const dy = by - lastBallPos.current.y;
        const speed = Math.hypot(dx, dy);
        spinRef.current = (spinRef.current + speed * 2600) % 360;
        lastBallPos.current = { x: bx, y: by };
        ballSpinRef.current?.setAttribute("transform", `rotate(${spinRef.current.toFixed(1)})`);
        // Gölge zeminde kalır; top havalandıkça gölge küçülüp topla arası açılır (yükseklik hissi).
        if (ballShadowRef.current) {
          const liftPx = liftNorm * (H - 2 * PADY);
          ballShadowRef.current.setAttribute("cy", (liftPx + 9).toFixed(1));
          const shrink = Math.max(0.45, 1 - liftNorm * 3.2);
          ballShadowRef.current.setAttribute("rx", (9 * shrink).toFixed(1));
          ballShadowRef.current.setAttribute("ry", (3 * shrink).toFixed(1));
        }
        // Takımlar topa göre gerçek bir hücum/savunma düzeni kurar: hücum eden taraf hattı ileri iter ve
        // mevkiine göre (defans az, orta saha orta, forvet en çok) topun şeridine yaklaşır; savunan taraf
        // kendi yarı sahasında kompakt kalır. Sadece topa "kaymak" yerine pozisyon alıyor hissi bunu sağlar.
        for (let t = 0; t < 2; t++) {
          const dir = t === 0 ? 1 : -1;
          const isAttacking = (t === 0 && cur.side === "h") || (t === 1 && cur.side === "a");
          // Mevkiye göre ağırlıklar: 0=kaleci, 1-3=defans, 4-5=orta saha, 6=forvet.
          const pushByRole = [0.01, 0.07, 0.07, 0.07, 0.14, 0.14, 0.2];
          const yPullByRole = [0.04, 0.16, 0.16, 0.16, 0.32, 0.32, 0.46];
          FORMATION.forEach(([px, py], i) => {
            const el = playerRefs.current[t * VF_TEAM_SIZE + i];
            if (!el) return;
            const baseX = t === 0 ? px * 0.82 + 0.02 : 1 - (px * 0.82 + 0.02);
            // Hücum eden takım hattı topun derinliğine kadar ileri çıkar; savunan takım hafifçe geri çekilip toparlanır.
            const push = isAttacking ? pushByRole[i]! + Math.max(0, (bx - 0.5) * dir) * 0.22 : -pushByRole[i]! * 0.6;
            const x = Math.min(0.97, Math.max(0.03, baseX + dir * push));
            const yPull = yPullByRole[i]!;
            const toBallY = (by - py) * yPull;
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

  const lines = "#ffffffd9";
  const uid = useId().replace(/:/g, "");
  const crowd = useMemo(() => {
    const rand = seeded(777);
    const shirts = ["#ef4444", "#f8fafc", "#facc15", "#38bdf8", "#a855f7", "#fb923c", "#f472b6", "#4ade80"];
    const mk = (y0: number, rows: number) => {
      const out: { x: number; y: number; c: string; g: number }[] = [];
      for (let row = 0; row < rows; row++) {
        for (let x = 10; x < W - 6; x += 10) {
          out.push({ x: x + (row % 2) * 5, y: y0 + row * 9, c: shirts[Math.floor(rand() * shirts.length)] ?? "#fff", g: Math.floor(rand() * 3) });
        }
      }
      return out;
    };
    return { top: mk(6, 3), bottom: mk(H - 34, 3) };
  }, []);

  /** Oyuncunun renkleri: takım rengi + sırasına göre saç/ten çeşitliliği. */
  const colorsFor = (t: number, i: number): Colors => {
    const h = t === 0 ? hh : ah;
    const gk = i === 0;
    return {
      jersey: gk ? (t === 0 ? "#facc15" : "#a3e635") : hsl(h, 78, 50),
      jersey2: gk ? (t === 0 ? "#ca8a04" : "#65a30d") : hsl(h, 78, 34),
      shorts: gk ? "#111827" : hsl(h, 25, t === 0 ? 92 : 16),
      skin: SKINS[(i * 3 + t * 2) % SKINS.length] as string,
      hair: HAIRS[(i * 2 + t) % HAIRS.length] as string,
      glove: gk ? "#f8fafc" : hsl(h, 78, 50),
    };
  };

  const goalW = 120; // kale genişliği
  const goalD = 30; // kale derinliği (ağ)
  const gy = H / 2 - goalW / 2;
  const ball = PIXEL_BALL.flatMap((row, y) =>
    [...row].map((ch, x) => (ch === "." ? null : { x, y, k: ch === "K" })).filter(Boolean),
  ) as { x: number; y: number; k: boolean }[];

  /** Gerçekçi kale: iki direk, üst direk gölgesi, ağ örgüsü ve yan/arka ağ. */
  const Goal = ({ side }: { side: "l" | "r" }) => {
    const x0 = side === "l" ? PADX - goalD : W - PADX;
    const back = side === "l" ? x0 : x0 + goalD;
    const front = side === "l" ? PADX : W - PADX;
    return (
      <g>
        <rect x={x0} y={gy} width={goalD} height={goalW} fill={`url(#net-${uid})`} />
        <rect x={x0} y={gy} width={goalD} height={goalW} fill="#000" fillOpacity="0.18" />
        {/* arka ve yan ağ */}
        <path d={`M${front} ${gy} L${back} ${gy + 6} L${back} ${gy + goalW - 6} L${front} ${gy + goalW}`} fill="none" stroke="#e2e8f0" strokeOpacity="0.85" strokeWidth="2" />
        <line x1={back} y1={gy + 6} x2={back} y2={gy + goalW - 6} stroke="#e2e8f0" strokeWidth="3" />
        {/* direkler */}
        {[gy, gy + goalW].map((yy) => (
          <g key={yy}>
            <circle cx={front} cy={yy} r="6" fill="#0b1020" fillOpacity="0.45" transform="translate(2 3)" />
            <circle cx={front} cy={yy} r="5.5" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
            <circle cx={front} cy={yy} r="2.2" fill="#ef4444" />
          </g>
        ))}
        {/* üst direk */}
        <line x1={front} y1={gy} x2={front} y2={gy + goalW} stroke="#f8fafc" strokeWidth="3" strokeOpacity="0.9" />
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl" role="img" aria-label="Futbol sahası">
      <defs>
        <pattern id={`stripes-${uid}`} width="100" height={H} patternUnits="userSpaceOnUse">
          <rect width="50" height={H} fill="#15803d" />
          <rect x="50" width="50" height={H} fill="#16a34a" />
        </pattern>
        <pattern id={`net-${uid}`} width="7" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 0H7M0 0V7" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.9" />
        </pattern>
        <radialGradient id={`flood-${uid}`} cx="50%" cy="50%" r="62%">
          <stop offset="60%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.5" />
        </radialGradient>
        <style>{`
          @keyframes cheer-a-${uid}{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
          @keyframes cheer-b-${uid}{0%,100%{transform:translateY(-2px)}50%{transform:translateY(0)}}
          .c0-${uid}{animation:cheer-a-${uid} .7s ease-in-out infinite}
          .c1-${uid}{animation:cheer-b-${uid} .55s ease-in-out infinite}
          .c2-${uid}{animation:cheer-a-${uid} .9s ease-in-out infinite}
          @media (prefers-reduced-motion: reduce){.c0-${uid},.c1-${uid},.c2-${uid}{animation:none}}
        `}</style>
      </defs>

      {/* Tribünler */}
      <rect width={W} height={H} fill="#0b1020" />
      <rect y="0" width={W} height="46" fill="#1e293b" />
      <rect y={H - 46} width={W} height="46" fill="#1e293b" />
      {(["top", "bottom"] as const).flatMap((side) =>
        crowd[side].map((c, i) => <circle key={`${side}${i}`} cx={c.x} cy={c.y + 3} r="3.6" fill={c.c} className={`c${c.g}-${uid}`} />),
      )}

      {/* Çim */}
      <rect x="0" y="46" width={W} height={H - 92} fill={`url(#stripes-${uid})`} />

      {/* Reklam panoları */}
      {[PADY - 26, H - PADY + 14].flatMap((yy, row) =>
        Array.from({ length: 9 }, (_, k) => (
          <g key={`${row}-${k}`}>
            <rect x={PADX + k * 98 + 4} y={yy} width="92" height="12" fill={k % 2 === 0 ? "#b91c1c" : "#0e7490"} />
            <text x={PADX + k * 98 + 50} y={yy + 9.4} textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fff" letterSpacing="1">
              RTFL ARENA
            </text>
          </g>
        )),
      )}

      {/* Saha çizgileri */}
      <g fill="none" stroke={lines} strokeWidth="2.6">
        <rect x={PADX} y={PADY} width={W - 2 * PADX} height={H - 2 * PADY} />
        <line x1={W / 2} y1={PADY} x2={W / 2} y2={H - PADY} />
        <circle cx={W / 2} cy={H / 2} r="68" />
        <rect x={PADX} y={H / 2 - 130} width="150" height="260" />
        <rect x={PADX} y={H / 2 - 62} width="54" height="124" />
        <rect x={W - PADX - 150} y={H / 2 - 130} width="150" height="260" />
        <rect x={W - PADX - 54} y={H / 2 - 62} width="54" height="124" />
        <path d={`M${PADX + 150} ${H / 2 - 50} A68 68 0 0 1 ${PADX + 150} ${H / 2 + 50}`} />
        <path d={`M${W - PADX - 150} ${H / 2 - 50} A68 68 0 0 0 ${W - PADX - 150} ${H / 2 + 50}`} />
        <path d={`M${PADX} ${PADY + 14} A14 14 0 0 0 ${PADX + 14} ${PADY}`} />
        <path d={`M${W - PADX} ${PADY + 14} A14 14 0 0 1 ${W - PADX - 14} ${PADY}`} />
        <path d={`M${PADX} ${H - PADY - 14} A14 14 0 0 1 ${PADX + 14} ${H - PADY}`} />
        <path d={`M${W - PADX} ${H - PADY - 14} A14 14 0 0 0 ${W - PADX - 14} ${H - PADY}`} />
      </g>
      <circle cx={W / 2} cy={H / 2} r="3.4" fill={lines} />
      <circle cx={PADX + 104} cy={H / 2} r="3" fill={lines} />
      <circle cx={W - PADX - 104} cy={H / 2} r="3" fill={lines} />

      <Goal side="l" />
      <Goal side="r" />
      <rect width={W} height={H} fill={`url(#flood-${uid})`} pointerEvents="none" />

      {/* Piksel oyuncular */}
      {[0, 1].flatMap((t) =>
        FORMATION.map((_, i) => {
          const roster = t === 0 ? homePlayers : awayPlayers;
          const label = roster?.[i] ?? `Oyuncu ${i + 1}`;
          const colors = colorsFor(t, i);
          return (
            <g
              key={`${t}-${i}`}
              ref={(el) => {
                playerRefs.current[t * VF_TEAM_SIZE + i] = el;
              }}
            >
              <title>{label}</title>
              <ellipse cy="2" rx="15" ry="5" fill="#000" fillOpacity="0.3" />
              <g className="frame-a">
                <Sprite rows={LEGS_A} colors={colors} />
              </g>
              <g className="frame-b" style={{ display: "none" }}>
                <Sprite rows={LEGS_B} colors={colors} />
              </g>
              <g className="frame-kick" style={{ display: "none" }}>
                <Sprite rows={LEGS_KICK} colors={colors} />
              </g>
              {[true, false].map((outline) => (
                <text
                  key={outline ? "o" : "f"}
                  y="20"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="800"
                  fill={outline ? "none" : "#fff"}
                  stroke={outline ? "#0b1020" : "none"}
                  strokeWidth={outline ? 3.2 : undefined}
                  strokeLinejoin="round"
                  style={{ pointerEvents: "none" }}
                >
                  {label}
                </text>
              ))}
            </g>
          );
        }),
      )}

      {/* Piksel top: gölge zeminde sabit kalır, top kendi grubunda yükselir/döner (pas-şut kavisi + yuvarlanma dönüşü). */}
      <g ref={ballRef}>
        <ellipse ref={ballShadowRef} cx="0" cy="9" rx="9" ry="3" fill="#000" fillOpacity="0.35" />
        <g ref={ballSpinRef} shapeRendering="crispEdges">
          {ball.map((b, i) => (
            <rect key={i} x={b.x * 2.6 - 9.1} y={b.y * 2.6 - 9.1} width="2.6" height="2.6" fill={b.k ? "#111" : "#fff"} />
          ))}
        </g>
      </g>

      {/* Skor tabelası */}
      <g>
        <rect x={W / 2 - 90} y="6" width="180" height="34" rx="9" fill="#0f172a" fillOpacity="0.95" stroke="#fbbf24" strokeWidth="1.8" />
        <text ref={scoreRef} x={W / 2 - 14} y="30" textAnchor="middle" fontSize="22" fontWeight="800" fill="#fff">
          0 - 0
        </text>
        <text ref={clockRef} x={W / 2 + 58} y="30" textAnchor="middle" fontSize="16" fontWeight="700" fill="#fbbf24">
          0'
        </text>
      </g>
      <g ref={bannerRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 230} y={H / 2 - 36} width="460" height="72" rx="16" fill="#000" fillOpacity="0.74" stroke="#fde047" strokeWidth="2.4" />
        <text ref={bannerText} x={W / 2} y={H / 2 + 11} textAnchor="middle" fontSize="30" fontWeight="900" fill="#fde047">
          GOOOL!
        </text>
      </g>
      <g ref={missRef} style={{ opacity: 0, transition: "opacity .2s" }}>
        <rect x={W / 2 - 200} y={H / 2 - 30} width="400" height="60" rx="14" fill="#000" fillOpacity="0.7" stroke="#f87171" strokeWidth="2.2" />
        <text ref={missText} x={W / 2} y={H / 2 + 9} textAnchor="middle" fontSize="23" fontWeight="800" fill="#f87171">
          ŞUT KAÇTI!
        </text>
      </g>
    </svg>
  );
}
