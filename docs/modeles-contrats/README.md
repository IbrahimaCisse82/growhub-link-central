# Modèles de contrats (référence)

Modèles validés par GROW HUB : CDI, CDD, convention de stage (avec annexe de confidentialité).
L'application les génère à partir de `src/lib/senpaie/contratTemplates.ts` (texte identique),
en remplissant les données de l'entreprise (Paramètres › Entreprise), du salarié et du contrat.
Le test `src/lib/__tests__/hrLegal.test.ts` vérifie que chaque article de ces modèles figure dans le document généré.
