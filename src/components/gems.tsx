import { Gem } from "lucide-react";

import { formatPoints } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Elmas miktarı: yeşil elmas simgesi + sayı. */
export function Gems({
  value,
  prefix = "",
  className,
}: {
  value: number;
  prefix?: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", className)}>
      <Gem className="size-[1em] shrink-0 text-gem" aria-hidden="true" />
      <span>
        {prefix}
        {formatPoints(value)}
      </span>
      <span className="sr-only"> elmas</span>
    </span>
  );
}
