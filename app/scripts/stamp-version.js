/**
 * Estampa una versión única de build en version.json, index.html y firebase-messaging-sw.js
 * para forzar la invalidación de caché HTTP y Service Worker en todos los dispositivos.
 */
const fs = require('fs');
const path = require('path');

function formatBuildVersion(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `v${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function stampVersion(version = formatBuildVersion(), publicDir = path.resolve(__dirname, '..', 'public')) {
    const cleanVersion = String(version).trim();

    // 1. Escribir version.json para verificación activa desde el cliente
    const versionJsonPath = path.join(publicDir, 'version.json');
    fs.writeFileSync(
        versionJsonPath,
        JSON.stringify({ version: cleanVersion, builtAt: new Date().toISOString() }, null, 2) + '\n',
        'utf8'
    );

    // 2. Actualizar SW_VERSION en firebase-messaging-sw.js para disparar detección automática del SW
    const swPath = path.join(publicDir, 'firebase-messaging-sw.js');
    if (fs.existsSync(swPath)) {
        const swContent = fs.readFileSync(swPath, 'utf8');
        const updatedSw = swContent.replace(
            /const SW_VERSION = ['"`][^'"`]*['"`];/,
            `const SW_VERSION = '${cleanVersion}';`
        );
        fs.writeFileSync(swPath, updatedSw, 'utf8');
    }

    // 3. Actualizar meta app-version y query ?v= en index.html
    const indexPath = path.join(publicDir, 'index.html');
    if (fs.existsSync(indexPath)) {
        let html = fs.readFileSync(indexPath, 'utf8');
        if (/<meta name="app-version" content="[^"]*">/.test(html)) {
            html = html.replace(
                /<meta name="app-version" content="[^"]*">/,
                `<meta name="app-version" content="${cleanVersion}">`
            );
        } else {
            html = html.replace(
                '<meta charset="UTF-8">',
                `<meta charset="UTF-8">\n    <meta name="app-version" content="${cleanVersion}">`
            );
        }
        html = html.replace(
            /href="css\/output\.css(?:\?v=[^"]*)?"/,
            `href="css/output.css?v=${cleanVersion}"`
        );
        html = html.replace(
            /src="js\/app\.js(?:\?v=[^"]*)?"/,
            `src="js/app.js?v=${cleanVersion}"`
        );
        fs.writeFileSync(indexPath, html, 'utf8');
    }

    return cleanVersion;
}

if (require.main === module) {
    const argVersion = process.argv[2];
    const stamped = stampVersion(argVersion);
    console.log(`✔ Versión estampada en app/public/: ${stamped}`);
}

module.exports = { formatBuildVersion, stampVersion };
