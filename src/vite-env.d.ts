/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Modules optionnels à activer, séparés par des virgules, ou "all". Voir src/lib/featureFlags.ts. */
  readonly VITE_ENABLED_MODULES?: string;
  readonly VITE_DISABLED_MODULES?: string;
  /** "true" sur le site de test : sélecteur de vue du tableau de bord pour les comptes multi-profils. */
  readonly VITE_DASHBOARD_VIEW_SWITCH?: string;
}
