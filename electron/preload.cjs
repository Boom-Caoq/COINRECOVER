const { contextBridge, ipcRenderer } = require("electron");

const backendArg = process.argv.find((arg) => arg.startsWith("--coinrecover-backend-url="));
const backendUrl = backendArg
  ? backendArg.slice("--coinrecover-backend-url=".length)
  : "http://127.0.0.1:18420";

contextBridge.exposeInMainWorld("coinRecoverDesktop", {
  backendUrl,
  pickLocalFile: (filters) => ipcRenderer.invoke("dialog:pick-local-file", filters),
});
