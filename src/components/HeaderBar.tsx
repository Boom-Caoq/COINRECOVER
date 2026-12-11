import React from "react";
import { Globe, Menu, Shield, WifiOff } from "lucide-react";
import { SUPPORTED_LOCALES, type TranslationKeys } from "../i18n/types";
import type { LocaleCode } from "../types/recovery";

interface HeaderBarProps {
  pageTitle: string;
  locale: LocaleCode;
  onChangeLocale: (locale: LocaleCode) => void;
  backendOnline: boolean;
  onToggleMobileMenu: () => void;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  pageTitle,
  locale,
  onChangeLocale,
  backendOnline,
  onToggleMobileMenu,
  t,
}) => {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="btn btn-sm mobile-menu-btn"
          onClick={onToggleMobileMenu}
          aria-label="Menu"
        >
          <Menu size={15} />
        </button>
        <span className="topbar-title">{pageTitle}</span>
      </div>

      <div className="topbar-right">
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Globe size={14} color="var(--text-secondary)" />
          <select
            className="select"
            style={{ width: "auto", padding: "4px 8px", fontSize: 12 }}
            value={locale}
            onChange={(e) => onChangeLocale(e.target.value as LocaleCode)}
            aria-label={t("settings.languageSection")}
          >
            {SUPPORTED_LOCALES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.nativeName}
              </option>
            ))}
          </select>
        </div>

        <span className={`pill ${backendOnline ? "pill-mint" : "pill-err"}`}>
          {backendOnline ? <Shield size={11} /> : <WifiOff size={11} />}
          <span>{backendOnline ? t("app.engineReady") : t("app.engineOffline")}</span>
        </span>

        <span className="pill pill-mint">{t("app.localMode")}</span>
      </div>
    </header>
  );
};
