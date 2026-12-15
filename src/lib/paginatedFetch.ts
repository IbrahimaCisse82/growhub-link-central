/**
 * Lecture complète des listes Supabase.
 *
 * Le serveur renvoie au plus 1 000 lignes par requête. Sans pagination, une liste plus longue
 * était tronquée sans avertissement : totaux, tableaux de bord et rapports devenaient faux.
 *
 * Ce fetch, branché sur le client Supabase, complète automatiquement toute lecture de liste
 * (GET /rest/v1/…) qui revient pleine (1 000 lignes) et ne demande pas déjà une plage précise :
 * il lit les pages suivantes et renvoie la liste entière, avec les en-têtes de la première réponse.
 *
 * Ordre : une pagination sans tri peut sauter ou répéter des lignes. Si la requête n'a pas
 * de tri, elle est relancée triée par id (et, si la table n'a pas de colonne id, sans tri).
 */
export const PAGE_SIZE = 1000;
export const MAX_ROWS = 100_000;

type Fetch = typeof fetch;

function isPlainListRead(url: URL, init?: RequestInit): boolean {
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET") return false;
  if (!url.pathname.includes("/rest/v1/") || url.pathname.includes("/rest/v1/rpc/")) return false;
  if (url.searchParams.has("limit") || url.searchParams.has("offset")) return false;
  const headers = new Headers(init?.headers);
  if (headers.has("Range")) return false;
  // .single() / .maybeSingle() : un seul objet attendu
  if ((headers.get("Accept") ?? "").includes("vnd.pgrst.object")) return false;
  return true;
}

async function readPage(base: Fetch, url: URL, init: RequestInit | undefined, offset: number) {
  const u = new URL(url);
  u.searchParams.set("limit", String(PAGE_SIZE));
  u.searchParams.set("offset", String(offset));
  return base(u.toString(), init);
}

export function createPaginatedFetch(base: Fetch = fetch): Fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    let url: URL;
    try { url = new URL(href); } catch { return base(input, init); }
    if (!isPlainListRead(url, init)) return base(input, init);

    const first = await base(input, init);
    if (!first.ok) return first;
    const firstRows = await first.clone().json().catch(() => null);
    if (!Array.isArray(firstRows) || firstRows.length < PAGE_SIZE) return first;

    // Liste pleine : on relit tout, page par page, dans un ordre stable.
    let ordered = url;
    if (!url.searchParams.has("order")) {
      ordered = new URL(url);
      ordered.searchParams.set("order", "id.asc");
      const probe = await readPage(base, ordered, init, 0);
      if (!probe.ok) ordered = url; // pas de colonne id : on garde l'ordre naturel
    }

    const rows: unknown[] = [];
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
      const res = await readPage(base, ordered, init, offset);
      if (!res.ok) return res;
      const page = await res.json();
      if (!Array.isArray(page)) return first;
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    const headers = new Headers(first.headers);
    headers.delete("Content-Length");
    headers.delete("Content-Encoding");
    return new Response(JSON.stringify(rows), { status: 200, statusText: "OK", headers });
  };
}
