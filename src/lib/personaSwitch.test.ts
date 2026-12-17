import { describe, expect, it } from "vitest";
import { availablePersonas, dashboardViewFor, isAdminPersona } from "./personaSwitch";

describe("personaSwitch", () => {
  it("ne propose que les profils réellement possédés", () => {
    expect(availablePersonas(["funder", "mentor"])).toEqual(["consultant", "funder"]);
    expect(availablePersonas(["entrepreneur"])).toEqual(["entrepreneur"]);
    expect(availablePersonas([])).toEqual([]);
  });
  it("ordonne de l'administrateur à l'entreprise", () => {
    expect(availablePersonas(["entrepreneur", "super_admin", "staff", "investor"]))
      .toEqual(["super_admin", "funder", "staff", "entrepreneur"]);
  });
  it("associe chaque profil à son tableau de bord", () => {
    expect(dashboardViewFor("consultant")).toBe("mentor");
    expect(dashboardViewFor("coordinator")).toBe("admin");
    expect(isAdminPersona("funder")).toBe(false);
  });
});
