// Envoi par l'infrastructure e-mail Lovable : le message est mis dans la file `transactional_emails`
// (enqueue_email), puis envoyé par process-email-queue (relances, limites de débit, liste d'exclusion).
// Utilisé par les e-mails aux candidats et de coaching, à la place d'un compte Resend séparé.

export const NOM_EXPEDITEUR = "Grow Hub Management System";
export const DOMAINE_AFFICHE = "growhub-managementsystem.online";
export const DOMAINE_ENVOI = "envoi.growhub-managementsystem.online";

export interface MessageLovable {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Libellé du journal d'envoi (ex. « candidature », « coaching »). */
  label: string;
  /** Clé stable : un même message n'est jamais envoyé deux fois. */
  idempotencyKey: string;
}

export type ResultatEnvoi = { ok: true; messageId: string } | { ok: false; raison: string };

const echapper = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Texte brut → HTML simple (liens cliquables, retours à la ligne) ; pixel d'ouverture facultatif. */
export function versHtml(texte: string, pixel?: string): string {
  const corps = echapper(texte)
    .replace(/(https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br>");
  const img = pixel ? `<img src="${echapper(pixel)}" width="1" height="1" alt="" style="display:none">` : "";
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#111">${corps}</div>${img}`;
}

// deno-lint-ignore no-explicit-any
type Client = any;

function jeton(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function jetonDesinscription(supabase: Client, email: string): Promise<string | null> {
  const { data: existant, error } = await supabase
    .from("email_unsubscribe_tokens").select("token, used_at").eq("email", email).maybeSingle();
  if (error) return null;
  if (existant && !existant.used_at) return existant.token;
  if (existant?.used_at) return existant.token; // déjà désinscrit : la liste d'exclusion bloque l'envoi
  await supabase.from("email_unsubscribe_tokens")
    .upsert({ token: jeton(), email }, { onConflict: "email", ignoreDuplicates: true });
  const { data: relu } = await supabase
    .from("email_unsubscribe_tokens").select("token").eq("email", email).maybeSingle();
  return relu?.token ?? null;
}

export function charge(m: MessageLovable, messageId: string, desinscription: string) {
  return {
    message_id: messageId,
    to: m.to,
    from: `${NOM_EXPEDITEUR} <noreply@${DOMAINE_AFFICHE}>`,
    sender_domain: DOMAINE_ENVOI,
    subject: m.subject,
    html: m.html,
    text: m.text,
    purpose: "transactional",
    label: m.label,
    idempotency_key: m.idempotencyKey,
    unsubscribe_token: desinscription,
    queued_at: new Date().toISOString(),
  };
}

export async function mettreEnFileLovable(supabase: Client, m: MessageLovable): Promise<ResultatEnvoi> {
  const email = m.to.trim().toLowerCase();
  if (!email.includes("@")) return { ok: false, raison: "Adresse invalide" };

  const { data: exclu, error: errExclu } = await supabase
    .from("suppressed_emails").select("id").eq("email", email).maybeSingle();
  if (errExclu) return { ok: false, raison: "Liste d'exclusion illisible" };
  if (exclu) return { ok: false, raison: "Destinataire désinscrit ou en échec permanent" };

  const desinscription = await jetonDesinscription(supabase, email);
  if (!desinscription) return { ok: false, raison: "Jeton de désinscription indisponible" };

  const messageId = crypto.randomUUID();
  await supabase.from("email_send_log").insert({
    message_id: messageId, template_name: m.label, recipient_email: email, status: "pending",
  });
  const { error } = await supabase.rpc("enqueue_email", {
    queue_name: "transactional_emails",
    payload: charge({ ...m, to: email }, messageId, desinscription),
  });
  if (error) {
    await supabase.from("email_send_log").insert({
      message_id: messageId, template_name: m.label, recipient_email: email, status: "failed",
      error_message: "Mise en file impossible",
    });
    return { ok: false, raison: `Mise en file impossible : ${error.message ?? error.code ?? "erreur"}` };
  }
  return { ok: true, messageId };
}
