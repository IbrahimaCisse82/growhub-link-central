import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { PERSONA_LABELS, PERSONA_SWITCH_ENABLED, type SwitchablePersona } from "@/lib/personaSwitch";

/**
 * Barre « Voir en tant que » — site de test uniquement, comptes multi-profils uniquement.
 * Chaque bouton affiche la plateforme comme la verrait ce profil (menus, tuiles, tableau
 * de bord, écrans protégés). Les données restent celles que le compte a le droit de lire.
 */
export default function PersonaSwitchBar() {
  const { switchablePersonas, viewAs, setViewAs, realPersona } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  if (!PERSONA_SWITCH_ENABLED || switchablePersonas.length < 2) return null;

  const current = viewAs ?? (switchablePersonas.includes(realPersona as SwitchablePersona) ? realPersona : switchablePersonas[0]);

  const choose = (p: SwitchablePersona) => {
    // Le profil réel du compte n'a pas besoin de simulation.
    setViewAs(p === realPersona ? null : p);
    queryClient.invalidateQueries();
    navigate("/app/accueil");
  };

  return (
    <div className="sticky top-14 z-[90] border-b border-amber-500/30 bg-amber-500/10 px-4 md:px-7 py-1.5 flex items-center gap-2 overflow-x-auto scrollbar-hidden">
      <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-amber-700 dark:text-amber-400 whitespace-nowrap">
        Test · voir en tant que
      </span>
      <div role="tablist" aria-label="Profil affiché" className="flex gap-1">
        {switchablePersonas.map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={p === current}
            onClick={() => choose(p)}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
              p === current
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-foreground/80 hover:bg-card hover:text-foreground"
            }`}
          >
            {PERSONA_LABELS[p]}
          </button>
        ))}
      </div>
    </div>
  );
}
