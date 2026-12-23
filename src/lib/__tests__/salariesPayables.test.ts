import { describe, expect, it } from "vitest";
import { salariesPayables } from "@/lib/hrLegal";

const emps = [{ id: "a" }, { id: "b" }, { id: "c" }];
const sorties = [
  { employee_id: "a", date_sortie: "2027-01-31", dernier_mois_paye: true },   // payé par la paie de janvier
  { employee_id: "b", date_sortie: "2027-01-15", dernier_mois_paye: false },  // janvier couvert par le STC
];
const ids = (m: number, a: number) => salariesPayables(emps, sorties, m, a).map(e => e.id);

describe("Salariés à payer après une sortie", () => {
  it("mois avant la sortie : tout le monde", () => expect(ids(11, 2026)).toEqual(["a", "b", "c"]));
  it("mois de sortie : seulement si la paie mensuelle paie ce mois", () => expect(ids(0, 2027)).toEqual(["a", "c"]));
  it("mois suivants : salariés sortis exclus", () => {
    expect(ids(1, 2027)).toEqual(["c"]);
    expect(ids(11, 2027)).toEqual(["c"]);
  });
});
