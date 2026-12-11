import { Share2 } from "lucide-react";
import { toast } from "sonner";

import type { CouponDTO, CouponStatus } from "@/lib/bet.functions";
import { formatKickoff, formatOdd, formatPoints } from "@/lib/format";
import { optionLabel } from "@/lib/markets";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<CouponStatus, string> = {
  pending: "Bekliyor",
  won: "Kazandı",
  lost: "Kaybetti",
  void: "İade",
};

const STATUS_CLASS: Record<CouponStatus, string> = {
  pending: "text-muted-foreground",
  won: "text-accent",
  lost: "text-destructive",
  void: "text-muted-foreground",
};

/** Gönderilmiş bir tahmin listesi. playerName verilirse kimin gönderdiği de yazılır. */
export function CouponCard({
  coupon: c,
  playerName,
  shareable = false,
}: {
  coupon: CouponDTO;
  playerName?: string;
  shareable?: boolean;
}) {
  return (
    <li className="match-card p-3 text-sm">
      {playerName !== undefined && (
        <p className="mb-1 flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate font-semibold text-foreground">{playerName}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{formatKickoff(c.createdAt)}</span>
        </p>
      )}
      <div className="flex items-center justify-between">
        <span className={cn("font-bold", STATUS_CLASS[c.status])}>{STATUS_LABEL[c.status]}</span>
        <span className="text-muted-foreground">
          {formatPoints(c.stake)} puan × {formatOdd(c.totalOdds)}x
        </span>
      </div>
      <ul className="mt-2 space-y-1">
        {c.selections.map((s) => (
          <li key={s.id} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              {s.homeName} – {s.awayName}
              <span className="text-muted-foreground"> · {optionLabel(s.marketKey, [], s.label)}</span>
            </span>
            <span className={cn("shrink-0 font-semibold", STATUS_CLASS[s.status])}>
              {s.status === "void" ? "İptal" : `${formatOdd(s.odd)}x`}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-right text-muted-foreground">
        {c.status === "pending"
          ? `Kazanılacak Puan ${formatPoints(c.stake * c.totalOdds)}`
          : c.status === "lost"
            ? "Puan kazanılmadı"
            : `+${formatPoints(c.payout)} puan`}
      </p>
      {shareable && (
        <button
          type="button"
          onClick={() => void shareCoupon(c)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-xs font-semibold transition-colors hover:border-primary/70 hover:bg-primary/10"
        >
          <Share2 className="size-3.5" aria-hidden /> Kuponu paylaş
        </button>
      )}
    </li>
  );
}

async function shareCoupon(c: CouponDTO) {
  const url = `${window.location.origin}/kupon/${c.id}`;
  const lines = c.selections.map((s) => `• ${s.homeName} – ${s.awayName}: ${optionLabel(s.marketKey, [], s.label)} (${formatOdd(s.odd)}x)`);
  const text = `RTFL Arena kuponum (${formatOdd(c.totalOdds)}x)\n${lines.join("\n")}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: "RTFL Arena kuponu", text, url });
      return;
    } catch {
      // kullanıcı paylaşımı kapattı; kopyalamaya geç
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    toast.success("Kupon linki kopyalandı, WhatsApp'a yapıştırabilirsin.");
  } catch {
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener");
  }
}
