// --- Importaciones de Firebase ---
import {
    collection,
    query,
    onSnapshot,
    addDoc,
    doc,
    updateDoc,
    deleteDoc,
    orderBy,
    serverTimestamp,
    getDoc,
    writeBatch,
    getDocs,
    where,
    collectionGroup,
    increment // <-- IMPORTANTE PARA STOCK
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

import {
    getStorage,
    ref,
    uploadBytes,
    getDownloadURL
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-storage.js";

// --- Constantes del Módulo ---
export const DOTACION_CATEGORIES = [
    { value: "EPP", label: "EPP (Protección)" },
    { value: "Uniforme", label: "Uniforme" },
    { value: "Otro", label: "Otro" }
];

// --- Variables locales del módulo ---
let db;
let storage;
let openMainModalCallback;
let closeMainModalCallback;
let openConfirmModalCallback;
let sendNotificationCallback;
let openImageModalCallback;
let getCurrentUser;
let getUsersMap;
let getCurrentUserRole;

let unsubscribeDotacion = null;
let dotacionAssigneeChoices = null; // Para filtro de historial
let dotacionCategoryChoices = null; // Para filtro de inventario
let currentFetchedCatalogList = []; // Catálogo cargado en tiempo real en memoria
let dotacionHistoryCache = null; // Caché inteligente para métricas del historial de dotación

/**
 * Verifica si el usuario actual puede crear, editar, entregar o devolver dotación (Admin, Bodega o permiso personalizado).
 * @param {string} [role] - Rol opcional; si se omite usa getCurrentUserRole().
 * @returns {boolean}
 */
function canManageDotacion(role = getCurrentUserRole?.()) {
    return role === 'admin' || role === 'bodega' || window.currentUserCustomPermissions?.dotacion === 'show';
}

// --- INICIO: Funciones de Helper (Copiadas de herramientas.js) ---
function resizeImage(file, maxWidth = 800) {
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

// Cierra el modal de historial
function closeDotacionHistoryModal() {
    const modal = document.getElementById('tool-history-modal'); // Reutilizamos el modal de historial de herramientas
    if (modal) {
        modal.style.display = 'none';
    }
}

async function safeSendNotification(userId, title, message, type = 'dotacion') {
    if (!userId) return;
    try {
        if (typeof sendNotificationCallback === 'function') {
            await sendNotificationCallback(userId, title, message, type);
        } else if (typeof window.sendNotification === 'function') {
            await window.sendNotification(userId, title, message, type);
        } else if (db) {
            await addDoc(collection(db, "notifications"), {
                userId: userId,
                title: title,
                message: message,
                type: type,
                read: false,
                createdAt: serverTimestamp()
            });
        }
    } catch (e) {
        console.warn("Error enviando notificación desde dotación:", e);
    }
}

/**
 * Inicializa el módulo de Dotación.
 */
export function initDotacion(
    firebaseDb,
    firebaseStorage,
    openModalFunc,
    closeModalFunc,
    confirmModalFunc,
    notificationFunc,
    openImageModalFunc,
    userGetter,
    usersMapGetter,
    userRoleGetter
) {
    db = firebaseDb;
    storage = firebaseStorage;
    openMainModalCallback = openModalFunc;
    closeMainModalCallback = closeModalFunc;
    openConfirmModalCallback = confirmModalFunc;
    sendNotificationCallback = notificationFunc;
    openImageModalCallback = openImageModalFunc;
    getCurrentUser = userGetter;
    getUsersMap = usersMapGetter;
    getCurrentUserRole = userRoleGetter;

    // 1. Conectar los botones de la vista
    document.addEventListener('click', (e) => {
        const target = e.target.closest('[data-action]');
        if (!target) return;

        const action = target.dataset.action;

        // Acciones Generales
        switch (action) {
            case 'new-dotacion-catalog-item':
                openMainModalCallback('new-dotacion-catalog-item');
                return;
            case 'export-dotacion-inventario-csv':
                exportInventarioCSV();
                return;
            case 'export-dotacion-inventario-pdf':
                exportInventarioPDF();
                return;
            case 'export-dotacion-asignaciones-csv':
                exportAsignacionesCSV();
                return;
            case 'export-dotacion-asignaciones-pdf':
                exportAsignacionesPDF();
                return;
        }

        // Reportes Dashboard
        const dashboardContainer = target.closest('#dotacion-dashboard-container');
        if (dashboardContainer) {
            const button = e.target.closest('[data-action="view-user-report-details"]');
            if (button) {
                const userId = button.dataset.userid;
                const userName = button.dataset.username;
                const type = button.dataset.type;
                openUserReportModal(userId, userName, type);
            }
            return;
        }

        // Acciones de Tarjeta de Inventario
        const dotacionCard = target.closest('.dotacion-catalog-card');
        if (dotacionCard) {
            const itemId = dotacionCard.dataset.id;
            const cardData = {
                id: itemId,
                itemName: dotacionCard.dataset.name,
                talla: dotacionCard.dataset.talla,
                tallas: dotacionCard.dataset.tallas,
                itemPhotoURL: dotacionCard.dataset.photourl,
                quantityInStock: parseInt(dotacionCard.dataset.stock) || 0,
                reference: dotacionCard.dataset.reference,
                category: dotacionCard.dataset.category,
                vidaUtilDias: dotacionCard.dataset.vidautil,
                minStock: dotacionCard.dataset.minstock,
                stockMap: dotacionCard.dataset.stockmap
            };

            switch (action) {
                case 'edit-dotacion-catalog-item':
                case 'register-dotacion-delivery':
                case 'add-dotacion-stock':
                    if (!canManageDotacion(getCurrentUserRole())) {
                        alert('No tienes permisos para modificar dotación.');
                        return;
                    }
                    openMainModalCallback(action, cardData);
                    break;
                case 'view-dotacion-catalog-history':
                    handleViewDotacionHistory(itemId, cardData.itemName, cardData.talla);
                    break;
                case 'view-dotacion-item-image':
                    if (cardData.itemPhotoURL) openImageModalCallback(cardData.itemPhotoURL);
                    break;
            }
            return;
        }

        // --- LÓGICA DE ASIGNACIONES (HISTORIAL Y NAVEGACIÓN) ---
        const historyContainer = target.closest('#dotacion-history-container');
        if (historyContainer) {
            const button = e.target.closest('[data-action]');
            if (!button) return;

            switch (button.dataset.action) {
                // CORRECCIÓN 1: Ver detalle de un usuario desde el resumen
                case 'view-user-history': {
                    const userId = button.dataset.userid;
                    if (userId && dotacionAssigneeChoices) {
                        // Sincronizamos el select visualmente
                        dotacionAssigneeChoices.setChoiceByValue(userId);
                        // Cargamos el detalle pasando el contenedor
                        loadDotacionAsignaciones(userId, 'dotacion-history-container');
                    }
                    break;
                }

                // CORRECCIÓN 2: Volver al resumen general
                case 'dotacion-back-to-summary': {
                    if (dotacionAssigneeChoices) {
                        dotacionAssigneeChoices.setChoiceByValue('all');
                    }
                    loadDotacionAsignaciones('all', 'dotacion-history-container');
                    break;
                }

                // Ver historial específico de un ítem dentro del empleado
                case 'view-item-detail-history': {
                    const itemId = button.dataset.itemid;
                    const itemName = button.dataset.itemname;
                    const talla = button.dataset.talla;
                    const userId = button.dataset.userid;
                    handleViewDotacionHistory(itemId, itemName, talla, userId);
                    break;
                }

                // Devolver ítem (Abre el modal mejorado)
                case 'return-dotacion-item': {
                    if (!canManageDotacion(getCurrentUserRole())) {
                        alert('No tienes permisos para registrar devoluciones de dotación.');
                        return;
                    }
                    const lastHistoryId = button.dataset.lasthistoryid;
                    const itemName = button.dataset.itemname;
                    const itemId = button.dataset.itemid;

                    if (lastHistoryId && itemId) {
                        openMainModalCallback('return-dotacion-options', {
                            historyId: lastHistoryId,
                            itemName: itemName,
                            itemId: itemId
                        });
                    }
                    break;
                }

                // Ver foto de entrega
                case 'view-dotacion-delivery-image': {
                    const deliveryUrl = button.dataset.photourl;
                    if (deliveryUrl) openImageModalCallback(deliveryUrl);
                    break;
                }
            }
            return;
        }
        
        // Otros listeners globales
        if (target.id === 'tool-history-close-btn') closeDotacionHistoryModal();
    });

    // 2. Conectar Formulario Modal
    const modalForm = document.getElementById('modal-form');
    modalForm.addEventListener('submit', (e) => {
        const type = modalForm.dataset.type;
        if (['new-dotacion-catalog-item', 'add-dotacion-stock', 'register-dotacion-delivery', 'return-dotacion-options', 'edit-dotacion-catalog-item'].includes(type)) {
            e.preventDefault();
            handleSaveDotacion(e.target);
        }
    });

    // 3. Inicializar Filtros (Choices.js)
    // (Se mantiene igual, solo verificamos que exista)
    const assigneeFilterSelect = document.getElementById('dotacion-assignee-filter');
    if (assigneeFilterSelect && !dotacionAssigneeChoices) {
        assigneeFilterSelect.innerHTML = '';
        dotacionAssigneeChoices = new Choices(assigneeFilterSelect, {
            itemSelectText: 'Seleccionar',
            searchPlaceholderValue: 'Buscar colaborador...',
            allowHTML: false,
            choices: [{ value: 'all', label: 'Todos los Empleados' }]
        });
        dotacionAssigneeChoices.setChoiceByValue('all');

        assigneeFilterSelect.addEventListener('change', (event) => {
            if (event.detail.value) loadDotacionView();
        });
    }
    
    // Filtro Categoría
    const categoryFilterSelect = document.getElementById('dotacion-category-filter');
    if (categoryFilterSelect && !dotacionCategoryChoices) {
        const categoryOptions = [{ value: 'all', label: 'Todas las Categorías' }, ...DOTACION_CATEGORIES];
        dotacionCategoryChoices = new Choices(categoryFilterSelect, {
            itemSelectText: '',
            allowHTML: false,
            choices: categoryOptions,
            searchEnabled: false,
        });
        dotacionCategoryChoices.setChoiceByValue('all');
        categoryFilterSelect.addEventListener('change', loadDotacionView);
    }

    // 4. Pestañas
    const tabsNav = document.getElementById('dotacion-tabs-nav');
    if (tabsNav) {
        tabsNav.addEventListener('click', (e) => {
            const button = e.target.closest('.dotacion-tab-button');
            if (button && !button.classList.contains('active')) {
                tabsNav.querySelectorAll('.dotacion-tab-button').forEach(btn => {
                    btn.classList.remove('active', 'border-cyan-600', 'text-cyan-700');
                    btn.classList.add('border-transparent', 'text-gray-500');
                });
                button.classList.add('active', 'border-cyan-600', 'text-cyan-700');
                button.classList.remove('border-transparent', 'text-gray-500');
                loadDotacionView();
            }
        });
    }

    // 5. Buscador
    const searchInput = document.getElementById('dotacion-search-input');
    let searchTimeout = null;
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(loadDotacionView, 300);
        });
    }
}


/**
 * Carga la vista de Dotación. Decide qué pestaña/vista mostrar.
 */
export function loadDotacionView() {
    const role = getCurrentUserRole();

    const titleElement = document.getElementById('dotacion-view-title');
    const newDotacionBtn = document.getElementById('new-dotacion-item-btn');
    const tabsNav = document.getElementById('dotacion-tabs-nav');
    const filterBar = document.getElementById('dotacion-filter-bar');
    
    // Contenedores de Filtros
    const searchContainer = document.getElementById('dotacion-search-container');
    const categoryContainer = document.getElementById('dotacion-category-container');
    const assigneeContainer = document.getElementById('dotacion-assignee-container');
    
    // Contenedores Principales
    const gridContainer = document.getElementById('dotacion-grid-container');
    const dashboardContainer = document.getElementById('dotacion-dashboard-container');
    const historyContainer = document.getElementById('dotacion-history-container');

    const inventarioActions = document.getElementById('dotacion-inventario-actions');
    const asignacionesActions = document.getElementById('dotacion-asignaciones-actions');

    if (!titleElement || !filterBar) return;

    // 1. RESET TOTAL (Ocultar todo)
    gridContainer.classList.add('hidden');
    dashboardContainer.classList.add('hidden');
    historyContainer.classList.add('hidden');
    
    // Ocultar barra de filtros
    filterBar.classList.add('hidden');
    filterBar.classList.remove('block'); // Asegurar limpieza

    if (inventarioActions) inventarioActions.classList.add('hidden');
    if (asignacionesActions) asignacionesActions.classList.add('hidden');

    // 2. Gestión de Pestañas (Estilos)
    const tabButtons = tabsNav.querySelectorAll('.dotacion-tab-button');
    tabButtons.forEach(btn => {
        if (btn.classList.contains('active')) {
            btn.classList.remove('border-transparent', 'text-gray-500', 'hover:text-gray-700');
            btn.classList.add('border-cyan-600', 'text-cyan-700');
        } else {
            btn.classList.add('border-transparent', 'text-gray-500', 'hover:text-gray-700');
            btn.classList.remove('border-cyan-600', 'text-cyan-700');
        }
    });

    // 3. Lógica según Rol
    const isAdminView = (role === 'admin' || role === 'bodega' || role === 'sst');
    newDotacionBtn.classList.toggle('hidden', !canManageDotacion(role));
    tabsNav.classList.toggle('hidden', !isAdminView);

    if (isAdminView) {
        updateDotacionFilterOptions();
    }

    if (role === 'operario') {
        // Vista Operario (Carga de inmediato sin suscribirse al catálogo)
        const currentUser = getCurrentUser();
        titleElement.textContent = `Mi Dotación`;
        historyContainer.classList.remove('hidden');
        loadDotacionAsignaciones(currentUser.uid, 'dotacion-history-container');
        return;
    }

    // Vista Admin/Bodega/SST
    titleElement.textContent = 'Gestión de Dotación';
    const activeTab = document.querySelector('#dotacion-tabs-nav .active')?.dataset.statusFilter || 'resumen';

    if (activeTab === 'resumen') {
        // PESTAÑA RESUMEN
        dashboardContainer.classList.remove('hidden');
    } else if (activeTab === 'inventario') {
        // PESTAÑA INVENTARIO
        filterBar.classList.remove('hidden', 'block'); // Reset
        filterBar.classList.add('block'); // Mostrar bloque

        // Configurar inputs visibles
        searchContainer.classList.remove('hidden');
        searchContainer.className = "md:col-span-3"; // Ocupa más espacio

        categoryContainer.classList.remove('hidden');
        categoryContainer.className = "md:col-span-1";

        assigneeContainer.classList.add('hidden'); // Ocultar filtro empleado

        if (inventarioActions) inventarioActions.classList.remove('hidden');

        gridContainer.classList.remove('hidden');
    } else if (activeTab === 'asignaciones') {
        // PESTAÑA ASIGNACIONES
        filterBar.classList.remove('hidden', 'block');
        filterBar.classList.add('block');

        searchContainer.classList.add('hidden');
        categoryContainer.classList.add('hidden');

        // Mostrar solo filtro empleado y hacerlo ancho completo
        assigneeContainer.classList.remove('hidden');
        assigneeContainer.className = "md:col-span-4 w-full"; 

        if (asignacionesActions) asignacionesActions.classList.remove('hidden');

        historyContainer.classList.remove('hidden');
    }

    // 6. Suscripción Única a dotacionCatalog para optimización de lecturas y renderizado reactivo
    const queryKey = "admin_catalog";
    if (unsubscribeDotacion && window.lastDotacionQueryKey === queryKey) {
        if (activeTab === 'resumen') {
            loadDotacionDashboard(dashboardContainer);
        } else if (activeTab === 'inventario') {
            renderFilteredDotacionCatalog();
        } else if (activeTab === 'asignaciones') {
            const assigneeFilter = (dotacionAssigneeChoices && dotacionAssigneeChoices.getValue(true)) ? dotacionAssigneeChoices.getValue(true) : 'all';
            loadDotacionAsignaciones(assigneeFilter, 'dotacion-history-container');
        }
        return;
    }

    window.lastDotacionQueryKey = queryKey;
    if (unsubscribeDotacion) unsubscribeDotacion();

    unsubscribeDotacion = onSnapshot(query(collection(db, "dotacionCatalog"), orderBy("itemName")), (snapshot) => {
        currentFetchedCatalogList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        const currentTab = document.querySelector('#dotacion-tabs-nav .active')?.dataset.statusFilter || 'resumen';
        if (currentTab === 'resumen') {
            loadDotacionDashboard(dashboardContainer);
        } else if (currentTab === 'inventario') {
            renderFilteredDotacionCatalog();
        }
    }, (error) => {
        console.error("Error al cargar catálogo de dotación:", error);
        gridContainer.innerHTML = `<p class="text-red-500 text-center md:col-span-2">Error al cargar datos.</p>`;
    });
}


/**
 * Carga el catálogo de inventario desde `dotacionCatalog`.
 */
function loadDotacionCatalog() {
    renderFilteredDotacionCatalog();
}

/**
 * Renderiza el catálogo de inventario filtrando localmente en memoria sin tocar Firestore.
 */
function renderFilteredDotacionCatalog() {
    const gridContainer = document.getElementById('dotacion-grid-container');
    if (!gridContainer) return;

    gridContainer.innerHTML = '';
    const searchTerm = document.getElementById('dotacion-search-input')?.value.toLowerCase() || '';
    const categoryFilter = (dotacionCategoryChoices && dotacionCategoryChoices.getValue(true)) ? dotacionCategoryChoices.getValue(true) : 'all';

    let items = [...currentFetchedCatalogList];

    // Filtrado JS en memoria local
    if (searchTerm) {
        items = items.filter(item =>
            item.itemName.toLowerCase().includes(searchTerm) ||
            (item.reference && item.reference.toLowerCase().includes(searchTerm))
        );
    }
    if (categoryFilter !== 'all') {
        items = items.filter(item => item.category === categoryFilter);
    }

    if (items.length === 0) {
        gridContainer.innerHTML = `<div class="md:col-span-2 min-h-[300px] flex items-center justify-center"><p class="text-gray-500 text-center text-lg">No hay ítems en el inventario que coincidan.</p></div>`;
        return;
    }

    items.forEach(item => {
        const card = createDotacionCatalogCard(item);
        gridContainer.appendChild(card);
    });
}

/**
 * Carga las asignaciones. 
 * Si userId es 'all', muestra el RESUMEN DE TODOS LOS EMPLEADOS.
 * Si es un ID específico, muestra el DETALLE DE ESE EMPLEADO.
 */
export async function loadDotacionAsignaciones(userId, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    // --- CASO 1: VISTA RESUMEN (TODOS) --- (ESTA PARTE SE MANTIENE IGUAL QUE ANTES)
    if (userId === 'all') {
        container.innerHTML = `
            <div class="flex flex-col items-center justify-center py-12">
                <div class="loader mx-auto mb-4"></div>
                <p class="text-gray-500 text-sm">Analizando asignaciones globales...</p>
            </div>
        `;

try {
            const q = query(collection(db, "dotacionHistory"), where("action", "==", "asignada"), where("status", "==", "activo"));
            const snapshot = await getDocs(q);
            if (snapshot.empty) { container.innerHTML = `<div class="text-center py-12"><p class="text-gray-500">No hay dotación activa.</p></div>`; return; }
            const usersSummary = new Map();
            const usersMap = getUsersMap();
            snapshot.forEach(doc => {
                const data = doc.data();
                const uid = data.userId;
                if (!usersSummary.has(uid)) usersSummary.set(uid, { count: 0, lastDate: null });
                const entry = usersSummary.get(uid);
                entry.count += (data.quantity || 0);
                if (data.fechaEntrega) {
                    if (!entry.lastDate || data.fechaEntrega > entry.lastDate) entry.lastDate = data.fechaEntrega;
                }
            });
            let rowsHtml = '';
            const sortedUsers = Array.from(usersSummary.entries()).sort((a, b) => {
                const nameA = usersMap.get(a[0])?.firstName || 'ZZZ';
                const nameB = usersMap.get(b[0])?.firstName || 'ZZZ';
                return nameA.localeCompare(nameB);
            });
            sortedUsers.forEach(([uid, stats]) => {
                const user = usersMap.get(uid);
                if (!user) return;
                const initials = `${user.firstName[0]}${user.lastName[0]}`;
                const lastDateStr = stats.lastDate ? new Date(stats.lastDate + 'T00:00:00').toLocaleDateString('es-CO') : '---';
                rowsHtml += `
                    <tr class="hover:bg-cyan-50/50 transition-colors border-b border-gray-100 last:border-0 group">
                        <td class="px-6 py-4">
                            <div class="flex items-center gap-4">
                                <div class="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold border-2 border-white shadow-sm">${initials}</div>
                                <div><p class="font-bold text-gray-800 text-sm">${user.firstName} ${user.lastName}</p></div>
                            </div>
                        </td>
                        <td class="px-6 py-4 text-center"><span class="inline-flex items-center px-3 py-1 rounded-full text-sm font-bold bg-cyan-50 text-cyan-700 border border-cyan-100">${stats.count} ítems</span></td>
                        <td class="px-6 py-4 text-center text-xs text-gray-500">${lastDateStr}</td>
                        <td class="px-6 py-4 text-right"><button data-action="view-user-history" data-userid="${uid}" class="text-cyan-600 hover:bg-cyan-50 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ml-auto"><i class="fa-solid fa-eye"></i> Ver Detalle</button></td>
                    </tr>`;
            });
            container.innerHTML = `<div class="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden"><div class="px-6 py-4 border-b bg-gray-50"><h4 class="font-bold text-gray-700 text-sm uppercase">Resumen por Colaborador</h4></div><div class="overflow-x-auto"><table class="w-full text-sm text-left"><thead class="text-xs text-gray-400 uppercase bg-white border-b"><tr><th class="px-6 py-3">Colaborador</th><th class="px-6 py-3 text-center">Total Asignado</th><th class="px-6 py-3 text-center">Última Entrega</th><th class="px-6 py-3 text-right">Acción</th></tr></thead><tbody class="divide-y divide-gray-50">${rowsHtml}</tbody></table></div></div>`;
        } catch (error) { container.innerHTML = `<div class="p-6 text-red-500">Error al cargar resumen.</div>`; }
        return;
    }

    // --- CASO 2: VISTA DETALLE (INDIVIDUAL - AQUÍ ESTÁ EL CAMBIO) ---
    
    // 1. Estado de Carga
    container.innerHTML = `
        <div class="flex flex-col items-center justify-center py-12">
            <div class="loader mx-auto mb-4"></div>
            <p class="text-gray-500 text-sm animate-pulse">Cargando historial completo...</p>
        </div>
    `;

    try {
        // 2. Consultar Historial (QUITAMOS el filtro status=='activo' para traer todo)
        const qHistory = query(
            collection(db, "dotacionHistory"),
            where("userId", "==", userId),
            where("action", "==", "asignada"), // Traemos todo lo que alguna vez se asignó
            orderBy("fechaEntrega", "desc")
        );

        const snapshot = await getDocs(qHistory);

        if (snapshot.empty) {
            container.innerHTML = `
                <div class="bg-white rounded-xl border border-gray-200 p-10 text-center mt-4 shadow-sm">
                    <div class="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4 shadow-inner">
                        <i class="fa-solid fa-shirt text-gray-300 text-3xl"></i>
                    </div>
                    <h4 class="text-gray-700 font-bold text-lg">Historial Vacío</h4>
                    <p class="text-gray-400 text-sm mt-1">Este colaborador nunca ha recibido dotación.</p>
                    <button class="mt-4 text-cyan-600 font-bold text-sm hover:underline" data-action="dotacion-back-to-summary">Volver al resumen</button>
                </div>`;
            return;
        }

        // 3. Procesar Datos
        let totalItemsHistory = 0; // Total histórico entregado
        let activeItemsCount = 0;  // Lo que tiene actualmente
        let lastDeliveryDate = null;
        const allItems = []; // Array para TODA la tabla

        const uniqueItemIds = new Set();
        snapshot.docs.forEach(doc => uniqueItemIds.add(doc.data().itemId));
        
        // Cargar catálogo para nombres y fotos
        const catalogMap = new Map();
        for (const itemId of uniqueItemIds) {
            try {
                const catSnap = await getDoc(doc(db, "dotacionCatalog", itemId));
                if (catSnap.exists()) catalogMap.set(itemId, catSnap.data());
            } catch (e) {}
        }

        const role = getCurrentUserRole();
        const canReturn = canManageDotacion(role);

        snapshot.forEach(doc => {
            const data = { id: doc.id, ...doc.data() };
            const catalogItem = catalogMap.get(data.itemId) || {};
            
            // KPI: Total histórico
            totalItemsHistory += (data.quantity || 0);
            
            // KPI: Última fecha
            if (!lastDeliveryDate) lastDeliveryDate = data.fechaEntrega;

            // KPI: Conteo Activo
            if (data.status === 'activo') {
                activeItemsCount += (data.quantity || 0);
            }

            // --- LÓGICA DE ESTADO VISUAL (ACTIVO vs DEVUELTO) ---
            let statusHtml = '';
            let rowClass = 'hover:bg-cyan-50/30'; // Clase por defecto
            let expirationText = '---';

            if (data.status === 'activo') {
                // LÓGICA DE VENCIMIENTO (Solo para activos)
                rowClass = 'bg-white hover:bg-cyan-50/30'; // Fondo blanco limpio
                
                if (catalogItem.vidaUtilDias && data.fechaEntrega) {
                    const deliveryDate = new Date(data.fechaEntrega + 'T00:00:00');
                    const expDate = new Date(deliveryDate);
                    expDate.setDate(expDate.getDate() + catalogItem.vidaUtilDias);
                    const today = new Date(); today.setHours(0, 0, 0, 0);
                    const diffDays = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));
                    expirationText = expDate.toLocaleDateString('es-CO');

                    if (diffDays < 0) statusHtml = `<span class="bg-red-100 text-red-700 text-[10px] font-bold px-2 py-0.5 rounded border border-red-200">Vencido (${Math.abs(diffDays)}d)</span>`;
                    else if (diffDays <= 30) statusHtml = `<span class="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-200">Vence: ${diffDays}d</span>`;
                    else statusHtml = `<span class="bg-green-100 text-green-700 text-[10px] font-bold px-2 py-0.5 rounded border border-green-200">Vigente</span>`;
                } else {
                    statusHtml = '<span class="bg-blue-50 text-blue-600 text-[10px] px-2 py-0.5 rounded border border-blue-200 font-bold">En Uso</span>';
                }
            } else {
                // LÓGICA PARA DEVUELTOS
                rowClass = 'bg-gray-50/80 text-gray-500'; // Fondo grisáceo para diferenciar
                const returnedDate = data.returnedAt ? data.returnedAt.toDate().toLocaleDateString('es-CO') : '---';
                
                if (data.status === 'devuelto_stock') {
                    statusHtml = `<div class="flex flex-col items-center"><span class="bg-slate-200 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300">Stock</span><span class="text-[9px] mt-0.5">Dev: ${returnedDate}</span></div>`;
                } else {
                    statusHtml = `<div class="flex flex-col items-center"><span class="bg-red-50 text-red-400 text-[10px] font-bold px-2 py-0.5 rounded border border-red-100 line-through">Baja</span><span class="text-[9px] mt-0.5">Dev: ${returnedDate}</span></div>`;
                }
                expirationText = 'Entregado'; // Ya no aplica vencimiento
            }

            // Agregamos TODO a la lista, no solo los activos
            allItems.push({
                historyId: data.id,
                itemId: data.itemId,
                name: data.itemName || catalogItem.itemName || 'Ítem',
                category: catalogItem.category || 'General',
                talla: data.talla || catalogItem.talla || 'N/A',
                quantity: data.quantity,
                deliveryDate: data.fechaEntrega,
                expirationText: expirationText,
                statusHtml: statusHtml,
                photoURL: data.deliveryPhotoURL,
                status: data.status, // Para control de botones
                rowClass: rowClass
            });
        });

        const lastDateStr = lastDeliveryDate ? new Date(lastDeliveryDate + 'T00:00:00').toLocaleDateString('es-CO') : 'N/A';
        const userName = getUsersMap().get(userId)?.firstName || 'Colaborador';

        // 4. Renderizar HTML Detallado
        const itemsRows = allItems.map(item => `
            <tr class="${item.rowClass} transition-colors border-b border-gray-100 last:border-0 group/row">
                <td class="px-4 py-3">
                    <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-400 text-sm shadow-sm shrink-0">
                            <i class="fa-solid ${item.category === 'EPP' ? 'fa-helmet-safety' : 'fa-shirt'}"></i>
                        </div>
                        <div>
                            <p class="font-bold text-sm ${item.status === 'activo' ? 'text-gray-800' : 'text-gray-500'}">${item.name}</p>
                            <p class="text-[10px] text-gray-400 uppercase tracking-wide">${item.category}</p>
                        </div>
                    </div>
                </td>
                <td class="px-4 py-3 text-center">
                    <span class="bg-white text-gray-600 text-xs font-bold px-2 py-1 rounded border border-gray-200">${item.talla}</span>
                </td>
                <td class="px-4 py-3 text-center font-black text-sm ${item.status === 'activo' ? 'text-gray-700' : 'text-gray-400'}">${item.quantity}</td>
                <td class="px-4 py-3 text-center text-xs text-gray-500">
                    <div class="font-medium">${item.deliveryDate}</div>
                    <div class="text-[10px] opacity-75">${item.expirationText}</div>
                </td>
                <td class="px-4 py-3 text-center">${item.statusHtml}</td>
                <td class="px-4 py-3 text-right">
                    <div class="flex items-center justify-end gap-2">
                        
                        ${item.photoURL ? 
                        `<button data-action="view-dotacion-delivery-image" data-photourl="${item.photoURL}" 
                            class="w-7 h-7 rounded flex items-center justify-center bg-white border border-gray-200 text-blue-500 hover:bg-blue-50 hover:border-blue-300 transition-all shadow-sm" 
                            title="Ver Evidencia Entrega">
                            <i class="fa-regular fa-image"></i>
                        </button>` : ''}

                        ${canReturn && item.status === 'activo' ? 
                        `<button data-action="return-dotacion-item" 
                            data-lasthistoryid="${item.historyId}" 
                            data-itemname="${item.name}" 
                            data-itemid="${item.itemId}"
                            class="w-7 h-7 rounded flex items-center justify-center bg-white border border-gray-200 text-red-500 hover:bg-red-50 hover:border-red-200 transition-all shadow-sm" 
                            title="Registrar Devolución">
                            <i class="fa-solid fa-arrow-rotate-left"></i>
                        </button>` : ''}

                    </div>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 mt-2">
                <div class="flex justify-between items-center">
                    <h3 class="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <span class="bg-cyan-100 text-cyan-700 px-2 py-1 rounded text-xs uppercase tracking-wide">Detalle</span>
                        ${userName}
                    </h3>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div class="bg-blue-50 p-4 rounded-xl border border-blue-100 flex items-center gap-4">
                        <div class="w-10 h-10 rounded-full bg-white text-blue-600 flex items-center justify-center shadow-sm"><i class="fa-solid fa-boxes-packing"></i></div>
                        <div><p class="text-[10px] font-bold text-blue-400 uppercase">Total Histórico</p><p class="text-xl font-black text-blue-900">${totalItemsHistory}</p></div>
                    </div>
                    <div class="bg-green-50 p-4 rounded-xl border border-green-100 flex items-center gap-4">
                        <div class="w-10 h-10 rounded-full bg-white text-green-600 flex items-center justify-center shadow-sm"><i class="fa-solid fa-user-shield"></i></div>
                        <div><p class="text-[10px] font-bold text-green-400 uppercase">En Poder (Activo)</p><p class="text-xl font-black text-green-900">${activeItemsCount}</p></div>
                    </div>
                    <div class="bg-purple-50 p-4 rounded-xl border border-purple-100 flex items-center gap-4">
                        <div class="w-10 h-10 rounded-full bg-white text-purple-600 flex items-center justify-center shadow-sm"><i class="fa-solid fa-calendar-check"></i></div>
                        <div><p class="text-[10px] font-bold text-purple-400 uppercase">Última Entrega</p><p class="text-sm font-bold text-purple-900">${lastDateStr}</p></div>
                    </div>
                </div>

                <div class="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <div class="px-6 py-3 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                        <h4 class="font-bold text-gray-700 text-xs uppercase tracking-wide">Historial de Dotación</h4>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="w-full text-sm text-left">
                            <thead class="text-xs text-gray-400 uppercase bg-white border-b border-gray-100">
                                <tr>
                                    <th class="px-4 py-3 font-semibold">Ítem</th>
                                    <th class="px-4 py-3 text-center font-semibold">Talla</th>
                                    <th class="px-4 py-3 text-center font-semibold">Cant.</th>
                                    <th class="px-4 py-3 text-center font-semibold">Fechas</th>
                                    <th class="px-4 py-3 text-center font-semibold">Estado</th>
                                    <th class="px-4 py-3 text-right font-semibold">Acciones</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-50">
                                ${itemsRows || '<tr><td colspan="6" class="text-center py-8 text-gray-400 italic">No hay historial disponible.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

    } catch (error) {
        console.error("Error cargando dotación:", error);
        container.innerHTML = `<div class="p-4 text-center text-red-500 text-sm border border-red-100 bg-red-50 rounded-xl">Error: ${error.message}</div>`;
    }
}

function createDotacionCatalogCard(item) {
    const card = document.createElement('div');
    card.className = 'bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col hover:shadow-md transition-shadow duration-300 group dotacion-catalog-card';

    // Datasets
    card.dataset.id = item.id;
    card.dataset.name = item.itemName;
    card.dataset.talla = item.talla || 'N/A';
    card.dataset.tallas = item.tallas || '';
    card.dataset.photourl = item.itemPhotoURL || '';
    card.dataset.stock = item.quantityInStock || 0;
    card.dataset.reference = item.reference || '';
    card.dataset.category = item.category || '';
    card.dataset.vidautil = item.vidaUtilDias || '';
    card.dataset.minstock = item.minStock || 5;
    
    // --- NUEVO: Guardar el mapa de stock completo como JSON string ---
    card.dataset.stockmap = JSON.stringify(item.stock || {}); 
    // ----------------------------------------------------------------

    const stock = item.quantityInStock || 0;
    let stockBadge = '';

    if (stock === 0) {
        stockBadge = '<span class="bg-red-100 text-red-700 text-xs font-bold px-2.5 py-1 rounded-full border border-red-200">Agotado</span>';
    } else if (stock <= (item.minStock || 5)) {
        stockBadge = `<span class="bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-1 rounded-full border border-amber-200">Bajo Stock: ${stock}</span>`;
    } else {
        stockBadge = `<span class="bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full border border-emerald-200">En Stock: ${stock}</span>`;
    }

    const vidaUtilText = item.vidaUtilDias ? `${item.vidaUtilDias} días` : 'Indefinida';
    
    // --- LÓGICA DE VISUALIZACIÓN DE TALLAS ---
    let displayTalla = item.talla || 'Única';
    if (item.tallas && item.tallas.length > 0) {
        // Reemplazamos comas por espacios para mejor lectura
        displayTalla = item.tallas.replace(/,/g, ', ');
        // Si es muy larga la lista, mostramos resumen
        if (displayTalla.length > 20) displayTalla = 'Varios';
    }
    // ----------------------------------------

    card.innerHTML = `
        <div class="p-4 flex gap-4 items-start">
            <div class="w-24 h-24 flex-shrink-0 bg-slate-50 rounded-lg border border-slate-100 overflow-hidden relative group-hover:border-blue-200 transition-colors cursor-pointer" data-action="view-dotacion-item-image">
                ${item.itemPhotoURL
            ? `<img src="${item.itemPhotoURL}" alt="${item.itemName}" class="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-500">`
            : `<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fa-solid fa-image text-3xl"></i></div>`
        }
            </div>

            <div class="flex-grow min-w-0">
                <div class="flex justify-between items-start">
                    <div>
                        <p class="text-[10px] font-bold text-blue-600 uppercase tracking-wider mb-0.5">${item.category}</p>
                        <h3 class="text-base font-bold text-slate-800 leading-tight truncate pr-2" title="${item.itemName}">${item.itemName}</h3>
                    </div>
                </div>
                
                <p class="text-xs text-slate-500 mt-1 font-mono truncate">${item.reference || 'Sin Ref'}</p>

                <div class="flex flex-wrap gap-2 mt-3">
                    <span class="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded border border-slate-200 font-medium truncate max-w-[120px]" title="${item.tallas || displayTalla}">
                        <i class="fa-solid fa-ruler-horizontal mr-1 text-slate-400"></i> ${displayTalla}
                    </span>
                    <span class="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded border border-slate-200 font-medium">
                        <i class="fa-regular fa-clock mr-1 text-slate-400"></i> ${vidaUtilText}
                    </span>
                </div>
            </div>
        </div>

        <div class="mt-auto px-4 pb-3 pt-0">
            <div class="flex justify-between items-center mb-3">
                ${stockBadge}
            </div>
            
            ${canManageDotacion(getCurrentUserRole()) ? `
            <div class="grid grid-cols-2 gap-2">
                <button data-action="register-dotacion-delivery" class="col-span-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2 px-3 rounded-lg shadow-sm transition-all flex items-center justify-center gap-2">
                    <i class="fa-solid fa-hand-holding-box"></i> Entregar
                </button>
                <button data-action="add-dotacion-stock" class="bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-xs font-bold py-2 px-3 rounded-lg transition-colors">
                    + Stock
                </button>
                <div class="flex gap-2">
                    <button data-action="edit-dotacion-catalog-item" class="flex-1 bg-white border border-slate-300 text-amber-600 hover:bg-amber-50 hover:border-amber-300 text-xs font-bold py-2 rounded-lg transition-colors" title="Editar">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button data-action="view-dotacion-catalog-history" class="flex-1 bg-white border border-slate-300 text-slate-500 hover:bg-slate-50 hover:text-slate-800 text-xs font-bold py-2 rounded-lg transition-colors" title="Historial">
                        <i class="fa-solid fa-clock-rotate-left"></i>
                    </button>
                </div>
            </div>` : `
            <div>
                <button data-action="view-dotacion-catalog-history" class="w-full bg-white border border-slate-300 text-slate-600 hover:bg-slate-50 hover:text-slate-800 text-xs font-bold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-2" title="Historial">
                    <i class="fa-solid fa-clock-rotate-left"></i> Ver Historial
                </button>
            </div>`}
        </div>
    `;
    return card;
}

/**
 * Carga el dashboard de resumen de dotación de forma reactiva e instantánea, cargando el historial asíncronamente.
 */
export async function loadDotacionDashboard(container) {
    try {
        const usersMap = getUsersMap();

        // 1. Calcular KPIs de Inventario síncronamente desde memoria (< 1ms)
        let kpi = { totalTipos: 0, totalStock: 0, totalAsignado: 0 };
        const tallaStockMap = new Map();
        const catalogVidaUtilMap = new Map();

        currentFetchedCatalogList.forEach(item => {
            kpi.totalTipos++;
            const stock = item.quantityInStock || 0;
            kpi.totalStock += stock;

            if (stock > 0) {
                const baseName = item.itemName;
                const talla = item.talla || 'N/A';
                if (!tallaStockMap.has(baseName)) {
                    tallaStockMap.set(baseName, { total: 0, tallas: [] });
                }
                const group = tallaStockMap.get(baseName);
                group.total += stock;
                group.tallas.push({ talla: talla, stock: stock });
            }

            if (item.vidaUtilDias) {
                catalogVidaUtilMap.set(item.id, item.vidaUtilDias);
            }
        });

        // 2. Generar HTML de Stock por Tallas síncronamente
        let tallasHtml = '<div class="flex flex-col items-center justify-center h-40 text-slate-400"><i class="fa-solid fa-ruler-combined mb-2 text-2xl opacity-20"></i><span class="text-xs">Sin detalle de tallas</span></div>';
        if (tallaStockMap.size > 0) {
            tallasHtml = '<div class="space-y-3">';
            const sortedTallaGroups = [...tallaStockMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
            for (const [baseName, group] of sortedTallaGroups) {
                tallasHtml += `
                <div class="bg-slate-50 rounded-lg border border-slate-200 overflow-hidden">
                    <div class="px-3 py-2 bg-white border-b border-slate-100 flex justify-between items-center">
                        <span class="text-xs font-bold text-slate-700 uppercase">${baseName}</span>
                        <span class="text-xs font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">${group.total} total</span>
                    </div>
                    <div class="p-2 flex flex-wrap gap-2">`;

                group.tallas.sort((a, b) => a.talla.localeCompare(b.talla, undefined, { numeric: true, sensitivity: 'base' }));
                for (const item of group.tallas) {
                    const stockLevel = Math.min(item.stock, 20) * 5;
                    const stockColor = item.stock < 3 ? 'bg-red-500' : 'bg-blue-500';

                    tallasHtml += `
                        <div class="flex-1 min-w-[80px] bg-white border border-slate-200 rounded p-1.5 text-center relative overflow-hidden group" title="Stock: ${item.stock}">
                            <div class="absolute bottom-0 left-0 h-1 ${stockColor} opacity-20 w-full"></div>
                            <div class="absolute bottom-0 left-0 h-1 ${stockColor} transition-all duration-500" style="width: ${stockLevel}%"></div>
                            <p class="text-[10px] text-slate-400 uppercase font-bold">Talla ${item.talla}</p>
                            <p class="text-sm font-bold text-slate-700">${item.stock}</p>
                        </div>`;
                }
                tallasHtml += `</div></div>`;
            }
            tallasHtml += '</div>';
        }

        // 3. Renderizar Estructura del Dashboard Instantáneamente
        renderDotacionDashboardHTML(container, kpi, tallasHtml);

        // 4. Carga Inteligente de Historial en segundo plano (perezosa)
        const CACHE_DURATION = 30000; // 30 segundos
        if (dotacionHistoryCache && (Date.now() - dotacionHistoryCache.timestamp < CACHE_DURATION)) {
            console.log("Cargando métricas de historial de dotación desde caché inteligente...");
            injectDotacionHistoryData(dotacionHistoryCache.totalAsignado, dotacionHistoryCache.consumoHtml, dotacionHistoryCache.vencimientoReportHtml, dotacionHistoryCache.descarteHtml, kpi.totalStock);
        } else {
            loadDotacionHistoryInBackground(catalogVidaUtilMap, kpi.totalStock);
        }

    } catch (error) {
        console.error("Error al cargar el dashboard de dotación:", error);
        container.innerHTML = `<p class="text-red-500 text-center p-10">Error al cargar las estadísticas: ${error.message}</p>`;
    }
}

/**
 * Consulta las colecciones de historial en segundo plano e inyecta la información.
 */
async function loadDotacionHistoryInBackground(catalogVidaUtilMap, totalStock) {
    try {
        const usersMap = getUsersMap();

        // Consultas asíncronas concurrentes de Firestore
        const [historyActiveSnapshot, historyFullSnapshot] = await Promise.all([
            getDocs(query(
                collection(db, "dotacionHistory"),
                where("action", "==", "asignada"),
                where("status", "==", "activo")
            )),
            getDocs(query(collection(db, "dotacionHistory")))
        ]);

        let totalAsignado = 0;
        const vencimientoList = [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        historyActiveSnapshot.forEach(doc => {
            const entry = doc.data();
            const quantity = entry.quantity || 0;
            totalAsignado += quantity;

            const vidaUtilDias = catalogVidaUtilMap.get(entry.itemId);
            const deliveryDateStr = entry.fechaEntrega;
            if (vidaUtilDias && deliveryDateStr) {
                const deliveryDate = new Date(deliveryDateStr + 'T00:00:00');
                const expirationDate = new Date(deliveryDate.getTime());
                expirationDate.setDate(expirationDate.getDate() + vidaUtilDias);
                const diffTime = expirationDate.getTime() - today.getTime();
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                if (diffDays <= 30) {
                    const user = usersMap.get(entry.userId);
                    vencimientoList.push({
                        userName: user ? `${user.firstName} ${user.lastName}` : 'Usuario Desconocido',
                        itemName: entry.itemName || 'Ítem',
                        talla: entry.talla || 'N/A',
                        diffDays: diffDays,
                        expirationDate: expirationDate.toLocaleDateString('es-CO')
                    });
                }
            }
        });

        const consumoMap = new Map();
        const descarteMap = new Map();

        historyFullSnapshot.forEach(doc => {
            const entry = doc.data();
            const userId = entry.userId;

            if (userId) {
                if (entry.action === 'asignada') {
                    consumoMap.set(userId, (consumoMap.get(userId) || 0) + (entry.quantity || 0));
                }
                if (entry.action === 'devuelto') {
                    descarteMap.set(userId, (descarteMap.get(userId) || 0) + (entry.quantity || 0));
                }
            }
        });

        // Top Consumo
        let consumoHtml = '<div class="flex flex-col items-center justify-center h-40 text-slate-400"><i class="fa-solid fa-chart-bar mb-2 text-2xl opacity-20"></i><span class="text-xs">Sin datos de consumo</span></div>';
        if (consumoMap.size > 0) {
            consumoHtml = '<ul class="divide-y divide-slate-100">';
            const sortedConsumo = [...consumoMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
            sortedConsumo.forEach(([userId, count], index) => {
                const user = usersMap.get(userId);
                const userName = user ? `${user.firstName} ${user.lastName}` : 'Usuario Desconocido';
                const rankColor = index < 3 ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500';

                consumoHtml += `
                <li class="py-3 flex justify-between items-center hover:bg-slate-50 transition-colors px-2 rounded-lg">
                    <button data-action="view-user-report-details" data-userid="${userId}" data-username="${userName}" data-type="consumo" class="flex items-center gap-3 text-left group w-full">
                        <span class="w-6 h-6 rounded-full ${rankColor} text-xs font-bold flex items-center justify-center">${index + 1}</span>
                        <span class="font-medium text-slate-700 group-hover:text-blue-600 transition-colors text-sm">${userName}</span>
                    </button>
                    <span class="font-bold text-sm bg-blue-50 text-blue-700 px-2 py-1 rounded-md">${count}</span>
                </li>`;
            });
            consumoHtml += '</ul>';
        }

        // Top Descarte
        let descarteHtml = '<div class="flex flex-col items-center justify-center h-40 text-slate-400"><i class="fa-solid fa-recycle mb-2 text-2xl opacity-20"></i><span class="text-xs">Sin datos de descarte</span></div>';
        if (descarteMap.size > 0) {
            descarteHtml = '<ul class="divide-y divide-slate-100">';
            const sortedDescarte = [...descarteMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
            sortedDescarte.forEach(([userId, count], index) => {
                const user = usersMap.get(userId);
                const userName = user ? `${user.firstName} ${user.lastName}` : 'Usuario Desconocido';
                const rankColor = index < 3 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-500';

                descarteHtml += `
                <li class="py-3 flex justify-between items-center hover:bg-slate-50 transition-colors px-2 rounded-lg">
                    <button data-action="view-user-report-details" data-userid="${userId}" data-username="${userName}" data-type="descarte" class="flex items-center gap-3 text-left group w-full">
                        <span class="w-6 h-6 rounded-full ${rankColor} text-xs font-bold flex items-center justify-center">${index + 1}</span>
                        <span class="font-medium text-slate-700 group-hover:text-red-600 transition-colors text-sm">${userName}</span>
                    </button>
                    <span class="font-bold text-sm bg-red-50 text-red-700 px-2 py-1 rounded-md">${count}</span>
                </li>`;
            });
            descarteHtml += '</ul>';
        }

        // Alertas de Vencimiento
        let vencimientoReportHtml = '<div class="flex flex-col items-center justify-center h-40 text-slate-400"><i class="fa-solid fa-calendar-check mb-2 text-2xl opacity-20"></i><span class="text-xs">Todo al día</span></div>';
        if (vencimientoList.length > 0) {
            vencimientoList.sort((a, b) => a.diffDays - b.diffDays);
            vencimientoReportHtml = '<ul class="space-y-2">';
            vencimientoList.forEach(item => {
                const isExpired = item.diffDays <= 0;
                const bgClass = isExpired ? 'bg-red-50 border-red-100' : 'bg-amber-50 border-amber-100';
                const iconClass = isExpired ? 'text-red-500 fa-triangle-exclamation' : 'text-amber-500 fa-clock';
                const textClass = isExpired ? 'text-red-800' : 'text-amber-800';
                const statusText = isExpired ? `Vencido hace ${Math.abs(item.diffDays)} días` : `Vence en ${item.diffDays} días`;

                vencimientoReportHtml += `
                    <li class="p-3 rounded-lg border ${bgClass} flex items-start gap-3">
                        <i class="fa-solid ${iconClass} mt-1"></i>
                        <div>
                            <p class="text-sm font-bold ${textClass}">${item.itemName} <span class="font-normal opacity-75">(${item.talla})</span></p>
                            <p class="text-xs ${textClass} mt-0.5">${statusText}</p>
                            <p class="text-[10px] uppercase tracking-wide text-slate-500 mt-1 bg-white/50 px-1 rounded inline-block"><i class="fa-solid fa-user mr-1"></i> ${item.userName}</p>
                        </div>
                    </li>`;
            });
            vencimientoReportHtml += '</ul>';
        }

        // Guardar en caché inteligente
        dotacionHistoryCache = {
            totalAsignado: totalAsignado,
            consumoHtml: consumoHtml,
            vencimientoReportHtml: vencimientoReportHtml,
            descarteHtml: descarteHtml,
            timestamp: Date.now()
        };

        // Inyectar en el DOM si el usuario sigue en la pestaña de resumen (dashboard)
        const currentActiveFilter = document.querySelector('#dotacion-tabs-nav .active')?.dataset.statusFilter || 'resumen';
        if (currentActiveFilter === 'resumen') {
            injectDotacionHistoryData(totalAsignado, consumoHtml, vencimientoReportHtml, descarteHtml, totalStock);
        }

    } catch (error) {
        console.error("Error al cargar historial de dotación en segundo plano:", error);
        const asignadoContainer = document.getElementById('kpi-dotacion-asignado-container');
        const totalContainer = document.getElementById('kpi-dotacion-total-container');
        const consumoContainer = document.getElementById('dashboard-dotacion-consumo-container');
        const vencimientoContainer = document.getElementById('dashboard-dotacion-vencimiento-container');
        const descarteContainer = document.getElementById('dashboard-dotacion-descarte-container');

        if (asignadoContainer) asignadoContainer.innerHTML = `<span class="text-red-500 text-xs">Error</span>`;
        if (totalContainer) totalContainer.innerHTML = `<span class="text-red-500 text-xs">Error</span>`;
        if (consumoContainer) consumoContainer.innerHTML = `<p class="text-red-500 text-xs text-center py-4">Error de conexión.</p>`;
        if (vencimientoContainer) vencimientoContainer.innerHTML = `<p class="text-red-500 text-xs text-center py-4">Error de conexión.</p>`;
        if (descarteContainer) descarteContainer.innerHTML = `<p class="text-red-500 text-xs text-center py-4">Error de conexión.</p>`;
    }
}

/**
 * Inyecta los datos de historial calculados directamente en las tarjetas y listas del dashboard.
 */
function injectDotacionHistoryData(totalAsignado, consumoHtml, vencimientoReportHtml, descarteHtml, totalStock) {
    const asignadoContainer = document.getElementById('kpi-dotacion-asignado-container');
    const totalContainer = document.getElementById('kpi-dotacion-total-container');
    const consumoContainer = document.getElementById('dashboard-dotacion-consumo-container');
    const vencimientoContainer = document.getElementById('dashboard-dotacion-vencimiento-container');
    const descarteContainer = document.getElementById('dashboard-dotacion-descarte-container');

    if (asignadoContainer) {
        asignadoContainer.innerHTML = `
            <p class="text-xs font-bold text-slate-400 uppercase tracking-wider">Asignado</p>
            <p class="text-2xl font-black text-slate-800 mt-1 transition-all duration-500 ease-out">${totalAsignado}</p>
        `;
    }

    if (totalContainer) {
        totalContainer.innerHTML = `
            <p class="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Activos</p>
            <p class="text-2xl font-black mt-1 transition-all duration-500 ease-out">${totalStock + totalAsignado}</p>
        `;
    }

    if (consumoContainer) consumoContainer.innerHTML = consumoHtml;
    if (vencimientoContainer) vencimientoContainer.innerHTML = vencimientoReportHtml;
    if (descarteContainer) descarteContainer.innerHTML = descarteHtml;
}

/**
 * Renderiza el HTML estructural del dashboard de dotación instantáneamente con esqueletos de carga.
 */
function renderDotacionDashboardHTML(container, kpi, tallasHtml) {
    container.innerHTML = `
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex items-center gap-4">
                <div class="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 text-xl">
                    <i class="fa-solid fa-tags"></i>
                </div>
                <div>
                    <p class="text-xs font-bold text-slate-400 uppercase tracking-wider">Referencias</p>
                    <p class="text-2xl font-black text-slate-800">${kpi.totalTipos}</p>
                </div>
            </div>

            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex items-center gap-4">
                <div class="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 text-xl">
                    <i class="fa-solid fa-boxes-stacked"></i>
                </div>
                <div>
                    <p class="text-xs font-bold text-slate-400 uppercase tracking-wider">En Bodega</p>
                    <p class="text-2xl font-black text-slate-800">${kpi.totalStock}</p>
                </div>
            </div>

            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex items-center gap-4">
                <div class="w-12 h-12 rounded-full bg-amber-50 flex items-center justify-center text-amber-600 text-xl">
                    <i class="fa-solid fa-user-shield"></i>
                </div>
                <div id="kpi-dotacion-asignado-container" class="flex-1">
                    <p class="text-xs font-bold text-slate-400 uppercase tracking-wider">Asignado</p>
                    <div class="animate-pulse h-6 bg-slate-200 rounded w-16 mt-1"></div>
                </div>
            </div>

            <div class="bg-slate-800 p-5 rounded-xl shadow-md border border-slate-700 flex items-center gap-4 text-white">
                <div class="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center text-white text-xl">
                    <i class="fa-solid fa-layer-group"></i>
                </div>
                <div id="kpi-dotacion-total-container" class="flex-1">
                    <p class="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Activos</p>
                    <div class="animate-pulse h-6 bg-slate-700 rounded w-16 mt-1"></div>
                </div>
            </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex flex-col h-full">
                <div class="flex items-center justify-between mb-4 border-b border-slate-100 pb-2 shrink-0">
                    <h3 class="font-bold text-slate-700 flex items-center gap-2"><i class="fa-solid fa-box-open text-blue-500"></i> Más Solicitados</h3>
                </div>
                <div id="dashboard-dotacion-consumo-container" class="h-60 overflow-y-auto custom-scrollbar pr-1 grow">
                    <div class="animate-pulse space-y-3">
                        <div class="h-10 bg-slate-100 rounded-lg"></div>
                        <div class="h-10 bg-slate-100 rounded-lg"></div>
                        <div class="h-10 bg-slate-100 rounded-lg"></div>
                    </div>
                </div>
            </div>

            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex flex-col h-full">
                <div class="flex items-center justify-between mb-4 border-b border-slate-100 pb-2 shrink-0">
                    <h3 class="font-bold text-slate-700 flex items-center gap-2"><i class="fa-solid fa-bell text-amber-500"></i> Alertas de Vencimiento</h3>
                    <span class="text-[10px] bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full font-bold">Próximos 30 días</span>
                </div>
                <div id="dashboard-dotacion-vencimiento-container" class="h-60 overflow-y-auto custom-scrollbar pr-1 grow">
                    <div class="animate-pulse space-y-3">
                        <div class="h-14 bg-slate-100 rounded-lg"></div>
                        <div class="h-14 bg-slate-100 rounded-lg"></div>
                    </div>
                </div>
            </div>

            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex flex-col h-full">
                <div class="flex items-center justify-between mb-4 border-b border-slate-100 pb-2 shrink-0">
                    <h3 class="font-bold text-slate-700 flex items-center gap-2"><i class="fa-solid fa-arrow-rotate-left text-red-500"></i> Mayor Rotación (Descarte)</h3>
                </div>
                <div id="dashboard-dotacion-descarte-container" class="h-60 overflow-y-auto custom-scrollbar pr-1 grow">
                    <div class="animate-pulse space-y-3">
                        <div class="h-10 bg-slate-100 rounded-lg"></div>
                        <div class="h-10 bg-slate-100 rounded-lg"></div>
                        <div class="h-10 bg-slate-100 rounded-lg"></div>
                    </div>
                </div>
            </div>

            <div class="bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex flex-col h-full">
                <div class="flex items-center justify-between mb-4 border-b border-slate-100 pb-2 shrink-0">
                    <h3 class="font-bold text-slate-700 flex items-center gap-2"><i class="fa-solid fa-ruler text-slate-500"></i> Stock por Tallas</h3>
                </div>
                <div class="h-60 overflow-y-auto custom-scrollbar pr-1 grow">${tallasHtml}</div>
            </div>

        </div>
    `;
}

/**
 * Guarda los cambios de dotación (Crea Catálogo, Añade Stock, Registra Entrega).
 * (MEJORADO: Validaciones con Toast y manejo de errores limpio)
 */
async function handleSaveDotacion(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const type = form.dataset.type;
    const currentUser = getCurrentUser();

    const confirmBtn = document.getElementById('modal-confirm-btn');
    const submitBtn = form.querySelector('button[type="submit"]') || confirmBtn;
    
    // Helper para mostrar errores y detener la ejecución
    const showError = (msg) => {
        if (window.showToast) window.showToast(msg, "error");
        else alert(msg); // Fallback
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = submitBtn.dataset.originalText || 'Guardar';
        }
        throw new Error("Validación fallida: " + msg); // Detener ejecución silenciosamente en consola
    };

    if (submitBtn) {
        submitBtn.dataset.originalText = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Procesando...';
    }

    let userIdToRefresh = null;

    try {
        const batch = writeBatch(db);

        // --- 1. LÓGICA DE TALLAS ---
        const checkedBoxes = form.querySelectorAll('input[name="sizes_common"]:checked');
        const selectedSizes = Array.from(checkedBoxes).map(cb => cb.value);
        let tallasStr = selectedSizes.length > 0 ? selectedSizes.join(',') : (data.tallas || '');
        let tallaLegacy = 'Única';
        if (tallasStr) tallaLegacy = tallasStr.includes(',') ? 'Varios' : tallasStr;
        
        // === CASO 1: NUEVO ÍTEM ===
        if (type === 'new-dotacion-catalog-item') {
            if (!data.name && !data.itemName) showError("El nombre del ítem es obligatorio.");
            if (!data.category) showError("Selecciona una categoría.");

            const photoFile = data.photo;
            const newItemRef = doc(collection(db, "dotacionCatalog"));
            let downloadURL = null;

            if (photoFile && photoFile.size > 0) {
                if(confirmBtn) confirmBtn.textContent = 'Subiendo foto...';
                const resizedBlob = await resizeImage(photoFile, 800);
                const photoPath = `dotacion_catalog_photos/${newItemRef.id}/${photoFile.name}`;
                const snap = await uploadBytes(ref(storage, photoPath), resizedBlob);
                downloadURL = await getDownloadURL(snap.ref);
            }

            const stockMap = {};
            if (tallasStr) {
                tallasStr.split(',').forEach(s => stockMap[s.trim()] = 0);
            } else {
                stockMap['Única'] = 0;
            }

            const initialQty = parseInt(data.initialStock || 0);
            if (initialQty > 0) {
                const firstSize = tallasStr.split(',')[0] || 'Única';
                stockMap[firstSize] = initialQty;
            }

            batch.set(newItemRef, {
                itemName: data.itemName || data.name,
                reference: data.reference || '',
                category: data.category,
                talla: tallaLegacy,
                tallas: tallasStr,
                itemPhotoURL: downloadURL,
                quantityInStock: initialQty,
                minStock: parseInt(data.minStock) || 5,
                vidaUtilDias: parseInt(data.vidaUtilDias) || null,
                stock: stockMap,
                createdAt: serverTimestamp(),
                createdBy: currentUser.uid,
            });

        // === CASO 2: EDITAR ÍTEM ===
        } else if (type === 'edit-dotacion-catalog-item') {
            const itemId = data.itemId || form.dataset.id;
            if (!itemId) showError("Error interno: No se identificó el ítem a editar.");

            const itemRef = doc(db, "dotacionCatalog", itemId);
            const photoFile = data.photo;
            let downloadURL = null;

            if (photoFile && photoFile.size > 0) {
                if(confirmBtn) confirmBtn.textContent = 'Subiendo foto...';
                const resizedBlob = await resizeImage(photoFile, 800);
                const snap = await uploadBytes(ref(storage, `dotacion_catalog_photos/${itemId}/${photoFile.name}`), resizedBlob);
                downloadURL = await getDownloadURL(snap.ref);
            }

            const updateData = {
                itemName: data.itemName || data.name,
                reference: data.reference || '',
                category: data.category,
                talla: tallaLegacy,
                tallas: tallasStr,
                vidaUtilDias: parseInt(data.vidaUtilDias) || null,
                minStock: parseInt(data.minStock) || 5,
                updatedAt: serverTimestamp(),
                updatedBy: currentUser.uid,
            };
            if (downloadURL) updateData.itemPhotoURL = downloadURL;

            batch.update(itemRef, updateData);

        // === CASO 3: AÑADIR STOCK ===
        } else if (type === 'add-dotacion-stock') {
            const itemId = data.itemId;
            const quantity = parseInt(data.quantity);
            const targetSize = data.targetSize;

            if (!itemId) showError("Error interno: Ítem no identificado.");
            if (!quantity || quantity <= 0) showError("Ingresa una cantidad válida mayor a 0.");
            if (!targetSize) showError("Selecciona la talla o variante a la que añadirás stock.");

            const itemRef = doc(db, "dotacionCatalog", itemId);
            
            const updatePayload = {
                quantityInStock: increment(quantity),
                [`stock.${targetSize}`]: increment(quantity)
            };
            batch.update(itemRef, updatePayload);

            const historyRef = doc(collection(db, "dotacionHistory"));
            batch.set(historyRef, {
                action: 'stock_added',
                itemId: itemId,
                itemName: data.itemName,
                talla: targetSize,
                quantity: quantity,
                adminId: currentUser.uid,
                timestamp: serverTimestamp(),
                purchaseCost: parseFloat((data.purchaseCost || '0').replace(/[$. ]/g, '')) || 0,
            });

        // === CASO 4: ENTREGAR DOTACIÓN ===
        } else if (type === 'register-dotacion-delivery') {
            const itemId = data.itemId;
            const quantity = parseInt(data.quantity);
            const assigneeId = data.assignedTo;
            const assignPhotoFile = data.assignPhoto;
            const deliveryTalla = data.talla; // Viene del select 'talla' en el modal

            // --- VALIDACIONES ESPECÍFICAS PARA EL USUARIO ---
            if (!assigneeId) showError("Por favor selecciona un colaborador.");
            if (!deliveryTalla) showError("Debes seleccionar qué talla vas a entregar.");
            if (!quantity || quantity <= 0) showError("La cantidad debe ser al menos 1.");
            
            // Validar Foto
            if (!assignPhotoFile || assignPhotoFile.size === 0) {
                showError("Es obligatorio subir una foto de evidencia (o firma).");
            }

            if (!itemId) showError("Error de sistema: ID de ítem perdido.");

            // Validación de ítem activo
            const q = query(collection(db, "dotacionHistory"), where("action", "==", "asignada"), where("userId", "==", assigneeId), where("itemId", "==", itemId), where("status", "==", "activo"));
            const activeItemsSnap = await getDocs(q);
            if (!activeItemsSnap.empty) {
                showError(`Este colaborador ya tiene un(a) "${data.itemName}" activo. Debe devolverlo antes de recibir uno nuevo.`);
            }

            const itemRef = doc(db, "dotacionCatalog", itemId);
            
            if(confirmBtn) confirmBtn.textContent = 'Subiendo evidencia...';
            const resizedBlob = await resizeImage(assignPhotoFile, 800);
            const photoPath = `dotacion_deliveries/${itemId}/${Date.now()}_${assignPhotoFile.name}`;
            const snap = await uploadBytes(ref(storage, photoPath), resizedBlob);
            const deliveryPhotoURL = await getDownloadURL(snap.ref);

            const stockUpdate = { quantityInStock: increment(-quantity) };
            if (deliveryTalla && deliveryTalla !== 'Varios' && deliveryTalla !== 'N/A') {
                 stockUpdate[`stock.${deliveryTalla}`] = increment(-quantity);
            }
            batch.update(itemRef, stockUpdate);

            const historyRef = doc(collection(db, "dotacionHistory"));
            batch.set(historyRef, {
                action: 'asignada',
                status: 'activo',
                itemId: itemId,
                itemName: data.itemName,
                talla: deliveryTalla,
                quantity: quantity,
                userId: assigneeId,
                adminId: currentUser.uid,
                timestamp: serverTimestamp(),
                fechaEntrega: data.fechaEntrega,
                deliveryPhotoURL: deliveryPhotoURL,
                serialNumber: data.serialNumber || null
            });

            safeSendNotification(assigneeId, 'Dotación', `Recibiste: ${quantity}x ${data.itemName}`, 'dotacion');

// === CASO 5: DEVOLUCIÓN (Blindado) ===
        } else if (type === 'return-dotacion-options') {
            const historyId = form.dataset.id;
            const returnPhotoFile = data.returnPhoto;
            
            const targetItemId = data.itemId || data.itemid;

            if (!targetItemId) showError("Error interno: ID del ítem no encontrado.");
            if (!data.returnType) showError("Selecciona qué hacer con el ítem.");
            if (!returnPhotoFile || returnPhotoFile.size === 0) showError("La foto es obligatoria.");

            const historyRef = doc(db, "dotacionHistory", historyId);
            const historyDoc = await getDoc(historyRef);
            if (!historyDoc.exists()) showError("Registro no encontrado.");
            
            const historyData = historyDoc.data();
            userIdToRefresh = historyData.userId;

            // --- CORRECCIÓN DE SEGURIDAD PARA itemName ---
            // Intentamos leer del form, si falla, leemos de la BD, si falla, ponemos texto genérico.
            const finalItemName = data.itemName || historyData.itemName || 'Ítem de Dotación';
            // ----------------------------------------------

            if(confirmBtn) confirmBtn.textContent = 'Subiendo foto...';
            const resizedBlob = await resizeImage(returnPhotoFile, 800);
            
            const photoPath = `dotacion_returns/${targetItemId}/${Date.now()}_${returnPhotoFile.name}`;
            const snap = await uploadBytes(ref(storage, photoPath), resizedBlob);
            const downloadURL = await getDownloadURL(snap.ref);

            if (data.returnType === 'descarte') {
                // Usamos finalItemName
                await logDotacionDescarte(batch, historyRef, targetItemId, finalItemName, currentUser.uid, userIdToRefresh, downloadURL, data.observaciones);
            } else if (data.returnType === 'stock') {
                // Usamos finalItemName
                await logDotacionReturnToStock(batch, historyRef, targetItemId, finalItemName, currentUser.uid, userIdToRefresh, downloadURL, data.observaciones, historyData.talla);
            }
        }

        dotacionHistoryCache = null; // Invalida el caché de historial de dotación
        await batch.commit();

        if (userIdToRefresh) loadDotacionAsignaciones(userIdToRefresh);
        else loadDotacionView();

        closeMainModalCallback();
        if (window.showToast) window.showToast("Operación exitosa.", "success");

    } catch (error) {
        // Si el error empieza con "Validación fallida", ya mostramos el toast arriba, solo logueamos en silencio
        if (!error.message.startsWith("Validación fallida")) {
            console.error("Error dotación:", error);
            if (window.showToast) window.showToast("Error del sistema: " + error.message, "error");
            else alert("Error del sistema: " + error.message);
        }
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = submitBtn.dataset.originalText || 'Guardar';
        }
    }
}

/**
 * Marca un ítem como devuelto (descarte) y añade log.
 * (Lógica movida desde la antigua handleReturnDotacionItem)
 * @param {WriteBatch} batch - El batch de Firestore
 * @param {DocumentReference} historyRef - Referencia al historial de entrega
 * @param {string} itemId - ID del ítem en el catálogo
 * @param {string} itemName - Nombre del ítem
 * @param {string} adminId - ID del admin que registra
 * @param {string} userId - ID del empleado que devuelve
 * @param {string} returnPhotoURL - (NUEVO) URL de la foto de devolución
 * @param {string} observaciones - (NUEVO) Observaciones de la devolución
 */
async function logDotacionDescarte(batch, historyRef, itemId, itemName, adminId, userId, returnPhotoURL, observaciones) {
    // 1. Actualiza el estado del registro de entrega
    batch.update(historyRef, {
        status: 'devuelto',
        returnedAt: serverTimestamp(),
        returnedBy: adminId,
        returnPhotoURL: returnPhotoURL || null, // <-- AÑADIDO
        returnNotes: observaciones || ''      // <-- AÑADIDO
    });

    // 2. Añadir un log al historial del CATÁLOGO
    const catalogHistoryRef = doc(collection(db, "dotacionHistory"));
    const userName = getUsersMap().get(userId)?.firstName || 'Usuario';

    batch.set(catalogHistoryRef, {
        action: 'devuelto', // Acción de "devuelto"
        itemId: itemId,
        itemName: itemName,
        quantity: 1, // Asumimos 1
        adminId: adminId,
        notes: observaciones || `Devolución (Descarte) de ${userName}`, // <-- MODIFICADO
        timestamp: serverTimestamp(),
        returnPhotoURL: returnPhotoURL || null // <-- AÑADIDO
    });
}

/**
 * Marca un ítem como devuelto Y lo regresa al stock.
 * @param {WriteBatch} batch - El batch de Firestore
 * @param {DocumentReference} historyRef - Referencia al historial de entrega
 * @param {string} itemId - ID del ítem en el catálogo
 * @param {string} itemName - Nombre del ítem
 * @param {string} adminId - ID del admin que registra
 * @param {string} userId - ID del empleado que devuelve
 * @param {string} returnPhotoURL - (NUEVO) URL de la foto de devolución
 * @param {string} observaciones - (NUEVO) Observaciones de la devolución
 */
async function logDotacionReturnToStock(batch, historyRef, itemId, itemName, adminId, userId, returnPhotoURL, observaciones, talla) {
    // 1. Actualiza el estado del registro de entrega (Usuario)
    batch.update(historyRef, {
        status: 'devuelto_stock',
        returnedAt: serverTimestamp(),
        returnedBy: adminId,
        returnPhotoURL: returnPhotoURL || null,
        returnNotes: observaciones || ''
    });

    // 2. Añadir un log al historial global (Catálogo)
    const catalogHistoryRef = doc(collection(db, "dotacionHistory"));
    const userName = getUsersMap().get(userId)?.firstName || 'Usuario';

    batch.set(catalogHistoryRef, {
        action: 'stock_return',
        itemId: itemId,
        itemName: itemName,
        quantity: 1,
        talla: talla, // Guardamos qué talla reingresó
        adminId: adminId,
        notes: observaciones || `Reingreso de ${userName}`,
        timestamp: serverTimestamp(),
        returnPhotoURL: returnPhotoURL || null
    });

    // 3. Incrementar el stock en el catálogo
    const catalogRef = doc(db, "dotacionCatalog", itemId);
    
    const updates = { quantityInStock: increment(1) };
    
    // Si tenemos una talla válida y no es "Varios", sumamos a esa talla específica
    if(talla && talla !== 'Varios' && talla !== 'N/A') {
        updates[`stock.${talla}`] = increment(1);
    }

    batch.update(catalogRef, updates);
}

/**
 * Crea la tarjeta para la vista "Detalle de Empleado" (Nivel 2).
 * Muestra el ESTADO de un ítem de catálogo para un empleado.
 * (Con lógica de vencimiento, botones corregidos y foto de entrega)
 * @param {object} catalogItem - El ítem del catálogo (ej. "Casco").
 * @param {object} historySummary - El historial resumido de ese ítem para el empleado.
 * @param {string} userId - El ID del empleado.
 * @param {string} role - El rol del usuario actual.
 * @returns {HTMLElement} - El elemento div de la tarjeta.
 */
function createDotacionDetailCard(catalogItem, historySummary, userId, role) {
    const card = document.createElement('div');
    const canAdmin = canManageDotacion(role);

    // --- LÓGICA VISUAL DE ESTADO ---
    let statusColor = 'border-slate-200'; // Borde por defecto
    let statusBg = 'bg-white';
    let statusIcon = '<i class="fa-solid fa-circle-check text-slate-300"></i>';
    let statusText = 'Inactivo';
    let statusBadgeClass = 'bg-slate-100 text-slate-500';

    // Datos
    const vidaUtilDias = catalogItem.vidaUtilDias;
    const lastDeliveryDateStr = historySummary.lastDeliveryDate;
    let durationText = "---";

    if (historySummary.status === 'activo') {
        // Estado: ACTIVO (En poder del empleado)
        statusColor = 'border-l-4 border-l-blue-500 border-y border-r border-slate-200';
        statusIcon = '<i class="fa-solid fa-shirt text-blue-500"></i>';
        statusText = 'En Uso';
        statusBadgeClass = 'bg-blue-50 text-blue-700 border-blue-100';

        if (lastDeliveryDateStr) {
            const lastDate = new Date(lastDeliveryDateStr + 'T00:00:00');
            const today = new Date();
            const diffTime = Math.abs(today - lastDate);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            durationText = `${diffDays} días`;

            // Verificar Vencimiento
            if (vidaUtilDias) {
                const expirationDate = new Date(lastDate.getTime());
                expirationDate.setDate(expirationDate.getDate() + vidaUtilDias);
                const daysLeft = Math.ceil((expirationDate - today) / (1000 * 60 * 60 * 24));

                if (daysLeft <= 0) {
                    statusColor = 'border-l-4 border-l-red-500 border-y border-r border-red-100 bg-red-50/30';
                    statusText = 'Vencido';
                    statusBadgeClass = 'bg-red-100 text-red-700 border-red-200 font-bold';
                    durationText = `<span class="text-red-600 font-bold">Venció hace ${Math.abs(daysLeft)} días</span>`;
                } else if (daysLeft <= 30) {
                    statusColor = 'border-l-4 border-l-amber-500 border-y border-r border-amber-100 bg-amber-50/30';
                    statusText = 'Vence Pronto';
                    statusBadgeClass = 'bg-amber-100 text-amber-700 border-amber-200 font-bold';
                    durationText = `<span class="text-amber-600 font-bold">Quedan ${daysLeft} días</span>`;
                }
            }
        }
    } else if (historySummary.status === 'devuelto' || historySummary.status === 'devuelto_stock') {
        // Estado: DEVUELTO
        statusColor = 'border border-slate-200 bg-slate-50 opacity-75';
        statusIcon = '<i class="fa-solid fa-rotate-left text-slate-400"></i>';
        statusText = 'Devuelto';
        statusBadgeClass = 'bg-slate-200 text-slate-600';
    } else {
        // Estado: NUNCA ENTREGADO
        statusColor = 'border border-dashed border-slate-300';
        statusText = 'No Asignado';
    }

    card.className = `rounded-xl shadow-sm overflow-hidden flex flex-col relative ${statusColor} ${statusBg}`;

    // Botón de acción principal (Devolución)
    let actionButton = '';
    if (canAdmin && historySummary.status === 'activo' && historySummary.lastHistoryId) {
        actionButton = `
            <button data-action="return-dotacion-item" 
                    data-lasthistoryid="${historySummary.lastHistoryId}" 
                    data-itemname="${catalogItem.itemName}"
                    data-itemid="${catalogItem.id}"
                    class="w-full mt-3 bg-white border border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300 text-xs font-bold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-2">
                <i class="fa-solid fa-arrow-right-from-bracket"></i> Registrar Devolución
            </button>`;
    }

    // Link a Foto de Entrega
    let photoLink = '';
    if (historySummary.deliveryPhotoURL) {
        photoLink = `
            <button data-action="view-dotacion-delivery-image" data-photourl="${historySummary.deliveryPhotoURL}" class="text-xs text-blue-500 hover:text-blue-700 hover:underline flex items-center gap-1 mt-1">
                <i class="fa-solid fa-paperclip"></i> Ver constancia entrega
            </button>`;
    }

    card.innerHTML = `
        <div class="p-4 flex gap-4">
            <div class="w-16 h-16 flex-shrink-0 bg-white rounded-lg border border-slate-100 p-1 shadow-sm">
                <img src="${catalogItem.itemPhotoURL || 'https://via.placeholder.com/100'}" class="w-full h-full object-contain rounded">
            </div>

            <div class="flex-grow min-w-0">
                <div class="flex justify-between items-start">
                    <h4 class="font-bold text-slate-800 text-sm truncate pr-2" title="${catalogItem.itemName}">${catalogItem.itemName}</h4>
                    <span class="text-[10px] px-2 py-0.5 rounded-full border ${statusBadgeClass} whitespace-nowrap">${statusText}</span>
                </div>
                
                <p class="text-xs text-slate-500 mt-0.5 mb-2">Ref: ${catalogItem.reference || '---'} | Talla: <strong>${catalogItem.talla || 'U'}</strong></p>
                
                <div class="flex items-center gap-4 text-xs text-slate-600 bg-white/50 p-1.5 rounded border border-slate-100/50">
                    <div title="Total entregado históricamente">
                        <i class="fa-solid fa-boxes-packing text-slate-400 mr-1"></i> <span class="font-bold">${historySummary.totalConsumido}</span>
                    </div>
                    <div title="Tiempo de uso actual">
                        <i class="fa-regular fa-clock text-slate-400 mr-1"></i> ${durationText}
                    </div>
                </div>
                
                ${photoLink}
            </div>
        </div>

        <div class="px-4 pb-4 pt-0 mt-auto">
             ${actionButton}
             <button data-action="view-item-detail-history" 
                    data-itemid="${catalogItem.id}" 
                    data-itemname="${catalogItem.itemName}" 
                    data-talla="${catalogItem.talla || 'N/A'}" 
                    data-userid="${userId}"
                    class="w-full mt-2 text-xs text-slate-500 hover:text-slate-800 font-medium flex items-center justify-center gap-1 transition-colors">
                <i class="fa-solid fa-history"></i> Ver historial completo
            </button>
        </div>
    `;

    return card;
}

/**
 * Muestra el historial de un ÍTEM DE CATÁLOGO (Diseño Moderno).
 */
async function handleViewDotacionHistory(itemId, itemName, itemTalla, userId = null) {
    const modal = document.getElementById('tool-history-modal'); 
    const title = document.getElementById('tool-history-title');
    const body = document.getElementById('tool-history-body');

    if (!modal || !title || !body) return;

    const usersMap = getUsersMap();
    let modalTitle = `Historial: ${itemName} (${itemTalla || 'U'})`;
    if (userId) {
        const userName = usersMap.get(userId)?.firstName || 'Empleado';
        modalTitle += ` - ${userName}`;
    }
    title.textContent = modalTitle;
    title.className = "text-lg font-bold text-slate-800 truncate pr-8"; // Estilo título

    body.innerHTML = '<div class="py-12 text-center"><div class="loader mx-auto"></div><p class="text-xs text-gray-400 mt-2">Consultando movimientos...</p></div>';
    modal.style.display = 'flex';

    try {
        // Consulta (Igual que antes)
        const historyQuery = userId ?
            query(collection(db, "dotacionHistory"), where("itemId", "==", itemId), where("userId", "==", userId), orderBy("timestamp", "desc")) :
            query(collection(db, "dotacionHistory"), where("itemId", "==", itemId), orderBy("timestamp", "desc"));
            
        const historySnapshot = await getDocs(historyQuery);

        body.innerHTML = ''; 

        if (historySnapshot.empty) {
            body.innerHTML = `
                <div class="flex flex-col items-center justify-center h-full py-10 text-gray-400">
                    <i class="fa-solid fa-box-open text-4xl mb-3 opacity-20"></i>
                    <p class="text-sm font-medium">No hay movimientos registrados.</p>
                </div>`;
            return;
        }

        // Construir Timeline
        let html = `<div class="border-l-2 border-slate-200 ml-4 space-y-6 py-2">`;

        historySnapshot.forEach(doc => {
            const entry = doc.data();
            const date = entry.timestamp ? entry.timestamp.toDate() : new Date();
            const dateStr = date.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: '2-digit' });
            const timeStr = date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
            
            const adminName = usersMap.get(entry.adminId)?.firstName || 'Sistema';
            let content = '';
            let icon = 'fa-circle';
            let colorClass = 'bg-gray-400'; // Punto de la línea

            // Renderizado según tipo de acción
            if (entry.action === 'asignada') {
                const targetUser = usersMap.get(entry.userId);
                const userName = targetUser ? `${targetUser.firstName} ${targetUser.lastName}` : 'Usuario';
                icon = 'fa-user-check';
                colorClass = 'bg-cyan-500';
                
                content = `
                    <div class="flex justify-between items-start">
                        <h4 class="font-bold text-cyan-800 text-sm">Entrega a: ${userName}</h4>
                        <span class="text-[10px] font-mono text-slate-400">${timeStr}</span>
                    </div>
                    <p class="text-xs text-slate-600 mt-1">Cantidad: <strong>${entry.quantity}</strong></p>
                    ${entry.deliveryPhotoURL ? `<button data-action="view-dotacion-delivery-image" data-photourl="${entry.deliveryPhotoURL}" class="text-[10px] text-blue-500 hover:underline mt-1 flex items-center gap-1"><i class="fa-solid fa-image"></i> Ver Evidencia</button>` : ''}
                `;

            } else if (entry.action === 'stock_added') {
                icon = 'fa-plus';
                colorClass = 'bg-emerald-500';
                content = `
                    <div class="flex justify-between items-start">
                        <h4 class="font-bold text-emerald-700 text-sm">Entrada de Stock</h4>
                        <span class="text-[10px] font-mono text-slate-400">${timeStr}</span>
                    </div>
                    <p class="text-xs text-slate-600 mt-1">Cantidad: <strong>+${entry.quantity}</strong></p>
                `;

            } else if (entry.action === 'devuelto') { // Descarte
                icon = 'fa-trash-arrow-up';
                colorClass = 'bg-red-500';
                content = `
                    <div class="flex justify-between items-start">
                        <h4 class="font-bold text-red-700 text-sm">Devolución (Descarte)</h4>
                        <span class="text-[10px] font-mono text-slate-400">${timeStr}</span>
                    </div>
                    <p class="text-xs text-slate-600 mt-1 italic">"${entry.notes || 'Sin observación'}"</p>
                    ${entry.returnPhotoURL ? `<button data-action="view-dotacion-item-image" data-photourl="${entry.returnPhotoURL}" class="text-[10px] text-blue-500 hover:underline mt-1 flex items-center gap-1"><i class="fa-solid fa-image"></i> Ver Estado</button>` : ''}
                `;

            } else if (entry.action === 'stock_return') { // Retorno
                icon = 'fa-rotate-left';
                colorClass = 'bg-blue-500';
                content = `
                    <div class="flex justify-between items-start">
                        <h4 class="font-bold text-blue-700 text-sm">Reingreso a Stock</h4>
                        <span class="text-[10px] font-mono text-slate-400">${timeStr}</span>
                    </div>
                    <p class="text-xs text-slate-600 mt-1 italic">"${entry.notes || 'Reutilizable'}"</p>
                `;
            }

            html += `
                <div class="relative pl-6">
                    <div class="absolute -left-[9px] top-0 w-4 h-4 rounded-full border-2 border-white shadow-sm ${colorClass} flex items-center justify-center text-[8px] text-white">
                        <i class="fa-solid ${icon}"></i>
                    </div>
                    <div class="bg-white p-3 rounded-lg border border-slate-100 shadow-sm hover:shadow-md transition-shadow">
                        <p class="text-[10px] text-slate-400 font-bold uppercase mb-1">${dateStr}</p>
                        ${content}
                        <p class="text-[9px] text-slate-300 mt-2 text-right">Reg: ${adminName}</p>
                    </div>
                </div>
            `;
        });

        html += `</div>`;
        body.innerHTML = html;

    } catch (error) {
        console.error("Error historial dotacion:", error);
        body.innerHTML = '<p class="text-red-500 text-center text-sm">Error al cargar datos.</p>';
    }
}

/**
 * Puebla la lista de usuarios en el filtro de asignación de dotación.
 * Debe ser llamada por app.js DESPUÉS de que el usersMap esté listo o al cargar la vista.
 */
export function updateDotacionFilterOptions(usersMap) {
    if (!dotacionAssigneeChoices) {
        return;
    }

    const map = usersMap || (typeof getUsersMap === 'function' ? getUsersMap() : null);
    if (!map || map.size === 0) return;

    const currentVal = dotacionAssigneeChoices.getValue(true) || 'all';

    // 1. Generar opciones de usuario
    const userOptions = [
        { value: 'all', label: 'Todos los Empleados', selected: currentVal === 'all' },
        ...Array.from(map.entries())
            .filter(([id, user]) =>
                user && user.status === 'active' &&
                id.toLowerCase() !== 'all' &&
                (user.firstName || '').toLowerCase() !== 'all'
            )
            .sort((a, b) => (a[1].firstName || '').localeCompare(b[1].firstName || ''))
            .map(([id, user]) => ({
                value: id,
                label: `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Sin Nombre',
                selected: currentVal === id
            }))
    ];

    // 2. Reemplazar limpiamente las opciones
    try {
        dotacionAssigneeChoices.clearChoices();
        dotacionAssigneeChoices.setChoices(userOptions, 'value', 'label', true);
        if (currentVal && currentVal !== 'all') {
            dotacionAssigneeChoices.setChoiceByValue(currentVal);
        } else {
            dotacionAssigneeChoices.setChoiceByValue('all');
        }
    } catch (e) {
        console.warn("Error actualizando opciones en dotacionAssigneeChoices:", e);
    }
}

/**
 * (NUEVA FUNCIÓN)
 * Abre un modal (Nivel 2) que muestra el desglose de ítems para un usuario.
 * @param {string} userId - El ID del usuario.
 * @param {string} userName - El nombre del usuario.
 * @param {string} type - 'consumo' o 'descarte'.
 */
async function openUserReportModal(userId, userName, type) {
    // Reutilizamos el modal de historial de herramientas/dotación
    const modal = document.getElementById('tool-history-modal');
    const titleEl = document.getElementById('tool-history-title');
    const bodyEl = document.getElementById('tool-history-body');

    if (!modal || !titleEl || !bodyEl) return;

    // 1. Definir la acción a buscar y el título
    const action = (type === 'consumo') ? 'asignada' : 'devuelto';
    const title = (type === 'consumo') ? 'Reporte de Consumo' : 'Reporte de Descarte';

    titleEl.textContent = `${title} de: ${userName}`;
    bodyEl.innerHTML = '<p class="text-gray-500 text-center">Cargando reporte...</p>';
    modal.style.display = 'flex';

    try {
        // 2. Consultar el historial del usuario filtrando por la acción
        const historyQuery = query(
            collection(db, "dotacionHistory"),
            where("userId", "==", userId),
            where("action", "==", action)
        );
        const snapshot = await getDocs(historyQuery);

        if (snapshot.empty) {
            bodyEl.innerHTML = '<p class="text-gray-500 text-center">No hay registros para este reporte.</p>';
            return;
        }

        // 3. Agrupar los resultados por ítem
        const itemMap = new Map();
        snapshot.forEach(doc => {
            const entry = doc.data();
            const key = entry.itemId;
            if (!key) return; // Ignorar si no hay itemId

            if (!itemMap.has(key)) {
                itemMap.set(key, {
                    count: 0,
                    itemName: entry.itemName || 'Ítem desconocido',
                    talla: entry.talla || 'N/A', // Usamos la primera talla que encontramos
                    itemId: key
                });
            }
            // Sumamos la cantidad (generalmente 1, pero por si acaso)
            itemMap.get(key).count += (entry.quantity || 0);
        });

        // 4. Renderizar la lista (Nivel 2)
        bodyEl.innerHTML = '<ul class="divide-y divide-gray-200"></ul>';
        const listEl = bodyEl.querySelector('ul');

        // Ordenar por los más consumidos/descartados
        const sortedItems = [...itemMap.values()].sort((a, b) => b.count - a.count);

        sortedItems.forEach(item => {
            const li = document.createElement('li');
            li.className = "py-3 px-2 flex justify-between items-center";

            // Este botón nos lleva al Nivel 3 (reutiliza la acción existente)
            li.innerHTML = `
                <button class="text-left" 
                        data-action="view-dotacion-catalog-history" 
                        data-itemid="${item.itemId}" 
                        data-itemname="${item.itemName}" 
                        data-talla="${item.talla}" 
                        data-userid="${userId}"
                        title="Ver historial detallado de este ítem para ${userName}"
                        >
                    <p class="font-medium text-blue-600 hover:underline">${item.itemName}</p>
                    <p class="text-sm text-gray-500">Talla (referencia): ${item.talla}</p>
                </button>
                <span class="font-bold text-lg ${type === 'consumo' ? 'text-blue-600' : 'text-red-600'}">${item.count}</span>
            `;
            listEl.appendChild(li);
        });

    } catch (error) {
        console.error("Error al generar reporte de usuario:", error);
        bodyEl.innerHTML = '<p class="text-red-500 text-center">Error al cargar el reporte.</p>';
    }
}

/**
 * Convierte un array de objetos a un string CSV.
 * @param {Array<Object>} data - Los datos a convertir.
 * @param {Array<string>} headers - Un array con los nombres de las columnas.
 * @returns {string} El contenido completo del CSV como string.
 */
function convertToCSV(data, headers) {
    // Mapea los nombres de cabecera a las claves (si son diferentes, pero aquí son iguales)
    const headerKeys = headers;

    const headerRow = headers.join(',');
    const rows = data.map(obj => {
        return headerKeys.map(key => {
            let value = obj[key] === null || obj[key] === undefined ? '' : String(obj[key]);
            value = value.replace(/"/g, '""'); // Escapa comillas dobles
            if (value.includes(',')) {
                value = `"${value}"`; // Envuelve en comillas si contiene comas
            }
            return value;
        }).join(',');
    });
    return [headerRow, ...rows].join('\n');
}

/**
 * Dispara la descarga de un archivo CSV en el navegador.
 * @param {string} csvContent - El contenido del archivo CSV.
 * @param {string} filename - El nombre del archivo (ej. "reporte.csv").
 */
function downloadCSV(csvContent, filename) {
    // Añadimos el BOM para asegurar que Excel reconozca el UTF-8 (acentos)
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');

    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}
// --- FIN: NUEVAS FUNCIONES HELPER PARA CSV ---

// --- INICIO: NUEVAS FUNCIONES DE EXPORTACIÓN ---

/**
 * Obtiene los datos del inventario de dotación, aplicando los filtros actuales
 * de la interfaz de usuario (búsqueda y categoría).
 * @returns {Promise<Array<Object>>} Una promesa que resuelve a un array de ítems filtrados.
 */
async function getFilteredInventarioData() {
    // 1. Obtener filtros actuales (igual que en loadDotacionCatalog)
    const searchTerm = document.getElementById('dotacion-search-input').value.toLowerCase();
    const categoryFilter = (dotacionCategoryChoices && dotacionCategoryChoices.getValue(true)) ? dotacionCategoryChoices.getValue(true) : 'all';

    // 2. Obtener TODOS los datos del catálogo
    let dotacionQuery = query(collection(db, "dotacionCatalog"), orderBy("itemName"));
    const snapshot = await getDocs(dotacionQuery);
    let items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 3. Aplicar filtros de JS (lógica idéntica a loadDotacionCatalog)
    if (searchTerm) {
        items = items.filter(item =>
            item.itemName.toLowerCase().includes(searchTerm) ||
            (item.reference && item.reference.toLowerCase().includes(searchTerm))
        );
    }
    if (categoryFilter !== 'all') {
        items = items.filter(item => item.category === categoryFilter);
    }

    return items;
}

/**
 * Exporta la vista actual del INVENTARIO a CSV.
 */
async function exportInventarioCSV() {
    // Asumimos que 'loadingOverlay' es accesible globalmente desde app.js
    const loadingOverlay = document.getElementById('loading-overlay');
    if (loadingOverlay) loadingOverlay.classList.remove('hidden');

    try {
        const items = await getFilteredInventarioData();

        if (items.length === 0) {
            alert("No hay datos para exportar con los filtros actuales.");
            return;
        }

        // 4. Formatear para CSV
        const headers = ['itemName', 'reference', 'category', 'talla', 'quantityInStock', 'vidaUtilDias'];
        // Mapeamos los datos a los nombres de las cabeceras
        const dataToExport = items.map(item => ({
            itemName: item.itemName || '',
            reference: item.reference || '',
            category: item.category || '',
            talla: item.talla || 'N/A',
            quantityInStock: item.quantityInStock || 0,
            vidaUtilDias: item.vidaUtilDias || 'N/A'
        }));

        const csvContent = convertToCSV(dataToExport, headers);
        downloadCSV(csvContent, 'Reporte_Inventario_Dotacion.csv');

    } catch (error) {
        console.error("Error al exportar inventario CSV:", error);
        alert("No se pudo generar el reporte CSV: " + error.message);
    } finally {
        if (loadingOverlay) loadingOverlay.classList.add('hidden');
    }
}

/**
 * Exporta la vista actual del INVENTARIO a PDF.
 * (VERSIÓN MEJORADA con filtros y cabecera)
 */
async function exportInventarioPDF() {
    const loadingOverlay = document.getElementById('loading-overlay');
    if (loadingOverlay) loadingOverlay.classList.remove('hidden');

    try {
        if (window.ensurePDF) {
            await window.ensurePDF();
        }
        // Verificamos que jsPDF y autoTable estén cargados (como en app.js)
        const { jsPDF } = window.jspdf;
        if (!jsPDF || !jsPDF.API.autoTable) {
            throw new Error("La librería jsPDF o jsPDF-AutoTable no está cargada.");
        }
        const doc = new jsPDF();

        const items = await getFilteredInventarioData();

        if (items.length === 0) {
            alert("No hay datos para exportar con los filtros actuales.");
            return;
        }

        // 4. Formatear para PDF AutoTable
        const head = [['Ítem', 'Referencia', 'Categoría', 'Talla', 'Stock', 'Vida Útil (Días)']];
        const body = items.map(item => [
            item.itemName || '',
            item.reference || '',
            item.category || '',
            item.talla || 'N/A',
            item.quantityInStock || 0,
            item.vidaUtilDias || 'N/A'
        ]);

        // --- INICIO DE MODIFICACIÓN (Añadir cabecera) ---
        const categoryFilter = (dotacionCategoryChoices && dotacionCategoryChoices.getValue(true)) ? dotacionCategoryChoices.getValue(true) : 'all';
        const searchTerm = document.getElementById('dotacion-search-input').value || 'Ninguna';
        const fecha = new Date().toLocaleDateString('es-CO');

        doc.setFontSize(18);
        doc.text("Reporte de Inventario de Dotación", 14, 22);

        doc.setFontSize(11);
        doc.setTextColor(100);
        doc.text(`Fecha de Reporte: ${fecha}`, 14, 30);

        doc.setFontSize(12);
        doc.setTextColor(0);
        doc.text("Filtros Aplicados:", 14, 40);
        doc.setFontSize(10);
        doc.setTextColor(50);
        doc.text(`- Categoría: ${categoryFilter}`, 14, 46);
        doc.text(`- Búsqueda: ${searchTerm}`, 14, 52);

        doc.autoTable({
            startY: 60, // Ajustamos la posición inicial
            // --- FIN DE MODIFICACIÓN ---
            head: head,
            body: body,
            theme: 'grid',
            headStyles: { fillColor: [41, 128, 185] }, // Azul
        });

        doc.save('Reporte_Inventario_Dotacion.pdf');

    } catch (error) {
        console.error("Error al exportar inventario PDF:", error);
        alert("No se pudo generar el PDF: " + error.message);
    } finally {
        if (loadingOverlay) loadingOverlay.classList.add('hidden');
    }
}
// --- FIN: NUEVAS FUNCIONES DE EXPORTACIÓN ---

/**
 * Obtiene los datos del resumen de asignaciones (Nivel 1).
 * @returns {Promise<Array<Object>>} Datos de asignación por usuario.
 */
async function getAsignacionesSummaryData() {
    const usersMap = getUsersMap();

    // Consulta (idéntica a la de loadDotacionAsignaciones Nivel 1)
    let historyQuery = query(collection(db, "dotacionHistory"), where("action", "==", "asignada"));
    const snapshot = await getDocs(historyQuery);

    const summaryMap = new Map();
    snapshot.forEach(doc => {
        const entry = doc.data();
        if (entry.userId) {
            const current = summaryMap.get(entry.userId) || { count: 0 };
            current.count += (entry.quantity || 0);
            summaryMap.set(entry.userId, current);
        }
    });

    if (summaryMap.size === 0) return [];

    // Formatear los datos para exportar
    const dataToExport = [];
    summaryMap.forEach((data, userId) => {
        const user = usersMap.get(userId);
        const userName = user ? `${user.firstName} ${user.lastName}` : 'Usuario Desconocido';
        dataToExport.push({
            Empleado: userName,
            TotalAsignado: data.count
        });
    });

    // Ordenar por nombre de empleado
    return dataToExport.sort((a, b) => a.Empleado.localeCompare(b.Empleado));
}

/**
 * Exporta el Resumen de Asignaciones a CSV.
 */
async function exportAsignacionesCSV() {
    const loadingOverlay = document.getElementById('loading-overlay');
    if (loadingOverlay) loadingOverlay.classList.remove('hidden');
    try {
        const data = await getAsignacionesSummaryData();
        if (data.length === 0) {
            alert("No hay datos de asignaciones para exportar.");
            return;
        }

        const headers = ['Empleado', 'TotalAsignado'];
        const csvContent = convertToCSV(data, headers); // Reutiliza la función helper
        downloadCSV(csvContent, 'Reporte_Asignaciones_Dotacion.csv'); // Reutiliza la función helper

    } catch (error) {
        console.error("Error al exportar asignaciones CSV:", error);
    } finally {
        if (loadingOverlay) loadingOverlay.classList.add('hidden');
    }
}

/**
 * Exporta el Resumen de Asignaciones a PDF.
 */
async function exportAsignacionesPDF() {
    const loadingOverlay = document.getElementById('loading-overlay');
    if (loadingOverlay) loadingOverlay.classList.remove('hidden');
    try {
        if (window.ensurePDF) {
            await window.ensurePDF();
        }
        const { jsPDF } = window.jspdf;
        if (!jsPDF || !jsPDF.API.autoTable) {
            throw new Error("La librería jsPDF o jsPDF-AutoTable no está cargada.");
        }
        const doc = new jsPDF();

        const data = await getAsignacionesSummaryData();
        if (data.length === 0) {
            alert("No hay datos de asignaciones para exportar.");
            return;
        }

        const head = [['Empleado', 'Total Ítems Asignados']];
        const body = data.map(item => [item.Empleado, item.TotalAsignado]);
        const fecha = new Date().toLocaleDateString('es-CO');

        doc.setFontSize(18);
        doc.text("Reporte de Asignaciones de Dotación", 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);
        doc.text(`Fecha de Reporte: ${fecha}`, 14, 30);
        doc.text("Este reporte muestra el conteo total de ítems entregados (histórico).", 14, 36);

        doc.autoTable({
            startY: 45,
            head: head,
            body: body,
            theme: 'grid',
            headStyles: { fillColor: [41, 128, 185] },
        });

        doc.save('Reporte_Asignaciones_Dotacion.pdf');

    } catch (error) {
        console.error("Error al exportar asignaciones PDF:", error);
    } finally {
        if (loadingOverlay) loadingOverlay.classList.add('hidden');
    }
}