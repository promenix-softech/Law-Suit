"use client";

import { createContext, useContext, useMemo } from "react";
import { messageTranslator, translator, type Lang } from "@/lib/i18n";

const LangContext = createContext<Lang>("en");

/** Makes the UI language (read from the cookie in the root layout) available to client components. */
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

/** `t` translates the app's own text; `tm` translates a message returned by a server action. */
export function useT() {
  const lang = useContext(LangContext);
  return useMemo(() => ({ lang, t: translator(lang), tm: messageTranslator(lang) }), [lang]);
}
