#!/usr/bin/env node
/**
 * build-updater.js
 * Compila o mini-updater Go (vaivarrer-desktop/cmd/updater/main.go) para backend/updater/build/bin/vaivarrer-updater.exe
 * Deve ser executado ANTES do go build principal da app para que o go:embed funcione.
 *
 * Uso: node scripts/build-updater.js
 */

const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const rootDir = path.resolve(__dirname, "..");
const desktopDir = path.join(rootDir, "vaivarrer-desktop");
const outDir = path.join(desktopDir, "backend", "updater", "build", "bin");
const outExe = path.join(outDir, "vaivarrer-updater.exe");
const cmdDir = path.join(desktopDir, "cmd", "updater");

function getGoCmd() {
  const custom = path.join(process.env.USERPROFILE || "", "go-sdk", "bin", "go.exe");
  if (fs.existsSync(custom)) {
    return `"${custom}"`;
  }
  return "go";
}

function run(cmd, opts = {}) {
  console.log(`[build-updater] > ${cmd}`);
  const env = { ...process.env, CGO_ENABLED: "0", ...opts.env };
  execSync(cmd, { stdio: "inherit", cwd: desktopDir, ...opts, env });
}

// Garantir que o diretório de saída existe
fs.mkdirSync(outDir, { recursive: true });

// Verificar que o código fonte existe
if (!fs.existsSync(path.join(cmdDir, "main.go"))) {
  console.error(
    `[build-updater] ERRO: ${path.join(cmdDir, "main.go")} não encontrado.`
  );
  process.exit(1);
}

console.log("[build-updater] A compilar mini-updater...");

if (fs.existsSync(outExe)) {
  fs.rmSync(outExe, { force: true });
}

const goCmd = getGoCmd();
run(
  `${goCmd} build -trimpath -ldflags "-s -w -H windowsgui" -o "${outExe}" ./cmd/updater/...`
);

const stat = fs.statSync(outExe);
console.log(
  `[build-updater] ✓ Mini-updater compilado: ${outExe} (${(
    stat.size / 1024
  ).toFixed(1)} KB)`
);
