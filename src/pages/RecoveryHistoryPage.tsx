import React, { useState } from "react";
import { Check, Copy, Download, Eye, EyeOff, FileText, History, X } from "lucide-react";
import type { AppSettings, RecoveryTask } from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import {
  Card,
  DataSourceTag,
  EmptyState,
  StatusBadge,
} from "../components/ui/Primitives";
import { triggerLocalDownload } from "../services/bridge";

interface RecoveryHistoryPageProps {
  tasks: RecoveryTask[];
  settings: AppSettings;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

export const RecoveryHistoryPage: React.FC<RecoveryHistoryPageProps> = ({
  tasks,
  settings,
  t,
}) => {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inspectTask, setInspectTask] = useState<RecoveryTask | null>(null);

  const completed = tasks.filter((item) =>
    ["found", "not_found", "stopped", "error"].includes(item.status)
  );

  const isVisible = (id: string) =>
    settings.maskSensitiveValues ? Boolean(revealedIds[id]) : revealedIds[id] !== false;

  const exportTask = (task: RecoveryTask, format: "json" | "txt") => {
    const safeName = task.name.replace(/[^a-zA-Z0-9_-]+/g, "_") || task.id;
    if (format === "json") {
      triggerLocalDownload(
        `${safeName}.json`,
        JSON.stringify(task, null, 2),
        "application/json;charset=utf-8"
      );
    } else {
      const lines = [
        `Task: ${task.name}`,
        `Status: ${task.status}`,
        `Mode: ${task.mode} / ${task.walletType}`,
        `Tested: ${task.testedCount}`,
        `Finished: ${task.finishedAt ?? task.createdAt}`,
        `Result: ${task.resultSecret ?? "(none)"}`,
        "",
        "--- Output ---",
        ...task.rawOutputTail,
      ];
      triggerLocalDownload(`${safeName}.txt`, lines.join("\n"));
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <h1>{t("history.title")}</h1>
        <p>{t("history.subtitle")}</p>
      </div>

      {completed.length === 0 ? (
        <EmptyState
          icon={<History size={26} />}
          title={t("history.emptyTitle")}
          description={t("history.emptyDesc")}
        />
      ) : (
        <div className="stack-md">
          {completed.map((task) => {
            const showSecret = isVisible(task.id);
            return (
              <Card
                key={task.id}
                title={task.name}
                subtitle={`${t("history.modeAndType")}: ${task.mode} · ${task.walletType}`}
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
                {task.resultSecret && (
                  <div className="card-inset" style={{ marginBottom: 12 }}>
                    <div className="row-between" style={{ marginBottom: 6 }}>
                      <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                        {t("history.resultSecretLabel")}
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className="btn btn-sm"
                          onClick={() =>
                            setRevealedIds((prev) => ({
                              ...prev,
                              [task.id]: !showSecret,
                            }))
                          }
                        >
                          {showSecret ? <EyeOff size={13} /> : <Eye size={13} />}
                          <span>{showSecret ? t("common.hide") : t("common.reveal")}</span>
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            await navigator.clipboard.writeText(task.resultSecret ?? "");
                            setCopiedId(task.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                        >
                          {copiedId === task.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === task.id ? t("common.copied") : t("common.copy")}</span>
                        </button>
                      </div>
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 13,
                        color: showSecret ? "var(--accent-mint)" : "var(--text-muted)",
                        wordBreak: "break-word",
                      }}
                    >
                      {showSecret ? task.resultSecret : t("history.maskedValue")}
                    </div>
                  </div>
                )}

                <div className="row-between" style={{ flexWrap: "wrap" }}>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {t("history.finishedAtLabel")}:{" "}
                    {task.finishedAt ? new Date(task.finishedAt).toLocaleString() : "—"} ·{" "}
                    {t("tasks.testedLabel")}: {task.testedCount.toLocaleString()}
                  </div>

                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn btn-sm" onClick={() => setInspectTask(task)}>
                      <FileText size={13} />
                      <span>{t("history.viewLogsBtn")}</span>
                    </button>
                    <button className="btn btn-sm" onClick={() => exportTask(task, "txt")}>
                      <Download size={13} />
                      <span>{t("history.exportTxtBtn")}</span>
                    </button>
                    <button className="btn btn-sm" onClick={() => exportTask(task, "json")}>
                      <Download size={13} />
                      <span>{t("history.exportJsonBtn")}</span>
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {inspectTask && (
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
              <span style={{ fontWeight: 600 }}>{inspectTask.name}</span>
              <button className="btn btn-sm" onClick={() => setInspectTask(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="modal-body">
              <pre
                className="mono card-inset"
                style={{
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  fontSize: 12,
                  color: "var(--text-secondary)",
                }}
              >
                {inspectTask.rawOutputTail.length > 0
                  ? inspectTask.rawOutputTail.join("\n")
                  : t("common.none")}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
