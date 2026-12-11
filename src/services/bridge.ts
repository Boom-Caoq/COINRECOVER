import type {
  AddressDbSummary,
  AppSettings,
  BenchmarkResult,
  EngineCapabilities,
  LocalizedEventLog,
  RecoveryTask,
  RecoveryTaskConfig,
  SystemMetrics,
} from "../types/recovery";

export interface BootstrapPayload {
  capabilities: EngineCapabilities;
  metrics: SystemMetrics;
  settings: AppSettings;
  activeAddressDbId: string | null;
  addressDbs: AddressDbSummary[];
  tasks: RecoveryTask[];
  benchmarks: BenchmarkResult[];
  logs: LocalizedEventLog[];
}

let resolvedBaseUrl = "http://127.0.0.1:18420";

interface DesktopBridgeApi {
  backendUrl?: string;
  pickLocalFile?: (filters?: { name: string; extensions: string[] }[]) => Promise<string | null>;
}

function desktopApi(): DesktopBridgeApi | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { coinRecoverDesktop?: DesktopBridgeApi }).coinRecoverDesktop;
}

export async function initBridgeUrl(): Promise<string> {
  const desktop = desktopApi();
  if (desktop?.backendUrl) {
    resolvedBaseUrl = desktop.backendUrl;
    return resolvedBaseUrl;
  }
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const url = await invoke<string>("get_backend_url");
    if (url) {
      resolvedBaseUrl = url;
    }
  } catch {
    // Running outside a desktop shell or fallback to the default local bridge
    resolvedBaseUrl = "http://127.0.0.1:18420";
  }
  return resolvedBaseUrl;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${resolvedBaseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let errorDetail: string | { key: string; params?: Record<string, string> } = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: string | { key: string; params?: Record<string, string> } };
      if (body?.detail) {
        if (typeof body.detail === "object" && body.detail.key) {
          // Structured error with key and params
          errorDetail = body.detail;
        } else {
          errorDetail = String(body.detail);
        }
      }
    } catch {
      // ignore
    }
    
    // Create an error that can carry structured error info
    const error = new Error(typeof errorDetail === "string" ? errorDetail : JSON.stringify(errorDetail));
    (error as any).structuredError = typeof errorDetail === "object" ? errorDetail : undefined;
    throw error;
  }
  return (await res.json()) as T;
}

export async function pickLocalFile(filters?: { name: string; extensions: string[] }[]): Promise<string | null> {
  const desktop = desktopApi();
  if (desktop?.pickLocalFile) {
    try {
      const selected = await desktop.pickLocalFile(filters);
      return typeof selected === "string" ? selected : null;
    } catch {
      return null;
    }
  }
  try {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      multiple: false,
      directory: false,
      filters,
    });
    if (typeof selected === "string") {
      return selected;
    }
  } catch {
    // Outside a native desktop dialog context
  }
  return null;
}

export function triggerLocalDownload(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface PuzzleItem {
  puzzle: number;
  rangeStartHex: string;
  rangeEndHex: string;
  keyspaceSize: number;
  solvedOnChain: boolean;
  rewardBtc: number | null;
  running: boolean;
  local: {
    status: string;
    scannedKeys: number;
    scannedPercent: number;
    foundKeyHex: string | null;
    updatedAt: number;
  };
}

export interface PuzzleListPayload {
  ok: boolean;
  fromCache: boolean;
  fetchedAt?: number;
  error?: string;
  solvedCount?: number;
  puzzles: PuzzleItem[];
}

export interface PuzzleStatus {
  puzzle: number;
  running: boolean;
  keysChecked: number;
  keysPerSec: number;
  elapsedSec: number;
  threads?: number;
}

export const desktopBridge = {
  health: () => requestJson<{ ok: boolean; localOnly: boolean }>("/api/health"),
  bootstrap: () => requestJson<BootstrapPayload>("/api/bootstrap"),
  metrics: () => requestJson<SystemMetrics>("/api/metrics"),
  cliPreview: (config: RecoveryTaskConfig) =>
    requestJson<{ cliPreview: string[] }>("/api/cli-preview", {
      method: "POST",
      body: JSON.stringify(config),
    }),
  importAddressText: (payload: {
    name: string;
    rawText: string;
    sourcePath?: string;
    buildBinaryDb?: boolean;
  }) =>
    requestJson<AddressDbSummary>("/api/addressdb/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  importAddressFile: (payload: { name: string; filePath: string; buildBinaryDb?: boolean }) =>
    requestJson<AddressDbSummary>("/api/addressdb/import-file", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  buildBinaryAddressDb: (dbId: string) =>
    requestJson<AddressDbSummary>(`/api/addressdb/${dbId}/build-binary`, { method: "POST" }),
  activateAddressDb: (dbId: string) =>
    requestJson<{ activeAddressDbId: string }>(`/api/addressdb/${dbId}/activate`, { method: "POST" }),
  exportAddressDbTxt: (dbId: string) =>
    requestJson<{ filename: string; content: string }>(`/api/addressdb/${dbId}/export`),
  deleteAddressDb: (dbId: string) =>
    requestJson<{ ok: boolean }>(`/api/addressdb/${dbId}`, { method: "DELETE" }),
  createTask: (config: RecoveryTaskConfig, autoStart: boolean) =>
    requestJson<RecoveryTask>("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ config, autoStart }),
    }),
  startTask: (taskId: string) => requestJson<RecoveryTask>(`/api/tasks/${taskId}/start`, { method: "POST" }),
  pauseTask: (taskId: string) => requestJson<RecoveryTask>(`/api/tasks/${taskId}/pause`, { method: "POST" }),
  stopTask: (taskId: string) => requestJson<RecoveryTask>(`/api/tasks/${taskId}/stop`, { method: "POST" }),
  deleteTask: (taskId: string) => requestJson<{ ok: boolean }>(`/api/tasks/${taskId}`, { method: "DELETE" }),
  runBenchmark: (walletType: string, durationSeconds: number, threads: number) =>
    requestJson<BenchmarkResult>("/api/benchmark", {
      method: "POST",
      body: JSON.stringify({ walletType, durationSeconds, threads }),
    }),
  updateSettings: (settings: Partial<AppSettings>) =>
    requestJson<AppSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ settings }),
    }),
  clearLogs: () => requestJson<{ ok: boolean }>("/api/logs", { method: "DELETE" }),
  loadDemo: () => requestJson<BootstrapPayload>("/api/demo/load", { method: "POST" }),
  clearDemo: () => requestJson<BootstrapPayload>("/api/demo/clear", { method: "POST" }),
  puzzles: () => requestJson<PuzzleListPayload>("/api/puzzles"),
  startPuzzle: (n: number, body: { backend: "cpu" | "gpu"; threads: number }) =>
    requestJson<{ ok: boolean; address?: string; alreadySolved?: boolean }>(`/api/puzzles/${n}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  pausePuzzle: (n: number) => requestJson<{ ok: boolean }>(`/api/puzzles/${n}/pause`, { method: "POST" }),
  puzzleStatus: (n: number) => requestJson<PuzzleStatus>(`/api/puzzles/${n}/status`),
};
