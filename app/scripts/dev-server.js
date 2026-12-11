// Servidor estático ligero para iniciar app/public con `npm start`
const http = require('http');
const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 5173;
const HOST = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.webp': 'image/webp',
    '.bin': 'application/octet-stream'
};

function safeResolvePublicPath(urlPath) {
    const cleanPath = decodeURIComponent((urlPath || '/').split('?')[0]);
    const relativePath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
    const resolved = path.resolve(PUBLIC_DIR, relativePath);
    if (!resolved.startsWith(PUBLIC_DIR)) return null;
    return resolved;
}

const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
    }

    let filePath = safeResolvePublicPath(req.url);
    if (!filePath) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }

    fs.stat(filePath, (err, stats) => {
        if (!err && stats.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }

        fs.readFile(filePath, (readErr, data) => {
            if (readErr) {
                const ext = path.extname(filePath).toLowerCase();
                // Fallback a index.html únicamente para navegación HTML sin extensión
                if (!ext || ext === '.html') {
                    const indexPath = path.join(PUBLIC_DIR, 'index.html');
                    fs.readFile(indexPath, (idxErr, idxData) => {
                        if (idxErr) {
                            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                            res.end('Not Found');
                            return;
                        }
                        res.writeHead(200, {
                            'Content-Type': 'text/html; charset=utf-8',
                            'Cache-Control': 'no-store'
                        });
                        res.end(req.method === 'HEAD' ? undefined : idxData);
                    });
                    return;
                }
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not Found');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Cache-Control': 'no-store'
            });
            res.end(req.method === 'HEAD' ? undefined : data);
        });
    });
});

server.on('error', (err) => {
    console.error(`Error iniciando el servidor en http://${HOST}:${PORT}:`, err.message);
    process.exit(1);
});

server.listen(PORT, HOST, () => {
    console.log(`\n🚀 Vidrios Éxito App ejecutándose en: http://${HOST}:${PORT}`);
    console.log(`📁 Sirviendo carpeta pública: ${PUBLIC_DIR}`);
    console.log('   Presiona Ctrl+C para detener.\n');
});
