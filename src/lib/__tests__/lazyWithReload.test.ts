import { describe, expect, it } from "vitest";
import { isChunkLoadError } from "@/lib/lazyWithReload";

describe("isChunkLoadError", () => {
  it("reconnaît les erreurs de fichiers disparus après une mise en ligne", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/MePage-1.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
  });
  it("laisse passer les autres erreurs", () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
  });
});
