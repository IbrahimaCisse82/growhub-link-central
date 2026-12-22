import { describe, it, expect } from "vitest";
import { committedAmount } from "./disbursements";

describe("committedAmount", () => {
  it("tranche en attente : montant demandé même si reçu = 0", () => {
    expect(committedAmount({ status: "pending", amount_requested: 40000, amount_received: 0 })).toBe(40000);
  });
  it("tranche reçue : montant reçu", () => {
    expect(committedAmount({ status: "received", amount_requested: 20000, amount_received: 18000 })).toBe(18000);
  });
  it("tranche rejetée : rien d'engagé", () => {
    expect(committedAmount({ status: "rejected", amount_requested: 5000 })).toBe(0);
  });
});
