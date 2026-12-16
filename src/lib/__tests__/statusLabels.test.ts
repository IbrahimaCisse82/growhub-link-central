import { describe, expect, it } from "vitest";
import { stageLabel, statusLabel } from "@/lib/statusLabels";

describe("statusLabels", () => {
  it("traduit les codes techniques", () => {
    expect(statusLabel("completed")).toBe("Terminé");
    expect(statusLabel("due_diligence")).toBe("Due diligence");
    expect(statusLabel("workshop")).toBe("Atelier");
    expect(stageLabel("croissance")).toBe("Croissance");
    expect(stageLabel("mvp")).toBe("MVP");
  });
  it("laisse passer un code inconnu et gère l'absence", () => {
    expect(statusLabel("xyz")).toBe("xyz");
    expect(statusLabel(null)).toBe("—");
  });
});
