// Pre-build cleanup for tauri build.
// tauri-build copies ../python_backend/** and ../engine/btcrecover/** into
// target/{profile}/_up_/. The btcrecover repo's .git/objects/pack/*.pack files
// are read-only (git marks pack files read-only), so a second build that tries
// to overwrite them fails with "Access denied (os error 5)".
// We remove the previous copy so each build starts clean.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const profiles = ['debug', 'release'];

for (const profile of profiles) {
  const up = path.join(root, 'src-tauri', 'target', profile, '_up_');
  if (!fs.existsSync(up)) continue;
  fs.rmSync(up, { recursive: true, force: true, maxRetries: 3 });
  console.log(`[prebuild] removed ${path.relative(root, up)}`);

  // Older tauri builds copied resources into target/{profile}/engine|python_backend
  for (const dir of ['engine', 'python_backend']) {
    const stale = path.join(root, 'src-tauri', 'target', profile, dir);
    if (fs.existsSync(stale)) {
      fs.rmSync(stale, { recursive: true, force: true });
      console.log(`[prebuild] removed stale ${path.relative(root, stale)}`);
    }
  }
}
console.log('[prebuild] done');
