import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import banner from "@/assets/rtfl-bet-banner.jpg.asset.json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getViewer, login } from "@/lib/bet.functions";

export const Route = createFileRoute("/giris")({
  loader: async () => {
    const viewer = await getViewer();
    if (viewer) throw redirect({ to: "/" });
    return null;
  },
  head: () => ({
    meta: [
      { title: "Giriş — RTFL Bet" },
      { name: "description", content: "RTFL Bet'e isminle ve sana verilen kodla gir." },
      { property: "og:title", content: "Giriş — RTFL Bet" },
      { property: "og:description", content: "RTFL Bet'e isminle ve sana verilen kodla gir." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const router = useRouter();
  const doLogin = useServerFn(login);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The button stays off until the page is interactive, so the code is never sent by a plain browser submit.
  const [ready, setReady] = useState(false);
  const [asAdmin, setAsAdmin] = useState(false);
  useEffect(() => setReady(true), []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const code = String(form.get("code") ?? "");
    if (name.length < 2) {
      setError("İsmin en az 2 harf olmalı.");
      return;
    }
    if (!code) {
      setError("Kodu gir.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await doLogin({ data: { name, code, asAdmin } });
      if (res.ok) await router.navigate({ to: "/", replace: true });
      else setError(res.error);
    } catch {
      setError("Giriş yapılamadı, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <img
        src={banner.url}
        alt=""
        className="absolute inset-0 size-full object-cover"
        aria-hidden="true"
      />
      <div className="absolute inset-0 bg-scrim" aria-hidden="true" />
      <div className="relative w-full max-w-sm overflow-hidden rounded-lg border border-accent/60 bg-card shadow-gold">
        <div className="kilim-border" />
        <form onSubmit={onSubmit} method="post" className="space-y-5 p-6" noValidate>
          <div className="text-center">
            <h1 className="text-3xl text-accent">RTFL BET</h1>
            <p className="mt-2 text-sm font-semibold uppercase tracking-wide text-foreground">
              Arkadaşlar arasındadır
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {asAdmin
                ? "Yönetici girişi: ismini ve yönetici kodunu yaz."
                : "İsmini ve sana verilen kodu yaz, kaydın açılsın. Herkes 1000 puanla başlar."}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="name">İsim</Label>
            <Input id="name" name="name" autoComplete="nickname" maxLength={24} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="code">{asAdmin ? "Yönetici kodu" : "Giriş kodu"}</Label>
            <Input id="code" name="code" type="password" autoComplete="current-password" required />
          </div>
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" size="lg" disabled={busy || !ready}>
            {busy ? "Giriliyor…" : asAdmin ? "Yönetici olarak gir" : "Kayıt ol"}
          </Button>
          <div className="border-t border-border pt-4 text-center">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => {
                setAsAdmin((v) => !v);
                setError(null);
              }}
            >
              {asAdmin ? "Üye kaydına dön" : "Yönetici girişi"}
            </Button>
          </div>
        </form>
        <div className="kilim-border" />
      </div>
    </main>
  );
}
