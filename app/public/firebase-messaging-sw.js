// EN app/firebase-messaging-sw.js

const SW_VERSION = 'v20261211-003822'; // Versión del Service Worker (estampada automáticamente en npm run build)
const CACHE_NAME = `vidrios-exito-cache-${SW_VERSION}`;

// Recursos principales para soporte offline (siempre priorizados desde red cuando hay conexión)
const PRECACHE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './css/output.css',
    './css/all.min.css',
    './js/app.js',
    './js/core/firebase-config.js',
    './js/core/utils.js',
    './js/core/permissions.js',
    './js/core/auth.js',
    './js/ui/camera.js',
    './js/ui/documents.js',
    './js/ui/modals.js',
    './js/ui/project-items.js',
    './js/ui/form-handlers.js',
    './js/ui/click-handlers.js',
    './js/modules/dashboard.js',
    './js/modules/tareas.js',
    './js/modules/cartera.js',
    './js/modules/catalogo.js',
    './js/modules/compras.js',
    './js/modules/configuracion.js',
    './js/modules/cortes.js',
    './js/modules/cotizaciones.js',
    './js/modules/despiece2d.js',
    './js/modules/dotacion.js',
    './js/modules/empleados.js',
    './js/modules/herramientas.js',
    './js/modules/informes.js',
    './js/modules/ingresopersonal.js',
    './js/modules/liquidaciones.js',
    './js/modules/permisos.js',
    './js/modules/programacion.js',
    './js/modules/proveedores.js',
    './js/modules/proyecto-detalles.js',
    './js/modules/proyectos.js',
    './js/modules/solicitudes.js',
    './js/modules/usuarios.js',
    './recursos/logo.png',
    './recursos/logove.png',
    './webfonts/fa-brands-400.woff2',
    './webfonts/fa-regular-400.woff2',
    './webfonts/fa-solid-900.woff2',
    './webfonts/fa-v4compatibility.woff2',
    'https://cdn.jsdelivr.net/npm/choices.js@10.2.0/public/assets/styles/choices.min.css',
    'https://cdn.jsdelivr.net/npm/choices.js@10.2.0/public/assets/scripts/choices.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js@4.4.2/dist/chart.umd.min.js',
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
    'https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js',
    'https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js',
    'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=60&w=1000&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1497366216548-37526070297c?q=60&w=1000&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=60&w=1000&auto=format&fit=crop'
];

importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js');

// Evento de Instalación: Fuerza al Service Worker a activarse inmediatamente y precarga recursos sin caché HTTP previa
self.addEventListener('install', (event) => {
    console.log(`[Service Worker] Instalando versión: ${SW_VERSION}`);
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(async (cache) => {
                console.log('[Service Worker] Precachando recursos principales...');
                for (const asset of PRECACHE_ASSETS) {
                    try {
                        const req = asset.startsWith('./')
                            ? new Request(asset, { cache: 'no-store' })
                            : asset;
                        await cache.add(req);
                    } catch (singleErr) {
                        console.warn(`[Service Worker] Falló precarga de: ${asset}`, singleErr);
                    }
                }
            })
            .then(() => {
                console.log('[Service Worker] Recursos principales precachados correctamente.');
                return self.skipWaiting();
            })
            .catch((err) => {
                console.error('[Service Worker] Error al precachar recursos principales:', err);
                return self.skipWaiting();
            })
    );
});

// --- 1. CONFIGURACIÓN DE FIREBASE (Para Notificaciones) ---
const firebaseConfig = {
    apiKey: "AIzaSyC693QE-O4rdx6qPcZRyvgZUwSWDofBFWw",
    authDomain: "vidriosexitoorganizador.firebaseapp.com",
    projectId: "vidriosexitoorganizador",
    storageBucket: "vidriosexitoorganizador.firebasestorage.app",
    messagingSenderId: "872898185887",
    appId: "1:872898185887:web:0a6a8c209527a19c2ff0aa",
    measurementId: "G-DMVHCCV44M"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

// Manejador de notificaciones en segundo plano
messaging.onBackgroundMessage((payload) => {
  console.log('[Service Worker] Notificación en segundo plano:', payload);
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: './recursos/logo.png',
    data: payload.data
  };
  self.registration.showNotification(notificationTitle, notificationOptions);
});

// Manejar clic en la notificación
self.addEventListener('notificationclick', function(event) {
    event.notification.close();
    const urlToOpen = event.notification.data?.url || (self.registration?.scope || './');
    event.waitUntil(
        clients.matchAll({type: 'window', includeUncontrolled: true}).then(function(windowClients) {
            for (var i = 0; i < windowClients.length; i++) {
                var client = windowClients[i];
                if (client.url.toLowerCase().includes('/app') && 'focus' in client) {
                    return client.focus();
                }
            }
            if (clients.openWindow) return clients.openWindow(urlToOpen);
        })
    );
});

// --- 2. ESTRATEGIA NETWORK-FIRST PARA CÓDIGO DE LA APP Y CACHÉ PARA ESTÁTICOS PESADOS ---
// Todo el código propio (HTML, output.css, app.js, core, modules, ui) va SIEMPRE primero a red con `cache: 'no-store'`
// para obligar a cargar la última versión en cada dispositivo, usando caché solo si está sin conexión.

function isSameOriginAppCodeOrShell(url) {
    if (url.origin !== location.origin) return false;
    const p = url.pathname;
    return (
        p === '/' ||
        p === '/app' ||
        p === '/app/' ||
        p.endsWith('/index.html') ||
        p.endsWith('/manifest.json') ||
        p.endsWith('/css/output.css') ||
        p.includes('/js/app.js') ||
        p.includes('/js/core/') ||
        p.includes('/js/modules/') ||
        p.includes('/js/ui/')
    );
}

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;
    if (event.request.cache === 'only-if-cached' && event.request.mode !== 'same-origin') return;

    try {
        const url = new URL(event.request.url);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

        // Nunca interceptar llamadas dinámicas, Service Worker ni version.json
        if (
            url.hostname.includes('firestore.googleapis.com') ||
            url.hostname.includes('identitytoolkit.googleapis.com') ||
            url.hostname.includes('securetoken.googleapis.com') ||
            url.pathname.includes('/__/auth/') ||
            url.pathname.includes('firebase-messaging-sw.js') ||
            url.pathname.endsWith('/version.json')
        ) {
            return;
        }

        // 1) Código y shell de la app -> NETWORK-FIRST (cache: 'no-store')
        if (isSameOriginAppCodeOrShell(url)) {
            event.respondWith(
                caches.open(CACHE_NAME).then(async (cache) => {
                    const networkReq = new Request(event.request.url, {
                        method: 'GET',
                        cache: 'no-store',
                        credentials: 'same-origin',
                        redirect: 'follow'
                    });
                    try {
                        const networkResponse = await fetch(networkReq);
                        if (networkResponse && networkResponse.status === 200) {
                            cache.put(event.request, networkResponse.clone());
                        }
                        return networkResponse;
                    } catch (err) {
                        const offlineFallback = await cache.match(event.request, { ignoreSearch: true });
                        if (offlineFallback) return offlineFallback;
                        throw err;
                    }
                })
            );
            return;
        }

        // 2) Recursos pesados inmutables (modelos FaceAPI, vendor, fuentes, imágenes, CDNs) -> Stale-While-Revalidate
        const isImmutableOrStatic =
            url.pathname.endsWith('.css') ||
            url.pathname.endsWith('.js') ||
            url.pathname.endsWith('.png') ||
            url.pathname.endsWith('.jpg') ||
            url.pathname.endsWith('.jpeg') ||
            url.pathname.endsWith('.svg') ||
            url.pathname.endsWith('.ico') ||
            url.pathname.endsWith('.woff') ||
            url.pathname.endsWith('.woff2') ||
            url.pathname.endsWith('.ttf') ||
            url.pathname.includes('/recursos/') ||
            url.pathname.includes('/models/') ||
            url.hostname.includes('cdn.jsdelivr.net') ||
            url.hostname.includes('unpkg.com') ||
            url.hostname.includes('kit.fontawesome.com') ||
            url.hostname.includes('fonts.googleapis.com') ||
            url.hostname.includes('fonts.gstatic.com') ||
            url.hostname.includes('images.unsplash.com');

        if (isImmutableOrStatic) {
            event.respondWith(
                caches.open(CACHE_NAME).then((cache) => {
                    return cache.match(event.request).then((cachedResponse) => {
                        const fetchPromise = fetch(event.request).then((networkResponse) => {
                            if (networkResponse && networkResponse.status === 200) {
                                cache.put(event.request, networkResponse.clone());
                            }
                            return networkResponse;
                        }).catch(() => cachedResponse);

                        return cachedResponse || fetchPromise;
                    });
                })
            );
        }
    } catch (e) {
        console.error('[Service Worker] Error en fetch handler:', e);
    }
});

// Mensajes desde app.js para activar de inmediato o purgar cachés bajo demanda
self.addEventListener('message', (event) => {
    const type = event.data?.type;
    if (type === 'SKIP_WAITING') {
        self.skipWaiting();
    } else if (type === 'PURGE_CACHES') {
        event.waitUntil(
            caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        );
    }
});

// Evento de Activación: Purga cachés obsoletas y toma el control inmediato dentro de waitUntil
self.addEventListener('activate', (event) => {
    console.log(`[Service Worker] Activando versión: ${SW_VERSION}`);
    event.waitUntil(
        caches.keys()
            .then((keyList) => Promise.all(
                keyList.map((key) => {
                    if (key !== CACHE_NAME) {
                        console.log('[Service Worker] Purgando caché obsoleta:', key);
                        return caches.delete(key);
                    }
                })
            ))
            .then(() => self.clients.claim())
    );
});