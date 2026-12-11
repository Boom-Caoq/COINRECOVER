export type LocaleCode =
  | "zh-CN"
  | "en-US"
  | "es-ES"
  | "pt-BR"
  | "de-DE"
  | "fr-FR"
  | "ja-JP"
  | "ko-KR";

export type NavPage =
  | "dashboard"
  | "wallet-recovery"
  | "address-database"
  | "recovery-tasks"
  | "performance"
  | "recovery-history"
  | "activity-logs"
  | "btc-puzzle"
  | "settings";

export type EngineMode = "seedrecover" | "btcrecover";

export type TaskStatus =
  | "queued"
  | "running"
  | "paused"
  | "found"
  | "not_found"
  | "stopped"
  | "error";

export type LogLevel = "info" | "success" | "warning" | "error";

export type DataOrigin = "live" | "demo";

export interface WalletTypeInfo {
  id: string;
  className: string;
  label: string;
  category: "utxo" | "evm" | "altcoin" | "legacy";
  supportsMnemonic: boolean;
  supportsBip32Path: boolean;
  supportsSubstratePath: boolean;
  supportsAddressFormats: boolean;
  defaultPaths: string[];
  notes: string;
}

export interface WordlistInfo {
  code: string;
  filename: string;
  kind: "bip39" | "electrum" | "other";
}

export interface EngineCapabilities {
  btcrecoverVersion: string;
  pythonVersion: string;
  cryptoBackend: string;
  aesBackend: string;
  coincurveAvailable: boolean;
  pycryptodomeAvailable: boolean;
  psutilAvailable: boolean;
  openclAvailable: boolean;
  logicalCores: number;
  physicalCores: number;
  seedWalletTypes: WalletTypeInfo[];
  passwordWalletFormats: string[];
  wordlists: WordlistInfo[];
  derivationPathFiles: Record<string, string[]>;
}

export interface SystemMetrics {
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  logicalCores: number;
  physicalCores: number;
  pythonPid: number;
  uptimeSeconds: number;
  timestamp: string;
}

export interface RecoveryTaskConfig {
  id?: string;
  name: string;
  mode: EngineMode;
  walletType: string;
  targetType: "addrs" | "mpk" | "addressdb" | "wallet";
  addrs: string[];
  mpk: string;
  addressDbPath: string;
  walletFilePath: string;
  mnemonicWords: string[];
  mnemonicLength: number;
  wordlistLanguage: string;
  passphrase: string;
  passphraseListPath: string;
  passwordListPath: string;
  tokenListPath: string;
  bip32Paths: string[];
  substratePaths: string[];
  addrLimit: number;
  addrStartIndex: number;
  checkChangeAddresses: boolean;
  btcFormats: {
    bip44: "auto" | "force" | "disable";
    p2sh: "auto" | "force" | "disable";
    bip84: "auto" | "force" | "disable";
    p2tr: "auto" | "force" | "disable";
  };
  typos: number;
  bigTypos: number;
  minTypos: number;
  closeMatch: number;
  wordSwaps: number;
  trezorMistakes: number;
  keepTokensOrder: boolean;
  minTokens: number;
  maxTokens: number;
  threads: number;
  skip: number;
  maxEtaHours: number;
  noDupchecks: number;
  skipPreStart: boolean;
  enableOpencl: boolean;
  passwordTargetMode: "wallet" | "bip39_passphrase" | "brainwallet" | "bip38";
  bip38Privkey: string;
  bip38Currency: string;
}

export interface RecoveryTask {
  id: string;
  name: string;
  mode: EngineMode;
  walletType: string;
  status: TaskStatus;
  origin: DataOrigin;
  progressPercent: number;
  testedCount: number;
  totalEstimate: number | null;
  speedPerSec: number;
  elapsedSeconds: number;
  etaSeconds: number | null;
  skipCheckpoint: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  cliPreview: string[];
  config: RecoveryTaskConfig;
  resultSecret: string | null;
  errorCode: string | null;
  errorDetail: string | null;
  rawOutputTail: string[];
}

export interface AddressDbSummary {
  id: string;
  name: string;
  sourcePath: string;
  dbFilePath: string | null;
  totalLines: number;
  uniqueValidCount: number;
  duplicateCount: number;
  invalidCount: number;
  formatCounts: {
    btc_p2pkh: number;
    btc_p2sh: number;
    btc_bech32: number;
    btc_taproot: number;
    eth_evm: number;
    other_supported: number;
  };
  sampleValid: string[];
  sampleInvalid: { line: number; value: string; reasonCode: string }[];
  createdAt: string;
  origin: DataOrigin;
}

export interface LocalizedEventLog {
  id: string;
  timestamp: string;
  level: LogLevel;
  origin: DataOrigin;
  messageKey: string;
  params?: Record<string, string | number>;
  rawDetail?: string;
}

export interface BenchmarkResult {
  id: string;
  timestamp: string;
  walletType: string;
  threads: number;
  durationSeconds: number;
  speedPerSec: number;
  backend: string;
  rawLines: string[];
}

export interface AppSettings {
  locale: LocaleCode;
  themeContrast: "standard" | "high-contrast";
  defaultThreads: number;
  defaultMaxEtaHours: number;
  dataDirectory: string;
  demoModeEnabled: boolean;
  maskSensitiveValues: boolean;
  autoRefreshMs: number;
}
