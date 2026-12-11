import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ClipboardPaste,
  Eraser,
  FolderOpen,
  KeyRound,
  Play,
  Save,
  Shield,
  Terminal,
} from "lucide-react";
import type {
  AddressDbSummary,
  AppSettings,
  EngineCapabilities,
  EngineMode,
  RecoveryTaskConfig,
} from "../types/recovery";
import type { TranslationKeys } from "../i18n/types";
import { Card } from "../components/ui/Primitives";
import { desktopBridge, pickLocalFile } from "../services/bridge";

interface WalletRecoveryPageProps {
  capabilities: EngineCapabilities | null;
  addressDbs: AddressDbSummary[];
  settings: AppSettings;
  onCreateTask: (config: RecoveryTaskConfig, autoStart: boolean) => Promise<void>;
  t: (key: TranslationKeys, params?: Record<string, string | number>) => string;
}

const MNEMONIC_LENGTHS = [12, 15, 18, 21, 24];

export const WalletRecoveryPage: React.FC<WalletRecoveryPageProps> = ({
  capabilities,
  addressDbs,
  settings,
  onCreateTask,
  t,
}) => {
  const [name, setName] = useState("");
  const [mode, setMode] = useState<EngineMode>("seedrecover");
  const [walletType, setWalletType] = useState("bip39");
  const [wordlistLanguage, setWordlistLanguage] = useState("auto");
  const [targetType, setTargetType] = useState<"addrs" | "mpk" | "addressdb" | "wallet">("addrs");
  const [addrsRaw, setAddrsRaw] = useState("");
  const [mpk, setMpk] = useState("");
  const [addressDbPath, setAddressDbPath] = useState("");
  const [walletFilePath, setWalletFilePath] = useState("");
  const [addrLimit, setAddrLimit] = useState(10);
  const [addrStartIndex, setAddrStartIndex] = useState(0);
  const [checkChangeAddresses, setCheckChangeAddresses] = useState(true);

  const [mnemonicLength, setMnemonicLength] = useState(12);
  const [mnemonicWords, setMnemonicWords] = useState<string[]>(() => Array(12).fill(""));
  const [passphrase, setPassphrase] = useState("");

  const [bip32PathsRaw, setBip32PathsRaw] = useState("");
  const [substratePathsRaw, setSubstratePathsRaw] = useState("");
  const [btcFormats, setBtcFormats] = useState<RecoveryTaskConfig["btcFormats"]>({
    bip44: "auto",
    p2sh: "auto",
    bip84: "auto",
    p2tr: "auto",
  });

  const [typos, setTypos] = useState(1);
  const [bigTypos, setBigTypos] = useState(0);
  const [minTypos, setMinTypos] = useState(0);
  const [closeMatch, setCloseMatch] = useState(0.65);
  const [wordSwaps, setWordSwaps] = useState(0);
  const [trezorMistakes, setTrezorMistakes] = useState(0);
  const [threads, setThreads] = useState(settings.defaultThreads || 4);
  const [skip, setSkip] = useState(0);
  const [maxEtaHours, setMaxEtaHours] = useState(settings.defaultMaxEtaHours || 168);
  const [noDupchecks, setNoDupchecks] = useState(0);
  const [skipPreStart, setSkipPreStart] = useState(false);
  const [enableOpencl, setEnableOpencl] = useState(false);

  const [passwordTargetMode, setPasswordTargetMode] =
    useState<RecoveryTaskConfig["passwordTargetMode"]>("wallet");
  const [passwordListPath, setPasswordListPath] = useState("");
  const [tokenListPath, setTokenListPath] = useState("");
  const [bip38Privkey, setBip38Privkey] = useState("");
  const [bip38Currency, setBip38Currency] = useState("bitcoin");

  const [cliPreview, setCliPreview] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (errorMsg) {
      // Scroll to the top of the page content (below the fixed error message)
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [errorMsg]);
  const [submitting, setSubmitting] = useState(false);

  const seedWalletTypes = capabilities?.seedWalletTypes ?? [];
  const selectedWalletMeta = useMemo(
    () => seedWalletTypes.find((w) => w.id === walletType),
    [seedWalletTypes, walletType]
  );

  const compiledDbs = useMemo(
    () => addressDbs.filter((d) => Boolean(d.dbFilePath)),
    [addressDbs]
  );

  useEffect(() => {
    setMnemonicWords((prev) => {
      const next = Array(mnemonicLength).fill("");
      for (let i = 0; i < Math.min(prev.length, mnemonicLength); i++) {
        next[i] = prev[i];
      }
      return next;
    });
  }, [mnemonicLength]);

  const currentConfig: RecoveryTaskConfig = useMemo(
    () => ({
      name: name.trim(),
      mode,
      walletType,
      targetType,
      addrs: addrsRaw
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      mpk: mpk.trim(),
      addressDbPath: addressDbPath.trim(),
      walletFilePath: walletFilePath.trim(),
      mnemonicWords: mnemonicWords.map((w) => w.trim()),
      mnemonicLength,
      wordlistLanguage,
      passphrase,
      passphraseListPath: "",
      passwordListPath: passwordListPath.trim(),
      tokenListPath: tokenListPath.trim(),
      bip32Paths: bip32PathsRaw
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
      substratePaths: substratePathsRaw
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
      addrLimit,
      addrStartIndex,
      checkChangeAddresses,
      btcFormats,
      typos,
      bigTypos,
      minTypos,
      closeMatch,
      wordSwaps,
      trezorMistakes,
      keepTokensOrder: false,
      minTokens: 1,
      maxTokens: mnemonicLength,
      threads,
      skip,
      maxEtaHours,
      noDupchecks,
      skipPreStart,
      enableOpencl,
      passwordTargetMode,
      bip38Privkey: bip38Privkey.trim(),
      bip38Currency: bip38Currency.trim(),
    }),
    [
      name,
      mode,
      walletType,
      targetType,
      addrsRaw,
      mpk,
      addressDbPath,
      walletFilePath,
      mnemonicWords,
      mnemonicLength,
      wordlistLanguage,
      passphrase,
      passwordListPath,
      tokenListPath,
      bip32PathsRaw,
      substratePathsRaw,
      addrLimit,
      addrStartIndex,
      checkChangeAddresses,
      btcFormats,
      typos,
      bigTypos,
      minTypos,
      closeMatch,
      wordSwaps,
      trezorMistakes,
      threads,
      skip,
      maxEtaHours,
      noDupchecks,
      skipPreStart,
      enableOpencl,
      passwordTargetMode,
      bip38Privkey,
      bip38Currency,
    ]
  );

  useEffect(() => {
    let active = true;
    desktopBridge
      .cliPreview(currentConfig)
      .then((res) => {
        if (active) setCliPreview(res.cliPreview);
      })
      .catch(() => {
        // Ignore preview error while bridge is offline
      });
    return () => {
      active = false;
    };
  }, [currentConfig]);

  const handlePastePhrase = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const words = text.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) return;
      const targetLen = MNEMONIC_LENGTHS.includes(words.length)
        ? words.length
        : mnemonicLength;
      if (targetLen !== mnemonicLength) {
        setMnemonicLength(targetLen);
      }
      setMnemonicWords(() => {
        const next = Array(targetLen).fill("");
        for (let i = 0; i < Math.min(words.length, targetLen); i++) {
          next[i] = words[i];
        }
        return next;
      });
    } catch {
      // Clipboard unavailable
    }
  };

  const handleLoadDefaultPaths = () => {
    if (!selectedWalletMeta) return;
    if (selectedWalletMeta.supportsSubstratePath && selectedWalletMeta.defaultPaths.length > 0) {
      setSubstratePathsRaw(selectedWalletMeta.defaultPaths.join(" "));
      return;
    }
    if (selectedWalletMeta.defaultPaths.length > 0) {
      setBip32PathsRaw(selectedWalletMeta.defaultPaths.join(" "));
    }
  };

  const validateAndSubmit = async (autoStart: boolean) => {
    setErrorMsg(null);
    // 任务名称留空时，默认使用当前时间戳，不再报错
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const fallbackName = `Recovery-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const finalConfig = { ...currentConfig, name: currentConfig.name?.trim() || fallbackName };

    if (mode === "seedrecover") {
      const hasTarget =
        (targetType === "addrs" && currentConfig.addrs.length > 0) ||
        (targetType === "mpk" && currentConfig.mpk.length > 0) ||
        (targetType === "addressdb" && currentConfig.addressDbPath.length > 0) ||
        (targetType === "wallet" && currentConfig.walletFilePath.length > 0);
      if (!hasTarget) {
        setErrorMsg(t("err.targetRequired"));
        return;
      }
      // 全部为空 + 词库语言为自动时，引擎无法推断语言会报错。
      // 此时后端会默认用英文词库，所以这里不再拦截，只在界面给出说明。
      // 若用户希望完全自定义语言，可以在"词库语言"里选择具体语言。
      // Blank slots are sent as "?" wildcards, so no extra check is needed here.
      for (const p of currentConfig.bip32Paths) {
        if (!p.startsWith("m/")) {
          setErrorMsg(t("err.invalidBip32Path"));
          return;
        }
      }
    } else {
      if (passwordTargetMode === "wallet" && !currentConfig.walletFilePath) {
        setErrorMsg(t("err.walletFileRequired"));
        return;
      }
      if (
        passwordTargetMode !== "wallet" &&
        passwordTargetMode !== "bip38" &&
        currentConfig.addrs.length === 0 &&
        !currentConfig.mpk
      ) {
        setErrorMsg(t("err.targetRequired"));
        return;
      }
    }

    setSubmitting(true);
    try {
      await onCreateTask(finalConfig, autoStart);
    } catch (err) {
      let errorMessage = "";
      if (err instanceof Error) {
        // Check if it's a structured error
        const structuredError = (err as any).structuredError;
        if (structuredError && structuredError.key) {
          // Use translation with params
          errorMessage = t(structuredError.key as TranslationKeys, structuredError.params);
        } else {
          // Fallback to old format
          errorMessage = t("err.taskStartFailed", { detail: err.message });
        }
      } else {
        errorMessage = t("err.taskStartFailed", { detail: String(err) });
      }
      setErrorMsg(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="page-header">
        <h1>{t("recovery.title")}</h1>
        <p>{t("recovery.subtitle")}</p>
      </div>

      {errorMsg && (
        <div
          ref={errorRef}
          className="card"
          style={{
            position: "fixed",
            top: "50px", /* below topbar */
            left: "22px",
            right: "22px",
            zIndex: 100,
            borderColor: "rgba(224,122,122,0.45)",
            background: "var(--status-err-bg)",
            color: "var(--status-err)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 14px",
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.25)",
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Task Name & Engine Mode */}
      <Card title={t("recovery.modeSection")} icon={<KeyRound size={16} />}>
        <div style={{ marginBottom: 12 }}>
          <label className="field-label">{t("recovery.taskNameLabel")}</label>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("recovery.taskNamePlaceholder")}
          />
        </div>

        <div className="grid-2">
          <button
            type="button"
            className="card-inset"
            onClick={() => setMode("seedrecover")}
            style={{
              textAlign: "left",
              cursor: "pointer",
              borderColor: mode === "seedrecover" ? "var(--accent-mint)" : "var(--border-subtle)",
              background: mode === "seedrecover" ? "var(--accent-mint-bg)" : "var(--bg-inset)",
            }}
          >
            <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>
              {t("recovery.modeSeed")}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {t("recovery.modeSeedDesc")}
            </div>
          </button>

          <button
            type="button"
            className="card-inset"
            onClick={() => setMode("btcrecover")}
            style={{
              textAlign: "left",
              cursor: "pointer",
              borderColor: mode === "btcrecover" ? "var(--accent-mint)" : "var(--border-subtle)",
              background: mode === "btcrecover" ? "var(--accent-mint-bg)" : "var(--bg-inset)",
            }}
          >
            <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>
              {t("recovery.modePassword")}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {t("recovery.modePasswordDesc")}
            </div>
          </button>
        </div>
      </Card>

      {mode === "seedrecover" ? (
        <>
          {/* Wallet Type & Wordlist */}
          <Card title={t("recovery.walletTypeSection")}>
            <div className="grid-2">
              <div>
                <label className="field-label">{t("recovery.walletTypeLabel")}</label>
                <select
                  className="select"
                  value={walletType}
                  onChange={(e) => setWalletType(e.target.value)}
                >
                  {seedWalletTypes.length === 0 ? (
                    <option value="bip39">bip39 — Bitcoin Standard BIP39/BIP44</option>
                  ) : (
                    seedWalletTypes.map((wt) => (
                      <option key={wt.id} value={wt.id}>
                        {wt.id} — {wt.label}
                      </option>
                    ))
                  )}
                </select>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>
                  {t("recovery.walletTypeHint")}
                </div>
              </div>

              <div>
                <label className="field-label">{t("recovery.wordlistLang")}</label>
                <select
                  className="select"
                  value={wordlistLanguage}
                  onChange={(e) => setWordlistLanguage(e.target.value)}
                >
                  <option value="auto">{t("common.auto")}</option>
                  {(capabilities?.wordlists ?? [])
                    .filter((w) => w.kind === "bip39")
                    .map((wl) => (
                      <option key={wl.filename} value={wl.code}>
                        {wl.code} ({wl.filename})
                      </option>
                    ))}
                </select>
              </div>
            </div>
          </Card>

          {/* Verification Target */}
          <Card title={t("recovery.targetSection")}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {(
                [
                  ["addrs", "recovery.targetTypeAddrs"],
                  ["mpk", "recovery.targetTypeMpk"],
                  ["addressdb", "recovery.targetTypeAddressDb"],
                  ["wallet", "recovery.targetTypeWallet"],
                ] as const
              ).map(([id, key]) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-sm ${targetType === id ? "btn-primary" : ""}`}
                  onClick={() => setTargetType(id)}
                >
                  {t(key)}
                </button>
              ))}
            </div>

            {targetType === "addrs" && (
              <div>
                <label className="field-label">{t("recovery.addrsInput")}</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={addrsRaw}
                  onChange={(e) => setAddrsRaw(e.target.value)}
                  placeholder={t("recovery.addrsPlaceholder")}
                />
              </div>
            )}

            {targetType === "mpk" && (
              <div>
                <label className="field-label">{t("recovery.mpkInput")}</label>
                <input
                  className="input mono"
                  value={mpk}
                  onChange={(e) => setMpk(e.target.value)}
                  placeholder={t("recovery.mpkPlaceholder")}
                />
              </div>
            )}

            {targetType === "addressdb" && (
              <div>
                <label className="field-label">{t("recovery.addressDbSelect")}</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <select
                    className="select"
                    value={addressDbPath}
                    onChange={(e) => setAddressDbPath(e.target.value)}
                  >
                    <option value="">-- {t("common.notLoaded")} --</option>
                    {compiledDbs.map((db) => (
                      <option key={db.id} value={db.dbFilePath ?? ""}>
                        {db.name} ({db.uniqueValidCount}) — {db.dbFilePath}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      const picked = await pickLocalFile([{ name: "AddressDB", extensions: ["db"] }]);
                      if (picked) setAddressDbPath(picked);
                    }}
                  >
                    <FolderOpen size={14} />
                    <span>{t("common.browse")}</span>
                  </button>
                </div>
              </div>
            )}

            {targetType === "wallet" && (
              <div>
                <label className="field-label">{t("recovery.walletFileInput")}</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="input mono"
                    value={walletFilePath}
                    onChange={(e) => setWalletFilePath(e.target.value)}
                    placeholder={t("recovery.walletFilePlaceholder")}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      const picked = await pickLocalFile();
                      if (picked) setWalletFilePath(picked);
                    }}
                  >
                    <FolderOpen size={14} />
                    <span>{t("common.browse")}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid-3" style={{ marginTop: 12 }}>
              <div>
                <label className="field-label">{t("recovery.addrLimit")}</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={addrLimit}
                  onChange={(e) => setAddrLimit(Number(e.target.value) || 1)}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.addrStartIndex")}</label>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={addrStartIndex}
                  onChange={(e) => setAddrStartIndex(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 6 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={checkChangeAddresses}
                    onChange={(e) => setCheckChangeAddresses(e.target.checked)}
                  />
                  <span style={{ fontSize: 12 }}>{t("recovery.checkChangeAddrs")}</span>
                </label>
              </div>
            </div>
          </Card>

          {/* Mnemonic Grid */}
          <Card
            title={t("recovery.mnemonicSection")}
            subtitle={t("recovery.mnemonicHelper")}
            right={
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn btn-sm" onClick={handlePastePhrase}>
                  <ClipboardPaste size={13} />
                  <span>{t("recovery.pasteMnemonicBtn")}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setMnemonicWords(Array(mnemonicLength).fill(""))}
                >
                  <Eraser size={13} />
                  <span>{t("recovery.clearMnemonicBtn")}</span>
                </button>
              </div>
            }
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <span className="field-label" style={{ marginBottom: 0 }}>
                {t("recovery.mnemonicLength")}:
              </span>
              {MNEMONIC_LENGTHS.map((len) => (
                <button
                  key={len}
                  type="button"
                  className={`btn btn-sm ${mnemonicLength === len ? "btn-primary" : ""}`}
                  onClick={() => setMnemonicLength(len)}
                >
                  {len}
                </button>
              ))}
            </div>

            <div className="grid-mnemonic">
              {mnemonicWords.map((word, idx) => (
                <div key={idx} className="card-inset" style={{ padding: "7px 9px" }}>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginBottom: 3 }}>
                    {t("recovery.wordSlot", { index: idx + 1 })}
                  </div>
                  <input
                    className="input mono"
                    style={{ padding: "5px 8px" }}
                    value={word}
                    placeholder={t("recovery.unknownPlaceholder")}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMnemonicWords((prev) => {
                        const copy = [...prev];
                        copy[idx] = val;
                        return copy;
                      });
                    }}
                  />
                </div>
              ))}
            </div>

            <div style={{ marginTop: 12 }}>
              <label className="field-label">{t("recovery.passphraseLabel")}</label>
              <input
                type="password"
                className="input"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={t("recovery.passphrasePlaceholder")}
              />
            </div>
          </Card>

          {/* Derivation Paths & BTC Address Formats */}
          <Card
            title={t("recovery.derivationSection")}
            right={
              selectedWalletMeta && selectedWalletMeta.defaultPaths.length > 0 ? (
                <button type="button" className="btn btn-sm" onClick={handleLoadDefaultPaths}>
                  {t("recovery.applyDefaultPaths")}
                </button>
              ) : null
            }
          >
            <div className="grid-2">
              <div>
                <label className="field-label">{t("recovery.bip32PathsLabel")}</label>
                <input
                  className="input mono"
                  value={bip32PathsRaw}
                  onChange={(e) => setBip32PathsRaw(e.target.value)}
                  placeholder={t("recovery.bip32PathsPlaceholder")}
                  disabled={selectedWalletMeta ? !selectedWalletMeta.supportsBip32Path : false}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.substratePathLabel")}</label>
                <input
                  className="input mono"
                  value={substratePathsRaw}
                  onChange={(e) => setSubstratePathsRaw(e.target.value)}
                  placeholder="//hard/soft"
                  disabled={selectedWalletMeta ? !selectedWalletMeta.supportsSubstratePath : true}
                />
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <div className="field-label">{t("recovery.btcFormatsLabel")}</div>
              <div className="grid-4">
                {(
                  [
                    ["bip44", "recovery.formatBip44"],
                    ["p2sh", "recovery.formatP2sh"],
                    ["bip84", "recovery.formatBip84"],
                    ["p2tr", "recovery.formatP2tr"],
                  ] as const
                ).map(([key, labelKey]) => (
                  <div key={key}>
                    <label className="field-label" style={{ fontSize: 11 }}>
                      {t(labelKey)}
                    </label>
                    <select
                      className="select"
                      value={btcFormats[key]}
                      onChange={(e) =>
                        setBtcFormats((prev) => ({
                          ...prev,
                          [key]: e.target.value as "auto" | "force" | "disable",
                        }))
                      }
                    >
                      <option value="auto">{t("common.auto")}</option>
                      <option value="force">{t("common.force")}</option>
                      <option value="disable">{t("common.disable")}</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </>
      ) : (
        /* Password Recovery Mode (btcrecover.py) */
        <Card title={t("recovery.passwordTargetSection")}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {(
              [
                ["wallet", "recovery.pwModeWallet"],
                ["bip39_passphrase", "recovery.pwModeBip39"],
                ["brainwallet", "recovery.pwModeBrainwallet"],
                ["bip38", "recovery.pwModeBip38"],
              ] as const
            ).map(([id, key]) => (
              <button
                key={id}
                type="button"
                className={`btn btn-sm ${passwordTargetMode === id ? "btn-primary" : ""}`}
                onClick={() => setPasswordTargetMode(id)}
              >
                {t(key)}
              </button>
            ))}
          </div>

          {passwordTargetMode === "wallet" && (
            <div style={{ marginBottom: 12 }}>
              <label className="field-label">{t("recovery.walletFileInput")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input mono"
                  value={walletFilePath}
                  onChange={(e) => setWalletFilePath(e.target.value)}
                  placeholder={t("recovery.walletFilePlaceholder")}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await pickLocalFile();
                    if (picked) setWalletFilePath(picked);
                  }}
                >
                  <FolderOpen size={14} />
                  <span>{t("common.browse")}</span>
                </button>
              </div>
            </div>
          )}

          {(passwordTargetMode === "bip39_passphrase" || passwordTargetMode === "brainwallet") && (
            <div style={{ marginBottom: 12 }}>
              <label className="field-label">{t("recovery.addrsInput")}</label>
              <textarea
                className="textarea"
                rows={2}
                value={addrsRaw}
                onChange={(e) => setAddrsRaw(e.target.value)}
                placeholder={t("recovery.addrsPlaceholder")}
              />
            </div>
          )}

          {passwordTargetMode === "bip38" && (
            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div>
                <label className="field-label">{t("recovery.bip38KeyLabel")}</label>
                <input
                  className="input mono"
                  value={bip38Privkey}
                  onChange={(e) => setBip38Privkey(e.target.value)}
                  placeholder="6P..."
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.bip38CurrencyLabel")}</label>
                <input
                  className="input"
                  value={bip38Currency}
                  onChange={(e) => setBip38Currency(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid-2">
            <div>
              <label className="field-label">{t("recovery.passwordListLabel")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input mono"
                  value={passwordListPath}
                  onChange={(e) => setPasswordListPath(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await pickLocalFile([{ name: "Text", extensions: ["txt"] }]);
                    if (picked) setPasswordListPath(picked);
                  }}
                >
                  <FolderOpen size={14} />
                </button>
              </div>
            </div>
            <div>
              <label className="field-label">{t("recovery.tokenListLabel")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input mono"
                  value={tokenListPath}
                  onChange={(e) => setTokenListPath(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await pickLocalFile([{ name: "Text", extensions: ["txt"] }]);
                    if (picked) setTokenListPath(picked);
                  }}
                >
                  <FolderOpen size={14} />
                </button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Search & Execution Parameters */}
      <Card title={t("recovery.paramsSection")}>
        <div className="grid-4">
          {mode === "seedrecover" && (
            <>
              <div>
                <label className="field-label">{t("recovery.typosLabel")}</label>
                <input
                  type="number"
                  min={0}
                  max={6}
                  className="input"
                  value={typos}
                  onChange={(e) => setTypos(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.bigTyposLabel")}</label>
                <input
                  type="number"
                  min={0}
                  max={4}
                  className="input"
                  value={bigTypos}
                  onChange={(e) => setBigTypos(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.minTyposLabel")}</label>
                <input
                  type="number"
                  min={0}
                  max={6}
                  className="input"
                  value={minTypos}
                  onChange={(e) => setMinTypos(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.closeMatchLabel")}</label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  className="input"
                  value={closeMatch}
                  onChange={(e) => setCloseMatch(Number(e.target.value) || 0.65)}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.wordSwapsLabel")}</label>
                <input
                  type="number"
                  min={0}
                  max={4}
                  className="input"
                  value={wordSwaps}
                  onChange={(e) => setWordSwaps(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="field-label">{t("recovery.trezorMistakesLabel")}</label>
                <input
                  type="number"
                  min={0}
                  max={4}
                  className="input"
                  value={trezorMistakes}
                  onChange={(e) => setTrezorMistakes(Number(e.target.value) || 0)}
                />
              </div>
            </>
          )}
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
            <label className="field-label">{t("recovery.skipLabel")}</label>
            <input
              type="number"
              min={0}
              className="input"
              value={skip}
              onChange={(e) => setSkip(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div>
            <label className="field-label">{t("recovery.maxEtaLabel")}</label>
            <input
              type="number"
              min={1}
              className="input"
              value={maxEtaHours}
              onChange={(e) => setMaxEtaHours(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div>
            <label className="field-label">{t("recovery.dupchecksLabel")}</label>
            <input
              type="number"
              min={0}
              max={4}
              className="input"
              value={noDupchecks}
              onChange={(e) => setNoDupchecks(Math.min(4, Math.max(0, Number(e.target.value) || 0)))}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 18, marginTop: 12, flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={skipPreStart}
              onChange={(e) => setSkipPreStart(e.target.checked)}
            />
            <span style={{ fontSize: 12 }}>{t("recovery.skipPreStartLabel")}</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={enableOpencl}
              disabled={!capabilities?.openclAvailable}
              onChange={(e) => setEnableOpencl(e.target.checked)}
            />
            <span style={{ fontSize: 12, color: capabilities?.openclAvailable ? "inherit" : "var(--text-muted)" }}>
              {t("recovery.enableOpenclLabel")}
            </span>
          </label>
        </div>
      </Card>

      {/* Sanitized CLI Preview & Submit Actions */}
      <Card title={t("recovery.cliPreviewTitle")} icon={<Terminal size={16} />}>
        <div
          className="card-inset mono"
          style={{ fontSize: 12, color: "var(--accent-mint)", overflowX: "auto", marginBottom: 12 }}
        >
          python {cliPreview.join(" ")}
        </div>

        <div className="row-between" style={{ flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-secondary)", fontSize: 12 }}>
            <Shield size={14} color="var(--accent-mint)" />
            <span>{t("recovery.privacyLocalNotice")}</span>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn"
              disabled={submitting}
              onClick={() => validateAndSubmit(false)}
            >
              <Save size={14} />
              <span>{t("recovery.saveQueueBtn")}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={() => validateAndSubmit(true)}
            >
              <Play size={14} />
              <span>{t("recovery.createAndStartBtn")}</span>
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
};
