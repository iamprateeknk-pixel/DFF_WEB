"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type StorefrontLang = "en" | "hi";

const LANG_KEY = "dff_lang_pref_v1";

interface LanguageContextValue {
  lang: StorefrontLang;
  setLang: (next: StorefrontLang) => void;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "en",
  setLang: () => {},
  toggleLang: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<StorefrontLang>("en");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_KEY);
      if (saved === "hi" || saved === "en") setLangState(saved);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const setLang = (next: StorefrontLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // Ignore storage failures
    }
  };

  const toggleLang = () => setLang(lang === "en" ? "hi" : "en");

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
