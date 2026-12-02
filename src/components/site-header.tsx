import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Coins, LogOut, Settings, Trophy } from "lucide-react";

import banner from "@/assets/rtfl-bet-banner.jpg.asset.json";
import { Button } from "@/components/ui/button";
import type { Viewer } from "@/lib/bet.functions";
import { logout } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";

export function SiteHeader({ viewer, page }: { viewer: Viewer; page: "home" | "admin" }) {
  const router = useRouter();
  const doLogout = useServerFn(logout);

  async function handleLogout() {
    await doLogout();
    await router.navigate({ to: "/giris", replace: true });
  }

  return (
    <header>
      <Link
        to="/"
        aria-label="RTFL Bet ana sayfa"
        className="relative block h-40 overflow-hidden sm:h-56 md:h-72"
      >
        <img
          src={banner.url}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 size-full scale-110 object-cover blur-md"
        />
        <img src={banner.url} alt="RTFL Bet" className="relative mx-auto h-full object-contain" />
      </Link>
      <div className="kilim-border" />
      <div className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <p className="mr-auto text-sm text-muted-foreground">
            Hoş geldin, <span className="font-semibold text-foreground">{viewer.name}</span>
          </p>
          <p className="flex items-center gap-1.5 rounded-md border border-accent/50 px-3 py-1.5 text-sm font-semibold text-accent">
            <Coins className="size-4" aria-hidden="true" />
            {formatPoints(viewer.balance)} puan
          </p>
          {viewer.isAdmin &&
            (page === "home" ? (
              <Button asChild variant="secondary" size="sm">
                <Link to="/yonetim">
                  <Settings /> Yönetim
                </Link>
              </Button>
            ) : (
              <Button asChild variant="secondary" size="sm">
                <Link to="/">
                  <Trophy /> Maçlar
                </Link>
              </Button>
            ))}
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut /> Çıkış
          </Button>
        </div>
      </div>
    </header>
  );
}
