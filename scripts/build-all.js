const { spawnSync, execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const rootDir = path.resolve(__dirname, "..");
const desktopDir = path.join(rootDir, "vaivarrer-desktop");

const packageJson = fs.existsSync(path.join(rootDir, "package.json"))
  ? require(path.join(rootDir, "package.json"))
  : {};
const version =
  process.argv[2] || process.env.APP_VERSION || packageJson.version || "0.1.1";
const cleanVersion = version.replace(/^v/, "");

console.log("====================================================");
console.log(`   VaiVarrer - Full Local Build v${cleanVersion}`);
console.log("====================================================\n");

const startTime = Date.now();

// 1. Build Python Bot
console.log("─── STEP 1: Building Python Bot ───");
const botRes = spawnSync("node", [path.join(__dirname, "build-bot.js")], {
  stdio: "inherit",
  shell: true,
});
if (botRes.status !== 0) {
  console.error("\nStep 1 (Bot Build) failed.");
  process.exit(botRes.status || 1);
}

const wailsJsonPath = path.join(desktopDir, "wails.json");
if (fs.existsSync(wailsJsonPath)) {
  try {
    const wailsCfg = JSON.parse(fs.readFileSync(wailsJsonPath, "utf8"));
    if (!wailsCfg.info) wailsCfg.info = {};
    wailsCfg.info.productVersion = cleanVersion;
    fs.writeFileSync(wailsJsonPath, JSON.stringify(wailsCfg, null, 2) + "\n", "utf8");
    console.log(`📌 wails.json sincronizado com a versão: ${cleanVersion}`);
  } catch (err) {
    console.warn(`[AVISO] Falha ao atualizar wails.json: ${err.message}`);
  }
}

const frontendPkgPath = path.join(desktopDir, "frontend", "package.json");
if (fs.existsSync(frontendPkgPath)) {
  try {
    const frontendPkg = JSON.parse(fs.readFileSync(frontendPkgPath, "utf8"));
    frontendPkg.version = cleanVersion;
    fs.writeFileSync(frontendPkgPath, JSON.stringify(frontendPkg, null, 2) + "\n", "utf8");
    console.log(`📌 frontend/package.json sincronizado com a versão: ${cleanVersion}`);
  } catch (err) {
    console.warn(`[AVISO] Falha ao atualizar frontend/package.json: ${err.message}`);
  }
}

const configYmlPath = path.join(desktopDir, "build", "config.yml");
if (fs.existsSync(configYmlPath)) {
  try {
    let content = fs.readFileSync(configYmlPath, "utf8");
    content = content.replace(/version:\s*["'][^"']+["']/g, `version: "${cleanVersion}"`);
    fs.writeFileSync(configYmlPath, content, "utf8");
    console.log(`📌 build/config.yml sincronizado com a versão: ${cleanVersion}`);
  } catch (err) {
    console.warn(`[AVISO] Falha ao atualizar build/config.yml: ${err.message}`);
  }
}

// 2. Build Frontend
console.log("\n─── STEP 2: Building Frontend ───");
const frontendDir = path.join(desktopDir, "frontend");
const frontendBuildRes = spawnSync("npm", ["run", "build"], {
  cwd: frontendDir,
  stdio: "inherit",
  shell: true,
});
if (frontendBuildRes.status !== 0) {
  console.error("\nStep 2 (Frontend Build) failed.");
  process.exit(frontendBuildRes.status || 1);
}

// 3. Build Desktop App (Go / Wails v3)
console.log("\n─── STEP 3: Building Desktop App (Go) ───");
const buildBinDir = path.join(desktopDir, "build", "bin");
if (!fs.existsSync(buildBinDir)) {
  fs.mkdirSync(buildBinDir, { recursive: true });
}

// Gerar ícones e recursos Windows (.syso) para garantir ícone no executável
try {
  console.log("🎨 Gerando ícones e recurso Windows (.syso)...");
  execSync("python scripts/generate-icons.py", {
    cwd: rootDir,
    stdio: "inherit",
  });
  execSync(`go run ./scripts/generate-syso.go --version="${cleanVersion}"`, {
    cwd: desktopDir,
    stdio: "inherit",
  });
} catch (err) {
  console.error("Falha ao preparar recursos de ícone do Windows:", err.message);
  process.exit(1);
}

try {
  execSync(
    `go build -trimpath -ldflags "-s -w -H windowsgui -X main.Version=v${cleanVersion}" -o build/bin/vaivarrer.exe .`,
    {
      cwd: desktopDir,
      stdio: "inherit",
    },
  );
  console.log("✅ Executável vaivarrer.exe compilado com sucesso.");
} catch (err) {
  console.error("\nStep 3 (Desktop App Build) failed.");
  process.exit(1);
}

// 4. Build Inno Setup Installer
console.log("\n─── STEP 4: Building Final Windows Installer ───");
const installerRes = spawnSync(
  "node",
  [path.join(__dirname, "build-installer.js"), cleanVersion],
  {
    stdio: "inherit",
    shell: true,
  },
);
if (installerRes.status !== 0) {
  console.error("\nStep 4 (Installer Build) failed.");
  process.exit(installerRes.status || 1);
}

const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
console.log("\n====================================================");
console.log(`Build Complete in ${elapsedSec}s!`);
console.log(
  `Final Installer: vaivarrer-desktop/installer/Output/VaiVarrer-Setup-${cleanVersion}.exe`,
);
console.log("====================================================\n");
