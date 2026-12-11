// Orquestador local de desarrollo: compila CSS inicial, inicia Tailwind --watch y servidor estático
const { spawn } = require('child_process');
const path = require('path');

const APP_ROOT = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function runStep(cmd, args) {
    return new Promise((resolve, reject) => {
        const child = spawn(cmd, args, {
            cwd: APP_ROOT,
            stdio: 'inherit',
            shell: isWin
        });
        child.on('exit', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`${cmd} ${args.join(' ')} finalizó con código ${code}`));
        });
    });
}

(async () => {
    try {
        console.log('🎨 Compilando Tailwind CSS inicial...');
        await runStep(npmCmd, ['run', 'build-css']);

        const watcher = spawn(npmCmd, ['run', 'watch-css'], {
            cwd: APP_ROOT,
            stdio: 'inherit',
            shell: isWin
        });
        const server = spawn(process.execPath, [path.join(__dirname, 'dev-server.js')], {
            cwd: APP_ROOT,
            stdio: 'inherit'
        });

        const shutdown = () => {
            watcher.kill('SIGINT');
            server.kill('SIGINT');
            process.exit(0);
        };

        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
        server.on('exit', (code) => {
            watcher.kill('SIGINT');
            process.exit(code ?? 0);
        });
    } catch (err) {
        console.error('❌ Error iniciando entorno de desarrollo:', err.message);
        process.exit(1);
    }
})();
