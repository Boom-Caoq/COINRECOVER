import React, { useState } from "react";
import { BookOpen, Check, Database, Globe, Save, Shield, Sliders } from "lucide-react";
import { SUPPORTED_LOCALES, type TranslationKeys } from "../i18n/types";
import type { AppSettings, LocaleCode } from "../types/recovery";
import { Card } from "../components/ui/Primitives";
import { desktopBridge } from "../services/bridge";

interface SettingsPageProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onClearDemo: () => Promise<void>;
  onOpenHelp: () => void;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onSaveSettings,
  onLoadDemo,
  onClearDemo,
  onOpenHelp,
  t,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedFlag, setSavedFlag] = useState(false);

  const applyAndSave = async (patch: Partial<AppSettings>) => {
    const merged = { ...draft, ...patch };
    setDraft(merged);
    await onSaveSettings(merged);
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 1800);
  };

  return (
    <div className="stack-md">
      <div className="row-between">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1>{t("settings.title")}</h1>
          <p>{t("settings.subtitle")}</p>
        </div>
        {savedFlag && (
          <span className="pill pill-mint">
            <Check size={12} />
            <span>{t("settings.savedToast")}</span>
          </span>
        )}
      </div>

      {/* 8-Language Selector */}
      <Card
        title={t("settings.languageSection")}
        subtitle={t("settings.languageDesc")}
        icon={<Globe size={16} />}
      >
        <div className="grid-4">
          {SUPPORTED_LOCALES.map((loc) => {
            const active = draft.locale === loc.code;
            return (
              <button
                key={loc.code}
                type="button"
                className="card-inset"
                onClick={() => applyAndSave({ locale: loc.code as LocaleCode })}
                style={{
                  cursor: "pointer",
                  textAlign: "left",
                  borderColor: active ? "var(--accent-mint)" : "var(--border-subtle)",
                  background: active ? "var(--accent-mint-bg)" : "var(--bg-inset)",
                }}
              >
                <div className="row-between">
                  <span style={{ fontWeight: 600, color: active ? "var(--accent-mint)" : "var(--text-primary)" }}>
                    {loc.nativeName}
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {loc.code}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid-2">
        <Card title={t("settings.appearanceSection")} icon={<Sliders size={16} />}>
          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <button
              className={`btn btn-sm ${draft.themeContrast === "standard" ? "btn-primary" : ""}`}
              onClick={() => applyAndSave({ themeContrast: "standard" })}
            >
              {t("settings.contrastStandard")}
            </button>
            <button
              className={`btn btn-sm ${draft.themeContrast === "high-contrast" ? "btn-primary" : ""}`}
              onClick={() => applyAndSave({ themeContrast: "high-contrast" })}
            >
              {t("settings.contrastHigh")}
            </button>
          </div>

          <div className="grid-2">
            <div>
              <label className="field-label">{t("settings.defaultThreads")}</label>
              <input
                type="number"
                min={1}
                max={128}
                className="input"
                value={draft.defaultThreads}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    defaultThreads: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
              />
            </div>
            <div>
              <label className="field-label">{t("settings.defaultMaxEta")}</label>
              <input
                type="number"
                min={1}
                className="input"
                value={draft.defaultMaxEtaHours}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    defaultMaxEtaHours: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
              />
            </div>
          </div>

          <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
            <button className="btn btn-primary btn-sm" onClick={() => applyAndSave({})}>
              <Save size={13} />
              <span>{t("common.save")}</span>
            </button>
          </div>
        </Card>

        <Card title={t("settings.storageSection")} icon={<Shield size={16} />}>
          <div style={{ marginBottom: 12 }}>
            <label className="field-label">{t("settings.dataDirLabel")}</label>
            <input className="input mono" value={draft.dataDirectory} readOnly />
          </div>

          <label
            className="card-inset"
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={draft.maskSensitiveValues}
              onChange={(e) => applyAndSave({ maskSensitiveValues: e.target.checked })}
              style={{ marginTop: 3 }}
            />
            <div>
              <div style={{ fontWeight: 600 }}>{t("settings.maskSensitiveLabel")}</div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {t("settings.maskSensitiveDesc")}
              </div>
            </div>
          </label>
        </Card>
      </div>

      <div className="grid-2">
        <Card
          title={t("settings.demoSection")}
          subtitle={t("settings.demoToggleDesc")}
          icon={<Database size={16} />}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="btn btn-sm"
              onClick={async () => {
                await onLoadDemo();
                await desktopBridge.bootstrap();
              }}
            >
              {t("settings.loadDemoBtn")}
            </button>
            <button className="btn btn-sm btn-danger" onClick={onClearDemo}>
              {t("settings.clearDemoBtn")}
            </button>
          </div>
        </Card>

        <Card title={t("settings.docsSection")} icon={<BookOpen size={16} />}>
          <button className="btn btn-sm" onClick={onOpenHelp}>
            <BookOpen size={14} />
            <span>{t("settings.openGuideBtn")}</span>
          </button>
        </Card>
      </div>
    </div>
  );
};
