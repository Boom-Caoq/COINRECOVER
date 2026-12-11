const { app, BrowserWindow, dialog, ipcMain, Menu } = require("electron");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const BACKEND_PORT = Number(process.env.COINRECOVER_PORT || 18420);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const STATIC_PORTS = [18431, 18432, 18433, 18434, 18435];
const BACKEND_DEPS = ["fastapi", "uvicorn", "pydantic", "psutil", "coincurve", "Crypto"];

app.disableHardwareAcceleration();
app.commandLine.appendSwitch("disable-gpu");
app.commandLine.appendSwitch("no-sandbox");
app.commandLine.appendSwitch("disable-gpu-sandbox");
app.commandLine.appendSwitch("disable-gpu-compositing");
app.commandLine.appendSwitch("use-angle", "swiftshader");

let mainWindow = null;
let backendProcess = null;
let staticServer = null;
let staticPort = null;

function log(...args) {
  console.log("[CoinRecover]", ...args);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function projectRoot() {
  return app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "..");
}

function distDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "app-dist")
    : path.join(projectRoot(), "dist");
}

function backendScript() {
  return path.join(projectRoot(), "python_backend", "main.py");
}

function requestOk(url, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function startStaticServer() {
  const root = distDir();
  const indexFile = path.join(root, "index.html");
  if (!fs.existsSync(indexFile)) {
    throw new Error(`Frontend bundle not found: ${indexFile}`);
  }

  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, BACKEND_URL).pathname);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    if (pathname === "/" || pathname === "") pathname = "/index.html";

    const requested = path.resolve(root, `.${pathname}`);
    if (requested !== root && !requested.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }

    const file = fs.existsSync(requested) && fs.statSync(requested).isFile()
      ? requested
      : indexFile;

    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(data);
    });
  });

  return new Promise((resolve, reject) => {
    let index = 0;
    const tryListen = () => {
      if (index >= STATIC_PORTS.length) {
        reject(new Error("No free local port for the embedded static server"));
        return;
      }
      const port = STATIC_PORTS[index++];
      let onListening;
      const onError = (err) => {
        server.removeListener("listening", onListening);
        if (err && err.code === "EADDRINUSE") {
          tryListen();
          return;
        }
        reject(err);
      };
      onListening = () => {
        server.removeListener("error", onError);
        server.on("error", (err) => log("static server error:", err.message));
        staticServer = server;
        staticPort = port;
        log(`static server ready: http://127.0.0.1:${port}/`);
        resolve(port);
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(port, "127.0.0.1");
    };
    tryListen();
  });
}

function pythonWorks(command, prefix) {
  const result = spawnSync(command, [...prefix, "-c", `import ${BACKEND_DEPS.join(", ")}`], {
    windowsHide: true,
    stdio: "ignore",
    timeout: 8000,
  });
  return result.status === 0;
}

function resolvePython() {
  const custom = process.env.COINRECOVER_PYTHON;
  if (custom) return { command: custom, prefix: [] };

  const bundled = path.join(process.resourcesPath || "", "python-runtime", "python.exe");
  if (fs.existsSync(bundled)) return { command: bundled, prefix: [] };

  const candidates = [
    ["py", ["-3"]],
    ["python", []],
    ["python3", []],
  ];
  for (const [command, prefix] of candidates) {
    if (pythonWorks(command, prefix)) return { command, prefix };
  }
  return null;
}

async function ensureBackend() {
  if (await requestOk(`${BACKEND_URL}/api/health`)) {
    log(`reusing local backend on port ${BACKEND_PORT}`);
    return true;
  }

  const script = backendScript();
  if (!fs.existsSync(script)) {
    log(`backend script missing: ${script}`);
    return false;
  }

  const python = resolvePython();
  if (!python) {
    log("no Python interpreter with the required backend packages was found");
    return false;
  }

  const userData = app.getPath("userData");
  const dataDir = path.join(userData, "data");
  const logsDir = path.join(userData, "logs");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });

  const logPath = path.join(logsDir, "backend.log");
  const logFd = fs.openSync(logPath, "a");
  const env = {
    ...process.env,
    COINRECOVER_HOST: "127.0.0.1",
    COINRECOVER_PORT: String(BACKEND_PORT),
    COINRECOVER_DATA_DIR: dataDir,
    PYTHONUNBUFFERED: "1",
  };

  const child = spawn(python.command, [...python.prefix, script], {
    cwd: path.dirname(script),
    env,
    stdio: ["ignore", logFd, logFd],
    windowsHide: true,
  });
  fs.closeSync(logFd);

  child.on("error", (err) => log("backend spawn error:", err.message));
  child.on("exit", (code) => {
    log(`backend exited with code ${code}`);
    if (backendProcess === child) backendProcess = null;
  });
  backendProcess = child;
  log(`backend started: pid=${child.pid}, data=${dataDir}, log=${logPath}`);

  for (let attempt = 0; attempt < 80; attempt += 1) {
    await delay(250);
    if (await requestOk(`${BACKEND_URL}/api/health`, 500)) {
      log("backend health check passed");
      return true;
    }
    if (backendProcess === null) break;
  }
  log("backend did not become healthy in time");
  return false;
}

async function createWindow(port) {
  mainWindow = new BrowserWindow({
    title: "CoinRecover",
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0e1010",
    icon: app.isPackaged ? undefined : path.join(projectRoot(), "src-tauri", "icons", "icon.ico"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      additionalArguments: [`--coinrecover-backend-url=${BACKEND_URL}`],
    },
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  mainWindow.show();
  mainWindow.focus();

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function stopBackend() {
  const child = backendProcess;
  backendProcess = null;
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
}

function stopStaticServer() {
  if (!staticServer) return;
  const server = staticServer;
  staticServer = null;
  server.close();
}

ipcMain.handle("dialog:pick-local-file", async (_event, filters) => {
  const normalized = Array.isArray(filters)
    ? filters
        .filter((f) => f && typeof f.name === "string" && Array.isArray(f.extensions))
        .map((f) => ({
          name: f.name,
          extensions: f.extensions.filter((ext) => typeof ext === "string"),
        }))
    : [];
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "CoinRecover",
    properties: ["openFile"],
    filters: normalized,
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

app.setAppUserModelId("org.coinrecover.studio");
Menu.setApplicationMenu(null);

app.whenReady().then(async () => {
  try {
    const port = await startStaticServer();
    await ensureBackend();
    await createWindow(port);
  } catch (err) {
    log("startup failed:", err && err.stack ? err.stack : String(err));
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && staticPort !== null) {
    void createWindow(staticPort);
  }
});

app.on("before-quit", () => {
  stopBackend();
  stopStaticServer();
});
