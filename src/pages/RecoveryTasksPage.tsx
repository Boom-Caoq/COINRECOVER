import React, { useState } from "react";
import { ListChecks, Pause, Play, Square, Trash2 } from "lucide-react";
import type { NavPage, RecoveryTask } from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import {
  Card,
  ConfirmDialog,
  DataSourceTag,
  EmptyState,
  ProgressBar,
  StatusBadge,
} from "../components/ui/Primitives";
import { desktopBridge } from "../services/bridge";

interface RecoveryTasksPageProps {
  tasks: RecoveryTask[];
  onRefreshBootstrap: () => Promise<void>;
  onNavigate: (page: NavPage) => void;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

function formatDuration(sec: number | null): string {
  if (sec === null || sec < 0) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

export const RecoveryTasksPage: React.FC<RecoveryTasksPageProps> = ({
  tasks,
  onRefreshBootstrap,
  onNavigate,
  t,
}) => {
  const [filter, setFilter] = useState<"all" | "active" | "completed">("all");
  const [confirmStopTask, setConfirmStopTask] = useState<RecoveryTask | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<RecoveryTask | null>(null);

  const filtered = tasks.filter((task) => {
    if (filter === "active") {
      return ["queued", "running", "paused"].includes(task.status);
    }
    if (filter === "completed") {
      return ["found", "not_found", "stopped", "error"].includes(task.status);
    }
    return true;
  });

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1>{t("tasks.title")}</h1>
          <p>{t("tasks.subtitle")}</p>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          {(
            [
              ["all", "tasks.filterAll"],
              ["active", "tasks.filterActive"],
              ["completed", "tasks.filterCompleted"],
            ] as const
          ).map(([id, key]) => (
            <button
              key={id}
              className={`btn btn-sm ${filter === id ? "btn-primary" : ""}`}
              onClick={() => setFilter(id)}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ListChecks size={26} />}
          title={t("tasks.emptyTitle")}
          description={t("tasks.emptyDesc")}
          action={
            <button className="btn btn-primary btn-sm" onClick={() => onNavigate("wallet-recovery")}>
              {t("dashboard.newRecoveryTask")}
            </button>
          }
        />
      ) : (
        <div className="stack-md">
          {filtered.map((task) => {
            const isDemo = task.origin === "demo";
            const canStartOrResume =
              !isDemo && ["queued", "paused", "stopped", "error"].includes(task.status);
            const canPause = !isDemo && task.status === "running";
            const canStop = !isDemo && ["running", "paused"].includes(task.status);

            return (
              <Card
                key={task.id}
                title={task.name}
                subtitle={`${task.mode} · ${task.walletType}`}
                right={
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <DataSourceTag
                      origin={task.origin}
                      liveLabel={t("common.liveTag")}
                      demoLabel={t("common.demoTag")}
                    />
                    <StatusBadge
                      status={task.status}
                      label={t(`status.${task.status}` as TranslationKeys)}
                    />
                  </div>
                }
              >
                <div style={{ marginBottom: 10 }}>
                  <ProgressBar value={task.progressPercent} />
                </div>

                <div className="grid-4" style={{ gap: 8, marginBottom: 10 }}>
                  <div className="card-inset" style={{ padding: "8px 10px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("tasks.speedLabel")}</div>
                    <div style={{ fontWeight: 600 }}>
                      {task.speedPerSec} {t("perf.speedUnit")}
                    </div>
                  </div>
                  <div className="card-inset" style={{ padding: "8px 10px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("tasks.testedLabel")}</div>
                    <div style={{ fontWeight: 600 }}>
                      {task.testedCount.toLocaleString()}
                      {task.totalEstimate ? ` / ${task.totalEstimate.toLocaleString()}` : ""}
                    </div>
                  </div>
                  <div className="card-inset" style={{ padding: "8px 10px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {t("tasks.elapsedLabel")} / {t("tasks.etaLabel")}
                    </div>
                    <div style={{ fontWeight: 600 }}>
                      {formatDuration(task.elapsedSeconds)} / {formatDuration(task.etaSeconds)}
                    </div>
                  </div>
                  <div className="card-inset" style={{ padding: "8px 10px" }}>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("tasks.checkpointLabel")}</div>
                    <div style={{ fontWeight: 600, color: "var(--accent-mint)" }}>
                      --skip {task.skipCheckpoint.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="card-inset mono" style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 10, overflowX: "auto" }}>
                  <span style={{ color: "var(--text-muted)", marginRight: 6 }}>{t("tasks.cliLabel")}:</span>
                  python {task.cliPreview.join(" ")}
                </div>

                {task.rawOutputTail.length > 0 && (
                  <div className="card-inset" style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>
                      {t("tasks.outputLabel")}
                    </div>
                    <pre
                      className="mono"
                      style={{
                        margin: 0,
                        fontSize: 11,
                        color: "var(--text-secondary)",
                        maxHeight: 90,
                        overflowY: "auto",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {task.rawOutputTail.slice(-5).join("\n")}
                    </pre>
                  </div>
                )}

                {task.errorDetail && (
                  <div
                    className="card-inset"
                    style={{
                      marginBottom: 10,
                      color: "var(--status-err)",
                      borderColor: "rgba(224,122,122,0.35)",
                      fontSize: 12,
                    }}
                  >
                    {task.errorDetail}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  {canStartOrResume && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        await desktopBridge.startTask(task.id);
                        await onRefreshBootstrap();
                      }}
                    >
                      <Play size={13} />
                      <span>{task.skipCheckpoint > 0 ? t("common.resume") : t("common.start")}</span>
                    </button>
                  )}
                  {canPause && (
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        await desktopBridge.pauseTask(task.id);
                        await onRefreshBootstrap();
                      }}
                    >
                      <Pause size={13} />
                      <span>{t("common.pause")}</span>
                    </button>
                  )}
                  {canStop && (
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => setConfirmStopTask(task)}
                    >
                      <Square size={13} />
                      <span>{t("common.stop")}</span>
                    </button>
                  )}
                  <button
                    className="btn btn-sm"
                    onClick={() => setConfirmDeleteTask(task)}
                  >
                    <Trash2 size={13} />
                    <span>{t("common.delete")}</span>
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmStopTask)}
        title={t("tasks.confirmStopTitle")}
        message={t("tasks.confirmStopMsg", { name: confirmStopTask?.name ?? "" })}
        confirmLabel={t("common.stop")}
        cancelLabel={t("common.cancel")}
        danger
        onCancel={() => setConfirmStopTask(null)}
        onConfirm={async () => {
          if (confirmStopTask) {
            await desktopBridge.stopTask(confirmStopTask.id);
            setConfirmStopTask(null);
            await onRefreshBootstrap();
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteTask)}
        title={t("tasks.confirmDeleteTitle")}
        message={t("tasks.confirmDeleteMsg", { name: confirmDeleteTask?.name ?? "" })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        danger
        onCancel={() => setConfirmDeleteTask(null)}
        onConfirm={async () => {
          if (confirmDeleteTask) {
            await desktopBridge.deleteTask(confirmDeleteTask.id);
            setConfirmDeleteTask(null);
            await onRefreshBootstrap();
          }
        }}
      />
    </div>
  );
};
