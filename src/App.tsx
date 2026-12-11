import { useCallback, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type {
  AddressDbSummary,
  AppSettings,
  BenchmarkResult,
  EngineCapabilities,
  LocaleCode,
  LocalizedEventLog,
  NavPage,
  RecoveryTask,
  RecoveryTaskConfig,
  SystemMetrics,
} from "./types/recovery";
import { detectInitialLocale, translate } from "./i18n";
import type { TranslationKeys } from "./i18n/types";
import { desktopBridge, initBridgeUrl } from "./services/bridge";
import { Sidebar } from "./components/Sidebar";
import { HeaderBar } from "./components/HeaderBar";
import { HelpModal } from "./components/HelpModal";
import { DashboardPage } from "./pages/DashboardPage";
import { WalletRecoveryPage } from "./pages/WalletRecoveryPage";
import { AddressDatabasePage } from "./pages/AddressDatabasePage";
import { RecoveryTasksPage } from "./pages/RecoveryTasksPage";
import { PerformancePage } from "./pages/PerformancePage";
import { RecoveryHistoryPage } from "./pages/RecoveryHistoryPage";
import { ActivityLogsPage } from "./pages/ActivityLogsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { BtcPuzzlePage } from "./pages/BtcPuzzlePage";

const DEFAULT_SETTINGS: AppSettings = {
  locale: detectInitialLocale(),
  themeContrast: "standard",
  defaultThreads: 4,
  defaultMaxEtaHours: 168,
  dataDirectory: "./data",
  demoModeEnabled: false,
  maskSensitiveValues: true,
  autoRefreshMs: 1500,
};

const PAGE_TITLE_KEY: Record<NavPage, TranslationKeys> = {
  dashboard: "nav.dashboard",
  "wallet-recovery": "nav.walletRecovery",
  "address-database": "nav.addressDatabase",
  "recovery-tasks": "nav.recoveryTasks",
  performance: "nav.performance",
  "recovery-history": "nav.recoveryHistory",
  "btc-puzzle": "nav.btcPuzzle",
  "activity-logs": "nav.activityLogs",
  settings: "nav.settings",
};

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<NavPage>("dashboard");
  const [locale, setLocale] = useState<LocaleCode>(detectInitialLocale);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [capabilities, setCapabilities] = useState<EngineCapabilities | null>(null);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [addressDbs, setAddressDbs] = useState<AddressDbSummary[]>([]);
  const [activeAddressDbId, setActiveAddressDbId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<RecoveryTask[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>([]);
  const [logs, setLogs] = useState<LocalizedEventLog[]>([]);
  const [backendOnline, setBackendOnline] = useState(false);
  const [backendStarting, setBackendStarting] = useState(false);
  const [backendStartAttempts, setBackendStartAttempts] = useState(0);
  const [backendStartError, setBackendStartError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const t = useCallback(
    (key: TranslationKeys | string, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale]
  );

  const checkBackendHealth = useCallback(async (): Promise<boolean> => {
    try {
      await desktopBridge.health();
      return true;
    } catch {
      return false;
    }
  }, []);

  const waitForBackend = useCallback(async (maxSeconds: number = 30): Promise<boolean> => {
    const startTime = Date.now();
    const maxWaitTime = maxSeconds * 1000;
    const checkInterval = 1000; // 1秒检查一次
    
    while (Date.now() - startTime < maxWaitTime) {
      const isHealthy = await checkBackendHealth();
      if (isHealthy) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }
    return false;
  }, [checkBackendHealth]);

  const applyBootstrap = useCallback((data: Awaited<ReturnType<typeof desktopBridge.bootstrap>>) => {
    setCapabilities(data.capabilities);
    setMetrics(data.metrics);
    setSettings(data.settings);
    setAddressDbs(data.addressDbs);
    setActiveAddressDbId(data.activeAddressDbId);
    setTasks(data.tasks);
    setBenchmarks(data.benchmarks);
    setLogs(data.logs);
    if (data.settings?.locale) {
      setLocale(data.settings.locale);
      localStorage.setItem("coinrecover.locale", data.settings.locale);
    }
    setBackendOnline(true);
    setBackendStarting(false);
    setBackendStartError(null);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await desktopBridge.bootstrap();
      applyBootstrap(data);
      return true;
    } catch (err) {
      setBackendOnline(false);
      return false;
    }
  }, [applyBootstrap]);

  // Page props expect Promise<void>; drop the boolean result.
  const refreshBootstrapVoid = useCallback(async (): Promise<void> => {
    await refreshBootstrap();
  }, [refreshBootstrap]);

  const attemptBackendStartup = useCallback(async () => {
    if (backendStarting) return;
    
    setBackendStarting(true);
    setBackendStartError(null);
    setBackendStartAttempts(prev => prev + 1);
    
    try {
      // 等待后端启动，最多30秒
      const backendReady = await waitForBackend(30);
      
      if (backendReady) {
        await refreshBootstrap();
      } else {
        // 获取日志路径用于错误提示
        const logPath = "%LOCALAPPDATA%\\CoinRecover\\logs\\backend.log";
        
        setBackendStartError(
          t("err.backendStartupFailed", { 
            attempts: backendStartAttempts + 1,
            logPath 
          })
        );
        setBackendStarting(false);
      }
    } catch (err) {
      setBackendStartError(t("err.backendStartupError", { detail: String(err) }));
      setBackendStarting(false);
    }
  }, [backendStarting, backendStartAttempts, waitForBackend, refreshBootstrap, t]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      await initBridgeUrl();
      
      if (mounted) {
        // 首先检查后端是否已经在线
        const isHealthy = await checkBackendHealth();
        if (isHealthy) {
          await refreshBootstrap();
        } else {
          // 后端未在线，开始启动尝试
          await attemptBackendStartup();
        }
      }
    };
    
    init();
    return () => {
      mounted = false;
    };
  }, [checkBackendHealth, refreshBootstrap, attemptBackendStartup]);

  useEffect(() => {
    document.documentElement.setAttribute("data-contrast", settings.themeContrast);
  }, [settings.themeContrast]);

  // Poll local metrics & running tasks cleanly while backend is online
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const [m, tList] = await Promise.all([desktopBridge.metrics(), desktopBridge.bootstrap()]);
        setMetrics(m);
        setTasks(tList.tasks);
        setLogs(tList.logs);
        setBackendOnline(true);
      } catch {
        setBackendOnline(false);
      }
    }, settings.autoRefreshMs || 1500);
    return () => clearInterval(timer);
  }, [settings.autoRefreshMs]);

  const handleChangeLocale = async (nextLocale: LocaleCode) => {
    setLocale(nextLocale);
    localStorage.setItem("coinrecover.locale", nextLocale);
    const updated = { ...settings, locale: nextLocale };
    setSettings(updated);
    if (backendOnline) {
      try {
        await desktopBridge.updateSettings({ locale: nextLocale });
        await refreshBootstrap();
      } catch {
        // ignore if offline
      }
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    setLocale(next.locale);
    localStorage.setItem("coinrecover.locale", next.locale);
    if (backendOnline) {
      await desktopBridge.updateSettings(next);
      await refreshBootstrap();
    }
  };

  const handleCreateTask = async (config: RecoveryTaskConfig, autoStart: boolean) => {
    await desktopBridge.createTask(config, autoStart);
    await refreshBootstrap();
    setActivePage("recovery-tasks");
  };

  const activeAddressDb =
    addressDbs.find((d) => d.id === activeAddressDbId) ?? null;

  const hasDemoItems =
    settings.demoModeEnabled ||
    tasks.some((x) => x.origin === "demo") ||
    addressDbs.some((x) => x.origin === "demo");

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        onOpenHelp={() => setHelpOpen(true)}
        t={t}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-column">
        <HeaderBar
          pageTitle={t(PAGE_TITLE_KEY[activePage])}
          locale={locale}
          onChangeLocale={handleChangeLocale}
          backendOnline={backendOnline}
          onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
          t={t}
        />

        {!backendOnline && (
          <div
            className="demo-banner"
            style={{
              background: backendStarting ? "var(--status-info-bg)" : "var(--status-err-bg)",
              borderBottomColor: backendStarting ? "rgba(122, 184, 224, 0.3)" : "rgba(224, 122, 122, 0.3)",
              color: backendStarting ? "var(--status-info)" : "var(--status-err)",
            }}
          >
            {backendStarting ? (
              <>
                <div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                <span>{t("backend.starting", { seconds: 30 })}</span>
                {backendStartAttempts > 0 && (
                  <span style={{ marginLeft: 8, fontSize: 11, opacity: 0.8 }}>
                    {t("backend.attempt", { count: backendStartAttempts })}
                  </span>
                )}
              </>
            ) : backendStartError ? (
              <>
                <AlertTriangle size={14} />
                <span>{backendStartError}</span>
                <button 
                  onClick={attemptBackendStartup}
                  style={{
                    marginLeft: 12,
                    padding: "2px 8px",
                    fontSize: 11,
                    background: "rgba(255,255,255,0.1)",
                    border: "1px solid rgba(255,255,255,0.2)",
                    borderRadius: 4,
                    color: "inherit",
                    cursor: "pointer"
                  }}
                >
                  {t("backend.retry")}
                </button>
              </>
            ) : (
              <>
                <AlertTriangle size={14} />
                <span>{t("err.backendUnreachable")}</span>
                <button 
                  onClick={attemptBackendStartup}
                  style={{
                    marginLeft: 12,
                    padding: "2px 8px",
                    fontSize: 11,
                    background: "rgba(255,255,255,0.1)",
                    border: "1px solid rgba(255,255,255,0.2)",
                    borderRadius: 4,
                    color: "inherit",
                    cursor: "pointer"
                  }}
                >
                  {t("backend.start")}
                </button>
              </>
            )}
          </div>
        )}

        {hasDemoItems && (
          <div className="demo-banner">
            <AlertTriangle size={14} />
            <span>{t("app.demoBanner")}</span>
          </div>
        )}

        <main className="page-scroll">
          {activePage === "dashboard" && (
            <DashboardPage
              metrics={metrics}
              capabilities={capabilities}
              tasks={tasks}
              activeAddressDb={activeAddressDb}
              backendOnline={backendOnline}
              onNavigate={setActivePage}
              t={t}
            />
          )}

          {activePage === "wallet-recovery" && (
            <WalletRecoveryPage
              capabilities={capabilities}
              addressDbs={addressDbs}
              settings={settings}
              onCreateTask={handleCreateTask}
              t={t}
            />
          )}

          {activePage === "address-database" && (
            <AddressDatabasePage
              addressDbs={addressDbs}
              activeAddressDbId={activeAddressDbId}
              onRefreshBootstrap={refreshBootstrapVoid}
              t={t}
            />
          )}

          {activePage === "recovery-tasks" && (
            <RecoveryTasksPage
              tasks={tasks}
              onRefreshBootstrap={refreshBootstrapVoid}
              onNavigate={setActivePage}
              t={t}
            />
          )}

          {activePage === "performance" && (
            <PerformancePage
              metrics={metrics}
              capabilities={capabilities}
              tasks={tasks}
              benchmarks={benchmarks}
              settings={settings}
              onRefreshBootstrap={refreshBootstrapVoid}
              t={t}
            />
          )}

          {activePage === "recovery-history" && (
            <RecoveryHistoryPage tasks={tasks} settings={settings} t={t} />
          )}

          {activePage === "activity-logs" && (
            <ActivityLogsPage
              logs={logs}
              onRefreshBootstrap={refreshBootstrapVoid}
              t={t}
            />
          )}

          {activePage === "btc-puzzle" && <BtcPuzzlePage t={t} />}

          {activePage === "settings" && (
            <SettingsPage
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onLoadDemo={async () => {
                const payload = await desktopBridge.loadDemo();
                applyBootstrap(payload);
              }}
              onClearDemo={async () => {
                const payload = await desktopBridge.clearDemo();
                applyBootstrap(payload);
              }}
              onOpenHelp={() => setHelpOpen(true)}
              t={t}
            />
          )}

          <footer
            style={{
              marginTop: 28,
              paddingTop: 12,
              borderTop: "1px solid var(--border-subtle)",
              fontSize: 11.5,
              color: "var(--text-muted)",
            }}
          >
            {t("app.disclaimer")}
          </footer>
        </main>
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} t={t} />
    </div>
  );
};

export default App;
