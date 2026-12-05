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
      { title: "Giriş — RTFL Arena" },
      { name: "description", content: "RTFL Arena: RTFL oyuncuları için ücretsiz tahmin simülasyonu. Gerçek para yok." },
      { property: "og:title", content: "Giriş — RTFL Arena" },
      { property: "og:description", content: "RTFL Arena: RTFL oyuncuları için ücretsiz tahmin simülasyonu. Gerçek para yok." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

type Mode = "register" | "login" | "admin";

const COPY: Record<Mode, { intro: string; button: string }> = {
  register: {
    intro: "İsmini yaz, kendine bir şifre belirle ve yöneticiden aldığın davet kodunu gir. Herkes 1000 puanla başlar.",
    button: "Kayıt ol",
  },
  login: { intro: "Kayıt olurken yazdığın isim ve şifreyle gir.", button: "Giriş yap" },
  admin: { intro: "Yönetici girişi: ismini ve yönetici kodunu yaz.", button: "Yönetici olarak gir" },
};

function LoginPage() {
  const router = useRouter();
  const doLogin = useServerFn(login);
  const [mode, setMode] = useState<Mode>("register");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The button stays off until the page is interactive, so nothing is sent by a plain browser submit.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const code = String(form.get("code") ?? "");
    if (name.length < 2) {
      setError("İsmin en az 2 harf olmalı.");
      return;
    }
    if (mode === "register" && password.length < 4) {
      setError("Şifren en az 4 karakter olmalı.");
      return;
    }
    if (mode === "login" && !password) {
      setError("Şifreni yaz.");
      return;
    }
    if (mode !== "login" && !code) {
      setError(mode === "admin" ? "Yönetici kodunu yaz." : "Davet kodunu yaz.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await doLogin({
        data:
          mode === "register"
            ? { mode, name, password, code }
            : mode === "login"
              ? { mode, name, password }
              : { mode, name, code },
      });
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
            <h1 className="text-3xl text-accent">RTFL ARENA</h1>
            <p className="mt-2 text-sm font-semibold uppercase tracking-wide text-foreground">
              Arkadaşlar arasındadır
            </p>
          </div>
          {mode !== "admin" && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={mode === "register" ? "default" : "secondary"}
                aria-pressed={mode === "register"}
                onClick={() => switchMode("register")}
              >
                Kayıt ol
              </Button>
              <Button
                type="button"
                variant={mode === "login" ? "default" : "secondary"}
                aria-pressed={mode === "login"}
                onClick={() => switchMode("login")}
              >
                Giriş yap
              </Button>
            </div>
          )}
          <div role="note" className="rounded-md border-2 border-accent bg-accent/10 p-3 text-center">
            <p className="text-sm font-bold uppercase tracking-wide text-accent">Uyarı</p>
            <p className="mt-1 text-sm font-medium text-foreground">
              Bu platform, RTFL Roblox oyunu oyuncuları için hazırlanmış tamamen ücretsiz bir tahmin simülasyonudur. Gerçek para, Robux veya maddi değeri olan hiçbir ödül kazanılmaz ve kaybedilmez.
            </p>
          </div>
          <p className="text-center text-sm text-muted-foreground">{COPY[mode].intro}</p>
          <div className="space-y-2">
            <Label htmlFor="name">İsim</Label>
            <Input id="name" name="name" autoComplete="username" maxLength={24} required />
          </div>
          {mode !== "admin" && (
            <div className="space-y-2">
              <Label htmlFor="password">
                {mode === "register" ? "Şifre (kendin belirle)" : "Şifre"}
              </Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                maxLength={100}
                required
              />
            </div>
          )}
          {mode !== "login" && (
            <div className="space-y-2">
              <Label htmlFor="code">{mode === "admin" ? "Yönetici kodu" : "Davet kodu"}</Label>
              <Input id="code" name="code" type="password" autoComplete="off" required />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" size="lg" disabled={busy || !ready}>
            {busy ? "Bekle…" : COPY[mode].button}
          </Button>
          <div className="border-t border-border pt-4 text-center">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => switchMode(mode === "admin" ? "register" : "admin")}
            >
              {mode === "admin" ? "Üye kaydına dön" : "Yönetici girişi"}
            </Button>
          </div>
        </form>
        <div className="kilim-border" />
      </div>
    </main>
  );
}
