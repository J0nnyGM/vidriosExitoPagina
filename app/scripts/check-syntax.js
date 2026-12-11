// Verifica la sintaxis JS de todo el frontend (excluyendo librerías vendor), scripts y Cloud Functions
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const APP_ROOT = path.resolve(__dirname, '..');

function collectJsFiles(dir, skipDirs = new Set()) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (skipDirs.has(entry.name)) continue;
            results.push(...collectJsFiles(fullPath, skipDirs));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            results.push(fullPath);
        }
    }
    return results;
}

const filesToCheck = [
    ...collectJsFiles(path.join(APP_ROOT, 'public', 'js'), new Set(['vendor'])),
    ...collectJsFiles(path.join(APP_ROOT, 'scripts')),
    path.join(APP_ROOT, 'functions', 'index.js')
].filter(f => fs.existsSync(f));

for (const file of filesToCheck) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

console.log(`✔ Sintaxis JS verificada en ${filesToCheck.length} archivo(s).`);
