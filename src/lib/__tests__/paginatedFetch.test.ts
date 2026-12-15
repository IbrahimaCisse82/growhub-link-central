import { describe, expect, it, vi } from "vitest";
import { createPaginatedFetch, PAGE_SIZE } from "@/lib/paginatedFetch";

const BASE = "https://x.supabase.co/rest/v1/";

/** Faux serveur PostgREST : `total` lignes, 1 000 max par réponse, colonne id présente ou non. */
function fakeServer(total: number, hasId = true) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i + 1 }));
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (!hasId && url.searchParams.get("order") === "id.asc") return new Response("{}", { status: 400 });
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? PAGE_SIZE), PAGE_SIZE);
    return new Response(JSON.stringify(rows.slice(offset, offset + limit)), {
      status: 200, headers: { "Content-Type": "application/json", "Content-Range": `0-${limit - 1}/${total}` },
    });
  });
}

describe("paginatedFetch", () => {
  it("renvoie la liste entière au-delà de 1 000 lignes", async () => {
    const server = fakeServer(2500);
    const res = await createPaginatedFetch(server as unknown as typeof fetch)(`${BASE}journal_lines?select=*`);
    const data = await res.json();
    expect(data).toHaveLength(2500);
    expect(data[2499]).toEqual({ id: 2500 });
    expect(res.headers.get("Content-Range")).toBe("0-999/2500");
  });

  it("ne touche pas aux petites listes (une seule requête)", async () => {
    const server = fakeServer(10);
    const res = await createPaginatedFetch(server as unknown as typeof fetch)(`${BASE}projects?select=*`);
    expect(await res.json()).toHaveLength(10);
    expect(server).toHaveBeenCalledTimes(1);
  });

  it("trie par id pour paginer, ou garde l'ordre naturel sans colonne id", async () => {
    const server = fakeServer(1500, false);
    const res = await createPaginatedFetch(server as unknown as typeof fetch)(`${BASE}some_view?select=*`);
    expect(await res.json()).toHaveLength(1500);
  });

  it("respecte une plage demandée et les écritures", async () => {
    const server = fakeServer(5000);
    const f = createPaginatedFetch(server as unknown as typeof fetch);
    expect(await (await f(`${BASE}t?select=*&limit=50`)).json()).toHaveLength(50);
    await f(`${BASE}t`, { method: "POST", body: "{}" });
    await f(`${BASE}t?select=*`, { headers: { Accept: "application/vnd.pgrst.object+json" } });
    expect(server).toHaveBeenCalledTimes(3);
  });
});
