import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  FileUp,
  Hammer,
  Trash2,
} from "lucide-react";
import type { AddressDbSummary } from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import { Card, DataSourceTag, EmptyState } from "../components/ui/Primitives";
import { desktopBridge, pickLocalFile, triggerLocalDownload } from "../services/bridge";

interface AddressDatabasePageProps {
  addressDbs: AddressDbSummary[];
  activeAddressDbId: string | null;
  onRefreshBootstrap: () => Promise<void>;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

export const AddressDatabasePage: React.FC<AddressDatabasePageProps> = ({
  addressDbs,
  activeAddressDbId,
  onRefreshBootstrap,
  t,
}) => {
  const [dbName, setDbName] = useState("");
  const [rawText, setRawText] = useState("");
  const [sourcePath, setSourcePath] = useState("manual-input");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedDb = addressDbs.find((d) => d.id === activeAddressDbId) ?? addressDbs[0] ?? null;

  const handleImportButton = async () => {
    setErrorMsg(null);
    const nativePath = await pickLocalFile([{ name: "Address List", extensions: ["txt", "csv"] }]);
    if (nativePath) {
      setBusy(true);
      try {
        await desktopBridge.importAddressFile({
          name: dbName.trim() || nativePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || "AddressDB",
          filePath: nativePath,
          buildBinaryDb: false,
        });
        await onRefreshBootstrap();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    if (!dbName.trim()) {
      setDbName(file.name.replace(/\.[^.]+$/, ""));
    }
    setSourcePath(file.name);
  };

  const handleValidate = async (buildBinaryDb: boolean) => {
    setErrorMsg(null);
    if (!rawText.trim()) {
      setErrorMsg(t("err.addressListEmpty"));
      return;
    }
    setBusy(true);
    try {
      await desktopBridge.importAddressText({
        name: dbName.trim() || "Address List",
        rawText,
        sourcePath,
        buildBinaryDb,
      });
      await onRefreshBootstrap();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(
        msg === "err.addressListEmpty"
          ? t("err.addressListEmpty")
          : buildBinaryDb
          ? t("err.addressDbBuildFailed", { detail: msg })
          : msg
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <h1>{t("addrdb.title")}</h1>
        <p>{t("addrdb.subtitle")}</p>
      </div>

      {errorMsg && (
        <div
          className="card"
          style={{
            borderColor: "rgba(224,122,122,0.45)",
            background: "var(--status-err-bg)",
            color: "var(--status-err)",
            padding: "10px 14px",
          }}
        >
          {errorMsg}
        </div>
      )}

      <div className="grid-2">
        <Card
          title={t("addrdb.importCard")}
          icon={<Database size={16} />}
          right={
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv"
                style={{ display: "none" }}
                onChange={handleFileChosen}
              />
              <button className="btn btn-sm" onClick={handleImportButton} disabled={busy}>
                <FileUp size={14} />
                <span>{t("addrdb.importFileBtn")}</span>
              </button>
            </>
          }
        >
          <div style={{ marginBottom: 10 }}>
            <label className="field-label">{t("addrdb.dbNameLabel")}</label>
            <input
              className="input"
              value={dbName}
              onChange={(e) => setDbName(e.target.value)}
              placeholder={t("addrdb.dbNamePlaceholder")}
            />
          </div>

          <div style={{ marginBottom: 12 }}>
            <label className="field-label">{t("addrdb.pasteTitle")}</label>
            <textarea
              className="textarea"
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={t("addrdb.pastePlaceholder")}
            />
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => handleValidate(false)}
            >
              <CheckCircle2 size={14} />
              <span>{t("addrdb.validateAndLoadBtn")}</span>
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => handleValidate(true)}
            >
              <Hammer size={14} />
              <span>{t("addrdb.buildBinaryDbBtn")}</span>
            </button>
          </div>
        </Card>

        <Card
          title={t("addrdb.statsCard")}
          right={
            selectedDb ? (
              <DataSourceTag
                origin={selectedDb.origin}
                liveLabel={t("common.liveTag")}
                demoLabel={t("common.demoTag")}
              />
            ) : null
          }
        >
          {!selectedDb ? (
            <EmptyState
              icon={<Database size={24} />}
              title={t("common.notLoaded")}
              description={t("addrdb.noDbsEmpty")}
            />
          ) : (
            <div className="stack-sm">
              <div className="grid-4" style={{ gap: 8 }}>
                <div className="card-inset">
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("addrdb.totalLines")}</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{selectedDb.totalLines}</div>
                </div>
                <div className="card-inset">
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("addrdb.uniqueValid")}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "var(--accent-mint)" }}>
                    {selectedDb.uniqueValidCount}
                  </div>
                </div>
                <div className="card-inset">
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("addrdb.duplicatesRemoved")}</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{selectedDb.duplicateCount}</div>
                </div>
                <div className="card-inset">
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("addrdb.invalidCount")}</div>
                  <div
                    style={{
                      fontSize: 18,
                      fontWeight: 700,
                      color: selectedDb.invalidCount > 0 ? "var(--status-err)" : "inherit",
                    }}
                  >
                    {selectedDb.invalidCount}
                  </div>
                </div>
              </div>

              <div className="card-inset">
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                  {t("addrdb.formatBreakdown")}
                </div>
                <div className="grid-2" style={{ gap: 6, fontSize: 12 }}>
                  <div className="row-between">
                    <span style={{ color: "var(--text-secondary)" }}>{t("addrdb.fmtP2pkh")}</span>
                    <strong>{selectedDb.formatCounts.btc_p2pkh}</strong>
                  </div>
                  <div className="row-between">
                    <span style={{ color: "var(--text-secondary)" }}>{t("addrdb.fmtP2sh")}</span>
                    <strong>{selectedDb.formatCounts.btc_p2sh}</strong>
                  </div>
                  <div className="row-between">
                    <span style={{ color: "var(--text-secondary)" }}>{t("addrdb.fmtBech32")}</span>
                    <strong>{selectedDb.formatCounts.btc_bech32}</strong>
                  </div>
                  <div className="row-between">
                    <span style={{ color: "var(--text-secondary)" }}>{t("addrdb.fmtTaproot")}</span>
                    <strong>{selectedDb.formatCounts.btc_taproot}</strong>
                  </div>
                  <div className="row-between">
                    <span style={{ color: "var(--text-secondary)" }}>{t("addrdb.fmtEth")}</span>
                    <strong>{selectedDb.formatCounts.eth_evm}</strong>
                  </div>
                  <div className="row-between">
                    <span style={{ color: "var(--text-secondary)" }}>{t("addrdb.fmtOther")}</span>
                    <strong>{selectedDb.formatCounts.other_supported}</strong>
                  </div>
                </div>
              </div>

              {selectedDb.sampleInvalid.length > 0 && (
                <div className="card-inset">
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: "var(--status-warn)" }}>
                    {t("addrdb.invalidSamplesTitle")}
                  </div>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("addrdb.lineCol")}</th>
                        <th>{t("addrdb.addressCol")}</th>
                        <th>{t("addrdb.reasonCol")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDb.sampleInvalid.slice(0, 5).map((item, i) => (
                        <tr key={i}>
                          <td>{item.line}</td>
                          <td className="mono">{item.value}</td>
                          <td style={{ color: "var(--status-err)" }}>
                            {t("err.invalidAddressFormat", { line: item.line })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Saved Databases Table */}
      <Card title={t("addrdb.savedDbsTitle")}>
        {addressDbs.length === 0 ? (
          <EmptyState
            icon={<Database size={24} />}
            title={t("common.notLoaded")}
            description={t("addrdb.noDbsEmpty")}
          />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("addrdb.dbNameLabel")}</th>
                  <th>{t("addrdb.uniqueValid")}</th>
                  <th>{t("addrdb.duplicatesRemoved")}</th>
                  <th>{t("addrdb.invalidCount")}</th>
                  <th>BTCRecover .db</th>
                  <th style={{ textAlign: "right" }}></th>
                </tr>
              </thead>
              <tbody>
                {addressDbs.map((db) => {
                  const isActive = db.id === activeAddressDbId;
                  return (
                    <tr key={db.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <DataSourceTag
                            origin={db.origin}
                            liveLabel={t("common.liveTag")}
                            demoLabel={t("common.demoTag")}
                          />
                          <span style={{ fontWeight: 600 }}>{db.name}</span>
                          {isActive && (
                            <span className="pill pill-mint">{t("addrdb.activeDbBadge")}</span>
                          )}
                        </div>
                      </td>
                      <td style={{ color: "var(--accent-mint)", fontWeight: 600 }}>
                        {db.uniqueValidCount}
                      </td>
                      <td>{db.duplicateCount}</td>
                      <td>{db.invalidCount}</td>
                      <td className="mono" style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                        {db.dbFilePath ? t("common.ready") : t("common.notConfigured")}
                      </td>
                      <td>
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                          {!isActive && (
                            <button
                              className="btn btn-sm"
                              onClick={async () => {
                                await desktopBridge.activateAddressDb(db.id);
                                await onRefreshBootstrap();
                              }}
                            >
                              {t("addrdb.setActiveBtn")}
                            </button>
                          )}
                          {db.origin === "live" && !db.dbFilePath && (
                            <button
                              className="btn btn-sm"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await desktopBridge.buildBinaryAddressDb(db.id);
                                  await onRefreshBootstrap();
                                } catch (err) {
                                  setErrorMsg(
                                    t("err.addressDbBuildFailed", {
                                      detail: err instanceof Error ? err.message : String(err),
                                    })
                                  );
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              <Hammer size={13} />
                              <span>{t("addrdb.buildBinaryDbBtn")}</span>
                            </button>
                          )}
                          <button
                            className="btn btn-sm"
                            onClick={async () => {
                              const exp = await desktopBridge.exportAddressDbTxt(db.id);
                              triggerLocalDownload(exp.filename, exp.content);
                            }}
                          >
                            <Download size={13} />
                            <span>{t("addrdb.exportCleanTxtBtn")}</span>
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={async () => {
                              await desktopBridge.deleteAddressDb(db.id);
                              await onRefreshBootstrap();
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
