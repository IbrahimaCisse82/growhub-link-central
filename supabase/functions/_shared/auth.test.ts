import { authError, requireService } from "./auth.ts";

function assertEquals(a: unknown, b: unknown) { if (a !== b) throw new Error(`${a} !== ${b}`); }

Deno.env.set("SUPABASE_URL", "http://backend.test");
Deno.env.set("SUPABASE_ANON_KEY", "cle-publique");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "cle-serveur");

/** 200 si l'appel est admis, sinon le code de refus renvoyé au demandeur. */
async function statut(token?: string): Promise<number> {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  try {
    await requireService(new Request("http://backend.test/fn", { headers }));
    return 200;
  } catch (error) {
    return authError(error, {})?.status ?? 500;
  }
}

Deno.test("envoi d'e-mail : seul le serveur est admis", async () => {
  const fetchReel = globalThis.fetch;
  globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
    const req = new Request(input, init);
    const connecte = req.headers.get("Authorization") === "Bearer jeton-admin";
    const body = req.url.includes("/auth/v1/user")
      ? connecte ? { id: "u1", aud: "authenticated" } : { message: "invalid token" }
      : [{ role: "super_admin" }];
    const status = req.url.includes("/auth/v1/user") && !connecte ? 401 : 200;
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  }) as typeof fetch;
  try {
    assertEquals(await statut("cle-serveur"), 200);
    assertEquals(await statut(), 401);
    assertEquals(await statut("cle-publique"), 401);
    assertEquals(await statut("jeton-admin"), 403);
  } finally {
    globalThis.fetch = fetchReel;
  }
});
