import { useState } from "react";

import { avatarUrl } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/** Profil fotoğrafı; yoksa ismin baş harfi. */
export function AvatarImage({
  id,
  name,
  className,
  version,
}: {
  id: string;
  name: string;
  className?: string | undefined;
  version?: number | undefined;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = avatarUrl(id, version);
  if (failed === src) {
    return (
      <span
        aria-hidden
        className={cn(
          "grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-chart-3 font-display text-primary-foreground",
          className,
        )}
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(src)}
      className={cn("shrink-0 rounded-full border border-border object-cover", className)}
    />
  );
}
