import type { LocaleCode } from "../types/recovery";
import type { TranslationDictionary, TranslationKeys } from "./types";
import { zhCN } from "./locales/zh-CN";
import { enUS } from "./locales/en-US";
import { esES } from "./locales/es-ES";
import { ptBR } from "./locales/pt-BR";
import { deDE } from "./locales/de-DE";
import { frFR } from "./locales/fr-FR";
import { jaJP } from "./locales/ja-JP";
import { koKR } from "./locales/ko-KR";

export const LOCALE_DICTIONARIES: Record<LocaleCode, TranslationDictionary> = {
  "zh-CN": zhCN,
  "en-US": enUS,
  "es-ES": esES,
  "pt-BR": ptBR,
  "de-DE": deDE,
  "fr-FR": frFR,
  "ja-JP": jaJP,
  "ko-KR": koKR,
};

export function detectInitialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem("coinrecover.locale") as LocaleCode | null;
    if (saved && saved in LOCALE_DICTIONARIES) {
      return saved;
    }
    const navLang = navigator.language.toLowerCase();
    if (navLang.startsWith("zh")) return "zh-CN";
    if (navLang.startsWith("es")) return "es-ES";
    if (navLang.startsWith("pt")) return "pt-BR";
    if (navLang.startsWith("de")) return "de-DE";
    if (navLang.startsWith("fr")) return "fr-FR";
    if (navLang.startsWith("ja")) return "ja-JP";
    if (navLang.startsWith("ko")) return "ko-KR";
  } catch {
    // Fallback safely
  }
  return "en-US";
}

export function translate(
  locale: LocaleCode,
  key: TranslationKeys | string,
  params?: Record<string, string | number>
): string {
  const dict = LOCALE_DICTIONARIES[locale] ?? LOCALE_DICTIONARIES["en-US"];
  let template =
    (dict as Record<string, string>)[key] ??
    (LOCALE_DICTIONARIES["en-US"] as Record<string, string>)[key] ??
    key;

  if (params) {
    for (const [k, v] of Object.entries(params)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}
