import { createContext, useContext, type ReactNode } from "react";
import { formatMoney } from "@/lib/currency";

/** Devise de la subvention affichée : tous les onglets l'utilisent au lieu d'un « € » figé. */
const GrantCurrencyContext = createContext<string>("XOF");

export function GrantCurrencyProvider({ currency, children }: { currency: string | null | undefined; children: ReactNode }) {
  return <GrantCurrencyContext.Provider value={(currency || "XOF").toUpperCase()}>{children}</GrantCurrencyContext.Provider>;
}

export function useGrantCurrency() {
  const cur = useContext(GrantCurrencyContext);
  return { cur, money: (n: number | null | undefined) => formatMoney(n, cur) };
}
