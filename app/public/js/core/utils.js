// js/core/utils.js

import { db } from './firebase-config.js';
import { 
    collection, query, where, orderBy, getDocs, addDoc, 
    serverTimestamp, updateDoc, doc, increment, onSnapshot, getDoc 
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

const loadedScripts = new Map();
const currencyFormatter = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 });
let unsubscribePeopleOfInterest = null;


/**
 * Carga un script dinámicamente agregándolo al body.
 * Devuelve una promesa resuelta una vez cargado.
 */
export function loadScript(url) {
    if (loadedScripts.has(url)) return loadedScripts.get(url);

    const promise = new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${url}"]`)) {
            resolve();
            return;
        }
        const script = document.createElement('script');
        script.src = url;
        script.defer = true;
        script.onload = () => {
            console.log(`Script cargado: ${url}`);
            resolve();
        };
        script.onerror = (err) => {
            console.error(`Error de script: ${url}`, err);
            loadedScripts.delete(url);
            reject(err);
        };
        document.body.appendChild(script);
    });

    loadedScripts.set(url, promise);
    return promise;
}

/**
 * Normaliza un string removiendo acentos y convirtiéndolo a minúsculas.
 */
export function normalizeString(str) {
    if (!str) return "";
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Redimensiona una imagen usando canvas para optimizar su peso antes de subirla.
 */
export function resizeImage(file, maxWidth = 800) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                let width = img.width, height = img.height;
                if (width > maxWidth) {
                    height *= maxWidth / width;
                    width = maxWidth;
                }
                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob((blob) => {
                    if (blob) {
                        resolve(blob);
                    } else {
                        reject(new Error('Error al convertir canvas a Blob.'));
                    }
                }, 'image/jpeg', 0.85);
            };
            img.onerror = reject;
            img.src = event.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// Variables locales para estado de IA
let modelsLoaded = false;
let modelsPromise = null;
let warmupDone = false;
const descriptorPromises = new Map();
window.modelsLoaded = false;

/**
 * Carga los modelos ligeros de reconocimiento facial bajo demanda.
 * Utiliza TinyFaceDetector + FaceLandmark68TinyNet (mucho más rápidos en móviles)
 * junto con FaceRecognitionNet (mismo nivel de seguridad en comparación facial 128D).
 */
function ensureFaceApiBackendHealthy() {
    try {
        const tf = typeof faceapi !== 'undefined' ? faceapi.tf : null;
        if (!tf || typeof tf.getBackend !== 'function') return;
        const backendName = tf.getBackend();
        if (backendName === 'webgl') {
            const gl = tf.backend?.()?.gpgpu?.gl;
            if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
                console.warn("WebGL context lost detectado en FaceAPI; cambiando backend a CPU.");
                return tf.setBackend('cpu');
            }
        }
    } catch (_) {}
}

export async function loadFaceAPImodels() {
    await ensureFaceApiBackendHealthy();
    if (window.modelsLoaded) return;
    if (modelsPromise) return modelsPromise;

    console.log("Cargando modelos ligeros de reconocimiento facial...");
    modelsPromise = (async () => {
        try {
            if (typeof faceapi === 'undefined') {
                console.log("Cargando face-api.min.js bajo demanda...");
                await loadScript("js/vendor/face-api.min.js");
            }
            await ensureFaceApiBackendHealthy();
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri('models'),
                faceapi.nets.faceLandmark68TinyNet.loadFromUri('models'),
                faceapi.nets.faceRecognitionNet.loadFromUri('models')
            ]);
            console.log("Modelos faciales ligeros cargados.");
            modelsLoaded = true;
            window.modelsLoaded = true;
        } catch (error) {
            console.error("Error cargando IA:", error);
            modelsPromise = null; // Permitir reintento
            throw error;
        }
    })();
    return modelsPromise;
}

/**
 * Pre-compila shaders WebGL de TensorFlow/FaceAPI sobre un canvas mínimo
 * para evitar congelamientos en la primera detección real.
 */
export async function warmupFaceAPI() {
    if (warmupDone) return;
    try {
        await loadFaceAPImodels();
        const dummy = document.createElement('canvas');
        dummy.width = 160;
        dummy.height = 160;
        const dctx = typeof dummy.getContext === 'function' ? dummy.getContext('2d') : null;
        if (dctx) {
            dctx.fillStyle = '#000000';
            dctx.fillRect(0, 0, dummy.width, dummy.height);
        }
        const engine = typeof faceapi !== 'undefined' ? faceapi.tf?.engine?.() : null;
        engine?.startScope?.();
        try {
            await faceapi
                .detectSingleFace(dummy, new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.5 }))
                .withFaceLandmarks(true)
                .withFaceDescriptor();
        } catch (_) {
            // Canvas dummy vacío puede resolver undefined o fallar en algunos backends; el shader ya queda compilado
        } finally {
            engine?.endScope?.();
        }
        warmupDone = true;
    } catch (e) {
        console.warn("Warmup FaceAPI omitido:", e);
    }
}

/**
 * Ejecuta detección facial (y opcionalmente landmarks + descriptor 128D) escalando la entrada
 * para maximizar velocidad sin sacrificar precisión biométrica.
 * @param {HTMLVideoElement|HTMLCanvasElement|HTMLImageElement} inputElement
 * @param {object} [options]
 * @returns {Promise<object|null>}
 */
export async function detectFaceWithDescriptor(inputElement, options = {}) {
    await loadFaceAPImodels();

    const maxSize = options.maxSize || 384;
    const inputSize = options.inputSize || 224;
    const scoreThreshold = options.scoreThreshold ?? 0.45;
    const skipDescriptor = options.skipDescriptor === true;

    const srcW = inputElement.videoWidth || inputElement.naturalWidth || inputElement.width || 0;
    const srcH = inputElement.videoHeight || inputElement.naturalHeight || inputElement.height || 0;
    if (!srcW || !srcH) return null;

    let source = inputElement;
    if (Math.max(srcW, srcH) > maxSize) {
        const scale = maxSize / Math.max(srcW, srcH);
        const scaledCanvas = document.createElement('canvas');
        scaledCanvas.width = Math.max(1, Math.round(srcW * scale));
        scaledCanvas.height = Math.max(1, Math.round(srcH * scale));
        const sctx = scaledCanvas.getContext('2d', { willReadFrequently: true });
        sctx.drawImage(inputElement, 0, 0, scaledCanvas.width, scaledCanvas.height);
        source = scaledCanvas;
    }

    const detectorOpts = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold });
    const task = faceapi.detectSingleFace(source, detectorOpts);
    if (skipDescriptor) {
        return task;
    }
    return task.withFaceLandmarks(true).withFaceDescriptor();
}

/**
 * Obtiene una clave estable de caché local para la foto de perfil del usuario.
 * @param {string} uid
 * @param {string} photoUrl
 * @returns {string}
 */
export function getFaceDescriptorCacheKey(uid, photoUrl) {
    const suffix = String(photoUrl || '').slice(-30).replace(/[^a-zA-Z0-9]/g, '');
    return `face_desc_v2_${uid}_${suffix}`;
}

/**
 * Resuelve la huella facial de referencia desde memoria, localStorage o foto de perfil.
 * @param {string} uid
 * @param {string} imageUrl
 * @returns {Promise<Float32Array|null>}
 */
export async function resolveUserFaceDescriptor(uid, imageUrl) {
    if (!imageUrl) return null;

    if (
        window.currentUserFaceDescriptor &&
        window.currentUserFaceDescriptorUid === uid &&
        window.currentUserFaceDescriptorPhotoUrl === imageUrl
    ) {
        return window.currentUserFaceDescriptor;
    }

    const cacheKey = getFaceDescriptorCacheKey(uid, imageUrl);
    try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
            const parsed = new Float32Array(JSON.parse(cached));
            if (parsed.length === 128) {
                window.currentUserFaceDescriptor = parsed;
                window.currentUserFaceDescriptorUid = uid;
                window.currentUserFaceDescriptorPhotoUrl = imageUrl;
                return parsed;
            }
        }
    } catch (e) {
        localStorage.removeItem(cacheKey);
    }

    if (descriptorPromises.has(cacheKey)) {
        return descriptorPromises.get(cacheKey);
    }

    const promise = (async () => {
        try {
            const descriptor = await generateProfileFaceDescriptor(imageUrl);
            if (descriptor) {
                window.currentUserFaceDescriptor = descriptor;
                window.currentUserFaceDescriptorUid = uid;
                window.currentUserFaceDescriptorPhotoUrl = imageUrl;
                try {
                    localStorage.setItem(cacheKey, JSON.stringify(Array.from(descriptor)));
                } catch (_) {}
            }
            return descriptor;
        } finally {
            descriptorPromises.delete(cacheKey);
        }
    })();

    descriptorPromises.set(cacheKey, promise);
    return promise;
}

/**
 * Genera el descriptor facial (huella facial) a partir de la URL de una foto.
 */
export async function generateProfileFaceDescriptor(imageUrl) {
    if (!window.modelsLoaded) {
        console.warn("Los modelos de IA aún no han cargado. Intentando cargarlos ahora...");
        await loadFaceAPImodels();
    }

    try {
        const img = await faceapi.fetchImage(imageUrl);
        let detection = await detectFaceWithDescriptor(img, {
            maxSize: 512,
            inputSize: 320,
            scoreThreshold: 0.4
        });

        // Reintento con mayor resolución de entrada para fotos de perfil lejanas o difíciles
        if (!detection) {
            detection = await detectFaceWithDescriptor(img, {
                maxSize: 640,
                inputSize: 416,
                scoreThreshold: 0.25
            });
        }

        if (detection) {
            console.log("Descriptor de perfil (huella facial) generado y guardado.");
            return detection.descriptor;
        } else {
            console.warn("No se detectó un rostro en la foto de perfil. El reconocimiento facial se saltará.");
            return null;
        }
    } catch (error) {
        console.error("Error al generar el descriptor de perfil:", error);
        return null;
    }
}

/**
 * Convierte un timestamp a una representación de tiempo relativo legible.
 */
export function formatTimeAgo(timestamp) {
    const now = Date.now();
    const seconds = Math.floor((now - Number(timestamp)) / 1000);

    if (isNaN(seconds) || seconds < 0) {
        return "justo ahora";
    }

    let interval = seconds / 31536000; // Años
    if (interval > 1) return `hace ${Math.floor(interval)}a`;
    interval = seconds / 2592000; // Meses
    if (interval > 1) return `hace ${Math.floor(interval)}m`;
    interval = seconds / 86400; // Días
    if (interval > 1) return `hace ${Math.floor(interval)}d`;
    interval = seconds / 3600; // Horas
    if (interval > 1) return `hace ${Math.floor(interval)}h`;
    interval = seconds / 60; // Minutos
    if (interval > 1) return `hace ${Math.floor(interval)} min`;

    return "justo ahora";
}

let cachedMunicipalities = []; // Guardar municipios en caché local de módulo

/**
 * Consume la API pública de Colombia para obtener los municipios ordenados.
 */
export async function fetchMunicipalities() {
    if (cachedMunicipalities.length > 0) {
        return cachedMunicipalities;
    }

    try {
        const response = await fetch('https://api-colombia.com/api/v1/City');
        if (!response.ok) {
            throw new Error(`Error de red: ${response.statusText}`);
        }
        const cities = await response.json();
        cachedMunicipalities = cities.map(city => city.name).sort();
        return cachedMunicipalities;
    } catch (error) {
        console.error("Error al obtener los municipios:", error);
        return [];
    }
}


// --- EXTRACTION FROM APP.JS (OLA 6 MODULARIZATION) ---

export function timeAgoFormat(date) {
    // 1. Manejo de 'null' (Latencia de serverTimestamp)
    // Si es null, significa que se acaba de crear y Firebase aún no devuelve la hora.
    if (!date) return "Ahora mismo";

    // 2. Si es Timestamp de Firestore, convertir a Date JS
    if (typeof date.toDate === 'function') {
        date = date.toDate();
    }

    // 3. Validación final: Si no es fecha válida, retornar string vacío (sin error)
    if (!(date instanceof Date) || isNaN(date.getTime())) {
        return "Hace un momento";
    }

    const now = new Date();
    const seconds = Math.round((now - date) / 1000);

    const minute = 60;
    const hour = minute * 60;
    const day = hour * 24;
    const week = day * 7;
    const month = day * 30;
    const year = day * 365;

    if (seconds < 30) {
        return "Ahora mismo";
    } else if (seconds < minute) {
        return `Hace ${seconds} segundos`;
    } else if (seconds < hour) {
        const minutes = Math.floor(seconds / minute);
        return `Hace ${minutes} minuto${minutes > 1 ? 's' : ''}`;
    } else if (seconds < day) {
        const hours = Math.floor(seconds / hour);
        return `Hace ${hours} hora${hours > 1 ? 's' : ''}`;
    } else if (seconds < week) {
        const days = Math.floor(seconds / day);
        return `Hace ${days} día${days > 1 ? 's' : ''}`;
    } else if (seconds < month) {
        const weeks = Math.floor(seconds / week);
        return `Hace ${weeks} semana${weeks > 1 ? 's' : ''}`;

    } else if (seconds < year) {
        const months = Math.floor(seconds / month);
        return `Hace ${months} mes${months > 1 ? 'es' : ''}`;
    } else {
        const years = Math.floor(seconds / year);
        return `Hace ${years} año${years > 1 ? 's' : ''}`;
    }
}

export function numeroALetras(num) {
    const unidades = ['', 'UN ', 'DOS ', 'TRES ', 'CUATRO ', 'CINCO ', 'SEIS ', 'SIETE ', 'OCHO ', 'NUEVE '];
    const decenas = ['DIEZ ', 'ONCE ', 'DOCE ', 'TRECE ', 'CATORCE ', 'QUINCE ', 'DIECISEIS ', 'DIECISIETE ', 'DIECIOCHO ', 'DIECINUEVE ', 'VEINTE ', 'TREINTA ', 'CUARENTA ', 'CINCUENTA ', 'SESENTA ', 'SETENTA ', 'OCHENTA ', 'NOVENTA '];
    const centenas = ['', 'CIENTO ', 'DOSCIENTOS ', 'TRESCIENTOS ', 'CUATROCIENTOS ', 'QUINIENTOS ', 'SEISCIENTOS ', 'SETECIENTOS ', 'OCHOCIENTOS ', 'NOVECIENTOS '];

    if (num === 0) return 'CERO';

    if (num < 10) return unidades[num];
    if (num < 20) return decenas[num - 10];
    if (num < 30) return 'VEINTI' + unidades[num - 20];
    if (num < 100) {
        const d = Math.floor(num / 10);
        const u = num % 10;
        return decenas[d + 8] + (u > 0 ? 'Y ' + unidades[u] : '');
    }

    // Para simplificar, manejamos millones y miles de forma básica para salarios
    if (num >= 1000000) {
        const millones = Math.floor(num / 1000000);
        const resto = num % 1000000;
        const strMillones = millones === 1 ? 'UN MILLON ' : numeroALetras(millones) + ' MILLONES ';
        return strMillones + (resto > 0 ? numeroALetras(resto) : '');
    }

    if (num >= 1000) {
        const miles = Math.floor(num / 1000);
        const resto = num % 1000;
        const strMiles = miles === 1 ? 'MIL ' : numeroALetras(miles) + ' MIL ';
        return strMiles + (resto > 0 ? numeroALetras(resto) : '');
    }

    if (num >= 100) {
        if (num === 100) return 'CIEN ';
        const c = Math.floor(num / 100);
        const resto = num % 100;
        return centenas[c] + (resto > 0 ? numeroALetras(resto) : '');
    }

    return '';
}

export async function registerSupplierPayment(supplierId, amount, method, date, note) {
    // 1. Buscar órdenes pendientes de este proveedor (Ordenadas por fecha: más viejas primero)
    const q = query(
        collection(db, "purchaseOrders"),
        where("supplierId", "==", supplierId),
        orderBy("createdAt", "asc")
    );

    const snapshot = await getDocs(q);

    let remainingMoney = amount;
    let billsPaidCount = 0;

    // 2. Recorrer y pagar deudas
    for (const docSnap of snapshot.docs) {
        if (remainingMoney <= 0) break;

        const po = docSnap.data();
        const total = po.totalCost || 0;
        const paid = po.paidAmount || 0;
        const debt = total - paid;

        if (debt <= 100) continue; // Si la deuda es despreciable (por redondeo), saltar

        const paymentForThisBill = Math.min(remainingMoney, debt);

        // A. Guardar el pago dentro de la orden
        try {
            await addDoc(collection(db, "purchaseOrders", docSnap.id, "payments"), {
                amount: paymentForThisBill,
                date: date,
                paymentMethod: method,
                note: `${note} (Automático)`,
                createdAt: serverTimestamp(),
                createdBy: window.currentUser ? window.currentUser.uid : 'system'
            });
        } catch (e) {
            console.error("Error registrando pago en subcolección de PO:", e);
        }

        // B. Actualizar saldo y estado de la orden
        const newStatus = (Math.abs(debt - paymentForThisBill) < 100) ? 'recibida' : 'pendiente';

        try {
            await updateDoc(doc(db, "purchaseOrders", docSnap.id), {
                paidAmount: increment(paymentForThisBill),
                status: newStatus
            });
        } catch (e) {
            console.error("Error actualizando saldo de PO:", e);
        }

        remainingMoney -= paymentForThisBill;
        billsPaidCount++;
    }

    // 3. Guardar en el historial general del proveedor
    try {
        await addDoc(collection(db, "suppliers", supplierId, "payments"), {
            amount: amount,
            paymentMethod: method,
            note: note,
            date: date,
            createdAt: serverTimestamp(),
            distributedTo: billsPaidCount
        });
    } catch (e) {
        console.error("Error registrando pago en subcolección de proveedores:", e);
    }

    return billsPaidCount;
}

export function setupCurrencyInput(inputElement) {
    if (!inputElement) return;

    // Función que se ejecuta cada vez que el usuario escribe
    const formatValue = () => {
        // 1. Limpia el valor actual de cualquier caracter que no sea un número
        let value = inputElement.value.replace(/[$. ]/g, '');

        // 2. Si es un número válido, lo formatea
        if (!isNaN(value) && value) {
            // Usamos el formateador y reemplazamos espacios raros para consistencia
            inputElement.value = currencyFormatter.format(value).replace(/\s/g, ' ');
        } else {
            // Si no es un número, limpia el campo
            inputElement.value = '';
        }
    };

    // 3. Asigna la función al evento 'input'
    inputElement.addEventListener('input', formatValue);

    // 4. Formatea el valor inicial que pueda tener el campo
    if (inputElement.value) {
        formatValue();
    }
}


// --- RECOVERY OF MISSING FUNCTIONS (OLA 6) ---

export function loadPeopleOfInterest(projectId) {
    const listContainer = document.getElementById('interest-people-list');
    if (!listContainer) return;

    const q = query(collection(db, "projects", projectId, "peopleOfInterest"));
    if (unsubscribePeopleOfInterest) unsubscribePeopleOfInterest();

    unsubscribePeopleOfInterest = onSnapshot(q, (snapshot) => {
        listContainer.innerHTML = ''; // Limpia la lista
        if (snapshot.empty) {
            listContainer.innerHTML = '<p class="text-gray-500 text-sm">No se han añadido personas de interés.</p>';
            return;
        }

        snapshot.forEach(doc => {
            const person = { id: doc.id, ...doc.data() };
            const personCard = document.createElement('div');
            personCard.className = 'p-3 border rounded-lg bg-gray-50 flex justify-between items-start';

            personCard.innerHTML = `
                <div class="flex-grow">
                    <p class="font-bold text-gray-800">${person.name}</p>
                    <p class="text-sm text-gray-600">${person.position || 'Sin cargo'}</p>
                    <div class="mt-2 text-xs">
                        <p><strong>Correo:</strong> <a href="mailto:${person.email}" class="text-blue-600">${person.email || 'N/A'}</a></p>
                        <p><strong>Teléfono:</strong> <a href="tel:${person.phone}" class="text-blue-600">${person.phone || 'N/A'}</a></p>
                    </div>
                </div>
                <button data-action="delete-interest-person" data-id="${person.id}" class="text-red-500 hover:text-red-700 font-semibold text-sm ml-4">
                    Eliminar
                </button>
            `;
            listContainer.appendChild(personCard);
        });
    });
}

export function initThemeToggle() {
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    const darkIcon = document.getElementById('theme-toggle-dark-icon');
    const lightIcon = document.getElementById('theme-toggle-light-icon');

    if (!themeToggleBtn) return;

    // 1. Verificar preferencia guardada o del sistema
    if (localStorage.getItem('color-theme') === 'dark' ||
        (!('color-theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
        lightIcon.classList.remove('hidden');
    } else {
        document.documentElement.classList.remove('dark');
        darkIcon.classList.remove('hidden');
    }

    // 2. Evento Click
    themeToggleBtn.addEventListener('click', function () {
        // Alternar iconos
        darkIcon.classList.toggle('hidden');
        lightIcon.classList.toggle('hidden');

        // Alternar clase en HTML
        if (document.documentElement.classList.contains('dark')) {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('color-theme', 'light');
        } else {
            document.documentElement.classList.add('dark');
            localStorage.setItem('color-theme', 'dark');
        }
    });
}

/**
 * Verifica si un usuario está incapacitado en una fecha específica basado en el rango registrado.
 */
export function isUserIncapacitatedOnDate(userData, dateObj = new Date()) {
    if (!userData) return false;
    if (userData.incapacitado) {
        if (userData.incapacidadStart && userData.incapacidadDays > 0) {
            const startDate = new Date(userData.incapacidadStart + 'T00:00:00');
            const endDate = new Date(startDate);
            endDate.setDate(startDate.getDate() + userData.incapacidadDays - 1);
            
            const targetDate = new Date(dateObj);
            targetDate.setHours(0, 0, 0, 0);
            
            return targetDate >= startDate && targetDate <= endDate;
        }
        return true;
    }
    return false;
}

/**
 * Envía una notificación interna al usuario en Firestore.
 */
export async function sendNotification(userId, title, message, type = 'general') {
    if (!userId) return;
    try {
        await addDoc(collection(db, "notifications"), {
            userId: userId,
            title: title,
            message: message,
            type: type,
            read: false,
            createdAt: serverTimestamp()
        });
    } catch (e) {
        console.warn("Error enviando notificación a Firestore:", e);
    }
}
window.sendNotification = sendNotification;

/**
 * Genera el PDF de la Certificación Laboral (Datos 100% dinámicos).
 */
export async function generateLaborCertificate(params) {
    if (window.ensurePDF) {
        await window.ensurePDF();
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
        throw new Error("La librería jsPDF no está disponible.");
    }
    const { jsPDF } = window.jspdf;

    const docPdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'letter'
    });

    // 1. MÁRGENES Y DIMENSIONES
    const marginTop = 25;
    const marginLeft = 25;
    const marginRight = 25;
    const marginBottom = 20;

    const pageWidth = docPdf.internal.pageSize.getWidth();
    const pageHeight = docPdf.internal.pageSize.getHeight();
    const contentWidth = pageWidth - marginLeft - marginRight;
    const today = new Date();

    let companyData = {
        nombre: "VIDRIOS Y ALUMINIOS EXITO",
        nit: "",
        gerente: "Gerente General",
        logoURL: null,
        firmaGerenteURL: null,
        direccion: "",
        email: "",
        telefono: ""
    };

    // Cargar datos reales desde Configuración
    try {
        if (typeof window.getCompanyData === 'function') {
            const data = await window.getCompanyData();
            if (data && Object.keys(data).length > 0) {
                companyData = { ...companyData, ...data };
            }
        } else {
            const docSnap = await getDoc(doc(db, "system", "generalConfig"));
            if (docSnap.exists()) {
                const data = docSnap.data();
                if (data.empresa) {
                    companyData = { ...companyData, ...data.empresa };
                } else if (data.nombre || data.nit) {
                    companyData = { ...companyData, ...data };
                }
            }
        }
    } catch (e) {
        console.warn("Error cargando configuración de empresa:", e);
    }

    // 2. LOGO
    if (params.includeLogo && companyData.logoURL) {
        try {
            const img = new Image();
            img.src = companyData.logoURL;
            img.crossOrigin = "Anonymous";
            const loaded = await new Promise((resolve) => {
                img.onload = () => resolve(true);
                img.onerror = () => resolve(false);
            });
            if (loaded) {
                const imgWidth = 70;
                const ratio = img.width ? (img.height / img.width) : 0.4;
                const imgHeight = imgWidth * ratio;
                docPdf.addImage(img, 'PNG', (pageWidth - imgWidth) / 2, 12, imgWidth, imgHeight);
            }
        } catch (e) { console.warn("Error logo", e); }
    }

    let y = marginTop + 25;

    // 3. ENCABEZADO
    const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const fechaCiudad = `Bogotá D.C., ${today.getDate()} de ${meses[today.getMonth()]} de ${today.getFullYear()}`;

    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(11);
    docPdf.text(fechaCiudad, pageWidth - marginRight, y, { align: "right" });

    y += 15;
    docPdf.setFont("helvetica", "bold");
    docPdf.setFontSize(13);
    docPdf.text((companyData.nombre || "VIDRIOS Y ALUMINIOS EXITO").toUpperCase(), pageWidth / 2, y, { align: "center" });

    if (companyData.nit) {
        y += 6;
        docPdf.setFont("helvetica", "normal");
        docPdf.setFontSize(10);
        docPdf.text(`NIT: ${companyData.nit}`, pageWidth / 2, y, { align: "center" });
    }

    y += 20;
    docPdf.setFont("helvetica", "bold");
    docPdf.setFontSize(15);
    docPdf.text("CERTIFICACIÓN LABORAL", pageWidth / 2, y, { align: "center" });

    // 4. CUERPO
    y += 18;
    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(11.5);

    // Fechas
    const fInicio = params.startDate ? new Date(params.startDate + 'T12:00:00') : new Date();
    const fInicioStr = `${fInicio.getDate()} de ${meses[fInicio.getMonth()]} de ${fInicio.getFullYear()}`;

    // Lógica de redacción según fecha fin (Término Fijo vs Indefinido)
    let textoDuracionYContrato = "";
    if (params.endDate) {
        const fFin = new Date(params.endDate + 'T12:00:00');
        const fFinStr = `${fFin.getDate()} de ${meses[fFin.getMonth()]} de ${fFin.getFullYear()}`;
        textoDuracionYContrato = `desde el ${fInicioStr} hasta el ${fFinStr} mediante contrato a término fijo`;
    } else {
        textoDuracionYContrato = `desde el ${fInicioStr} hasta la fecha`;
    }

    const salarioNum = new Intl.NumberFormat('es-CO').format(params.salary || 0);
    const salarioTexto = numeroALetras(params.salary || 0).toLowerCase().trim();

    let bodyText = `Que el señor(a) ${(params.fullName || '').toUpperCase()} identificado(a) con cédula de ciudadanía No. ${params.idNumber || ''} labora para nuestra empresa ${textoDuracionYContrato}, desempeñando el cargo de ${(params.jobTitle || 'Operario').toLowerCase()}.`;

    if (params.includeSalary && params.salary > 0) {
        bodyText += ` Devengando un salario mensual de $${salarioNum} (${salarioTexto} pesos m/cte).`;
    }

    const splitBody = docPdf.splitTextToSize(bodyText, contentWidth);
    docPdf.text(splitBody, marginLeft, y, { align: "justify", maxWidth: contentWidth, lineHeightFactor: 1.5 });

    y += (splitBody.length * 6.5) + 12;

    const diaLetras = numeroALetras(today.getDate()).toLowerCase().trim();
    const anioLetras = numeroALetras(today.getFullYear()).toLowerCase().trim();
    const cierreText = `Para constancia de lo anterior, se expide la presente certificación a solicitud del interesado en Bogotá D.C., a los ${diaLetras} (${today.getDate()}) días del mes de ${meses[today.getMonth()]} de ${anioLetras} (${today.getFullYear()}).`;
    
    const splitCierre = docPdf.splitTextToSize(cierreText, contentWidth);
    docPdf.text(splitCierre, marginLeft, y, { align: "justify", maxWidth: contentWidth, lineHeightFactor: 1.5 });

    y += (splitCierre.length * 6.5) + 15;

    // 5. FIRMA
    const footerStart = pageHeight - marginBottom - 30;
    if (y + 40 > footerStart) {
        docPdf.addPage();
        y = marginTop + 10;
    }

    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(11);
    docPdf.text("Cordialmente,", marginLeft, y);
    y += 8;

    // Firma Digital
    if (companyData.firmaGerenteURL) {
        try {
            const imgSig = new Image();
            imgSig.src = companyData.firmaGerenteURL;
            imgSig.crossOrigin = "Anonymous";
            const loadedSig = await new Promise((r) => { imgSig.onload = () => r(true); imgSig.onerror = () => r(false); });
            if (loadedSig) {
                const sigWidth = 40;
                const sigHeight = (imgSig.height * sigWidth) / imgSig.width;
                docPdf.addImage(imgSig, 'PNG', marginLeft, y, sigWidth, sigHeight);
                y += sigHeight + 2;
            } else { y += 18; }
        } catch (e) { y += 18; }
    } else { y += 18; }

    docPdf.setFont("helvetica", "bold");
    docPdf.setFontSize(11);
    docPdf.text((companyData.gerente || "Gerente General").toUpperCase(), marginLeft, y);
    y += 5;
    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(10);
    docPdf.text("Gerencia General", marginLeft, y);

    // 6. PIE DE PÁGINA
    if (params.includeLogo) {
        const footerY = pageHeight - marginBottom;
        docPdf.setFontSize(8);
        docPdf.setTextColor(100);
        docPdf.setFont("helvetica", "bold");

        const linea1 = "VENTANERIA FACHADAS - DIVISIONES DE OFICINA - DIVISIONES DE BAÑO";
        const linea2 = "VIDRIO TEMPLADO - PELICULA DE SEGURIDAD - VENTANAS ACUSTICAS";

        docPdf.text(linea1, pageWidth / 2, footerY - 8, { align: "center" });
        docPdf.text(linea2, pageWidth / 2, footerY - 4, { align: "center" });
        docPdf.setFont("helvetica", "normal");
        if (companyData.direccion) docPdf.text(companyData.direccion.toUpperCase(), pageWidth / 2, footerY, { align: "center" });
        const contacto = [companyData.email ? `Email: ${companyData.email}` : '', companyData.telefono ? `Tel: ${companyData.telefono}` : ''].filter(Boolean).join(' | ');
        if (contacto) docPdf.text(contacto, pageWidth / 2, footerY + 4, { align: "center" });
    }

    const safeName = (params.fullName || 'Empleado').trim().replace(/\s+/g, '_');
    docPdf.save(`Certificacion_Laboral_${safeName}.pdf`);
    if (window.showToast) window.showToast("Certificación generada correctamente.", "success");
}
window.generateLaborCertificate = generateLaborCertificate;

