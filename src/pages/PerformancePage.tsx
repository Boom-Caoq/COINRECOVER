import React, { useState } from "react";
import { Cpu, Gauge, MemoryStick, Play, Zap } from "lucide-react";
import type {
  AppSettings,
  BenchmarkResult,
  EngineCapabilities,
  RecoveryTask,
  SystemMetrics,
} from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import { Card, EmptyState, ProgressBar } from "../components/ui/Primitives";
import { desktopBridge } from "../services/bridge";

interface PerformancePageProps {
  metrics: SystemMetrics | null;
  capabilities: EngineCapabilities | null;
  tasks: RecoveryTask[];
  benchmarks: BenchmarkResult[];
  settings: AppSettings;
  onRefreshBootstrap: () => Promise<void>;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

export const PerformancePage: React.FC<PerformancePageProps> = ({
  metrics,
  capabilities,
  tasks,
  benchmarks,
  settings,
  onRefreshBootstrap,
  t,
}) => {
  const [walletType, setWalletType] = useState("bip39");
  const [duration, setDuration] = useState(5);
  const [threads, setThreads] = useState(settings.defaultThreads || 4);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeRate = tasks
    .filter((tk) => tk.status === "running")
    .reduce((sum, tk) => sum + (tk.speedPerSec || 0), 0);

  const handleBenchmark = async () => {
    setErrorMsg(null);
    setRunning(true);
    try {
      await desktopBridge.runBenchmark(walletType, duration, threads);
      await onRefreshBootstrap();
    } catch (err) {
      setErrorMsg(
        t("err.benchmarkFailed", { detail: err instanceof Error ? err.message : String(err) })
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <h1>{t("perf.title")}</h1>
        <p>{t("perf.subtitle")}</p>
      </div>

      <div className="grid-4">
        <Card title={t("perf.cpuCard")} icon={<Cpu size={15} />}>
          <div className="kpi-value">{metrics ? `${metrics.cpuPercent.toFixed(1)}%` : "—"}</div>
          <div style={{ marginTop: 10 }}>
            <ProgressBar value={metrics?.cpuPercent ?? 0} />
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 6 }}>
            {metrics?.logicalCores ?? "—"} {t("common.threads")}
          </div>
        </Card>

        <Card title={t("perf.memCard")} icon={<MemoryStick size={15} />}>
          <div className="kpi-value">{metrics ? `${metrics.memoryPercent.toFixed(1)}%` : "—"}</div>
          <div style={{ marginTop: 10 }}>
            <ProgressBar value={metrics?.memoryPercent ?? 0} />
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 6 }}>
            {metrics ? `${metrics.memoryUsedGb} / ${metrics.memoryTotalGb} GB` : "—"}
          </div>
        </Card>

        <Card title={t("perf.speedCard")} icon={<Gauge size={15} />}>
          <div className="kpi-value" style={{ color: "var(--accent-mint)" }}>
            {activeRate.toLocaleString()}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 8 }}>
            {t("perf.speedUnit")}
          </div>
        </Card>

        <Card title={t("perf.backendCard")} icon={<Zap size={15} />}>
          <div style={{ fontSize: 16, fontWeight: 700, color: "var(--accent-mint)", marginTop: 4 }}>
            {capabilities?.cryptoBackend ?? "—"}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
            AES: {capabilities?.aesBackend ?? "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
            OpenCL: {capabilities?.openclAvailable ? t("dashboard.available") : t("dashboard.unavailable")}
          </div>
        </Card>
      </div>

      <Card
        title={t("perf.benchmarkSection")}
        subtitle={t("perf.benchmarkDesc")}
      >
        {errorMsg && (
          <div
            className="card-inset"
            style={{
              marginBottom: 12,
              borderColor: "rgba(224,122,122,0.45)",
              color: "var(--status-err)",
            }}
          >
            {errorMsg}
          </div>
        )}

        <div className="grid-4" style={{ alignItems: "end" }}>
          <div>
            <label className="field-label">{t("perf.benchmarkWalletType")}</label>
            <select
              className="select"
              value={walletType}
              onChange={(e) => setWalletType(e.target.value)}
            >
              {(capabilities?.seedWalletTypes ?? [{ id: "bip39", label: "Bitcoin Standard BIP39" }]).map(
                (w) => (
                  <option key={w.id} value={w.id}>
                    {w.id}
                  </option>
                )
              )}
            </select>
          </div>
          <div>
            <label className="field-label">{t("perf.benchmarkDuration")}</label>
            <input
              type="number"
              min={2}
              max={60}
              className="input"
              value={duration}
              onChange={(e) => setDuration(Math.max(2, Math.min(60, Number(e.target.value) || 5)))}
            />
          </div>
          <div>
            <label className="field-label">{t("recovery.threadsLabel")}</label>
            <input
              type="number"
              min={1}
              max={128}
              className="input"
              value={threads}
              onChange={(e) => setThreads(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div>
            <button
              className="btn btn-primary"
              style={{ width: "100%" }}
              disabled={running}
              onClick={handleBenchmark}
            >
              <Play size={14} />
              <span>{running ? t("perf.benchmarkRunning") : t("perf.startBenchmarkBtn")}</span>
            </button>
          </div>
        </div>
      </Card>

      <Card title={t("perf.benchmarkHistoryTitle")}>
        {benchmarks.length === 0 ? (
          <EmptyState
            icon={<Gauge size={24} />}
            title={t("perf.noBenchmarkEmpty")}
            description={t("perf.benchmarkDesc")}
          />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("perf.benchmarkWalletType")}</th>
                <th>{t("recovery.threadsLabel")}</th>
                <th>{t("perf.benchmarkDuration")}</th>
                <th>{t("tasks.speedLabel")}</th>
                <th>{t("history.finishedAtLabel")}</th>
              </tr>
            </thead>
            <tbody>
              {benchmarks.map((item) => (
                <tr key={item.id}>
                  <td className="mono">{item.walletType}</td>
                  <td>{item.threads}</td>
                  <td>
                    {item.durationSeconds} {t("common.seconds")}
                  </td>
                  <td style={{ color: "var(--accent-mint)", fontWeight: 600 }}>
                    {item.speedPerSec.toLocaleString()} {t("perf.speedUnit")}
                  </td>
                  <td style={{ color: "var(--text-secondary)" }}>
                    {new Date(item.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
};
