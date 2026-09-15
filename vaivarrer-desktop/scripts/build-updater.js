#!/usr/bin/env node
/**
 * build-updater.js
 * Compila o mini-updater Go (cmd/updater/main.go) para build/bin/vaivarrer-updater.exe
 * Deve ser executado ANTES do go build principal para que o go:embed funcione.
 *
 * Uso: node scripts/build-updater.js
 */

const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "..");
// O go:embed em backend/updater/service.go é relativo ao ficheiro .go,
// portanto o binário deve ficar em backend/updater/build/bin/
const OUT_DIR = path.join(ROOT, "backend", "updater", "build", "bin");
const OUT_EXE = path.join(OUT_DIR, "vaivarrer-updater.exe");
const CMD_DIR = path.join(ROOT, "cmd", "updater");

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
  execSync(cmd, { stdio: "inherit", cwd: ROOT, ...opts, env });
}

// Garantir que o diretório de saída existe
fs.mkdirSync(OUT_DIR, { recursive: true });

// Verificar que o código fonte existe
if (!fs.existsSync(path.join(CMD_DIR, "main.go"))) {
  console.error(
    `[build-updater] ERRO: ${path.join(CMD_DIR, "main.go")} não encontrado.`
  );
  process.exit(1);
}

console.log("[build-updater] A compilar mini-updater...");

if (fs.existsSync(OUT_EXE)) {
  fs.rmSync(OUT_EXE, { force: true });
}

const goCmd = getGoCmd();
run(
  `${goCmd} build -trimpath -ldflags "-s -w -H windowsgui" -o "${OUT_EXE}" ./cmd/updater/...`
);

const stat = fs.statSync(OUT_EXE);
console.log(
  `[build-updater] ✓ Mini-updater compilado: ${OUT_EXE} (${(
    stat.size / 1024
  ).toFixed(1)} KB)`
);
