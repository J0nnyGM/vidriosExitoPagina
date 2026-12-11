// app/js/modules/ingresopersonal.js

import { collection, addDoc, serverTimestamp, query, where, getDocs, limit } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-storage.js";
import {
    isUserIncapacitatedOnDate,
    loadFaceAPImodels,
    warmupFaceAPI,
    detectFaceWithDescriptor,
    resolveUserFaceDescriptor
} from '../core/utils.js';

const FACE_DISTANCE_THRESHOLD = 0.55;
const MIN_FACE_WIDTH_RATIO = 0.18;
const AUTO_SCAN_INTERVAL_MS = 180;
const GOOD_GPS_ACCURACY_METERS = 120;

let videoStream = null;
let locationWatchId = null;
let lastKnownLocation = null;
let locationPromise = null;
let autoScanTimer = null;
let isSessionActive = false;
let modalCloseCleanupHook = null;

/**
 * Inicia la adquisición anticipada de GPS en segundo plano.
 * Permite calibrar el chip GPS mientras el usuario encuadra su rostro en la cámara.
 * @param {(pos: GeolocationPosition|null, state: string) => void} [onGpsUpdate]
 */
function startLocationAcquisition(onGpsUpdate) {
    if (!navigator.geolocation) {
        if (onGpsUpdate) onGpsUpdate(null, 'unavailable');
        return;
    }

    lastKnownLocation = null;

    locationPromise = new Promise((resolve) => {
        let isResolved = false;

        const onPositionReceived = (position) => {
            const acc = position.coords.accuracy;
            if (
                !lastKnownLocation ||
                acc <= lastKnownLocation.coords.accuracy ||
                (Date.now() - (lastKnownLocation.timestamp || 0) > 15000)
            ) {
                lastKnownLocation = position;
            }

            if (onGpsUpdate) {
                onGpsUpdate(lastKnownLocation, acc <= GOOD_GPS_ACCURACY_METERS ? 'ready' : 'refining');
            }

            // En interiores/ciudad <= 120m suele ser el óptimo inmediato sin bloquear
            if (acc <= GOOD_GPS_ACCURACY_METERS && !isResolved) {
                isResolved = true;
                resolve(position);
            }
        };

        try {
            if (locationWatchId !== null) {
                navigator.geolocation.clearWatch(locationWatchId);
            }
            locationWatchId = navigator.geolocation.watchPosition(
                onPositionReceived,
                (err) => console.warn("WatchPosition GPS advertencia:", err.message),
                {
                    enableHighAccuracy: true,
                    maximumAge: 10000,
                    timeout: 6000
                }
            );
        } catch (e) {
            console.warn("Error iniciando watchPosition:", e);
        }

        // Consulta simultánea rápida con caché reciente permitida
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                onPositionReceived(pos);
                if (!isResolved) {
                    isResolved = true;
                    resolve(pos);
                }
            },
            (err) => {
                console.warn("GPS primario rápido fallo (" + err.message + "). Intentando modo red...");
                navigator.geolocation.getCurrentPosition(
                    (posLow) => {
                        onPositionReceived(posLow);
                        if (!isResolved) {
                            isResolved = true;
                            resolve(posLow);
                        }
                    },
                    () => {
                        if (!isResolved && lastKnownLocation) {
                            isResolved = true;
                            resolve(lastKnownLocation);
                        }
                    },
                    { enableHighAccuracy: false, maximumAge: 45000, timeout: 2500 }
                );
            },
            {
                enableHighAccuracy: true,
                timeout: 2200,
                maximumAge: 15000
            }
        );

        // Límite de seguridad reducido para no frenar la validación automática
        setTimeout(() => {
            if (!isResolved) {
                isResolved = true;
                if (lastKnownLocation) {
                    resolve(lastKnownLocation);
                } else {
                    navigator.geolocation.getCurrentPosition(
                        (pos) => {
                            onPositionReceived(pos);
                            resolve(pos);
                        },
                        () => resolve(null),
                        { enableHighAccuracy: false, maximumAge: 60000, timeout: 2500 }
                    );
                }
            }
        }, 2000);
    });
}

/**
 * Detiene el sensor GPS para liberar recursos.
 */
function stopLocationAcquisition() {
    if (locationWatchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locationWatchId);
        locationWatchId = null;
    }
}

/**
 * Obtiene la ubicación de manera ultrarrápida (0ms si ya llegó en segundo plano).
 * @returns {Promise<GeolocationPosition>}
 */
async function getFastAccurateLocation() {
    if (lastKnownLocation) {
        const age = Date.now() - (lastKnownLocation.timestamp || Date.now());
        if (age < 45000 && lastKnownLocation.coords.accuracy <= GOOD_GPS_ACCURACY_METERS) {
            return lastKnownLocation;
        }
    }

    if (locationPromise) {
        const pos = await Promise.race([
            locationPromise,
            new Promise((res) => setTimeout(() => res(lastKnownLocation), 1400))
        ]);
        if (pos) return pos;
    }

    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            resolve,
            () => {
                navigator.geolocation.getCurrentPosition(
                    resolve,
                    () => {
                        if (lastKnownLocation) resolve(lastKnownLocation);
                        else reject(new Error("No se pudo obtener tu ubicación. Verifica que el GPS y los permisos estén activos."));
                    },
                    { enableHighAccuracy: false, maximumAge: 60000, timeout: 2500 }
                );
            },
            { enableHighAccuracy: true, timeout: 2500, maximumAge: 20000 }
        );
    });
}

/**
 * Calcula el rango del "día operativo" actual (1:00 AM a 1:00 AM del día siguiente).
 */
function getDailyShiftRange() {
    const now = new Date();
    const start = new Date(now);
    start.setHours(1, 0, 0, 0);

    if (now < start) {
        start.setDate(start.getDate() - 1);
    }

    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start, end };
}

/**
 * Verifica si el usuario ya reportó ingreso en el turno actual.
 */
async function hasReportedToday(db, userId) {
    const { start, end } = getDailyShiftRange();
    const q = query(
        collection(db, "users", userId, "attendance_reports"),
        where("type", "==", "ingreso"),
        where("timestamp", ">=", start),
        where("timestamp", "<", end),
        limit(1)
    );
    const snapshot = await getDocs(q);
    return !snapshot.empty;
}

/**
 * Renderiza el frame actual del video en el canvas espejo reducido a máx 640px
 * para generar una evidencia ligera y rápida de subir sin perder nitidez.
 * @param {HTMLVideoElement} videoEl
 * @param {HTMLCanvasElement} canvasEl
 */
function drawMirroredEvidenceFrame(videoEl, canvasEl) {
    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 480;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));

    canvasEl.width = Math.max(1, Math.round(vw * scale));
    canvasEl.height = Math.max(1, Math.round(vh * scale));

    const ctx = canvasEl.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(canvasEl.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * Actualiza la insignia visual de estado del GPS en el modal.
 * @param {HTMLElement|null} badgeEl
 * @param {GeolocationPosition|null} pos
 * @param {string} state
 */
function updateGpsBadge(badgeEl, pos, state) {
    if (!badgeEl) return;
    if (state === 'ready' && pos?.coords) {
        const acc = Math.round(pos.coords.accuracy);
        badgeEl.className = 'inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
        badgeEl.innerHTML = `<i class="fa-solid fa-location-dot"></i> GPS listo (±${acc}m)`;
    } else if (state === 'refining' && pos?.coords) {
        const acc = Math.round(pos.coords.accuracy);
        badgeEl.className = 'inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200';
        badgeEl.innerHTML = `<i class="fa-solid fa-satellite-dish"></i> Ubicación activa (±${acc}m)`;
    } else if (state === 'unavailable') {
        badgeEl.className = 'inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-red-50 text-red-700 border border-red-200';
        badgeEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> GPS no disponible`;
    }
}

/**
 * Inicia el flujo de reporte de ingreso con validación biométrica en tiempo real y autocaptura.
 */
export async function handleReportEntry(db, storage, currentUser, userProfile, openMainModalFunc, closeMainModalFunc) {
    // 1. Validaciones de Sesión
    if (!currentUser || !userProfile) {
        alert("Error: No se detecta una sesión activa.");
        return;
    }
    if (isUserIncapacitatedOnDate(userProfile)) {
        alert("🚫 Te encuentras en estado de incapacidad médica activa. No tienes permitido registrar marcaciones.");
        return;
    }
    if (!userProfile.profilePhotoURL) {
        alert("⚠️ Error: No tienes una foto de perfil registrada. Sube una selfie en tu perfil para validar tu identidad.");
        return;
    }

    // 2. Precargar huella facial y modelos ligeros mientras consultamos turno (sin pedir cámara aún)
    const prewarmModelsPromise = warmupFaceAPI().catch(e => console.warn("Warmup FaceAPI:", e));
    const refDescriptorPromise = resolveUserFaceDescriptor(currentUser.uid, userProfile.profilePhotoURL);

    const alreadyReported = await hasReportedToday(db, currentUser.uid);
    if (alreadyReported) {
        alert("🚫 Ya registraste tu ingreso el día de hoy.\n\nEl sistema se reinicia a la 1:00 AM.");
        return;
    }

    // Limpiar sesión previa si quedara activa
    stopAutoScan();
    isSessionActive = true;

    // 3. Preparar Modal
    const modalBodyHTML = `
        <div class="flex flex-col items-center justify-center space-y-4 sm:space-y-5 py-2 sm:py-4">
            <div id="entry-camera-frame" class="relative w-64 h-64 sm:w-80 sm:h-80 bg-black rounded-full overflow-hidden shadow-2xl border-4 border-emerald-500 ring-4 ring-emerald-100 transition-colors duration-200">
                <video id="entry-camera-video" autoplay playsinline muted class="w-full h-full object-cover transform scale-x-[-1]"></video>
                <canvas id="entry-camera-canvas" class="absolute top-0 left-0 w-full h-full object-cover hidden"></canvas>
                <div id="entry-guide-ring" class="absolute inset-0 border-2 border-white/50 rounded-full m-7 pointer-events-none border-dashed animate-pulse"></div>
                <div id="entry-auto-badge" class="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/65 backdrop-blur-sm text-white text-[11px] font-semibold px-3 py-0.5 rounded-full flex items-center gap-1.5 pointer-events-none whitespace-nowrap">
                    <span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    Autocaptura activa
                </div>
            </div>

            <div class="flex flex-col items-center gap-2">
                <div id="entry-status-msg" class="text-center min-h-[2.5rem] flex items-center justify-center px-4">
                    <p class="text-blue-700 bg-blue-100 border border-blue-200 font-bold text-sm px-5 py-1.5 rounded-full shadow-sm">
                        <i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Iniciando cámara y biometría...
                    </p>
                </div>
                <span id="entry-gps-badge" class="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                    <i class="fa-solid fa-location-crosshairs fa-spin"></i> Calibrando GPS...
                </span>
            </div>

            <div class="flex flex-col sm:flex-row gap-3 sm:gap-4 w-full justify-center px-4 max-w-sm sm:max-w-none">
                <button type="button" id="btn-cancel-entry" class="w-full sm:w-auto sm:flex-1 sm:max-w-[130px] bg-white border border-slate-300 text-slate-600 hover:bg-slate-50 py-2.5 sm:py-3 rounded-xl font-bold transition-colors shadow-sm text-center">
                    Cancelar
                </button>
                <button type="button" id="btn-capture-entry" class="w-full sm:w-auto sm:flex-1 sm:max-w-[200px] bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white py-2.5 sm:py-3 rounded-xl font-bold shadow-md hover:shadow-lg transform hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
                    <i class="fa-solid fa-camera"></i>
                    <span>Validar ahora</span>
                </button>
            </div>

            <div class="text-[10px] text-slate-400 text-center">
                <i class="fa-solid fa-shield-halved mr-1"></i> Validación automática al detectar tu rostro y ubicación.
            </div>
        </div>
    `;

    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    const modalFooter = document.getElementById('main-modal-footer');

    if (modalTitle) modalTitle.textContent = "📸 Validación de Ingreso";
    if (modalBody) modalBody.innerHTML = modalBodyHTML;
    if (modalFooter) modalFooter.style.display = 'none';

    openMainModalFunc('camera_entry');

    const videoEl = document.getElementById('entry-camera-video');
    const canvasEl = document.getElementById('entry-camera-canvas');
    const frameEl = document.getElementById('entry-camera-frame');
    const statusMsg = document.getElementById('entry-status-msg');
    const gpsBadge = document.getElementById('entry-gps-badge');
    const captureBtn = document.getElementById('btn-capture-entry');
    const cancelBtn = document.getElementById('btn-cancel-entry');
    const autoBadge = document.getElementById('entry-auto-badge');

    // Hook de limpieza por si el usuario cierra desde la X o fuera del modal
    const modalCloseBtn = document.getElementById('main-modal-close-btn') || document.getElementById('modal-cancel-btn');
    const mainModalBackdrop = document.getElementById('main-modal');
    const onExternalClose = () => closeAndCleanup(null);
    const onBackdropClick = (e) => {
        if (e.target === mainModalBackdrop) closeAndCleanup(null);
    };
    if (modalCloseBtn) modalCloseBtn.addEventListener('click', onExternalClose);
    if (mainModalBackdrop) mainModalBackdrop.addEventListener('click', onBackdropClick);
    modalCloseCleanupHook = () => {
        if (modalCloseBtn) modalCloseBtn.removeEventListener('click', onExternalClose);
        if (mainModalBackdrop) mainModalBackdrop.removeEventListener('click', onBackdropClick);
    };

    if (cancelBtn) {
        cancelBtn.addEventListener('click', () => closeAndCleanup(closeMainModalFunc));
    }

    // 4. Iniciar GPS y Cámara en paralelo
    startLocationAcquisition((pos, state) => updateGpsBadge(gpsBadge, pos, state));

    let isValidating = false;
    let refDescriptor = null;

    const completeAttendanceCapture = async (distance, autoCaptured) => {
        if (!isSessionActive || isValidating) return;
        isValidating = true;
        stopAutoScan();

        if (captureBtn) {
            captureBtn.disabled = true;
            captureBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Guardando...';
        }
        if (frameEl) {
            frameEl.classList.remove('border-emerald-500', 'border-amber-400', 'border-red-500');
            frameEl.classList.add('border-teal-500');
        }
        if (autoBadge) autoBadge.classList.add('hidden');

        // Congelamos y mostramos la foto espejo inmediatamente mientras llega GPS / Storage
        drawMirroredEvidenceFrame(videoEl, canvasEl);
        canvasEl.classList.remove('hidden');
        videoEl.classList.add('hidden');

        updateStatus(
            statusMsg,
            'emerald',
            autoCaptured ? '¡Rostro detectado y verificado! Registrando...' : '¡Identidad verificada! Registrando...'
        );
        if (navigator.vibrate) navigator.vibrate(140);

        try {
            const [location, photoBlob] = await Promise.all([
                getFastAccurateLocation(),
                new Promise((resolve) => canvasEl.toBlob(resolve, 'image/jpeg', 0.72))
            ]);

            if (!isSessionActive) return;

            if (!location || !location.coords) {
                throw new Error("No se pudo obtener la ubicación GPS. Enciende el GPS o concede permisos.");
            }
            if (!photoBlob) {
                throw new Error("No se pudo capturar la imagen de evidencia.");
            }

            const filename = `attendance/${currentUser.uid}/${Date.now()}.jpg`;
            const storageRef = ref(storage, filename);

            await uploadBytes(storageRef, photoBlob);
            if (!isSessionActive) return;

            const photoURL = await getDownloadURL(storageRef);
            if (!isSessionActive) return;

            await addDoc(collection(db, "users", currentUser.uid, "attendance_reports"), {
                type: 'ingreso',
                timestamp: serverTimestamp(),
                location: {
                    lat: location.coords.latitude,
                    lng: location.coords.longitude,
                    accuracy: location.coords.accuracy
                },
                photoURL: photoURL,
                biometricScore: distance,
                autoCaptured: !!autoCaptured,
                device: navigator.userAgent
            });

            if (!isSessionActive) return;

            updateStatus(statusMsg, 'green', '¡Ingreso registrado con éxito!');
            if (frameEl) {
                frameEl.classList.remove('border-teal-500');
                frameEl.classList.add('border-green-500');
            }
            if (navigator.vibrate) navigator.vibrate([120, 60, 120]);

            setTimeout(() => {
                if (isSessionActive) closeAndCleanup(closeMainModalFunc);
            }, 1050);
        } catch (error) {
            if (!isSessionActive) return;
            console.error(error);
            // Restaurar video vivo para reintentar
            canvasEl.classList.add('hidden');
            videoEl.classList.remove('hidden');
            if (autoBadge) autoBadge.classList.remove('hidden');
            isValidating = false;
            updateStatus(statusMsg, 'red', error.message || "Error registrando ingreso.");
            if (captureBtn) {
                captureBtn.disabled = false;
                captureBtn.innerHTML = '<i class="fa-solid fa-camera"></i> Reintentar ahora';
            }
        }
    };

    try {
        const cameraPromise = navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false
        });

        const [stream, loadedDescriptor] = await Promise.all([
            cameraPromise,
            refDescriptorPromise.catch((err) => {
                console.error("Error procesando foto de perfil:", err);
                return null;
            }),
            prewarmModelsPromise
        ]);

        if (!isSessionActive) {
            stream.getTracks().forEach(t => t.stop());
            return;
        }

        videoStream = stream;
        videoEl.srcObject = stream;
        refDescriptor = loadedDescriptor;

        if (!refDescriptor) {
            updateStatus(statusMsg, 'red', 'Tu foto de perfil no tiene un rostro válido. Actualízala.');
            if (captureBtn) captureBtn.disabled = true;
            return;
        }

        // Esperar a que el video tenga dimensiones listas
        if (videoEl.readyState < 2) {
            await new Promise((resolve) => {
                const onLoaded = () => {
                    videoEl.removeEventListener('loadeddata', onLoaded);
                    resolve();
                };
                videoEl.addEventListener('loadeddata', onLoaded);
                setTimeout(resolve, 1500);
            });
        }

        if (!isSessionActive) return;
        await loadFaceAPImodels();
        if (!isSessionActive) return;

        updateStatus(statusMsg, 'blue', 'Ubica tu rostro en el círculo (autocaptura lista)...');
    } catch (err) {
        if (!isSessionActive) return;
        console.error("Error cámara / inicialización:", err);
        alert("No se pudo acceder a la cámara. Verifica los permisos.");
        closeAndCleanup(closeMainModalFunc);
        return;
    }

    // 5. Bucle de Autocaptura en tiempo real (sin solapar frames)
    const runAutoScanTick = async () => {
        if (!isSessionActive || isValidating) return;

        try {
            if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
                const result = await detectFaceWithDescriptor(videoEl, {
                    maxSize: 320,
                    inputSize: 224,
                    scoreThreshold: 0.5
                });

                if (!isSessionActive || isValidating) return;

                if (!result || !result.descriptor) {
                    if (frameEl) {
                        frameEl.classList.remove('border-amber-400', 'border-red-500');
                        frameEl.classList.add('border-emerald-500');
                    }
                    updateStatus(statusMsg, 'blue', 'Ubica tu rostro dentro del círculo...');
                } else {
                    const frameWidth =
                        result.detection?.imageDims?.width ||
                        result.detection?.imageWidth ||
                        320;
                    const faceWidthRatio = result.detection.box.width / frameWidth;

                    if (faceWidthRatio < MIN_FACE_WIDTH_RATIO) {
                        if (frameEl) {
                            frameEl.classList.remove('border-emerald-500', 'border-red-500');
                            frameEl.classList.add('border-amber-400');
                        }
                        updateStatus(statusMsg, 'indigo', 'Acércate un poco más a la cámara...');
                    } else {
                        // @ts-ignore
                        const distance = faceapi.euclideanDistance(refDescriptor, result.descriptor);
                        if (distance <= FACE_DISTANCE_THRESHOLD) {
                            await completeAttendanceCapture(distance, true);
                            return;
                        } else {
                            if (frameEl) {
                                frameEl.classList.remove('border-emerald-500', 'border-amber-400');
                                frameEl.classList.add('border-red-500');
                            }
                            updateStatus(statusMsg, 'red', `Rostro no coincide (${distance.toFixed(2)}). Reubicando...`);
                        }
                    }
                }
            }
        } catch (scanErr) {
            console.warn("Tick autocaptura:", scanErr);
        }

        if (isSessionActive && !isValidating) {
            autoScanTimer = setTimeout(runAutoScanTick, AUTO_SCAN_INTERVAL_MS);
        }
    };

    autoScanTimer = setTimeout(runAutoScanTick, 120);

    // 6. Botón manual de respaldo / reintento inmediato
    if (captureBtn) {
        captureBtn.addEventListener('click', async () => {
            if (!isSessionActive || isValidating) return;
            stopAutoScan();
            captureBtn.disabled = true;
            captureBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Validando...';
            updateStatus(statusMsg, 'indigo', 'Validando rostro manualmente...');

            try {
                // @ts-ignore
                if (typeof faceapi === 'undefined') throw new Error("Error: IA Facial no cargada.");
                if (!refDescriptor) throw new Error("Tu foto de perfil no tiene un rostro válido. Actualízala.");

                const detection = await detectFaceWithDescriptor(videoEl, {
                    maxSize: 384,
                    inputSize: 224,
                    scoreThreshold: 0.45
                });

                if (!isSessionActive) return;

                if (!detection || !detection.descriptor) {
                    throw new Error("No se detectó un rostro claro. Ajusta la iluminación y encuadre.");
                }

                const frameWidth =
                    detection.detection?.imageDims?.width ||
                    detection.detection?.imageWidth ||
                    384;
                const faceRatio = detection.detection.box.width / frameWidth;
                if (faceRatio < MIN_FACE_WIDTH_RATIO) {
                    throw new Error("Acércate más a la cámara para validar tu rostro.");
                }

                // @ts-ignore
                const distance = faceapi.euclideanDistance(refDescriptor, detection.descriptor);
                if (distance > FACE_DISTANCE_THRESHOLD) {
                    throw new Error(`Rostro no coincide (${distance.toFixed(2)}).`);
                }

                await completeAttendanceCapture(distance, false);
            } catch (error) {
                if (!isSessionActive) return;
                console.error(error);
                updateStatus(statusMsg, 'red', error.message || "Error desconocido");
                captureBtn.disabled = false;
                captureBtn.innerHTML = '<i class="fa-solid fa-camera"></i> Validar ahora';
                // Retomar escaneo automático tras breve pausa para facilitar al usuario
                autoScanTimer = setTimeout(runAutoScanTick, 700);
            }
        });
    }
}

function stopAutoScan() {
    if (autoScanTimer !== null) {
        clearTimeout(autoScanTimer);
        autoScanTimer = null;
    }
}

function closeAndCleanup(closeModalFunc) {
    isSessionActive = false;
    stopAutoScan();
    stopLocationAcquisition();

    if (modalCloseCleanupHook) {
        modalCloseCleanupHook();
        modalCloseCleanupHook = null;
    }

    if (videoStream) {
        videoStream.getTracks().forEach(track => track.stop());
        videoStream = null;
    }

    const modalFooter = document.getElementById('main-modal-footer');
    if (modalFooter) modalFooter.style.display = 'flex';
    if (typeof closeModalFunc === 'function') closeModalFunc();
}

function updateStatus(element, color, text) {
    if (!element) return;
    const colorClasses = {
        'blue': 'text-blue-700 bg-blue-100 border-blue-200',
        'indigo': 'text-indigo-700 bg-indigo-100 border-indigo-200',
        'emerald': 'text-emerald-700 bg-emerald-100 border-emerald-200',
        'green': 'text-green-700 bg-green-100 border-green-200',
        'red': 'text-red-700 bg-red-100 border-red-200'
    };
    element.innerHTML = `<p class="${colorClasses[color] || 'text-gray-600 bg-slate-100 border-slate-200'} border font-bold text-sm px-5 py-1.5 rounded-full shadow-sm transition-all">${text}</p>`;
}