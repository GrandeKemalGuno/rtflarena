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
export function CouponCard({ coupon: c, playerName }: { coupon: CouponDTO; playerName?: string }) {
  return (
    <li className="rounded-md bg-secondary p-3 text-sm">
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
    </li>
  );
}
