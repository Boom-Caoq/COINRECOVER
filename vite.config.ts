import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";
import { fileURLToPath, URL } from "node:url";

const host = process.env.TAURI_DEV_HOST;
const require = createRequire(import.meta.url);
const resolveProjectFile = (relativePath: string) =>
  fileURLToPath(new URL(relativePath, import.meta.url)).replace(/\\/g, "/");

const REACT_FILE = resolveProjectFile("./node_modules/react/cjs/react.production.js");
const REACT_VIRTUAL_ID = "\0virtual:single-react";
const REACT_EXPORTS = Object.keys(require(REACT_FILE)).filter((key) =>
  /^[A-Za-z_$][\w$]*$/.test(key)
);

const singleReact: Plugin = {
  name: "single-react-instance",
  enforce: "pre",
  resolveId(source, importer) {
    if (importer === REACT_VIRTUAL_ID) return null;
    if (
      source === "react" ||
      source === REACT_FILE ||
      /[\\/]node_modules[\\/]react[\\/](?:index\.js|cjs[\\/]react\.production\.js)$/.test(source)
    ) {
      return REACT_VIRTUAL_ID;
    }
    return null;
  },
  load(id) {
    if (id !== REACT_VIRTUAL_ID) return null;
    return [
      `import React from ${JSON.stringify(REACT_FILE)};`,
      "export default React;",
      `export const { ${REACT_EXPORTS.join(", ")} } = React;`,
    ].join("\n");
  },
};

export default defineConfig({
  plugins: [react(), singleReact],
  resolve: {
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || "127.0.0.1",
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/engine/**", "**/python_backend/**"],
    },
  },
});
