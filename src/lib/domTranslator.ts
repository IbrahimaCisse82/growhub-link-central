// Traduction des écrans internes à l'affichage : quand la langue n'est pas le français, chaque texte affiché
// (et les attributs placeholder / title / aria-label) dont le français figure au dictionnaire (src/lib/phrases*.ts)
// est remplacé. Les écrans n'ont pas à envelopper chaque libellé dans tr() ; les saisies des utilisateurs ne sont
// traduites que si elles correspondent exactement à une phrase du dictionnaire. Zone exclue : [data-no-translate].
import { chargerPhrasesEcrans, phraseConnue } from "@/lib/phrases";

type Langue = "fr" | "en" | "ar";

// Préfixe sans lettre (pictogrammes, « + », « ✓ ») et suffixe de ponctuation ou de compteur « (12) »
const PREFIXE = /^(?:[^\p{L}\p{N}«]+|\d+(?:[.–-]\d+)*\.?\s+)*/u;
const SUFFIXE = /(?:\s*(?:\(\s*\d[\d\s.,]*\)|[:*…→]|\.\.\.))*\s*$/u;

/** Traduction d'un texte affiché, ou null si le dictionnaire ne le connaît pas. */
export function traduireTexte(texte: string, langue: Langue): string | null {
  if (langue === "fr" || !/\p{L}/u.test(texte)) return null;
  const nu = texte.trim();
  const direct = phraseConnue(nu, langue);
  if (direct) return texte.replace(nu, direct);
  // Texte entre parenthèses : « (Impact × Probabilité) »
  const paren = /^\((.+)\)$/.exec(nu);
  if (paren) {
    const t = traduireTexte(paren[1], langue);
    return t ? texte.replace(nu, `(${t})`) : null;
  }
  const debut = texte.match(PREFIXE)?.[0] ?? "";
  const reste = texte.slice(debut.length);
  const fin = reste.match(SUFFIXE)?.[0] ?? "";
  const coeur = reste.slice(0, reste.length - fin.length);
  if (!coeur || (coeur === texte)) return null;
  const t = phraseConnue(coeur, langue);
  return t ? debut + t + fin : null;
}

const ATTRIBUTS = ["placeholder", "title", "aria-label"] as const;
const IGNORES = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA"]);

let observateur: MutationObserver | null = null;
let langueActive: Langue = "fr";
// Texte original et texte posé, pour ne pas retraduire sa propre modification et pouvoir revenir au français
const textes = new WeakMap<Text, { original: string; pose: string }>();
const attributs = new WeakMap<Element, Map<string, { original: string; pose: string }>>();

const exclu = (el: Element | null): boolean => {
  for (let e = el; e; e = e.parentElement) {
    if (IGNORES.has(e.tagName) || e.hasAttribute("data-no-translate") || (e as HTMLElement).isContentEditable) return true;
  }
  return false;
};

function traiterTexte(n: Text) {
  const memo = textes.get(n);
  if (memo && n.data === memo.pose) return;
  const original = n.data;
  if (!original.trim() || exclu(n.parentElement)) return;
  const t = traduireTexte(original, langueActive);
  if (t && t !== original) { textes.set(n, { original, pose: t }); n.data = t; }
  else textes.delete(n);
}

function traiterAttributs(el: Element) {
  for (const a of ATTRIBUTS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const memo = attributs.get(el)?.get(a);
    if (memo && v === memo.pose) continue;
    if (exclu(el)) return;
    const t = traduireTexte(v, langueActive);
    if (t && t !== v) {
      if (!attributs.has(el)) attributs.set(el, new Map());
      attributs.get(el)!.set(a, { original: v, pose: t });
      el.setAttribute(a, t);
    }
  }
}

function parcourir(racine: Node) {
  if (racine.nodeType === Node.TEXT_NODE) { traiterTexte(racine as Text); return; }
  if (racine.nodeType !== Node.ELEMENT_NODE) return;
  const el = racine as Element;
  if (exclu(el)) return;
  traiterAttributs(el);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) traiterTexte(n as Text);
    else traiterAttributs(n as Element);
  }
}

let generation = 0;

/** Démarre (en / ar) ou arrête (fr) la traduction des écrans ; rétablit le français à l'arrêt. */
export async function demarrerTraductionEcrans(langue: Langue, racine: HTMLElement = document.body): Promise<void> {
  const g = ++generation;
  if (langue !== "fr") {
    await chargerPhrasesEcrans().catch(() => undefined);
    if (g !== generation) return; // langue changée pendant le chargement
  }
  observateur?.disconnect();
  observateur = null;
  if (langue === "fr") {
    if (langueActive !== "fr") restaurer(racine);
    langueActive = "fr";
    return;
  }
  if (langueActive !== "fr" && langueActive !== langue) restaurer(racine);
  langueActive = langue;
  parcourir(racine);
  observateur = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "characterData") traiterTexte(m.target as Text);
      else if (m.type === "attributes") traiterAttributs(m.target as Element);
      else m.addedNodes.forEach(parcourir);
    }
  });
  observateur.observe(racine, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTS] });
}

function restaurer(racine: HTMLElement) {
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n: Node | null = racine; n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const m = textes.get(n as Text);
      if (m && (n as Text).data === m.pose) (n as Text).data = m.original;
      textes.delete(n as Text);
    } else {
      const map = attributs.get(n as Element);
      map?.forEach((m, a) => { if ((n as Element).getAttribute(a) === m.pose) (n as Element).setAttribute(a, m.original); });
      attributs.delete(n as Element);
    }
  }
}
