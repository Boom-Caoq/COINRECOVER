import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Pause, Play, Target } from "lucide-react";
import { Card } from "../components/ui/Primitives";
import {
  desktopBridge,
  type PuzzleItem,
  type PuzzleListPayload,
  type PuzzleStatus,
} from "../services/bridge";

type Translate = (key: string, params?: Record<string, string | number>) => string;

const formatTime = (sec?: number): string =>
  sec === undefined ? "-" : new Date(sec * 1000).toLocaleString();

const Info: React.FC<{ label: string; value: string; mono?: boolean }> = ({ label, value, mono }) => (
  <div className="card-inset" style={{ padding: "8px 10px" }}>
    <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>{label}</div>
    <div className={mono ? "mono" : undefined} style={{ wordBreak: "break-all", fontSize: 13 }}>
      {value}
    </div>
  </div>
);

const Sparkline: React.FC<{ values: number[] }> = ({ values }) => {
  const data = values.length >= 2 ? values : [0, 0];
  const max = Math.max(...data, 1);
  const step = 6;
  const width = data.length * step;
  return (
    <svg width={width} height={34} viewBox={`0 0 ${width} 34`} aria-hidden="true">
      {data.map((value, index) => {
        const height = Math.max(2, (value / max) * 30);
        return (
          <rect
            key={index}
            x={index * step}
            y={34 - height}
            width={4}
            height={height}
            rx={1}
            fill="rgba(122,224,160,0.75)"
          />
        );
      })}
    </svg>
  );
};

export const BtcPuzzlePage: React.FC<{ t: Translate }> = ({ t }) => {
  const [list, setList] = useState<PuzzleListPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [backend, setBackend] = useState<"cpu" | "gpu">("cpu");
  const [threads, setThreads] = useState(4);
  const [status, setStatus] = useState<PuzzleStatus | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rateHistory, setRateHistory] = useState<number[]>([]);
  const [foundAddress, setFoundAddress] = useState<string | null>(null);

  const errText = useCallback(
    (err: unknown): string => {
      const se = (err as { structuredError?: { key: string; params?: Record<string, string | number> } })
        ?.structuredError;
      if (se?.key) return t(se.key, se.params);
      return err instanceof Error ? err.message : String(err);
    },
    [t]
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      setList(await desktopBridge.puzzles());
    } catch (err) {
      setErrorMsg(errText(err));
    } finally {
      setLoading(false);
    }
  }, [errText]);

  useEffect(() => {
    void loadList();
    const timer = setInterval(() => void loadList(), 15000);
    return () => clearInterval(timer);
  }, [loadList]);

  const unsolved = useMemo<PuzzleItem[]>(
    () => (list?.puzzles ?? []).filter((p) => !p.solvedOnChain),
    [list]
  );

  useEffect(() => {
    if (selected === null && unsolved.length > 0) setSelected(unsolved[0].puzzle);
  }, [unsolved, selected]);

  const current = useMemo<PuzzleItem | null>(
    () => (list?.puzzles ?? []).find((p) => p.puzzle === selected) ?? null,
    [list, selected]
  );

  useEffect(() => {
    if (selected === null) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const s = await desktopBridge.puzzleStatus(selected);
        if (!cancelled) setStatus(s);
      } catch {
        // transient errors are ignored; the next tick retries
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selected]);

  useEffect(() => {
    if (!status?.running) return;
    setRateHistory((prev) => [...prev.slice(-23), status.keysPerSec]);
  }, [status?.running, status?.keysPerSec]);

  const running = status?.running ?? current?.running ?? false;

  const handleStart = async () => {
    if (selected === null) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const started = await desktopBridge.startPuzzle(selected, { backend, threads });
      setFoundAddress(started.address ?? null);
      setRateHistory([]);
      await loadList();
    } catch (err) {
      setErrorMsg(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePause = async () => {
    if (selected === null) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await desktopBridge.pausePuzzle(selected);
      await loadList();
    } catch (err) {
      setErrorMsg(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const liveText = (() => {
    if (!list) return t("puzzle.loading");
    if (!list.ok) {
      if (list.fromCache) {
        return list.error
          ? t("puzzle.liveCachedFailed", { time: formatTime(list.fetchedAt), detail: list.error })
          : t("puzzle.liveCached", { time: formatTime(list.fetchedAt) });
      }
      return t("puzzle.liveFailed", { detail: list.error ?? "" });
    }
    if (list.fromCache) return t("puzzle.liveCached", { time: formatTime(list.fetchedAt) });
    return t("puzzle.liveOk");
  })();

  return (
    <div className="stack-md">
      <div className="page-header">
        <h1>{t("nav.btcPuzzle")}</h1>
        <p>{t("puzzle.subtitle")}</p>
      </div>

      {errorMsg && (
        <div
          className="card"
          style={{
            borderColor: "rgba(224,122,122,0.45)",
            background: "var(--status-err-bg)",
            color: "var(--status-err)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      <Card title={t("puzzle.live")} icon={<Target size={16} />}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span>{liveText}</span>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span>{t("puzzle.solvedCount", { count: list?.solvedCount ?? 0 })}</span>
            <button className="btn btn-sm" onClick={() => void loadList()} disabled={loading}>
              {t("puzzle.refresh")}
            </button>
          </div>
        </div>
      </Card>

      <Card title={t("puzzle.select")}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div>
            <label className="field-label">{t("puzzle.select")}</label>
            <select
              className="select"
              value={selected ?? ""}
              onChange={(e) => setSelected(Number(e.target.value))}
              disabled={running}
            >
              {unsolved.map((p) => (
                <option key={p.puzzle} value={p.puzzle}>
                  {`#${p.puzzle} · ${p.rewardBtc ?? "-"} BTC · ${p.local.scannedPercent.toFixed(4)}%`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">{t("puzzle.backend")}</label>
            <select
              className="select"
              value={backend}
              onChange={(e) => setBackend(e.target.value as "cpu" | "gpu")}
              disabled={running}
            >
              <option value="cpu">{t("puzzle.backendCpu")}</option>
              <option value="gpu" disabled>
                {t("puzzle.backendGpu")}
              </option>
            </select>
          </div>
          <div>
            <label className="field-label">{t("puzzle.threads")}</label>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input
                type="range"
                min={1}
                max={16}
                value={threads}
                disabled={running}
                onChange={(e) => setThreads(Math.max(1, Math.min(256, Number(e.target.value) || 1)))}
                style={{ flex: 1, accentColor: "rgba(122,224,160,0.85)" }}
              />
              <span className="mono" style={{ minWidth: 28, textAlign: "right" }}>{threads}</span>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
              {t("puzzle.threadHint")}
            </div>
          </div>
        </div>
        <div
          className="card-inset"
          style={{ marginTop: 12, padding: "8px 10px", fontSize: 12, color: "var(--text-muted)" }}
        >
          {t("puzzle.resumeHint")}
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
          <button
            className="btn btn-primary"
            onClick={() => void handleStart()}
            disabled={busy || running || !current || current.solvedOnChain}
          >
            <Play size={14} />
            <span>{t("puzzle.start")}</span>
          </button>
          <button className="btn" onClick={() => void handlePause()} disabled={busy || !running}>
            <Pause size={14} />
            <span>{t("puzzle.pause")}</span>
          </button>
        </div>
      </Card>

      {current && (
        <Card title={`#${current.puzzle}`}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            <Info label={t("puzzle.reward")} value={`${current.rewardBtc ?? "-"} BTC`} />
            <Info label={t("puzzle.keyspace")} value={current.keyspaceSize.toLocaleString()} />
            <Info label={t("puzzle.range")} value={`${current.rangeStartHex} – ${current.rangeEndHex}`} mono />
            <Info
              label={t("puzzle.localStatus")}
              value={`${t("puzzle.st." + current.local.status)} · ${t("puzzle.scanned", {
                percent: current.local.scannedPercent.toFixed(4),
              })}`}
            />
          </div>
          {running && status && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 8,
                border: "1px solid rgba(122,224,160,0.25)",
                background: "rgba(122,224,160,0.05)",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
                <div>
                  <div className="mono" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>
                    {status.keysPerSec.toFixed(0)}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {t("puzzle.rate", { rate: status.keysPerSec.toFixed(0) })}
                  </div>
                </div>
                <Sparkline values={rateHistory} />
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, marginLeft: "auto" }}>
                  <span>{t("puzzle.checked", { count: status.keysChecked })}</span>
                  <span>{t("puzzle.elapsed", { seconds: Math.round(status.elapsedSec) })}</span>
                  <span>{t("puzzle.activeThreads", { count: status.threads ?? threads })}</span>
                </div>
              </div>
              <div
                style={{
                  marginTop: 10,
                  height: 6,
                  borderRadius: 4,
                  background: "rgba(255,255,255,0.08)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(0.5, Math.min(100, current.local.scannedPercent))}%`,
                    height: "100%",
                    background: "rgba(122,224,160,0.75)",
                  }}
                />
              </div>
              <div style={{ marginTop: 4, fontSize: 11, color: "var(--text-muted)" }}>
                {t("puzzle.scanned", { percent: current.local.scannedPercent.toFixed(6) })}
              </div>
            </div>
          )}
          {current.local.foundKeyHex && (
            <div
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 8,
                border: "1px solid rgba(122,224,160,0.45)",
                background: "rgba(122,224,160,0.08)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                <CheckCircle2 size={16} />
                <span>{t("puzzle.foundTitle")}</span>
              </div>
              <div className="mono" style={{ marginTop: 6, wordBreak: "break-all" }}>
                {current.local.foundKeyHex}
              </div>
              {foundAddress && (
                <div style={{ marginTop: 6, fontSize: 12, wordBreak: "break-all" }}>
                  <span style={{ color: "var(--text-muted)" }}>{t("puzzle.address")}: </span>
                  <span className="mono">{foundAddress}</span>
                </div>
              )}
              <div style={{ marginTop: 6, fontSize: 12, opacity: 0.85 }}>{t("puzzle.foundHint")}</div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
