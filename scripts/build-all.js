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
  console.error("\n❌ Step 1 (Bot Build) failed.");
  process.exit(botRes.status || 1);
}

// 2. Build Desktop App with Wails
console.log("\n─── STEP 2: Building Desktop App (Wails) ───");
try {
  execSync(
    `wails build -platform windows/amd64 -ldflags "-X main.Version=v${cleanVersion}"`,
    {
      cwd: desktopDir,
      stdio: "inherit",
    },
  );
} catch (err) {
  console.error("\n❌ Step 2 (Wails Desktop Build) failed.");
  process.exit(1);
}

// 3. Build Inno Setup Installer
console.log("\n─── STEP 3: Building Final Windows Installer ───");
const installerRes = spawnSync(
  "node",
  [path.join(__dirname, "build-installer.js"), cleanVersion],
  {
    stdio: "inherit",
    shell: true,
  },
);
if (installerRes.status !== 0) {
  console.error("\n❌ Step 3 (Installer Build) failed.");
  process.exit(installerRes.status || 1);
}

const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
console.log("\n====================================================");
console.log(`✅ Build Complete in ${elapsedSec}s!`);
console.log(
  `📦 Final Installer: vaivarrer-desktop/installer/Output/VaiVarrer-Setup-${cleanVersion}.exe`,
);
console.log("====================================================\n");
