import React from "react";
import {
  Activity,
  Cpu,
  Database,
  Gauge,
  HardDrive,
  Play,
  Plus,
  Wallet,
} from "lucide-react";
import type {
  AddressDbSummary,
  EngineCapabilities,
  NavPage,
  RecoveryTask,
  SystemMetrics,
} from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import {
  Card,
  DataSourceTag,
  EmptyState,
  ProgressBar,
  StatusBadge,
} from "../components/ui/Primitives";

interface DashboardPageProps {
  metrics: SystemMetrics | null;
  capabilities: EngineCapabilities | null;
  tasks: RecoveryTask[];
  activeAddressDb: AddressDbSummary | null;
  backendOnline: boolean;
  onNavigate: (page: NavPage) => void;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  metrics,
  capabilities,
  tasks,
  activeAddressDb,
  backendOnline,
  onNavigate,
  t,
}) => {
  const liveTasks = tasks.filter((item) => item.origin === "live");
  const activeCount = tasks.filter((item) => item.status === "running" || item.status === "paused").length;
  const completedCount = tasks.filter((item) =>
    ["found", "not_found", "stopped"].includes(item.status)
  ).length;
  const taskRatio = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className="stack-md">
      <div className="page-header">
        <h1>{t("dashboard.title")}</h1>
        <p>{t("dashboard.subtitle")}</p>
      </div>

      {/* Top row matching reference screenshot */}
      <div className="grid-2">
        <Card
          title={t("dashboard.tasksCard")}
          icon={<Activity size={16} />}
          right={
            <DataSourceTag
              origin={tasks.some((x) => x.origin === "demo") && liveTasks.length === 0 ? "demo" : "live"}
              liveLabel={t("common.liveTag")}
              demoLabel={t("common.demoTag")}
            />
          }
        >
          <div className="kpi-value">{String(tasks.length).padStart(2, "0")}</div>
          <div style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "6px 0 12px" }}>
            {t("dashboard.tasksSummary", { active: activeCount, completed: completedCount })}
          </div>
          <ProgressBar value={taskRatio} />
        </Card>

        <Card
          title={t("dashboard.performanceCard")}
          icon={<Gauge size={16} />}
          right={
            <span className="pill pill-mint">
              {backendOnline ? t("common.ready") : t("app.engineOffline")}
            </span>
          }
        >
          <div className="row-between" style={{ alignItems: "flex-end", marginBottom: 8 }}>
            <div>
              <div className="kpi-value">
                {metrics ? `${metrics.cpuPercent.toFixed(0)}%` : "CPU"}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                {t("dashboard.localMonitor")}
              </div>
            </div>
            {metrics && (
              <div style={{ textAlign: "right", fontSize: 12, color: "var(--text-secondary)" }}>
                <div>
                  {t("dashboard.memoryUsage")}:{" "}
                  <strong style={{ color: "var(--text-primary)" }}>
                    {metrics.memoryUsedGb}/{metrics.memoryTotalGb} GB ({metrics.memoryPercent}%)
                  </strong>
                </div>
                <div style={{ color: "var(--accent-mint)", marginTop: 3 }}>
                  {metrics.logicalCores} {t("common.threads")}
                </div>
              </div>
            )}
          </div>
          <ProgressBar value={metrics ? metrics.cpuPercent : 0} />
        </Card>
      </div>

      {/* Middle Wallet Recovery status card matching reference screenshot */}
      <Card
        title={t("dashboard.walletRecoveryCard")}
        subtitle={t("dashboard.walletRecoveryDesc")}
        right={<Wallet size={18} color="var(--accent-mint)" />}
      >
        <div className="row-between" style={{ padding: "8px 0" }}>
          <span style={{ fontWeight: 500 }}>{t("dashboard.addressDbLabel")}</span>
          <span
            style={{
              color: activeAddressDb ? "var(--accent-mint)" : "var(--text-secondary)",
              fontWeight: 500,
            }}
          >
            {activeAddressDb
              ? t("dashboard.addressDbLoaded", {
                  name: activeAddressDb.name,
                  count: activeAddressDb.uniqueValidCount,
                })
              : t("common.notLoaded")}
          </span>
        </div>
        <hr className="divider" />
        <div className="row-between" style={{ padding: "8px 0" }}>
          <span style={{ fontWeight: 500 }}>{t("dashboard.recoveryEngineLabel")}</span>
          <span
            style={{
              color: backendOnline && capabilities ? "var(--accent-mint)" : "var(--text-secondary)",
              fontWeight: 500,
            }}
          >
            {backendOnline && capabilities
              ? `BTCRecover ${capabilities.btcrecoverVersion}`
              : t("common.notConfigured")}
          </span>
        </div>
      </Card>

      {/* Bottom high-density 2-column grid */}
      <div className="grid-2">
        <Card
          title={t("dashboard.systemInventory")}
          icon={<Cpu size={16} />}
        >
          <div className="grid-2" style={{ gap: 10 }}>
            <div className="card-inset">
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t("dashboard.logicalCores")}
              </div>
              <div style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
                {capabilities?.logicalCores ?? metrics?.logicalCores ?? "—"}
              </div>
            </div>
            <div className="card-inset">
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t("dashboard.physicalCores")}
              </div>
              <div style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
                {capabilities?.physicalCores ?? metrics?.physicalCores ?? "—"}
              </div>
            </div>
            <div className="card-inset">
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t("dashboard.cryptoBackend")}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4, color: "var(--accent-mint)" }}>
                {capabilities ? `${capabilities.cryptoBackend} / ${capabilities.aesBackend}` : "—"}
              </div>
            </div>
            <div className="card-inset">
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t("dashboard.gpuOpencl")}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                {capabilities?.openclAvailable ? t("dashboard.available") : t("dashboard.unavailable")}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn btn-primary btn-sm" onClick={() => onNavigate("wallet-recovery")}>
              <Plus size={14} />
              <span>{t("dashboard.newRecoveryTask")}</span>
            </button>
            <button className="btn btn-sm" onClick={() => onNavigate("address-database")}>
              <Database size={14} />
              <span>{t("dashboard.manageAddressDb")}</span>
            </button>
            <button className="btn btn-sm" onClick={() => onNavigate("performance")}>
              <Play size={14} />
              <span>{t("dashboard.runBenchmark")}</span>
            </button>
          </div>
        </Card>

        <Card
          title={t("dashboard.recentTasks")}
          icon={<HardDrive size={16} />}
        >
          {tasks.length === 0 ? (
            <EmptyState
              icon={<Wallet size={24} />}
              title={t("dashboard.noTasksYet")}
              description={t("dashboard.demoToggleHint")}
              action={
                <button className="btn btn-sm" onClick={() => onNavigate("wallet-recovery")}>
                  {t("dashboard.newRecoveryTask")}
                </button>
              }
            />
          ) : (
            <div className="stack-sm">
              {tasks.slice(0, 4).map((task) => (
                <div key={task.id} className="card-inset" style={{ padding: "10px 12px" }}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <DataSourceTag
                        origin={task.origin}
                        liveLabel={t("common.liveTag")}
                        demoLabel={t("common.demoTag")}
                      />
                      <span
                        style={{
                          fontWeight: 600,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {task.name}
                      </span>
                    </div>
                    <StatusBadge
                      status={task.status}
                      label={t(`status.${task.status}` as TranslationKeys)}
                    />
                  </div>
                  <ProgressBar value={task.progressPercent} />
                  <div
                    className="row-between"
                    style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 6 }}
                  >
                    <span>
                      {task.mode} · {task.walletType}
                    </span>
                    <span>
                      {task.progressPercent.toFixed(1)}% · {task.speedPerSec} {t("perf.speedUnit")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
