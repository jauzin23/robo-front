const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const desktopDir = path.join(rootDir, 'vaivarrer-desktop');
const pythonDir = path.join(desktopDir, 'python');
const botBinDir = path.join(desktopDir, 'backend', 'bot', 'bin');

function getPythonExe() {
  const venvPaths = [
    path.join(desktopDir, 'venv', 'Scripts', 'python.exe'),
    path.join(rootDir, 'ai-trainer', 'venv', 'Scripts', 'python.exe'),
    'python'
  ];

  for (const p of venvPaths) {
    if (p === 'python' || fs.existsSync(p)) {
      return p;
    }
  }
  return 'python';
}

const pythonExe = getPythonExe();
console.log(`[1/2] Using Python: ${pythonExe}`);

if (!fs.existsSync(botBinDir)) {
  fs.mkdirSync(botBinDir, { recursive: true });
}

// Em checkouts limpos de CI (onde python/best.pt está no .gitignore mas bot/bin/best.pt está no git)
const modelInBotBin = path.join(botBinDir, 'best.pt');
const modelInPython = path.join(pythonDir, 'best.pt');
if (!fs.existsSync(modelInPython) && fs.existsSync(modelInBotBin)) {
  fs.copyFileSync(modelInBotBin, modelInPython);
  console.log(`📦 Modelo dev sincronizado para o diretório Python: ${modelInPython}`);
}

process.env.ULTRALYTICS_AUTOINSTALL = 'False';
process.env.YOLO_VERBOSE = 'False';

console.log('\n[2/2] Packaging directly with PyInstaller (without PyArmor, console enabled for testing)...');
const pyinstallerArgs = [
  '-m', 'PyInstaller',
  '--onefile',
  '--name', 'vaivarrer-bot',
  '--distpath', botBinDir,
  '--workpath', path.join(pythonDir, 'build_pyi'),
  '--specpath', pythonDir,
  ...(fs.existsSync(path.join(pythonDir, 'best.pt')) ? ['--add-data', 'best.pt;.'] : []),
  '--collect-all', 'sympy',
  '--hidden-import=sympy',
  '--collect-all', 'torchvision',
  '--hidden-import=torchvision',
  '--collect-all', 'ultralytics',
  '--hidden-import=ultralytics',
  '--hidden-import=torch',
  '--collect-all', 'cv2',
  '--hidden-import=cv2',
  '--hidden-import=mss',
  '--hidden-import=keyboard',
  '--hidden-import=win32gui',
  '--hidden-import=win32api',
  '--hidden-import=win32con',
  '--collect-all', 'cryptography',
  '--hidden-import=cryptography.hazmat.primitives.ciphers.aead',
  '--hidden-import=cryptography.hazmat.backends.openssl',
  'main.py'
];

const pyinstallerRes = spawnSync(pythonExe, pyinstallerArgs, {
  cwd: pythonDir,
  stdio: 'inherit',
  shell: true
});

if (pyinstallerRes.status !== 0) {
  console.error('❌ PyInstaller build failed.');
  process.exit(pyinstallerRes.status || 1);
}

const cleanPaths = [
  path.join(pythonDir, 'build_pyi')
];
for (const p of cleanPaths) {
  if (fs.existsSync(p)) {
    fs.rmSync(p, { recursive: true, force: true });
  }
}

const targetExe = path.join(botBinDir, 'vaivarrer-bot.exe');
if (fs.existsSync(targetExe)) {
  const stats = fs.statSync(targetExe);
  console.log(`\n✅ Bot successfully compiled and obfuscated: ${targetExe} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);

  // Sincronizar cópia direta para %LOCALAPPDATA%\VaiVarrer\bin para testes imediatos no desktop
  try {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      const appDataBin = path.join(localAppData, 'VaiVarrer', 'bin');
      fs.mkdirSync(appDataBin, { recursive: true });
      fs.copyFileSync(targetExe, path.join(appDataBin, 'vaivarrer-core.exe'));
      console.log(`🚀 Sincronizado para: ${path.join(appDataBin, 'vaivarrer-core.exe')}`);

      const devModel = path.join(pythonDir, 'best.pt');
      if (fs.existsSync(devModel)) {
        fs.copyFileSync(devModel, path.join(appDataBin, 'best.pt'));
        fs.copyFileSync(devModel, path.join(botBinDir, 'best.pt'));
        console.log(`📦 Modelo dev best.pt copiado para a pasta bin.`);
      }
    }
  } catch (err) {
    console.warn(`[AVISO] Não foi possível copiar para %LOCALAPPDATA%: ${err.message}`);
  }
} else {
  console.error('❌ Output executable not found.');
  process.exit(1);
}
