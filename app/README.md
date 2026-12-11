# Vidrios Éxito — Aplicación (`app/`)

## Arquitectura del proyecto

```text
app/
├── public/                 # Raíz pública desplegable (Firebase Hosting)
│   ├── css/                # CSS compilado (output.css) y librerías (all.min.css)
│   ├── js/
│   │   ├── core/           # Firebase, autenticación, permisos, utilidades
│   │   ├── modules/        # Módulos funcionales (programación, nómina, obras, etc.)
│   │   ├── ui/             # Manejadores de UI, modales, formularios y cámara
│   │   ├── vendor/         # Librerías JS locales (FaceAPI, etc.)
│   │   └── app.js          # Punto de entrada del cliente
│   ├── models/             # Modelos de reconocimiento facial
│   ├── recursos/           # Logos y activos gráficos
│   ├── webfonts/           # Fuentes tipográficas e íconos
│   ├── firebase-messaging-sw.js
│   ├── index.html
│   └── manifest.json
├── src/
│   └── styles/
│       └── styles.css      # Fuente Tailwind CSS
├── functions/              # Firebase Cloud Functions (Node 22)
│   ├── index.js
│   └── package.json
├── scripts/
│   ├── dev-server.js       # Servidor HTTP local para `npm start`
│   ├── dev.js              # Modo desarrollo con Tailwind --watch + servidor
│   └── check-syntax.js     # Verificación de sintaxis JS del proyecto
├── firebase.json           # Configuración de Hosting (`public/`), Functions y Reglas
├── firestore.rules         # Reglas de seguridad Firestore
├── storage.rules           # Reglas de seguridad Cloud Storage
├── tailwind.config.js      # Configuración de Tailwind apuntando a `./public/**`
└── package.json            # Scripts npm de arranque, compilación y despliegue
```

## Comandos principales

Ejecutar dentro de la carpeta `app/`:

- `npm start`: inicia el servidor local en `http://127.0.0.1:5173` sirviendo `public/`.
- `npm run dev`: compila CSS, mantiene Tailwind en `--watch` e inicia el servidor local.
- `npm run build`: compila y minifica `src/styles/styles.css` hacia `public/css/output.css`.
- `npm run check`: valida la sintaxis JS de `public/js/`, `scripts/` y `functions/index.js`.
- `npm run emulators`: inicia los emuladores de Firebase.
- `npm run deploy`: compila CSS y despliega Hosting, Functions y Reglas con Firebase CLI.
