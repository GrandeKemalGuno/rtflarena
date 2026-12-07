import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LogOut } from "lucide-react";

import banner from "@/assets/rtfl-bet-kadro.png.asset.json";
import { Gems } from "@/components/gems";
import { Button } from "@/components/ui/button";
import type { Viewer } from "@/lib/bet.functions";
import { logout } from "@/lib/bet.functions";

const tabClass =
  "shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground";
const activeTab = { className: "bg-secondary text-foreground" };

/** Üst menü. showBanner verilirse menünün altında kadro görseli de çıkar. */
export function SiteHeader({ viewer, showBanner = false }: { viewer: Viewer; showBanner?: boolean }) {
  const router = useRouter();
  const doLogout = useServerFn(logout);

  async function handleLogout() {
    await doLogout();
    await router.navigate({ to: "/giris", replace: true });
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-accent/30 bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <Link to="/" aria-label="RTFL Arena ana sayfa" className="font-display text-xl tracking-wide">
            RTFL <span className="text-accent">ARENA</span>
          </Link>
          <nav
            aria-label="Ana menü"
            className="order-last -mx-1 flex w-full gap-1 overflow-x-auto px-1 sm:order-none sm:mx-0 sm:w-auto sm:px-0"
          >
            <Link to="/" activeOptions={{ exact: true }} activeProps={activeTab} className={tabClass}>
              Maçlar
            </Link>
            <Link to="/tahminlerim" activeProps={activeTab} className={tabClass}>
              Tahminlerim
            </Link>
            <Link to="/puan-durumu" activeProps={activeTab} className={tabClass}>
              Puan Durumu
            </Link>
            <Link to="/arsiv" activeProps={activeTab} className={tabClass}>
              Arşiv
            </Link>
            {viewer.isAdmin && (
              <Link to="/yonetim" activeProps={activeTab} className={`${tabClass} text-accent`}>
                Yönetim
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <p className="rounded-md border border-gem/60 bg-gem/10 px-2.5 py-1 text-sm font-bold">
              <Gems value={viewer.balance} />
            </p>
            <span className="hidden max-w-32 truncate text-sm text-muted-foreground sm:inline">
              {viewer.name}
            </span>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut /> Çıkış
            </Button>
          </div>
        </div>
      </header>
      {showBanner && (
        <>
          <img
            src={banner.url}
            alt="RTFL Arena kadrosu"
            width={1920}
            height={1080}
            className="block aspect-[1920/840] w-full object-cover object-[50%_55%]"
          />
          <div className="kilim-border" />
        </>
      )}
    </>
  );
}
