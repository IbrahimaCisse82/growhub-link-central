import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import { useTranslation } from "@/lib/i18n";
import { useVisibleNavGroups, type NavItem } from "@/components/layout/navConfig";
import logo from "@/assets/logo-growhublink.png";
import { ChevronDown, LogOut, Pin, PinOff, Settings as SettingsIcon } from "lucide-react";
import { useState } from "react";

const badgeClasses: Record<string, string> = {
  default: "bg-surface-3 text-muted-foreground",
  alert: "bg-destructive/15 text-destructive",
  new: "bg-primary/15 text-primary",
};

interface AppSidebarProps {
  mobile?: boolean;
  onNavigate?: () => void;
  /** Colonne d'icônes (64 px) qui se déplie au survol ou au focus clavier. */
  collapsed?: boolean;
  pinned?: boolean;
  onTogglePin?: () => void;
}

export default function AppSidebar({ mobile, onNavigate, collapsed, pinned, onTogglePin }: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, roles, isAdmin, persona, signOut } = useAuth();
  const { t } = useTranslation();
  const { data: counts } = useSidebarCounts();
  const navGroups = useVisibleNavGroups();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  const [hovered, setHovered] = useState(false);
  // "rail" : seules les icônes sont visibles ; le survol déplie la barre par-dessus le contenu.
  const rail = !mobile && !!collapsed && !hovered;
  const initials = profile?.full_name ? profile.full_name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase() : "??";
  const mainRole = profile?.job_title || roles[0] || persona;

  const handleNav = (path: string) => {
    navigate(path);
    onNavigate?.();
  };

  const getBadge = (item: NavItem): string | undefined => {
    if (!item.badgeKey || !counts) return undefined;
    const val = counts[item.badgeKey as keyof typeof counts];
    return val && val > 0 ? String(val) : undefined;
  };

  return (
    <aside
      onMouseEnter={() => collapsed && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => collapsed && setHovered(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHovered(false); }}
      aria-label="Navigation des modules"
      className={mobile
        ? "w-full h-full bg-card flex flex-col scrollbar-hidden overflow-y-auto"
        : `fixed left-0 top-0 bottom-0 ${rail ? "w-[64px]" : "w-[240px]"} ${collapsed && hovered ? "shadow-2xl" : ""} bg-card border-r border-border flex flex-col z-[200] scrollbar-hidden overflow-y-auto overflow-x-hidden transition-[width] duration-200`
      }>
      <div className={`${rail ? "px-2 justify-center" : "px-[18px] justify-between"} py-[22px] border-b border-border flex-shrink-0 flex items-center gap-2`}>
        <button onClick={() => handleNav("/app/accueil")} title="Accueil" className="flex items-center gap-2.5 min-w-0">
          <img src={logo} alt="Grow Hub Management System" className={rail ? "h-6 w-10 object-contain object-left" : "h-8 w-auto"} />
        </button>
        {!mobile && onTogglePin && !rail && (
          <button
            onClick={onTogglePin}
            title={pinned ? "Replier la barre (icônes seules)" : "Garder la barre dépliée"}
            aria-label={pinned ? "Replier la barre latérale" : "Épingler la barre latérale"}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-2"
          >
            {pinned ? <PinOff size={14} /> : <Pin size={14} />}
          </button>
        )}
      </div>

      <nav className="p-3 flex-1">
        {navGroups.map((group) => {
          const visibleItems = group.items;
          return (
            <div key={group.label} className={rail ? "mb-2" : "mb-5"}>
              {rail ? (
                <div className="mx-3 mb-2 border-t border-border" aria-hidden />
              ) : (
                <div className="font-mono text-[9px] tracking-[0.2em] uppercase text-muted-foreground px-2 mb-1 whitespace-nowrap">
                  {group.label}
                </div>
              )}
              {visibleItems.map((item) => {
                const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + "/");
                const badge = getBadge(item);
                const Icon = item.icon;
                if (item.children) {
                  const isOpen = openMenus[item.path] ?? isActive;
                  return (
                    <div key={item.path}>
                      <button
                        onClick={() => setOpenMenus({ ...openMenus, [item.path]: !isOpen })}
                        aria-expanded={isOpen}
                        title={rail ? item.label : undefined}
                        className={`w-full flex items-center ${rail ? "justify-center" : ""} gap-2 px-2.5 py-2 rounded-lg text-[12.5px] font-medium mb-0.5 transition-all select-none ${isActive ? "text-primary" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground"}`}
                      >
                        <Icon size={15} className="flex-shrink-0" />
                        {!rail && <span className="whitespace-nowrap">{item.label}</span>}
                        {!rail && <ChevronDown size={13} className={`ml-auto transition-transform ${isOpen ? "" : "-rotate-90"}`} />}
                      </button>
                      {isOpen && !rail && (
                        <div className="ml-4 pl-2 border-l border-border mb-1">
                          {item.children.map((c) => {
                            const active = location.pathname === c.path;
                            return (
                              <button key={c.path} onClick={() => handleNav(c.path)}
                                className={`w-full text-left px-2.5 py-1.5 rounded-md text-[12px] mb-0.5 ${active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground"}`}>
                                {c.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <button
                    key={item.path}
                    onClick={() => handleNav(item.path)}
                    title={rail ? item.label : undefined}
                    aria-label={rail ? item.label : undefined}
                    className={`w-full flex items-center ${rail ? "justify-center" : ""} gap-2 px-2.5 py-2 rounded-lg text-[12.5px] font-medium mb-0.5 transition-all relative select-none
                      ${isActive
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                      }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-primary rounded-r" />
                    )}
                    <Icon size={15} className="flex-shrink-0" />
                    {!rail && <span className="whitespace-nowrap">{item.label}</span>}
                    {badge && rail && (
                      <span className="absolute top-1 right-2 w-1.5 h-1.5 rounded-full bg-primary" aria-hidden />
                    )}
                    {badge && !rail && (
                      <span className={`ml-auto font-mono text-[10px] px-1.5 py-px rounded-full ${badgeClasses[item.badgeType || "default"]}`}>
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-border flex-shrink-0">
        {rail ? (
          <button onClick={() => handleNav("/app/profil")} title={profile?.full_name || "Mon profil"}
            className="w-8 h-8 mx-auto rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-[11px] font-bold text-foreground">
            {initials}
          </button>
        ) : (<>
        <div className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-surface-2 cursor-pointer transition-colors" onClick={() => handleNav("/app/profil")}>
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-[11px] font-bold text-foreground flex-shrink-0">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">{profile?.full_name || "Utilisateur"}</div>
            <div className="font-mono text-[9px] text-muted-foreground mt-px">{mainRole}</div>
          </div>
        </div>
        <div className="flex gap-1 mt-1">
          <button onClick={() => handleNav("/app/parametres")} className="flex-1 px-2 py-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:bg-surface-2 rounded-lg transition-colors text-left flex items-center gap-1.5">
            <SettingsIcon size={12} /> Paramètres
          </button>
          <button onClick={signOut} className="flex-1 px-2 py-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:bg-surface-2 rounded-lg transition-colors text-left flex items-center gap-1.5">
            <LogOut size={12} /> {t("nav.logout")}
          </button>
        </div>
        </>)}
      </div>
    </aside>
  );
}
