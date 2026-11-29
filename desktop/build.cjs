const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const pkg = require('../package.json');

if (process.platform !== 'win32') throw new Error('请在 Windows 上构建 Windows 客户端。');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist-desktop', 'LibreTV');
const resources = path.join(out, 'resources');
const server = path.join(resources, 'server');

execFileSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], {
  cwd: root, env: { ...process.env, DESKTOP_BUILD: '1' }, stdio: 'inherit',
});

function copy(from, to) {
  fs.cpSync(from, to, { recursive: true, dereference: true });
}
fs.rmSync(out, { recursive: true, force: true });
copy(path.dirname(require('electron')), out);
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'LibreTV.exe'));
fs.rmSync(path.join(resources, 'default_app.asar'), { force: true });
const appDir = path.join(resources, 'app');
fs.mkdirSync(appDir);
fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({
  name: 'LibreTV', version: pkg.version, main: 'main.cjs',
}));
copy(path.join(__dirname, 'main.cjs'), path.join(appDir, 'main.cjs'));
copy(path.join(root, '.next', 'standalone'), server);
// Next may trace local dotenv files; these do not belong in a distributable.
for (const name of fs.readdirSync(server)) {
  if (/^\.env($|\.)/.test(name)) fs.rmSync(path.join(server, name));
}
copy(path.join(__dirname, 'server.cjs'), path.join(server, 'desktop-server.cjs'));
copy(path.join(root, '.next', 'static'), path.join(server, '.next', 'static'));
copy(path.join(root, 'public'), path.join(server, 'public'));
copy(path.join(root, 'LICENSE'), path.join(appDir, 'LICENSE'));
console.log(path.join(out, 'LibreTV.exe'));
