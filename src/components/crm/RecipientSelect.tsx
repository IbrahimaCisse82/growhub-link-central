/** Destinataire d'une facture ou d'un devis : une adresse enregistrée sur la fiche du client. */
export default function RecipientSelect({ party, value, onChange }: {
  party?: { email?: string | null; contact_email?: string | null } | null;
  value: string;
  onChange: (email: string) => void;
}) {
  const emails = [...new Set([party?.email, party?.contact_email].filter((e): e is string => !!e))];
  return (
    <>
      <select aria-label="Destinataire" value={value || emails[0] || ""} onChange={(e) => onChange(e.target.value)} disabled={emails.length === 0}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
        {emails.length === 0 && <option value="">Aucun email sur la fiche</option>}
        {emails.map((e) => <option key={e} value={e}>{e}</option>)}
      </select>
      <p className="mt-1 text-[11px] text-muted-foreground">Pour une autre adresse, modifiez la fiche du client.</p>
    </>
  );
}
