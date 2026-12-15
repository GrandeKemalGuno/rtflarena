import { Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LogOut } from "lucide-react";

import banner from "@/assets/rtfl-bet-kadro.png.asset.json";
import { Gems } from "@/components/gems";
import { AvatarImage } from "@/components/avatar-image";
import { Button } from "@/components/ui/button";
import type { Viewer } from "@/lib/bet.functions";
import { logout } from "@/lib/bet.functions";

const tabClass =
  "shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground";
const activeTab = { className: "bg-secondary text-foreground" };

/** Üst menü. showBanner verilirse menünün altında kadro görseli de çıkar. */
export function SiteHeader({ viewer, showBanner = false }: { viewer?: Viewer; showBanner?: boolean }) {
  const router = useRouter();
  const doLogout = useServerFn(logout);

  async function handleLogout() {
    await doLogout();
    await router.navigate({ to: "/giris", replace: true });
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-background/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <Link to="/" aria-label="RTFL Arena ana sayfa" className="flex items-center gap-2 font-display text-lg tracking-wide">
            <img src="/logo.png" alt="" width={36} height={36} className="size-9 drop-shadow-[0_0_10px_rgba(255,40,40,0.35)]" />
            <span>
              RTFL{" "}
              <span className="bg-gradient-to-r from-primary to-chart-3 bg-clip-text text-transparent">ARENA</span>
            </span>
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
            <Link to="/cark" activeProps={activeTab} className={tabClass}>
              🎡 Çark
            </Link>
            <Link to="/canli-yaris" activeProps={activeTab} className={tabClass}>
              🔴 Canlı Yarış
            </Link>
            <Link to="/sanal-futbol" activeProps={activeTab} className={tabClass}>
              ⚽ Sanal Futbol
            </Link>
            <Link to="/nasil-oynanir" activeProps={activeTab} className={tabClass}>
              Kurallar
            </Link>
            {viewer?.isAdmin && (
              <Link to="/yonetim" activeProps={activeTab} className={`${tabClass} text-accent`}>
                Yönetim
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {viewer && (
              <>
                <p className="rounded-md border border-gem/60 bg-gem/10 px-2.5 py-1 text-sm font-bold">
                  <Gems value={viewer.balance} />
                </p>
                {viewer.isAdmin ? (
                  <span className="hidden max-w-32 truncate text-sm text-muted-foreground sm:inline">{viewer.name}</span>
                ) : (
                  <Link
                    to="/oyuncu/$id"
                    params={{ id: viewer.id }}
                    title="Profilim"
                    className="flex items-center gap-2 rounded-full text-sm text-muted-foreground hover:text-foreground"
                  >
                    <AvatarImage id={viewer.id} name={viewer.name} className="size-8 text-xs" />
                    <span className="hidden max-w-32 truncate sm:inline">{viewer.name}</span>
                  </Link>
                )}
                <Button variant="ghost" size="sm" onClick={handleLogout}>
                  <LogOut /> Çıkış
                </Button>
              </>
            )}
          </div>
        </div>
      </header>
      {showBanner && (
        <div className="mx-auto max-w-6xl px-4 pt-5">
          <div className="match-card relative overflow-hidden">
            <img
              src={banner.url}
              alt="RTFL Arena kadrosu"
              width={1920}
              height={1080}
              className="block aspect-[1920/700] w-full object-cover object-[50%_55%] opacity-90"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-primary/20 via-transparent to-chart-3/25 mix-blend-overlay" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary">Maç tahmin arenası</p>
                <p className="font-display text-2xl leading-tight sm:text-4xl">
                  RTFL{" "}
                  <span className="bg-gradient-to-r from-primary to-chart-3 bg-clip-text text-transparent">ARENA</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
