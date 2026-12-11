import React, { useMemo, useState } from "react";
import { Activity, Download, Trash2 } from "lucide-react";
import type { LocalizedEventLog, LogLevel } from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import { Card, DataSourceTag, EmptyState } from "../components/ui/Primitives";
import { desktopBridge, triggerLocalDownload } from "../services/bridge";

interface ActivityLogsPageProps {
  logs: LocalizedEventLog[];
  onRefreshBootstrap: () => Promise<void>;
  t: (key: TranslationKeys | string, params?: Record<string, string | number>) => string;
}

export const ActivityLogsPage: React.FC<ActivityLogsPageProps> = ({
  logs,
  onRefreshBootstrap,
  t,
}) => {
  const [levelFilter, setLevelFilter] = useState<"all" | LogLevel>("all");
  const [query, setQuery] = useState("");

  const renderedLogs = useMemo(() => {
    return logs
      .map((entry) => ({
        ...entry,
        text: t(entry.messageKey, entry.params),
      }))
      .filter((entry) => {
        if (levelFilter !== "all" && entry.level !== levelFilter) return false;
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          return (
            entry.text.toLowerCase().includes(q) ||
            (entry.rawDetail ?? "").toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [logs, levelFilter, query, t]);

  const handleExport = () => {
    const content = renderedLogs
      .map(
        (l) =>
          `[${new Date(l.timestamp).toISOString()}] [${l.origin.toUpperCase()}] [${l.level.toUpperCase()}] ${l.text}`
      )
      .join("\n");
    triggerLocalDownload("coinrecover-activity-logs.txt", content);
  };

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: "wrap" }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <h1>{t("logs.title")}</h1>
          <p>{t("logs.subtitle")}</p>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm" onClick={handleExport} disabled={renderedLogs.length === 0}>
            <Download size={13} />
            <span>{t("logs.exportBtn")}</span>
          </button>
          <button
            className="btn btn-sm btn-danger"
            disabled={logs.length === 0}
            onClick={async () => {
              await desktopBridge.clearLogs();
              await onRefreshBootstrap();
            }}
          >
            <Trash2 size={13} />
            <span>{t("logs.clearBtn")}</span>
          </button>
        </div>
      </div>

      <Card>
        <div className="row-between" style={{ marginBottom: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(
              [
                ["all", "logs.levelAll"],
                ["info", "logs.levelInfo"],
                ["success", "logs.levelSuccess"],
                ["warning", "logs.levelWarning"],
                ["error", "logs.levelError"],
              ] as const
            ).map(([id, key]) => (
              <button
                key={id}
                className={`btn btn-sm ${levelFilter === id ? "btn-primary" : ""}`}
                onClick={() => setLevelFilter(id)}
              >
                {t(key)}
              </button>
            ))}
          </div>

          <input
            className="input"
            style={{ width: 240 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("common.searchPlaceholder")}
          />
        </div>

        {renderedLogs.length === 0 ? (
          <EmptyState
            icon={<Activity size={24} />}
            title={t("logs.emptyTitle")}
            description={t("logs.emptyDesc")}
          />
        ) : (
          <div className="stack-sm">
            {renderedLogs.map((entry) => {
              const badgeCls =
                entry.level === "success"
                  ? "pill-mint"
                  : entry.level === "warning"
                  ? "pill-warn"
                  : entry.level === "error"
                  ? "pill-err"
                  : "pill-info";
              return (
                <div
                  key={entry.id}
                  className="card-inset"
                  style={{ padding: "9px 12px", display: "flex", flexDirection: "column", gap: 4 }}
                >
                  <div className="row-between" style={{ gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <DataSourceTag
                        origin={entry.origin}
                        liveLabel={t("common.liveTag")}
                        demoLabel={t("common.demoTag")}
                      />
                      <span className={`pill ${badgeCls}`}>
                        {t(`logs.level${entry.level[0].toUpperCase()}${entry.level.slice(1)}`)}
                      </span>
                      <span style={{ fontSize: 12.5 }}>{entry.text}</span>
                    </div>
                    <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  {entry.rawDetail && (
                    <pre
                      className="mono"
                      style={{
                        margin: "4px 0 0",
                        fontSize: 11,
                        color: "var(--text-secondary)",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {entry.rawDetail}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
};
