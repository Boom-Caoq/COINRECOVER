import React from "react";
import { Target } from "lucide-react";
import {
  Activity,
  BookOpen,
  Database,
  Gauge,
  History,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Settings,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { NavPage } from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  onOpenHelp: () => void;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavPage; labelKey: TranslationKeys; Icon: React.FC<{ size?: number }> }[] = [
  { id: "dashboard", labelKey: "nav.dashboard", Icon: LayoutDashboard },
  { id: "wallet-recovery", labelKey: "nav.walletRecovery", Icon: Wallet },
  { id: "address-database", labelKey: "nav.addressDatabase", Icon: Database },
  { id: "recovery-tasks", labelKey: "nav.recoveryTasks", Icon: ListChecks },
  { id: "btc-puzzle", labelKey: "nav.btcPuzzle", Icon: Target },
  { id: "performance", labelKey: "nav.performance", Icon: Gauge },
  { id: "recovery-history", labelKey: "nav.recoveryHistory", Icon: History },
  { id: "activity-logs", labelKey: "nav.activityLogs", Icon: Activity },
  { id: "settings", labelKey: "nav.settings", Icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  onOpenHelp,
  t,
  mobileOpen,
  onCloseMobile,
}) => {
  return (
    <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
      <div>
        <div className="brand-box">
          <div className="brand-icon">
            <KeyRound size={17} strokeWidth={1.8} />
          </div>
          <div>
            <div className="brand-title">{t("app.name")}</div>
            <div className="brand-sub">{t("app.subtitle")}</div>
          </div>
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, labelKey, Icon }) => (
            <button
              key={id}
              className={`nav-item ${activePage === id ? "active" : ""}`}
              onClick={() => {
                onNavigate(id);
                onCloseMobile();
              }}
            >
              <Icon size={16} />
              <span>{t(labelKey)}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-footer">
        <button
          className="btn btn-sm"
          style={{ width: "100%", justifyContent: "flex-start" }}
          onClick={() => {
            onOpenHelp();
            onCloseMobile();
          }}
        >
          <BookOpen size={14} />
          <span>{t("app.helpGuideBtn")}</span>
        </button>

        <div
          className="card-inset"
          style={{
            padding: "8px 10px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 11,
            color: "var(--text-secondary)",
          }}
        >
          <ShieldCheck size={14} color="var(--accent-mint)" style={{ flexShrink: 0 }} />
          <span>{t("app.offlineBadge")}</span>
        </div>
      </div>
    </aside>
  );
};
