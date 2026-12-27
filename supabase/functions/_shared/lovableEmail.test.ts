import { charge, mettreEnFileLovable, versHtml, DOMAINE_ENVOI } from "./lovableEmail.ts";

function assertEquals(a: unknown, b: unknown) { if (a !== b) throw new Error(`${a} !== ${b}`); }

// Faux client Supabase : tables en mémoire et journal des appels
function client(opts: { exclu?: boolean; erreurFile?: boolean } = {}) {
  const appels: { rpc?: { nom: string; args: Record<string, unknown> }; insert?: Record<string, unknown> }[] = [];
  const jetons: Record<string, { token: string; used_at: string | null }> = {};
  const table = (nom: string) => {
    const filtre: Record<string, string> = {};
    const q = {
      select: () => q,
      eq: (c: string, v: string) => { filtre[c] = v; return q; },
      maybeSingle: () => {
        if (nom === "suppressed_emails") return Promise.resolve({ data: opts.exclu ? { id: 1 } : null, error: null });
        if (nom === "email_unsubscribe_tokens") return Promise.resolve({ data: jetons[filtre.email] ?? null, error: null });
        return Promise.resolve({ data: null, error: null });
      },
      upsert: (v: { token: string; email: string }) => { jetons[v.email] ??= { token: v.token, used_at: null }; return Promise.resolve({ error: null }); },
      insert: (v: Record<string, unknown>) => { appels.push({ insert: v }); return Promise.resolve({ error: null }); },
    };
    return q;
  };
  return {
    appels,
    from: table,
    rpc: (nom: string, args: Record<string, unknown>) => {
      appels.push({ rpc: { nom, args } });
      return Promise.resolve({ error: opts.erreurFile ? { message: "file absente" } : null });
    },
  };
}

const message = { to: " Awa@Exemple.SN ", subject: "Votre candidature", text: "Bonjour\nhttps://exemple.sn", html: "<p>x</p>", label: "candidature", idempotencyKey: "application_email_jobs:1" };

Deno.test("mise en file Lovable : adresse normalisée, domaine d'envoi, journal", async () => {
  const c = client();
  const r = await mettreEnFileLovable(c, message);
  assertEquals(r.ok, true);
  const rpc = c.appels.find((a) => a.rpc)!.rpc!;
  assertEquals(rpc.nom, "enqueue_email");
  assertEquals(rpc.args.queue_name, "transactional_emails");
  const p = rpc.args.payload as Record<string, unknown>;
  assertEquals(p.to, "awa@exemple.sn");
  assertEquals(p.sender_domain, DOMAINE_ENVOI);
  assertEquals(p.idempotency_key, "application_email_jobs:1");
  assertEquals(typeof p.unsubscribe_token, "string");
  assertEquals(c.appels.filter((a) => a.insert?.status === "pending").length, 1);
});

Deno.test("mise en file Lovable : destinataire exclu ou file indisponible", async () => {
  assertEquals((await mettreEnFileLovable(client({ exclu: true }), message)).ok, false);
  const c = client({ erreurFile: true });
  assertEquals((await mettreEnFileLovable(c, message)).ok, false);
  assertEquals(c.appels.filter((a) => a.insert?.status === "failed").length, 1);
});

Deno.test("versHtml : texte échappé, liens et pixel", () => {
  const h = versHtml("<b>Bonjour</b>\nVoir https://exemple.sn/x", "https://f/pixel?a=1&b=2");
  assertEquals(h.includes("&lt;b&gt;Bonjour&lt;/b&gt;<br>"), true);
  assertEquals(h.includes('<a href="https://exemple.sn/x">'), true);
  assertEquals(h.includes("pixel?a=1&amp;b=2"), true);
  assertEquals(versHtml("x").includes("<img"), false);
  assertEquals(charge(message, "m", "t").from, "Grow Hub Management System <noreply@growhub-managementsystem.online>");
});
