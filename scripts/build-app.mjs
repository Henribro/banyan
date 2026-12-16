#!/usr/bin/env node
// Builds Banyan as a single, ready-to-run executable for the current system, using
// Node's "single executable application" feature (SEA): the Node runtime, the
// server and banyan.html end up in one file. Nothing to install to run it.
//
//   npm run app        (builds banyan.html first, then this)
//
// Output: release/banyan-<os>-<arch>.zip (or .tar.gz on Linux). Each system builds
// its own executable; the GitHub workflow runs this on macOS, Windows and Linux.

import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = path.join(root, 'build', 'app');
const out = path.join(root, 'release');
const { platform, arch } = process;
const osName = { darwin: 'macos', win32: 'windows', linux: 'linux' }[platform] ?? platform;
const exeName = platform === 'win32' ? 'Banyan.exe' : 'Banyan';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: work, ...opts });

await fs.access(path.join(root, 'banyan.html')).catch(() => {
  throw new Error('banyan.html is missing: run "npm run build" first.');
});
await fs.rm(work, { recursive: true, force: true });
await fs.mkdir(work, { recursive: true });
await fs.mkdir(out, { recursive: true });

// 1. The server as one CommonJS file (what SEA expects).
await build({
  entryPoints: [path.join(root, 'server', 'index.mjs')],
  outfile: path.join(work, 'server.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  logOverride: { 'empty-import-meta': 'silent' }, // only used when not packaged
});
await fs.copyFile(path.join(root, 'banyan.html'), path.join(work, 'banyan.html'));

// 2. The blob to inject: the server, plus banyan.html as an asset.
await fs.writeFile(
  path.join(work, 'sea-config.json'),
  JSON.stringify({
    main: 'server.cjs',
    output: 'sea-prep.blob',
    disableExperimentalSEAWarning: true,
    assets: { 'banyan.html': 'banyan.html' },
  }),
);
run(process.execPath, ['--experimental-sea-config', 'sea-config.json']);

// 3. A copy of this Node binary, with the blob injected.
const exe = path.join(work, exeName);
await fs.copyFile(process.execPath, exe);
await fs.chmod(exe, 0o755);
if (platform === 'darwin') run('codesign', ['--remove-signature', exe]);
const postject = path.join(root, 'node_modules', 'postject', 'dist', 'cli.js');
run(process.execPath, [
  postject,
  exe,
  'NODE_SEA_BLOB',
  'sea-prep.blob',
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  ...(platform === 'darwin' ? ['--macho-segment-name', 'NODE_SEA'] : []),
]);
// macOS refuses to run unsigned code on Apple Silicon: sign it "ad hoc" (no developer account).
if (platform === 'darwin') run('codesign', ['--sign', '-', exe]);

// 4. Archive it (an archive keeps the "executable" permission a bare download would lose).
const base = `banyan-${osName}-${arch}`;
let archive;
if (platform === 'win32') {
  archive = path.join(out, `${base}.zip`);
  await fs.rm(archive, { force: true });
  run('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${exe}' -DestinationPath '${archive}'`]);
} else if (platform === 'darwin') {
  archive = path.join(out, `${base}.zip`);
  await fs.rm(archive, { force: true });
  run('ditto', ['-c', '-k', '--sequesterRsrc', exeName, archive]);
} else {
  archive = path.join(out, `${base}.tar.gz`);
  run('tar', ['-czf', archive, exeName]);
}
const { size } = await fs.stat(archive);
console.log(`\n${path.relative(root, archive)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
