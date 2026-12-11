import React, { useState } from "react";
import { BookOpen, Cpu, Lock, Terminal, X } from "lucide-react";
import type { TranslationKeys } from "../i18n/types";

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

type HelpTab = "quickstart" | "install" | "btcrecover" | "security";

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose, t }) => {
  const [tab, setTab] = useState<HelpTab>("quickstart");

  if (!open) return null;

  const tabs: { id: HelpTab; labelKey: TranslationKeys; Icon: React.FC<{ size?: number }> }[] = [
    { id: "quickstart", labelKey: "help.tabQuickstart", Icon: BookOpen },
    { id: "install", labelKey: "help.tabInstall", Icon: Terminal },
    { id: "btcrecover", labelKey: "help.tabBtcrecover", Icon: Cpu },
    { id: "security", labelKey: "help.tabSecurity", Icon: Lock },
  ];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div
          className="card-header"
          style={{
            padding: "14px 18px",
            marginBottom: 0,
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 15 }}>{t("help.title")}</span>
          <button className="btn btn-sm" onClick={onClose} aria-label={t("common.close")}>
            <X size={14} />
          </button>
        </div>

        <div
          style={{
            display: "flex",
            gap: 6,
            padding: "10px 18px",
            borderBottom: "1px solid var(--border-subtle)",
            flexWrap: "wrap",
          }}
        >
          {tabs.map(({ id, labelKey, Icon }) => (
            <button
              key={id}
              className={`btn btn-sm ${tab === id ? "btn-primary" : ""}`}
              onClick={() => setTab(id)}
            >
              <Icon size={13} />
              <span>{t(labelKey)}</span>
            </button>
          ))}
        </div>

        <div className="modal-body stack-md">
          {tab === "quickstart" && (
            <div className="stack-sm">
              <div className="card-inset">
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("help.quickstartStep1Title")}</div>
                <div style={{ color: "var(--text-secondary)" }}>{t("help.quickstartStep1Body")}</div>
              </div>
              <div className="card-inset">
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("help.quickstartStep2Title")}</div>
                <div style={{ color: "var(--text-secondary)" }}>{t("help.quickstartStep2Body")}</div>
              </div>
              <div className="card-inset">
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("help.quickstartStep3Title")}</div>
                <div style={{ color: "var(--text-secondary)" }}>{t("help.quickstartStep3Body")}</div>
              </div>
            </div>
          )}

          {tab === "install" && (
            <div className="card-inset">
              <div style={{ fontWeight: 600, marginBottom: 8 }}>{t("help.installTitle")}</div>
              <pre
                className="mono"
                style={{
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  color: "var(--text-secondary)",
                  fontSize: 12,
                  lineHeight: 1.6,
                }}
              >
                {t("help.installBody")}
              </pre>
            </div>
          )}

          {tab === "btcrecover" && (
            <div className="card-inset">
              <div style={{ fontWeight: 600, marginBottom: 8 }}>{t("help.btcrecoverScopeTitle")}</div>
              <pre
                className="mono"
                style={{
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  color: "var(--text-secondary)",
                  fontSize: 12,
                  lineHeight: 1.6,
                }}
              >
                {t("help.btcrecoverScopeBody")}
              </pre>
            </div>
          )}

          {tab === "security" && (
            <div className="card-inset">
              <div style={{ fontWeight: 600, marginBottom: 8 }}>{t("help.securityTitle")}</div>
              <div style={{ color: "var(--text-secondary)", lineHeight: 1.65 }}>
                {t("help.securityBody")}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <button className="btn btn-primary btn-sm" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
};
