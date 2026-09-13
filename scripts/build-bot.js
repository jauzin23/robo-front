const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const desktopDir = path.join(rootDir, 'vaivarrer-desktop');
const pythonDir = path.join(desktopDir, 'python');
const botBinDir = path.join(desktopDir, 'backend', 'bot', 'bin');

function getPythonExe() {
  if (process.env.PYTHON_EXE && fs.existsSync(process.env.PYTHON_EXE)) {
    return process.env.PYTHON_EXE;
  }
  if (process.env.pythonLocation) {
    const locExe = path.join(process.env.pythonLocation, process.platform === 'win32' ? 'python.exe' : 'bin/python');
    if (fs.existsSync(locExe)) {
      return locExe;
    }
  }
  const venvPaths = [
    path.join(desktopDir, 'venv', 'Scripts', 'python.exe'),
    path.join(rootDir, 'ai-trainer', 'venv', 'Scripts', 'python.exe'),
    path.join(desktopDir, 'venv', 'bin', 'python'),
    path.join(rootDir, 'ai-trainer', 'venv', 'bin', 'python'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe'),
    'C:\\Program Files\\Python311\\python.exe'
  ];

  for (const p of venvPaths) {
    if (fs.existsSync(p)) {
      return p;
    }
  }

  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const whereRes = spawnSync(cmd, ['python'], { encoding: 'utf8', shell: false });
    if (whereRes.status === 0 && whereRes.stdout) {
      const candidates = whereRes.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const valid = candidates.find(c => !c.toLowerCase().includes('windowsapps') && fs.existsSync(c));
      if (valid) return valid;
    }
  } catch (_) {}

  return 'python';
}

const pythonExe = getPythonExe();
console.log(`[1/3] Using Python: ${pythonExe}`);

console.log('🔍 Checking Python dependencies (cv2, ultralytics, torch, mss, win32gui, cryptography)...');
let checkRes = spawnSync(pythonExe, ['-c', 'import cv2, ultralytics, torch, mss, win32gui, cryptography; print("DEPS_OK")'], {
  cwd: pythonDir,
  encoding: 'utf8',
  shell: false
});
if (checkRes.status !== 0 || !checkRes.stdout || !checkRes.stdout.includes('DEPS_OK')) {
  console.log('⚠️ Missing Python dependencies detected. Running automatic pip install fallback...');
  spawnSync(pythonExe, ['-m', 'pip', 'install', 'torch', 'torchvision', '--index-url', 'https://download.pytorch.org/whl/cpu'], { cwd: pythonDir, stdio: 'inherit' });
  spawnSync(pythonExe, ['-m', 'pip', 'install', '-r', path.join(pythonDir, 'requirements.txt')], { cwd: pythonDir, stdio: 'inherit' });
  spawnSync(pythonExe, ['-m', 'pip', 'install', 'opencv-python', 'ultralytics'], { cwd: pythonDir, stdio: 'inherit' });

  checkRes = spawnSync(pythonExe, ['-c', 'import cv2, ultralytics, torch, mss, win32gui, cryptography; print("DEPS_OK")'], {
    cwd: pythonDir,
    encoding: 'utf8',
    shell: false
  });
}
if (checkRes.status !== 0 || !checkRes.stdout || !checkRes.stdout.includes('DEPS_OK')) {
  console.error('❌ Missing critical Python dependencies before packaging:');
  console.error(checkRes.stderr || checkRes.stdout || 'Unknown error checking dependencies');
  process.exit(1);
}
console.log('✅ Python dependencies verified successfully.');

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

// Detetar se está instalado opencv-python ou opencv-python-headless
let opencvPkg = 'opencv-python';
try {
  const cvPkgCheck = spawnSync(pythonExe, ['-c', 'import importlib.metadata as m; pkgs = [p.metadata["Name"] for p in m.distributions() if p.metadata and "Name" in p.metadata]; print("opencv-python-headless" if "opencv-python-headless" in pkgs else "opencv-python")'], {
    encoding: 'utf8',
    shell: false
  });
  if (cvPkgCheck.status === 0 && cvPkgCheck.stdout && cvPkgCheck.stdout.trim()) {
    opencvPkg = cvPkgCheck.stdout.trim();
  }
} catch (_) {}
console.log(`📦 OpenCV metadata package detected: ${opencvPkg}`);

console.log('\n[2/3] Packaging directly with PyInstaller (with full cv2, torch, ultralytics collection)...');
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
  '--collect-binaries', 'cv2',
  '--collect-data', 'cv2',
  '--collect-submodules', 'cv2',
  '--copy-metadata', opencvPkg,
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
  shell: false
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
  console.log(`\n✅ Bot successfully compiled: ${targetExe} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);

  // Validação pós-compilação: executar --help para garantir que não ocorrem erros de importação
  console.log('\n[3/3] Verifying generated executable (--help test)...');
  const testRes = spawnSync(targetExe, ['--help'], {
    encoding: 'utf8',
    timeout: 300000
  });
  if (testRes.status !== 0) {
    console.error('❌ Generated bot executable failed verification test (--help exited with error):');
    if (testRes.error) console.error('Process Error:', testRes.error);
    console.error(testRes.stderr || testRes.stdout);
    process.exit(1);
  }
  console.log('✅ Bot executable verified: launches cleanly without import errors.');

  // Sincronizar cópia direta para %LOCALAPPDATA%\VaiVarrer\bin para testes imediatos no desktop
  try {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      const appDataBin = path.join(localAppData, 'VaiVarrer', 'bin');
      fs.mkdirSync(appDataBin, { recursive: true });
      fs.copyFileSync(targetExe, path.join(appDataBin, 'vaivarrer-bot.exe'));
      fs.copyFileSync(targetExe, path.join(appDataBin, 'vaivarrer-core.exe'));
      console.log(`🚀 Sincronizado para: ${path.join(appDataBin, 'vaivarrer-bot.exe')} e vaivarrer-core.exe`);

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
