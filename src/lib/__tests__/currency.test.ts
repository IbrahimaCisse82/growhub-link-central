import { describe, expect, it } from "vitest";
import { toXof, convertFromXof, fixedXofRate, formatMoney, formatMoneyByCurrency, sumByCurrency, XOF_PER_EUR } from "@/lib/currency";

const nbsp = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

describe("currency", () => {
  it("ne connaît que les taux fixes XOF et EUR", () => {
    expect(fixedXofRate("XOF")).toBe(1);
    expect(fixedXofRate("eur")).toBe(XOF_PER_EUR);
    expect(fixedXofRate("USD")).toBeNull();
    expect(fixedXofRate(undefined)).toBeNull();
  });

  it("convertit le modèle FCFA dans la devise du projet", () => {
    expect(convertFromXof(2_420_340_000, 1)).toBe(2_420_340_000);
    expect(convertFromXof(655_957, XOF_PER_EUR)).toBe(1000);
    expect(convertFromXof(600_000, 600)).toBe(1000);
    expect(() => convertFromXof(1000, 0)).toThrow();
  });

  it("affiche le montant avec sa propre devise", () => {
    expect(nbsp(formatMoney(4_577_460, "USD"))).toBe("4 577 460 USD");
    expect(nbsp(formatMoney(2_420_340_000, "xof"))).toBe("2 420 340 000 XOF");
  });

  it("n'additionne jamais des devises différentes", () => {
    const totals = sumByCurrency(
      [{ a: 4_577_460, c: "USD" }, { a: 1_000, c: "XOF" }, { a: 500, c: "USD" }],
      (i) => i.a, (i) => i.c,
    );
    expect(totals).toEqual({ USD: 4_577_960, XOF: 1_000 });
    expect(nbsp(formatMoneyByCurrency(totals))).toBe("4 577 960 USD · 1 000 XOF");
    expect(formatMoneyByCurrency({})).toBe("0");
  });
});

describe("toXof", () => {
  it("convertit au taux de la convention, sinon à la parité fixe", () => {
    expect(toXof(1000, "USD", 600)).toBe(600000);
    expect(toXof(1000, "EUR")).toBe(655957);
    expect(toXof(1000, "XOF")).toBe(1000);
    expect(toXof(1000, null)).toBe(1000);
  });
  it("refuse de deviner un taux inconnu", () => {
    expect(toXof(1000, "USD")).toBeNull();
  });
});
