import { isAllowedOrigin, withCors } from "./cors.ts";

function assertEquals(a: unknown, b: unknown) { if (a !== b) throw new Error(`${a} !== ${b}`); }

Deno.test("origines autorisées et refusées", () => {
  assertEquals(isAllowedOrigin("https://growhub-link-central.lovable.app"), true);
  assertEquals(isAllowedOrigin("https://ibrahimacisse82.github.io"), true);
  assertEquals(isAllowedOrigin("https://abc-123.lovableproject.com"), true);
  assertEquals(isAllowedOrigin("https://evil.example.com"), false);
  assertEquals(isAllowedOrigin("https://lovable.app.evil.com"), false);
  assertEquals(isAllowedOrigin(null), false);
});

Deno.test("l'en-tête dépend de chaque requête", async () => {
  const h = withCors(() => new Response("ok", { headers: { "Access-Control-Allow-Origin": "*" } }));
  const ok = await h(new Request("https://x/", { headers: { Origin: "https://ibrahimacisse82.github.io" } }));
  assertEquals(ok.headers.get("Access-Control-Allow-Origin"), "https://ibrahimacisse82.github.io");
  const ko = await h(new Request("https://x/", { headers: { Origin: "https://evil.example.com" } }));
  assertEquals(ko.headers.get("Access-Control-Allow-Origin"), null);
  assertEquals(await ko.text(), "ok");
});
