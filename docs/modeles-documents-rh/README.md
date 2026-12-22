# Documents RH (exemples de référence)

Attestations de travail, de salaire et de présence, et reçu pour solde de tout compte.
Générés par `src/lib/senpaie/documentsRH.ts` (texte G-SenPaie) via `src/lib/hrLegal.ts`.
`src/lib/__tests__/documentsRH.test.ts` reconstruit ces exemples (Awa DIOP, DEMO-001) et vérifie chaque phrase et chaque montant au franc près.
Chaque émission est enregistrée dans `hr_documents_log` (journal en ajout seul).
