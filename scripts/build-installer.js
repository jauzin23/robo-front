const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const rootDir = path.resolve(__dirname, "..");
const desktopDir = path.join(rootDir, "vaivarrer-desktop");
const installerDir = path.join(desktopDir, "installer");
const issFile = path.join(installerDir, "vaivarrer.iss");

function getISCCExe() {
  const isccCandidates = [
    path.join(
      process.env.LOCALAPPDATA || "",
      "Programs",
      "Inno Setup 6",
      "ISCC.exe",
    ),
    "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe",
    "C:\\Program Files\\Inno Setup 6\\ISCC.exe",
    "ISCC.exe",
  ];

  for (const p of isccCandidates) {
    if (p === "ISCC.exe" || fs.existsSync(p)) {
      return p;
    }
  }
  return "ISCC.exe";
}

const isccExe = getISCCExe();
const packageJson = fs.existsSync(path.join(rootDir, "package.json"))
  ? require(path.join(rootDir, "package.json"))
  : {};
const version =
  process.argv[2] || process.env.APP_VERSION || packageJson.version || "0.1.1";
const cleanVersion = version.replace(/^v/, "");

const vaivarrerExePath = path.join(desktopDir, "build", "bin", "vaivarrer.exe");
const archive = path.join(desktopDir,"backend","bot","bin","engine.zip");
if (!fs.existsSync(archive) || !fs.existsSync(vaivarrerExePath) ||
    fs.statSync(vaivarrerExePath).size <= fs.statSync(archive).size) {
  throw new Error("Falta o motor integrado na aplicação. Executa npm run build.");
}


console.log(`[1/2] Using Inno Setup Compiler: ${isccExe}`);
console.log(`[2/2] Compiling Installer v${cleanVersion}...`);

try {
  execSync(`"${isccExe}" /DAppVersion=${cleanVersion} "${issFile}"`, {
    cwd: installerDir,
    stdio: "inherit",
  });
} catch (err) {
  console.error("Inno Setup compilation failed.");
  process.exit(1);
}

const outputInstaller = path.join(
  installerDir,
  "Output",
  `VaiVarrer-Setup-${cleanVersion}.exe`,
);
if (fs.existsSync(outputInstaller)) {
  const stats = fs.statSync(outputInstaller);
  console.log(
    `\nInstaller generated successfully: ${outputInstaller} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`,
  );
} else {
  console.error("Installer executable not found in Output.");
  process.exit(1);
}
