import { describe, expect, it } from "vitest";

import { parseOdd, potentialWin, totalOdds, winningKeys } from "@/lib/markets";

describe("kupon hesabı", () => {
  it("toplam oran seçilen oranların çarpımıdır", () => {
    expect(totalOdds([1.5, 2])).toBe(3);
    expect(totalOdds([1.85, 2.1, 1.4])).toBe(5.44);
  });

  it("olası kazanç miktar × toplam orandır", () => {
    expect(potentialWin(100, [1.5, 2])).toBe(300);
    expect(potentialWin(0, [1.5, 2])).toBe(0);
  });

  it("virgüllü oranı kabul eder, 1.01 altını reddeder", () => {
    expect(parseOdd("2,50")).toBe(2.5);
    expect(parseOdd("1.00")).toBeNull();
    expect(parseOdd("abc")).toBeNull();
  });
});

describe("maç sonucu", () => {
  it("2 gollü maçta 2.5 alt, 3 gollü maçta 2.5 üst kazanır", () => {
    expect(winningKeys(1, 1)).toContain("a25");
    expect(winningKeys(1, 1)).not.toContain("u25");
    expect(winningKeys(2, 1)).toContain("u25");
    expect(winningKeys(2, 1)).not.toContain("a25");
  });

  it("maç sonucu ve karşılıklı gol skora göre belirlenir", () => {
    expect(winningKeys(2, 0)).toEqual(["ms1", "u15", "a25", "a35", "kgy"]);
    expect(winningKeys(1, 1)).toEqual(["msx", "u15", "a25", "a35", "kgv"]);
    expect(winningKeys(0, 4)).toEqual(["ms2", "u15", "u25", "u35", "kgy"]);
  });
});
