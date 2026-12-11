import { createFileRoute, Link } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getViewer } from "@/lib/bet.functions";

export const Route = createFileRoute("/nasil-oynanir")({
  loader: () => getViewer(),
  head: () => ({
    meta: [
      { title: "Nasıl oynanır? — RTFL Arena" },
      { name: "description", content: "RTFL Arena kuralları: puanlar, çarpanlar ve tahminlerin sonuçlanması." },
      { property: "og:title", content: "Nasıl oynanır? — RTFL Arena" },
      { property: "og:description", content: "RTFL Arena kuralları: puanlar, çarpanlar ve tahminlerin sonuçlanması." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RulesPage,
});

const STEPS = [
  {
    icon: "🎁",
    title: "1000 puanla başla",
    text: "Kayıt olan herkese 1000 puan verilir. Puanlar sanaldır; gerçek para yoktur, bu arkadaşlar arası bir simülasyondur.",
  },
  {
    icon: "⚽",
    title: "Tahminini seç",
    text: "Maç kartlarındaki seçeneklere dokun: maç sonucu (1 / X / 2), alt-üst, karşılıklı gol ya da ekstra tahminler. Her maçtan bir seçenek seçebilirsin.",
  },
  {
    icon: "✖️",
    title: "Çarpanlar çarpılır",
    text: "Birden fazla maç seçersen çarpanları çarpılır. Örneğin 2.00x ve 1.50x seçersen toplam çarpan 3.00x olur. Kazanılacak puan = kullanılacak puan × toplam çarpan.",
  },
  {
    icon: "✅",
    title: "Hepsi tutmalı",
    text: "Listenin kazanması için içindeki tüm tahminlerin tutması gerekir. Biri bile tutmazsa liste kaybeder ve kullandığın puan gider.",
  },
  {
    icon: "⏰",
    title: "Maç başlayınca kapanır",
    text: "Tahminler maç başlayana kadar açıktır. Gönderilen tahmin geri alınamaz, o yüzden göndermeden önce son bir kontrol yap.",
  },
  {
    icon: "↩️",
    title: "İptal edilen maç",
    text: "Bir maç iptal edilirse (FFT) o maçla ilgili puanlar iade edilir.",
  },
  {
    icon: "🏆",
    title: "Zirveye oyna",
    text: "Puan Durumu genel sıralamayı, Haftanın Kralı son 7 günü gösterir. Seri yapanlar ve yüksek oran tutturanlar rozet kazanır.",
  },
];

function RulesPage() {
  const viewer = Route.useLoaderData();
  return (
    <div className="min-h-screen pb-10">
      {viewer && <SiteHeader viewer={viewer} />}
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Kurallar</p>
          <h1 className="text-3xl">Nasıl oynanır?</h1>
        </div>
        <ol className="space-y-3">
          {STEPS.map((s) => (
            <li key={s.title} className="match-card flex gap-4 p-4">
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-xl">
                {s.icon}
              </span>
              <div>
                <h2 className="text-base">{s.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <Button asChild size="lg" className="w-full">
          <Link to={viewer ? "/" : "/giris"}>{viewer ? "Maçlara git" : "Giriş yap"}</Link>
        </Button>
      </main>
    </div>
  );
}
