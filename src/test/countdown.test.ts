import { describe, expect, it } from "vitest";

import { countdownParts } from "@/lib/format";

describe("maç geri sayımı", () => {
  const kickoff = "2026-12-05T17:00:00.000Z";
  const at = (iso: string) => new Date(iso).getTime();

  it("kalan süreyi gün, saat, dakika ve saniyeye böler", () => {
    expect(countdownParts(kickoff, at("2026-12-03T14:58:57.000Z"))).toEqual({
      days: 2,
      hours: 2,
      minutes: 1,
      seconds: 3,
    });
  });

  it("maç başlayınca geri sayım biter", () => {
    expect(countdownParts(kickoff, at(kickoff))).toBeNull();
    expect(countdownParts(kickoff, at("2026-12-05T18:00:00.000Z"))).toBeNull();
  });
});
