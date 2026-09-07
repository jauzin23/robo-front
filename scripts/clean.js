const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const desktopDir = path.join(rootDir, 'vaivarrer-desktop');
const installerDir = path.join(desktopDir, 'installer');

const cleanupTargets = [
  path.join(desktopDir, 'python', 'build_pyi'),
  path.join(desktopDir, 'python', 'dist_obf'),
  path.join(desktopDir, 'python', 'main.build'),
  path.join(desktopDir, 'python', 'main.dist'),
  path.join(desktopDir, 'python', 'main.onefile-build'),
  path.join(desktopDir, 'python', '__pycache__'),
  path.join(desktopDir, 'python', 'vaivarrer-bot.spec'),
  path.join(desktopDir, 'backend', 'bot', 'bin', 'main.build'),
  path.join(desktopDir, 'backend', 'bot', 'bin', 'main.dist'),
  path.join(desktopDir, 'backend', 'bot', 'bin', 'main.onefile-build'),
  path.join(installerDir, 'Output'),
  path.join(desktopDir, 'build', 'bin')
];

console.log('🧹 Cleaning intermediate build artifacts...');
for (const target of cleanupTargets) {
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
    console.log(`  Removed: ${path.relative(rootDir, target)}`);
  }
}

const botBin = path.join(desktopDir, 'backend', 'bot', 'bin', 'vaivarrer-bot.exe');
if (!fs.existsSync(botBin)) {
  fs.mkdirSync(path.dirname(botBin), { recursive: true });
  fs.writeFileSync(botBin, Buffer.alloc(16));
  console.log('  Created dummy placeholder for go:embed: backend/bot/bin/vaivarrer-bot.exe');
}
console.log('✨ Cleanup complete.');
