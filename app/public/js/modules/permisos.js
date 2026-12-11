// js/modules/permisos.js

import { db, storage } from '../core/firebase-config.js';
import {
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-storage.js";
import { normalizeString, sendNotification } from '../core/utils.js';

const PERMIT_CATEGORIES = [
    'Cita Médica u Odontológica',
    'Asunto Académico (No Remunerado)',
    'Diligencia Personal (No Remunerado)',
    'Otro'
];

const ROLE_LABELS = {
    admin: 'Administrador',
    sst: 'Seguridad y Salud en el Trabajo (SST)',
    nomina: 'Nómina y Cartera',
    bodega: 'Bodega / Almacén',
    operario: 'Operario / Instalador'
};

let _db = db;
let _storage = storage;
let _getUsersMap = () => window.usersMap || new Map();
let _getCurrentUser = () => window.currentUser || null;
let _getCurrentUserRole = () => window.currentUserRole || 'operario';

let activeSubTab = 'mis_permisos';
let allPermitsCache = [];
let unsubscribePermits = null;

/**
 * Inicializa el módulo de Solicitud de Permisos (GH-FT-06).
 */
export function initPermisos(firestoreDb, deps = {}) {
    _db = firestoreDb || db;
    if (deps.storage) _storage = deps.storage;
    if (typeof deps.getUsersMap === 'function') _getUsersMap = deps.getUsersMap;
    if (typeof deps.getCurrentUser === 'function') _getCurrentUser = deps.getCurrentUser;
    if (typeof deps.getCurrentUserRole === 'function') _getCurrentUserRole = deps.getCurrentUserRole;
}

export function canApproveOrCreatePermits(role = _getCurrentUserRole()) {
    const r = String(role || '').trim().toLowerCase();
    return r === 'admin' || r === 'sst';
}

export function canRequestPermitForOthers(role = _getCurrentUserRole()) {
    return canApproveOrCreatePermits(role);
}

export function canViewAllPermitHistory(role = _getCurrentUserRole()) {
    const r = String(role || '').trim().toLowerCase();
    return r === 'admin' || r === 'sst' || r === 'nomina';
}

export function roundPayrollDays(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
}

export function getLocalISODate(dateObj = new Date()) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseLocalDate(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') return null;
    const clean = isoStr.split('T')[0];
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

function formatTime12h(hhmm) {
    if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return hhmm || '';
    const [rawH, rawM] = hhmm.split(':').map(Number);
    if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
    const suffix = rawH >= 12 ? 'PM' : 'AM';
    const hour12 = rawH % 12 === 0 ? 12 : rawH % 12;
    return `${hour12}:${String(rawM).padStart(2, '0')} ${suffix}`;
}

function formatTimestampReadable(ts) {
    if (!ts) return 'N/A';
    try {
        const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
        if (Number.isNaN(d.getTime())) return 'N/A';
        return d.toLocaleString('es-CO', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return 'N/A';
    }
}

/**
 * Calcula horas y días solicitados a partir de fechas y horario.
 */
export function calculatePermitDuration(startDateStr, endDateStr, startTimeStr = '07:30', endTimeStr = '16:30') {
    const startDt = parseLocalDate(startDateStr);
    const endDt = parseLocalDate(endDateStr || startDateStr);
    if (!startDt || !endDt || endDt < startDt) {
        return { calendarDays: 0, totalHours: 0, totalDays: 0 };
    }

    const calendarDays = Math.round((endDt.getTime() - startDt.getTime()) / 86400000) + 1;

    let dailyHours = 8;
    if (startTimeStr && endTimeStr && startTimeStr.includes(':') && endTimeStr.includes(':')) {
        const [sh, sm] = startTimeStr.split(':').map(Number);
        const [eh, em] = endTimeStr.split(':').map(Number);
        if (![sh, sm, eh, em].some(Number.isNaN)) {
            const diffMins = (eh * 60 + em) - (sh * 60 + sm);
            if (diffMins > 0) {
                dailyHours = Math.round((diffMins / 60) * 100) / 100;
            }
        }
    }

    if (calendarDays === 1) {
        const totalHours = Math.min(24, Math.max(0.5, dailyHours));
        const totalDays = totalHours >= 7.5 ? 1 : roundPayrollDays(Math.min(1, totalHours / 8));
        return { calendarDays: 1, totalHours, totalDays };
    }

    const totalHours = roundPayrollDays(calendarDays * Math.min(8, dailyHours));
    return {
        calendarDays,
        totalHours,
        totalDays: calendarDays
    };
}

/**
 * Calcula cuántos días de un permiso se superponen con un periodo contable [startDate, endDate].
 */
export function computePermitOverlapDays(permit, rangeStart, rangeEnd) {
    if (!permit || !rangeStart || !rangeEnd) return 0;

    const pStart = parseLocalDate(permit.startDate);
    const pEnd = parseLocalDate(permit.endDate || permit.startDate);
    if (!pStart || !pEnd || pEnd < pStart) return 0;

    const rStart = new Date(rangeStart);
    rStart.setHours(0, 0, 0, 0);
    const rEnd = new Date(rangeEnd);
    rEnd.setHours(0, 0, 0, 0);

    if (pEnd < rStart || pStart > rEnd) return 0;

    const overlapStart = pStart > rStart ? pStart : rStart;
    const overlapEnd = pEnd < rEnd ? pEnd : rEnd;
    const calendarOverlapDays = Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86400000) + 1;
    if (calendarOverlapDays <= 0) return 0;

    const totalSpan = Math.round((pEnd.getTime() - pStart.getTime()) / 86400000) + 1;
    const declaredDays = Number(permit.totalDays);

    if (totalSpan === 1) {
        if (Number.isFinite(declaredDays) && declaredDays > 0) {
            return roundPayrollDays(Math.min(1, declaredDays));
        }
        const hrs = Number(permit.totalHours);
        if (Number.isFinite(hrs) && hrs > 0) {
            return roundPayrollDays(Math.min(1, hrs / 8));
        }
        return 1;
    }

    if (Number.isFinite(declaredDays) && declaredDays > 0 && declaredDays < totalSpan) {
        return roundPayrollDays((calendarOverlapDays / totalSpan) * declaredDays);
    }

    return calendarOverlapDays;
}

/**
 * Suma los días de permisos APROBADOS de un empleado dentro de un periodo contable.
 * - Remunerado ('remunerado'): suma en `paidDays` -> descuenta ÚNICAMENTE auxilio de transporte.
 * - No Remunerado ('no_remunerado'): suma en `unpaidDays` -> descuenta el día de salario (y por ende auxilio).
 */
export function getApprovedPermitDeductionsInPeriod(empPermits = [], startDate, endDate) {
    if (!Array.isArray(empPermits) || empPermits.length === 0 || !startDate || !endDate) {
        return { unpaidDays: 0, paidDays: 0, totalPermitDays: 0, permitsInPeriod: [] };
    }

    let unpaidDays = 0;
    let paidDays = 0;
    const permitsInPeriod = [];

    for (const permit of empPermits) {
        if (!permit || permit.status !== 'approved') continue;
        const overlap = computePermitOverlapDays(permit, startDate, endDate);
        if (overlap <= 0) continue;

        const isPaid = permit.remunerationType === 'remunerado';
        if (isPaid) {
            paidDays += overlap;
        } else {
            unpaidDays += overlap;
        }

        permitsInPeriod.push({
            id: permit.id || null,
            consecutive: permit.consecutive || '',
            permitCategory: permit.permitCategory || '',
            remunerationType: isPaid ? 'remunerado' : 'no_remunerado',
            startDate: permit.startDate,
            endDate: permit.endDate || permit.startDate,
            overlapDays: overlap
        });
    }

    unpaidDays = roundPayrollDays(unpaidDays);
    paidDays = roundPayrollDays(paidDays);

    return {
        unpaidDays,
        paidDays,
        totalPermitDays: roundPayrollDays(unpaidDays + paidDays),
        permitsInPeriod
    };
}

/**
 * Aplica las reglas de nómina para días de salario y auxilio de transporte con permisos aprobados:
 * - No Remunerado: descuenta días del salario base (`diasSalario = base - unpaidDays`).
 * - Remunerado: mantiene `diasSalario`, pero descuenta días del auxilio de transporte (`diasAuxTransporte = diasSalario - incDays - paidDays`).
 */
export function computePayrollDaysWithPermits(baseWorkedDays, incDays = 0, permitDeductions = { unpaidDays: 0, paidDays: 0 }) {
    const base = Math.max(0, Number(baseWorkedDays) || 0);
    const inc = Math.max(0, Number(incDays) || 0);
    const unpaid = Math.max(0, Number(permitDeductions?.unpaidDays) || 0);
    const paid = Math.max(0, Number(permitDeductions?.paidDays) || 0);

    const diasSalario = Math.max(0, roundPayrollDays(base - unpaid));
    const diasAuxTransporte = Math.max(0, roundPayrollDays(diasSalario - inc - paid));

    return {
        diasSalario,
        diasAuxTransporte,
        unpaidPermitDays: roundPayrollDays(unpaid),
        paidPermitDays: roundPayrollDays(paid)
    };
}

function getStatusBadgeHtml(status) {
    if (status === 'approved') {
        return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"><i class="fa-solid fa-circle-check"></i> Aprobado</span>';
    }
    if (status === 'rejected') {
        return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200"><i class="fa-solid fa-circle-xmark"></i> No Aprobado</span>';
    }
    return '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200"><i class="fa-solid fa-hourglass-half"></i> Pendiente</span>';
}

function getRemunerationBadgeHtml(remType) {
    if (remType === 'remunerado') {
        return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200" title="Se paga salario y se descuenta auxilio de transporte"><i class="fa-solid fa-coins"></i> Remunerado (-Aux. Transp.)</span>';
    }
    if (remType === 'no_remunerado') {
        return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-300" title="Se descuentan los días en nómina"><i class="fa-solid fa-calendar-minus"></i> No Remunerado (-Día)</span>';
    }
    return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-50 text-gray-500 border border-gray-200">Por definir en revisión</span>';
}

function sortPermitsDesc(list) {
    return [...list].sort((a, b) => {
        const ta = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : (a.startDate ? new Date(a.startDate).getTime() : 0);
        const tb = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : (b.startDate ? new Date(b.startDate).getTime() : 0);
        return tb - ta;
    });
}

function cleanupPermisosListener() {
    if (typeof unsubscribePermits === 'function') {
        unsubscribePermits();
        unsubscribePermits = null;
    }
}

/**
 * Carga la vista principal standalone `#permisos-view`.
 */
export async function loadPermisosView(opts = {}) {
    const viewContainer = document.getElementById('permisos-view');
    if (!viewContainer) return;
    await renderPermisosManagerInto(viewContainer, opts);
}

/**
 * Renderiza el centro completo de Permisos (GH-FT-06) dentro de cualquier contenedor
 * (vista independiente #permisos-view o pestaña Permisos dentro de Empleados).
 */
export async function renderPermisosManagerInto(container, opts = {}) {
    if (!container) return;
    cleanupPermisosListener();

    const user = _getCurrentUser();
    const role = String(_getCurrentUserRole() || 'operario').trim().toLowerCase();
    const isApprover = canApproveOrCreatePermits(role);
    const isHRViewer = canViewAllPermitHistory(role);

    if (opts.defaultTab) {
        activeSubTab = opts.defaultTab;
    } else if (isApprover && activeSubTab === 'mis_permisos' && !opts.preserveTab) {
        activeSubTab = 'bandeja';
    } else if (!isHRViewer) {
        activeSubTab = 'mis_permisos';
    }

    container.innerHTML = `
        <div class="space-y-6">
            <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 relative overflow-hidden">
                <div class="flex items-center gap-3.5 sm:gap-4 relative z-10">
                    <div class="w-11 h-11 sm:w-12 sm:h-12 bg-gradient-to-br from-teal-600 to-emerald-700 text-white rounded-xl flex items-center justify-center text-xl sm:text-2xl shadow-md shrink-0">
                        <i class="fa-solid fa-file-signature"></i>
                    </div>
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <h1 class="text-xl sm:text-2xl font-black text-slate-800 tracking-tight leading-tight">Solicitud de Permisos y Licencias</h1>
                            <span class="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">GH-FT-06</span>
                        </div>
                        <p class="text-xs text-slate-500 font-medium mt-0.5">Sincronizado con Nómina (Remunerado: descuenta aux. transporte · No Remunerado: descuenta día)</p>
                    </div>
                </div>

                <div class="flex flex-wrap gap-2 w-full lg:w-auto relative z-10">
                    <button type="button" id="permisos-btn-self-request" class="flex-1 lg:flex-none bg-teal-600 hover:bg-teal-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-colors">
                        <i class="fa-solid fa-plus"></i> ${isApprover ? 'Solicitar Permiso' : 'Solicitar Mi Permiso'}
                    </button>
                    ${isApprover ? `
                        <button type="button" id="permisos-btn-admin-create" class="flex-1 lg:flex-none bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-colors">
                            <i class="fa-solid fa-user-plus"></i> Crear Permiso (Admin/SST)
                        </button>
                    ` : ''}
                </div>
            </div>

            <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
                <div class="border-b border-slate-200 px-4 sm:px-6 flex overflow-x-auto no-scrollbar gap-4 sm:gap-6">
                    ${isApprover ? `
                        <button type="button" data-perm-tab="bandeja" class="perm-subtab-btn py-3.5 border-b-2 text-xs sm:text-sm font-bold whitespace-nowrap flex items-center gap-2 transition-colors">
                            <i class="fa-solid fa-inbox"></i> Bandeja de Aprobación
                            <span id="perm-pending-badge" class="hidden px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white">0</span>
                        </button>
                    ` : ''}
                    ${isHRViewer ? `
                        <button type="button" data-perm-tab="historial" class="perm-subtab-btn py-3.5 border-b-2 text-xs sm:text-sm font-bold whitespace-nowrap flex items-center gap-2 transition-colors">
                            <i class="fa-solid fa-clock-rotate-left"></i> Historial por Empleado
                        </button>
                    ` : ''}
                    <button type="button" data-perm-tab="mis_permisos" class="perm-subtab-btn py-3.5 border-b-2 text-xs sm:text-sm font-bold whitespace-nowrap flex items-center gap-2 transition-colors">
                        <i class="fa-solid fa-user-check"></i> Mis Permisos
                    </button>
                </div>

                <div id="permisos-tab-body" class="p-4 sm:p-6 min-h-[360px]">
                    <div class="flex items-center justify-center py-12"><div class="loader"></div></div>
                </div>
            </div>
        </div>
    `;

    document.getElementById('permisos-btn-self-request')?.addEventListener('click', () => {
        openPermitFormModal({ mode: 'request' });
    });
    document.getElementById('permisos-btn-admin-create')?.addEventListener('click', () => {
        openPermitFormModal({ mode: 'admin-create' });
    });

    container.querySelectorAll('.perm-subtab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            activeSubTab = btn.dataset.permTab;
            updateTabStylesAndRender(container);
        });
    });

    if (!user) {
        const body = document.getElementById('permisos-tab-body');
        if (body) body.innerHTML = '<p class="text-center text-slate-500 py-10">Inicia sesión para gestionar tus permisos.</p>';
        return;
    }

    const q = isHRViewer
        ? collection(_db, "permission_requests")
        : query(collection(_db, "permission_requests"), where("userId", "==", user.uid));

    unsubscribePermits = onSnapshot(q, (snap) => {
        allPermitsCache = sortPermitsDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })));

        const pendingCount = allPermitsCache.filter(p => p.status === 'pending').length;
        const badge = document.getElementById('perm-pending-badge');
        if (badge) {
            badge.textContent = String(pendingCount);
            badge.classList.toggle('hidden', pendingCount === 0);
        }

        updateTabStylesAndRender(container);
    }, (error) => {
        console.error('Error escuchando permisos:', error);
        const body = document.getElementById('permisos-tab-body');
        if (body) {
            body.innerHTML = `<div class="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">Error cargando permisos: ${escapeHtml(error.message)}</div>`;
        }
    });
}

function updateTabStylesAndRender(container) {
    container.querySelectorAll('.perm-subtab-btn').forEach(btn => {
        const isActive = btn.dataset.permTab === activeSubTab;
        if (isActive) {
            btn.classList.add('border-teal-600', 'text-teal-700');
            btn.classList.remove('border-transparent', 'text-slate-500', 'hover:text-slate-700');
        } else {
            btn.classList.remove('border-teal-600', 'text-teal-700');
            btn.classList.add('border-transparent', 'text-slate-500', 'hover:text-slate-700');
        }
    });

    const body = document.getElementById('permisos-tab-body');
    if (!body) return;

    const user = _getCurrentUser();
    const role = String(_getCurrentUserRole() || 'operario').trim().toLowerCase();
    const isApprover = canApproveOrCreatePermits(role);

    if (activeSubTab === 'bandeja' && isApprover) {
        renderApprovalQueueTab(body);
    } else if (activeSubTab === 'historial' && canViewAllPermitHistory(role)) {
        renderEmployeeHistoryTab(body, isApprover);
    } else {
        const myList = allPermitsCache.filter(p => p.userId === user?.uid);
        renderPermitsList(body, myList, {
            emptyTitle: 'Aún no has radicado solicitudes de permiso',
            emptySubtitle: 'Usa el botón "Solicitar Mi Permiso" para diligenciar el formato GH-FT-06.',
            showEmployeeColumn: false,
            isApprover
        });
    }
}

function renderApprovalQueueTab(container) {
    const pendingList = allPermitsCache.filter(p => p.status === 'pending');
    renderPermitsList(container, pendingList, {
        emptyTitle: 'No hay solicitudes de permiso pendientes por revisar',
        emptySubtitle: 'Cuando un colaborador solicite un permiso aparecerá aquí para aprobar o negar.',
        showEmployeeColumn: true,
        isApprover: true
    });
}

function renderEmployeeHistoryTab(container, isApprover) {
    const usersMap = _getUsersMap();
    const activeEmployees = [];
    usersMap.forEach((u, uid) => {
        if (u && (u.status === 'active' || allPermitsCache.some(p => p.userId === uid))) {
            activeEmployees.push({
                uid,
                name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || 'Colaborador'
            });
        }
    });
    activeEmployees.sort((a, b) => a.name.localeCompare(b.name, 'es'));

    const prevEmpFilter = document.getElementById('perm-filter-emp')?.value || 'all';
    const prevStatusFilter = document.getElementById('perm-filter-status')?.value || 'all';
    const prevRemFilter = document.getElementById('perm-filter-rem')?.value || 'all';
    const prevSearch = document.getElementById('perm-filter-search')?.value || '';

    container.innerHTML = `
        <div class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                    <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Colaborador</label>
                    <select id="perm-filter-emp" class="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-700 bg-white">
                        <option value="all">Todos los colaboradores</option>
                        ${activeEmployees.map(e => `<option value="${escapeHtml(e.uid)}" ${prevEmpFilter === e.uid ? 'selected' : ''}>${escapeHtml(e.name)}</option>`).join('')}
                    </select>
                </div>
                <div>
                    <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Estado</label>
                    <select id="perm-filter-status" class="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-700 bg-white">
                        <option value="all" ${prevStatusFilter === 'all' ? 'selected' : ''}>Todos</option>
                        <option value="pending" ${prevStatusFilter === 'pending' ? 'selected' : ''}>Pendientes</option>
                        <option value="approved" ${prevStatusFilter === 'approved' ? 'selected' : ''}>Aprobados</option>
                        <option value="rejected" ${prevStatusFilter === 'rejected' ? 'selected' : ''}>No Aprobados</option>
                    </select>
                </div>
                <div>
                    <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Clasificación Nómina</label>
                    <select id="perm-filter-rem" class="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-700 bg-white">
                        <option value="all" ${prevRemFilter === 'all' ? 'selected' : ''}>Todas</option>
                        <option value="remunerado" ${prevRemFilter === 'remunerado' ? 'selected' : ''}>Remunerado (-Aux. Transp.)</option>
                        <option value="no_remunerado" ${prevRemFilter === 'no_remunerado' ? 'selected' : ''}>No Remunerado (-Día)</option>
                        <option value="por_definir" ${prevRemFilter === 'por_definir' ? 'selected' : ''}>Por definir</option>
                    </select>
                </div>
                <div>
                    <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Buscar motivo / folio</label>
                    <input type="text" id="perm-filter-search" value="${escapeHtml(prevSearch)}" placeholder="Nombre, cédula, motivo..." class="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white">
                </div>
            </div>

            <div id="perm-history-kpis" class="grid grid-cols-2 lg:grid-cols-4 gap-3"></div>
            <div id="perm-history-results"></div>
        </div>
    `;

    const applyFilters = () => {
        const empId = document.getElementById('perm-filter-emp')?.value || 'all';
        const statusVal = document.getElementById('perm-filter-status')?.value || 'all';
        const remVal = document.getElementById('perm-filter-rem')?.value || 'all';
        const term = normalizeString(document.getElementById('perm-filter-search')?.value || '');

        const filtered = allPermitsCache.filter(p => {
            if (empId !== 'all' && p.userId !== empId) return false;
            if (statusVal !== 'all' && p.status !== statusVal) return false;
            if (remVal !== 'all' && (p.remunerationType || 'por_definir') !== remVal) return false;
            if (term) {
                const hay = normalizeString(`${p.employeeName} ${p.documentNumber} ${p.permitCategory} ${p.reason} ${p.consecutive}`);
                if (!hay.includes(term)) return false;
            }
            return true;
        });

        const approved = filtered.filter(p => p.status === 'approved');
        const paidDays = roundPayrollDays(approved.filter(p => p.remunerationType === 'remunerado').reduce((s, p) => s + (Number(p.totalDays) || 0), 0));
        const unpaidDays = roundPayrollDays(approved.filter(p => p.remunerationType !== 'remunerado').reduce((s, p) => s + (Number(p.totalDays) || 0), 0));
        const pendingCount = filtered.filter(p => p.status === 'pending').length;

        const kpiEl = document.getElementById('perm-history-kpis');
        if (kpiEl) {
            kpiEl.innerHTML = `
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <p class="text-[10px] font-bold uppercase text-slate-400">Permisos Filtrados</p>
                    <p class="text-xl font-black text-slate-800">${filtered.length}</p>
                </div>
                <div class="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <p class="text-[10px] font-bold uppercase text-amber-700">Pendientes</p>
                    <p class="text-xl font-black text-amber-700">${pendingCount}</p>
                </div>
                <div class="bg-indigo-50 border border-indigo-200 rounded-xl p-3">
                    <p class="text-[10px] font-bold uppercase text-indigo-700">Días Remunerados</p>
                    <p class="text-xl font-black text-indigo-700">${paidDays}d <span class="text-[10px] font-semibold">(-Aux)</span></p>
                </div>
                <div class="bg-rose-50 border border-rose-200 rounded-xl p-3">
                    <p class="text-[10px] font-bold uppercase text-rose-700">Días No Remunerados</p>
                    <p class="text-xl font-black text-rose-700">${unpaidDays}d <span class="text-[10px] font-semibold">(-Día)</span></p>
                </div>
            `;
        }

        const resultsEl = document.getElementById('perm-history-results');
        if (resultsEl) {
            renderPermitsList(resultsEl, filtered, {
                emptyTitle: 'No hay permisos con los filtros seleccionados',
                emptySubtitle: 'Prueba cambiando los filtros de colaborador o estado.',
                showEmployeeColumn: empId === 'all',
                isApprover
            });
        }
    };

    document.getElementById('perm-filter-emp')?.addEventListener('change', applyFilters);
    document.getElementById('perm-filter-status')?.addEventListener('change', applyFilters);
    document.getElementById('perm-filter-rem')?.addEventListener('change', applyFilters);
    document.getElementById('perm-filter-search')?.addEventListener('input', applyFilters);

    applyFilters();
}

function renderPermitsList(container, permits, options = {}) {
    const {
        emptyTitle = 'Sin registros de permisos',
        emptySubtitle = '',
        showEmployeeColumn = true,
        isApprover = false
    } = options;

    if (!permits || permits.length === 0) {
        container.innerHTML = `
            <div class="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center">
                <div class="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-3 text-xl">
                    <i class="fa-regular fa-folder-open"></i>
                </div>
                <p class="text-sm font-bold text-slate-700">${escapeHtml(emptyTitle)}</p>
                ${emptySubtitle ? `<p class="text-xs text-slate-500 mt-1">${escapeHtml(emptySubtitle)}</p>` : ''}
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="space-y-3">
            ${permits.map(p => {
                const dateLabel = p.endDate && p.endDate !== p.startDate
                    ? `${escapeHtml(p.startDate)} al ${escapeHtml(p.endDate)}`
                    : escapeHtml(p.startDate || 'N/A');
                const timeLabel = (p.startTime && p.endTime)
                    ? `${formatTime12h(p.startTime)} – ${formatTime12h(p.endTime)}`
                    : 'Jornada';
                const catLabel = p.permitCategory === 'Otro' && p.otherCategoryDetail
                    ? `Otro (${p.otherCategoryDetail})`
                    : (p.permitCategory || 'Permiso');

                return `
                    <div class="bg-white rounded-2xl border border-slate-200 hover:border-teal-300 shadow-sm p-4 transition-all space-y-3">
                        <div class="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                            <div class="min-w-0 space-y-1">
                                <div class="flex flex-wrap items-center gap-2">
                                    ${p.consecutive ? `<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHtml(p.consecutive)}</span>` : ''}
                                    ${getStatusBadgeHtml(p.status)}
                                    ${getRemunerationBadgeHtml(p.remunerationType)}
                                    ${p.requestedBy && p.userId && p.requestedBy !== p.userId && p.requestedByName ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200"><i class="fa-solid fa-user-pen"></i> Solicitado por: ${escapeHtml(p.requestedByName)}</span>` : ''}
                                </div>
                                ${showEmployeeColumn ? `<h4 class="text-sm sm:text-base font-black text-slate-800">${escapeHtml(p.employeeName || 'Colaborador')} <span class="text-xs font-semibold text-slate-400">· ${escapeHtml(p.documentType || 'C.C')} ${escapeHtml(p.documentNumber || '')}</span></h4>` : ''}
                                <p class="text-xs sm:text-sm font-bold text-teal-700">${escapeHtml(catLabel)}</p>
                            </div>

                            <div class="flex flex-wrap items-center gap-2 shrink-0">
                                ${isApprover ? `
                                    <button type="button" data-perm-action="review" data-perm-id="${escapeHtml(p.id)}" class="px-3 py-1.5 rounded-xl ${p.status === 'pending' ? 'bg-teal-600 hover:bg-teal-700 text-white' : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'} text-xs font-bold flex items-center gap-1.5 transition-colors">
                                        <i class="fa-solid ${p.status === 'pending' ? 'fa-gavel' : 'fa-pen-to-square'}"></i> ${p.status === 'pending' ? 'Aprobar / Negar' : 'Editar Decisión'}
                                    </button>
                                ` : ''}
                                <button type="button" data-perm-action="print" data-perm-id="${escapeHtml(p.id)}" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors" title="Ver formato GH-FT-06">
                                    <i class="fa-solid fa-print"></i> Formato GH-FT-06
                                </button>
                                ${p.supportUrl ? `
                                    <a href="${escapeHtml(p.supportUrl)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold flex items-center gap-1.5 transition-colors">
                                        <i class="fa-solid fa-paperclip"></i> Soporte
                                    </a>
                                ` : ''}
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                            <div>
                                <span class="text-[10px] font-bold uppercase text-slate-400 block">Fecha(s) y Horario</span>
                                <span class="font-bold text-slate-700">${dateLabel}</span>
                                <span class="block text-[11px] text-slate-500">${escapeHtml(timeLabel)}</span>
                            </div>
                            <div>
                                <span class="text-[10px] font-bold uppercase text-slate-400 block">Tiempo Solicitado</span>
                                <span class="font-bold text-slate-800">${Number(p.totalDays || 0)} día(s) · ${Number(p.totalHours || 0)} hora(s)</span>
                            </div>
                            <div>
                                <span class="text-[10px] font-bold uppercase text-slate-400 block">Revisión Gestión Humana / SST</span>
                                <span class="font-semibold text-slate-700">${p.reviewedByName ? `${escapeHtml(p.reviewedByName)}` : 'Pendiente de revisión'}</span>
                                ${p.decisionReason ? `<span class="block text-[11px] text-slate-500 truncate" title="${escapeHtml(p.decisionReason)}">Motivo: ${escapeHtml(p.decisionReason)}</span>` : ''}
                            </div>
                        </div>

                        <p class="text-xs text-slate-600"><strong class="text-slate-800">Motivo:</strong> ${escapeHtml(p.reason || 'Sin descripción')}</p>
                    </div>
                `;
            }).join('')}
        </div>
    `;

    container.querySelectorAll('[data-perm-action]').forEach(btn => {
        btn.addEventListener('click', () => {
            const permitId = btn.dataset.permId;
            const action = btn.dataset.permAction;
            if (action === 'review') openPermitReviewModal(permitId);
            else if (action === 'print') openPermitPrintableModal(permitId);
        });
    });
}

/**
 * Renderiza el historial de permisos de un colaborador específico dentro de su ficha (`showEmpleadoDetails`).
 */
export async function renderUserPermitHistoryPanel(container, userId) {
    if (!container || !userId) return;
    const isApprover = canApproveOrCreatePermits();
    container.innerHTML = `<div class="flex items-center justify-center py-12"><div class="loader"></div></div>`;

    try {
        const snap = await getDocs(query(collection(_db, "permission_requests"), where("userId", "==", userId)));
        const list = sortPermitsDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })));

        const approved = list.filter(p => p.status === 'approved');
        const paidDays = roundPayrollDays(approved.filter(p => p.remunerationType === 'remunerado').reduce((s, p) => s + (Number(p.totalDays) || 0), 0));
        const unpaidDays = roundPayrollDays(approved.filter(p => p.remunerationType !== 'remunerado').reduce((s, p) => s + (Number(p.totalDays) || 0), 0));

        container.innerHTML = `
            <div class="space-y-5">
                <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                        <h3 class="text-base font-black text-slate-800 flex items-center gap-2">
                            <i class="fa-solid fa-file-signature text-teal-600"></i> Historial de Permisos (GH-FT-06)
                        </h3>
                        <p class="text-xs text-slate-500 mt-0.5">Resumen sincronizado con Nómina: ${approved.length} aprobado(s) · ${paidDays}d remunerados (-Aux.) · ${unpaidDays}d no remunerados (-Día).</p>
                    </div>
                    ${isApprover ? `
                        <button type="button" id="emp-detail-add-permit-btn" class="bg-teal-600 hover:bg-teal-700 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-sm shrink-0">
                            <i class="fa-solid fa-plus"></i> Registrar Permiso
                        </button>
                    ` : ''}
                </div>
                <div id="emp-detail-permits-list"></div>
            </div>
        `;

        document.getElementById('emp-detail-add-permit-btn')?.addEventListener('click', () => {
            openPermitFormModal({
                mode: 'admin-create',
                targetUserId: userId,
                onSaved: () => renderUserPermitHistoryPanel(container, userId)
            });
        });

        const listEl = document.getElementById('emp-detail-permits-list');
        if (listEl) {
            list.forEach(p => {
                if (!allPermitsCache.some(existing => existing.id === p.id)) {
                    allPermitsCache.push(p);
                }
            });
            renderPermitsList(listEl, list, {
                emptyTitle: 'Este colaborador no tiene permisos registrados',
                emptySubtitle: 'Los permisos solicitados o creados desde Admin/SST aparecerán aquí.',
                showEmployeeColumn: false,
                isApprover
            });
        }
    } catch (err) {
        console.error('Error cargando historial de permisos del empleado:', err);
        container.innerHTML = `<div class="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">Error al cargar permisos: ${escapeHtml(err.message)}</div>`;
    }
}

/**
 * Abre el formulario digital completo GH-FT-06 para solicitar (empleado) o crear directamente (Admin/SST) un permiso.
 */
export function openPermitFormModal(options = {}) {
    const currentUser = _getCurrentUser();
    const role = String(_getCurrentUserRole() || 'operario').trim().toLowerCase();
    const isApprover = canApproveOrCreatePermits(role);
    const canSelectEmployee = canRequestPermitForOthers(role);
    const mode = options.mode === 'admin-create' && isApprover ? 'admin-create' : 'request';
    const usersMap = _getUsersMap();

    const activeUsers = [];
    usersMap.forEach((u, uid) => {
        if (u && u.status === 'active') {
            activeUsers.push({
                uid,
                name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || 'Colaborador',
                idNumber: u.idNumber || '',
                role: u.role || 'operario',
                cargo: u.cargo || ROLE_LABELS[u.role] || u.role || 'Operario'
            });
        }
    });
    activeUsers.sort((a, b) => a.name.localeCompare(b.name, 'es'));

    const selfUid = String(currentUser?.uid || '').trim();
    const initialUid = canSelectEmployee
        ? (options.targetUserId || selfUid || (activeUsers[0]?.uid || ''))
        : selfUid;
    const initialUserObj = usersMap.get(initialUid);
    const initialName = initialUserObj
        ? (`${initialUserObj.firstName || ''} ${initialUserObj.lastName || ''}`.trim() || initialUserObj.email || '')
        : (currentUser?.displayName || currentUser?.email || '');
    const initialDoc = initialUserObj?.idNumber || '';
    const initialCargo = initialUserObj?.cargo || ROLE_LABELS[initialUserObj?.role] || initialUserObj?.role || 'Colaborador';
    const todayStr = getLocalISODate(new Date());

    const modalId = 'permiso-form-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[75] flex items-center justify-center p-3 sm:p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden animate-scale-up">
            <div class="bg-gradient-to-r from-slate-800 to-teal-800 text-white px-5 py-4 flex justify-between items-center shrink-0">
                <div>
                    <p class="text-[10px] font-extrabold uppercase tracking-widest text-teal-300">GESTIÓN HUMANA · CÓDIGO: GH-FT-06 (V.1)</p>
                    <h3 class="text-base sm:text-lg font-black">${mode === 'admin-create' ? 'Registrar Permiso / Licencia (Admin / SST)' : 'Solicitud de Licencia o Permisos'}</h3>
                </div>
                <button type="button" id="perm-form-close" class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <form id="perm-request-form" class="p-5 space-y-5 overflow-y-auto custom-scrollbar flex-1">
                <!-- 1. DATOS DEL SOLICITANTE -->
                <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
                    <h4 class="text-xs font-black uppercase tracking-wider text-slate-700 border-b border-slate-200 pb-1.5">1. Datos del Solicitante</h4>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div class="sm:col-span-2">
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Nombre completo del colaborador *</label>
                            ${canSelectEmployee ? `
                                <select id="perm-user-select" name="userId" required class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold text-slate-800 bg-white">
                                    ${activeUsers.map(u => `<option value="${escapeHtml(u.uid)}" ${u.uid === initialUid ? 'selected' : ''}>${escapeHtml(u.name)} (${escapeHtml(u.cargo)})${u.uid === selfUid ? ' — Yo' : ''}</option>`).join('')}
                                </select>
                                <p class="text-[11px] text-teal-700 font-semibold mt-1">
                                    <i class="fa-solid fa-user-check mr-1"></i> Como ${role === 'sst' ? 'SST' : 'Administrador'} puedes solicitar o registrar permisos a nombre propio o de otra persona.
                                </p>
                            ` : `
                                <input type="hidden" id="perm-user-select" name="userId" value="${escapeHtml(selfUid)}">
                                <input type="text" id="perm-employee-name" name="employeeName" value="${escapeHtml(initialName)}" readonly class="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm font-bold text-slate-800">
                                <p class="text-[11px] text-slate-500 mt-1">
                                    <i class="fa-solid fa-lock mr-1 text-slate-400"></i> Las solicitudes se registran únicamente a tu nombre.
                                </p>
                            `}
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Documento de identidad *</label>
                            <div class="flex gap-2">
                                <select id="perm-doc-type" name="documentType" class="w-24 border border-slate-300 rounded-xl p-2.5 text-sm font-bold text-slate-800 bg-white">
                                    <option value="C.C">C.C</option>
                                    <option value="PPT">PPT</option>
                                </select>
                                <input type="text" id="perm-doc-number" name="documentNumber" value="${escapeHtml(initialDoc)}" required placeholder="Número documento" class="flex-1 border border-slate-300 rounded-xl p-2.5 text-sm text-slate-800 bg-white">
                            </div>
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Cargo *</label>
                            <input type="text" id="perm-position" name="position" value="${escapeHtml(initialCargo)}" required placeholder="Cargo actual" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm text-slate-800 bg-white">
                        </div>
                    </div>
                </div>

                <!-- 2. DETALLE DEL PERMISO SOLICITADO -->
                <div class="bg-white rounded-xl p-4 border border-slate-200 space-y-4">
                    <h4 class="text-xs font-black uppercase tracking-wider text-slate-700 border-b border-slate-100 pb-1.5">2. Detalle del Permiso Solicitado</h4>

                    <div>
                        <label class="block text-[11px] font-bold text-slate-500 uppercase mb-2">Tipo de Permiso *</label>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            ${PERMIT_CATEGORIES.map((cat, idx) => `
                                <label class="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:border-teal-400 bg-slate-50/70 cursor-pointer text-xs font-bold text-slate-700">
                                    <input type="radio" name="permitCategory" value="${escapeHtml(cat)}" ${idx === 0 ? 'checked' : ''} class="text-teal-600 focus:ring-teal-500">
                                    <span>${escapeHtml(cat)}</span>
                                </label>
                            `).join('')}
                        </div>
                        <input type="text" id="perm-other-detail" name="otherCategoryDetail" placeholder="¿Cuál tipo de permiso? Especifique..." class="hidden mt-2 w-full border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm text-slate-800">
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Fecha Desde *</label>
                            <input type="date" id="perm-start-date" name="startDate" value="${todayStr}" required class="w-full border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-bold text-slate-800">
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Fecha Hasta *</label>
                            <input type="date" id="perm-end-date" name="endDate" value="${todayStr}" required class="w-full border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-bold text-slate-800">
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Hora Desde *</label>
                            <input type="time" id="perm-start-time" name="startTime" value="07:30" required class="w-full border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-bold text-slate-800">
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Hora Hasta *</label>
                            <input type="time" id="perm-end-time" name="endTime" value="16:30" required class="w-full border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm font-bold text-slate-800">
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-teal-50/70 p-3 rounded-xl border border-teal-100">
                        <div>
                            <label class="block text-[11px] font-bold text-teal-800 uppercase mb-1">Tiempo Total — Horas</label>
                            <input type="number" id="perm-total-hours" name="totalHours" step="0.5" min="0.5" value="9" class="w-full border border-teal-200 rounded-lg p-2 text-sm font-black text-teal-900 bg-white">
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-teal-800 uppercase mb-1">Tiempo Total — Días (Impacto Nómina)</label>
                            <input type="number" id="perm-total-days" name="totalDays" step="0.25" min="0.25" value="1" class="w-full border border-teal-200 rounded-lg p-2 text-sm font-black text-teal-900 bg-white">
                        </div>
                    </div>

                    <div>
                        <label class="block text-[11px] font-bold text-slate-500 uppercase mb-1">Motivo Detallado de la Solicitud *</label>
                        <textarea name="reason" id="perm-reason" rows="3" required placeholder="Describa brevemente la razón del permiso..." class="w-full border border-slate-300 rounded-xl p-2.5 text-sm text-slate-800"></textarea>
                    </div>
                </div>

                <!-- 3. TÉRMINOS, CONDICIONES Y SOPORTES -->
                <div class="bg-amber-50/60 rounded-xl p-4 border border-amber-200 space-y-3">
                    <h4 class="text-xs font-black uppercase tracking-wider text-amber-900 border-b border-amber-200 pb-1.5">3. Términos, Condiciones y Soportes</h4>
                    <div class="text-[11px] text-amber-950 space-y-1.5 leading-relaxed bg-white/80 p-3 rounded-lg border border-amber-100">
                        <p><strong>Suspensión temporal del salario:</strong> Si el permiso es <em>No Remunerado</em>, el tiempo autorizado no generará pago de salario ni auxilio de transporte por los días/horas no laborados. Si es clasificado como <em>Remunerado</em>, se conserva el salario y se descuenta únicamente el auxilio de transporte.</p>
                        <p><strong>Seguridad Social y Prestaciones:</strong> En licencia o permiso no remunerado continúan aportes de Salud y Pensión conforme a la ley (ARL se suspende durante la ausencia) y el tiempo podrá descontarse en liquidación de cesantías/vacaciones.</p>
                        <p><strong>Anticipación:</strong> Salvo casos excepcionales de fuerza mayor, esta solicitud debe radicarse con mínimo tres (3) días hábiles de anticipación.</p>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">¿Anexa documentación de respaldo?</label>
                            <select id="perm-has-support" name="hasSupport" class="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white">
                                <option value="no">NO</option>
                                <option value="si">SÍ</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">¿Cuál soporte? (Ej: Orden médica, citación)</label>
                            <input type="text" id="perm-support-desc" name="supportDescription" placeholder="Descripción del soporte..." class="w-full border border-slate-300 rounded-xl p-2 text-xs bg-white">
                        </div>
                        <div class="sm:col-span-2">
                            <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">Adjuntar archivo soporte (Imagen o PDF opcional)</label>
                            <input type="file" id="perm-support-file" accept=".pdf,.jpg,.jpeg,.png,.webp" class="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100">
                        </div>
                    </div>

                    <label class="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer pt-1">
                        <input type="checkbox" id="perm-accept-terms" name="acceptedTerms" ${mode === 'admin-create' ? 'checked' : ''} required class="mt-0.5 rounded text-teal-600 focus:ring-teal-500">
                        <span class="font-semibold">Acepto expresamente las condiciones laborales y los efectos salariales descritos en el formato GH-FT-06.</span>
                    </label>
                </div>

                ${mode === 'admin-create' ? `
                    <!-- 4 & 5. DECISIÓN Y GESTIÓN HUMANA DIRECTA (ADMIN/SST) -->
                    <div class="bg-indigo-50/70 rounded-xl p-4 border border-indigo-200 space-y-3">
                        <h4 class="text-xs font-black uppercase tracking-wider text-indigo-900 border-b border-indigo-200 pb-1.5">4 y 5. Aprobación y Clasificación en Nómina (Admin / SST)</h4>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label class="block text-[11px] font-bold text-indigo-900 uppercase mb-1">Estado inicial</label>
                                <select name="status" id="perm-admin-status" class="w-full border border-indigo-300 rounded-xl p-2.5 text-xs font-bold bg-white">
                                    <option value="approved">Aprobado inmediatamente</option>
                                    <option value="pending">Dejar Pendiente</option>
                                    <option value="rejected">No Aprobado</option>
                                </select>
                            </div>
                            <div>
                                <label class="block text-[11px] font-bold text-indigo-900 uppercase mb-1">Clasificación según motivo *</label>
                                <select name="remunerationType" id="perm-admin-rem" class="w-full border border-indigo-300 rounded-xl p-2.5 text-xs font-bold bg-white">
                                    <option value="no_remunerado">No Remunerado (Descuenta el día)</option>
                                    <option value="remunerado">Remunerado (Descuenta solo Aux. Transporte)</option>
                                </select>
                            </div>
                            <div class="sm:col-span-2">
                                <label class="block text-[11px] font-bold text-indigo-900 uppercase mb-1">Observaciones Gestión Humana / Decisión</label>
                                <input type="text" name="decisionReason" placeholder="Ej: Aprobado con soporte médico / Licencia no remunerada autorizada" class="w-full border border-indigo-200 rounded-xl p-2.5 text-xs bg-white">
                            </div>
                        </div>
                    </div>
                ` : ''}

                <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button type="button" id="perm-form-cancel" class="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50">Cancelar</button>
                    <button type="submit" id="perm-form-submit" class="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold shadow-sm flex items-center gap-2">
                        <i class="fa-solid fa-paper-plane"></i> ${mode === 'admin-create' ? 'Guardar Permiso' : 'Enviar Solicitud'}
                    </button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);

    const closeModal = () => modal.remove();
    document.getElementById('perm-form-close')?.addEventListener('click', closeModal);
    document.getElementById('perm-form-cancel')?.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    // Auto-fill when Admin/SST switches employee (tanto en solicitud como en creación directa)
    if (canSelectEmployee) {
        document.getElementById('perm-user-select')?.addEventListener('change', (e) => {
            const u = usersMap.get(e.target.value);
            const docInput = document.getElementById('perm-doc-number');
            const cargoInput = document.getElementById('perm-position');
            if (docInput && u) docInput.value = u.idNumber || '';
            if (cargoInput && u) cargoInput.value = u.cargo || ROLE_LABELS[u.role] || u.role || 'Colaborador';
        });
    }

    // Toggle "Otro (¿Cuál?)"
    modal.querySelectorAll('input[name="permitCategory"]').forEach(radio => {
        radio.addEventListener('change', () => {
            const otherInput = document.getElementById('perm-other-detail');
            if (otherInput) {
                const isOther = radio.value === 'Otro' && radio.checked;
                otherInput.classList.toggle('hidden', !isOther);
                otherInput.required = isOther;
            }
        });
    });

    // Auto-recompute hours & days when dates/times change
    const recalc = () => {
        const sd = document.getElementById('perm-start-date')?.value;
        const ed = document.getElementById('perm-end-date')?.value;
        const st = document.getElementById('perm-start-time')?.value;
        const et = document.getElementById('perm-end-time')?.value;
        const { totalHours, totalDays } = calculatePermitDuration(sd, ed, st, et);
        const hEl = document.getElementById('perm-total-hours');
        const dEl = document.getElementById('perm-total-days');
        if (hEl && totalHours > 0) hEl.value = String(totalHours);
        if (dEl && totalDays > 0) dEl.value = String(totalDays);
    };
    ['perm-start-date', 'perm-end-date', 'perm-start-time', 'perm-end-time'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', recalc);
    });
    recalc();

    // Auto switch hasSupport when file chosen
    const fileInput = document.getElementById('perm-support-file');
    fileInput?.addEventListener('change', () => {
        if (fileInput.files?.length > 0) {
            const sel = document.getElementById('perm-has-support');
            if (sel) sel.value = 'si';
        }
    });

    const form = document.getElementById('perm-request-form');
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById('perm-form-submit');
        const origHtml = submitBtn?.innerHTML || 'Enviar';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Guardando...';
        }

        try {
            const fd = new FormData(form);
            const rawTargetUid = String(fd.get('userId') || '').trim();
            if (!canSelectEmployee && rawTargetUid && selfUid && rawTargetUid !== selfUid) {
                throw new Error('Solo Administradores o SST pueden solicitar permisos a nombre de otra persona.');
            }
            const targetUid = canSelectEmployee ? (rawTargetUid || selfUid) : selfUid;
            if (!targetUid) throw new Error('Colaborador inválido.');

            const targetUser = usersMap.get(targetUid);
            const employeeName = targetUser
                ? (`${targetUser.firstName || ''} ${targetUser.lastName || ''}`.trim() || targetUser.email || 'Colaborador')
                : String(fd.get('employeeName') || 'Colaborador');

            const startDate = String(fd.get('startDate') || '').trim();
            const endDate = String(fd.get('endDate') || startDate).trim();
            if (!startDate || !endDate || endDate < startDate) {
                throw new Error('La fecha "Hasta" debe ser igual o posterior a "Desde".');
            }

            let supportUrl = '';
            let supportStoragePath = '';
            const file = fileInput?.files?.[0];
            if (file) {
                const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
                supportStoragePath = `permission_supports/${targetUid}/${Date.now()}_${safeName}`;
                const sRef = ref(_storage, supportStoragePath);
                const snap = await uploadBytes(sRef, file);
                supportUrl = await getDownloadURL(snap.ref);
            }

            const now = new Date();
            const consecutive = `PERM-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getTime()).slice(-4)}`;

            const statusVal = mode === 'admin-create' ? String(fd.get('status') || 'approved') : 'pending';
            const remTypeVal = mode === 'admin-create'
                ? String(fd.get('remunerationType') || 'no_remunerado')
                : 'por_definir';
            const reviewerUser = usersMap.get(currentUser?.uid);
            const reviewerName = reviewerUser
                ? `${reviewerUser.firstName || ''} ${reviewerUser.lastName || ''}`.trim()
                : (currentUser?.email || 'Administración');
            const isOnBehalf = Boolean(selfUid && targetUid !== selfUid);

            const payload = {
                code: 'GH-FT-06',
                version: '1',
                consecutive,
                userId: targetUid,
                employeeName,
                documentType: String(fd.get('documentType') || 'C.C'),
                documentNumber: String(fd.get('documentNumber') || '').trim(),
                position: String(fd.get('position') || '').trim(),
                permitCategory: String(fd.get('permitCategory') || PERMIT_CATEGORIES[0]),
                otherCategoryDetail: String(fd.get('otherCategoryDetail') || '').trim(),
                startDate,
                endDate,
                startTime: String(fd.get('startTime') || '07:30'),
                endTime: String(fd.get('endTime') || '16:30'),
                totalHours: Math.max(0.5, Number(fd.get('totalHours')) || 1),
                totalDays: Math.max(0.25, Number(fd.get('totalDays')) || 1),
                reason: String(fd.get('reason') || '').trim(),
                hasSupport: fd.get('hasSupport') === 'si' || Boolean(supportUrl),
                supportDescription: String(fd.get('supportDescription') || '').trim(),
                supportUrl,
                supportStoragePath,
                acceptedTerms: Boolean(fd.get('acceptedTerms')) || mode === 'admin-create',
                acceptedTermsAt: new Date().toISOString(),
                applicantSignatureName: employeeName,
                status: statusVal,
                remunerationType: remTypeVal,
                reviewedBy: (mode === 'admin-create' && statusVal !== 'pending') ? (currentUser?.uid || null) : null,
                reviewedByName: (mode === 'admin-create' && statusVal !== 'pending') ? reviewerName : '',
                reviewedByRole: (mode === 'admin-create' && statusVal !== 'pending') ? role : '',
                reviewedAt: (mode === 'admin-create' && statusVal !== 'pending') ? serverTimestamp() : null,
                decisionReason: mode === 'admin-create' ? String(fd.get('decisionReason') || '').trim() : '',
                receivedBy: (mode === 'admin-create' && statusVal !== 'pending') ? reviewerName : '',
                receivedDate: (mode === 'admin-create' && statusVal !== 'pending') ? getLocalISODate(now) : '',
                hrObservations: '',
                supportAttachedVerified: Boolean(supportUrl) || fd.get('hasSupport') === 'si',
                requestedBy: selfUid || targetUid,
                requestedByName: reviewerName,
                requestedByRole: role,
                requestedOnBehalf: isOnBehalf,
                createdBy: currentUser?.uid || targetUid,
                createdByRole: role,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };

            await addDoc(collection(_db, "permission_requests"), payload);

            // Notificar a Admin/SST y al colaborador si se radicó a nombre de otra persona
            if (mode === 'request') {
                const notifyIds = [];
                usersMap.forEach((u, uid) => {
                    if (u && u.status === 'active' && (u.role === 'admin' || u.role === 'sst') && uid !== currentUser?.uid) {
                        notifyIds.push(uid);
                    }
                });
                Promise.all(
                    notifyIds.map(uid => sendNotification(
                        uid,
                        'Nueva Solicitud de Permiso',
                        isOnBehalf
                            ? `${reviewerName} radicó una solicitud a nombre de ${employeeName} (${payload.permitCategory}) para ${startDate}.`
                            : `${employeeName} radicó una solicitud (${payload.permitCategory}) para ${startDate}.`,
                        'permit'
                    ).catch(() => null))
                ).catch(() => null);

                if (isOnBehalf) {
                    sendNotification(
                        targetUid,
                        'Solicitud de Permiso Radicada a tu Nombre',
                        `${reviewerName} radicó una solicitud de permiso (${payload.permitCategory}) a tu nombre para ${startDate}.`,
                        'permit'
                    ).catch(() => null);
                }
            } else if (isOnBehalf) {
                sendNotification(
                    targetUid,
                    'Permiso Registrado (GH-FT-06)',
                    `Se registró un permiso (${remTypeVal === 'remunerado' ? 'Remunerado' : 'No Remunerado'}) para ${startDate}.`,
                    'permit'
                ).catch(() => null);
            }

            window.showToast?.(
                mode === 'admin-create'
                    ? 'Permiso registrado y sincronizado con nómina.'
                    : (isOnBehalf ? `Solicitud radicada a nombre de ${employeeName}.` : 'Solicitud de permiso radicada correctamente.'),
                'success'
            );
            closeModal();
            if (typeof options.onSaved === 'function') options.onSaved();
        } catch (err) {
            console.error('Error guardando permiso:', err);
            window.showToast?.(err.message || 'No se pudo guardar la solicitud.', 'error');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = origHtml;
            }
        }
    });
}

/**
 * Modal de revisión, aprobación/negación y clasificación Remunerado/No Remunerado (Solo Admin / SST).
 */
export async function openPermitReviewModal(permitId, options = {}) {
    if (!canApproveOrCreatePermits()) {
        window.showToast?.('Solo Administrador o SST pueden aprobar o negar permisos.', 'error');
        return;
    }

    let permit = allPermitsCache.find(p => p.id === permitId);
    if (!permit) {
        const snap = await getDoc(doc(_db, "permission_requests", permitId));
        if (!snap.exists()) {
            window.showToast?.('No se encontró la solicitud de permiso.', 'error');
            return;
        }
        permit = { id: snap.id, ...snap.data() };
    }

    const currentUser = _getCurrentUser();
    const usersMap = _getUsersMap();
    const reviewer = usersMap.get(currentUser?.uid);
    const reviewerName = reviewer
        ? `${reviewer.firstName || ''} ${reviewer.lastName || ''}`.trim()
        : (currentUser?.email || 'Administración');

    const defaultRem = permit.remunerationType && permit.remunerationType !== 'por_definir'
        ? permit.remunerationType
        : ((permit.permitCategory || '').includes('No Remunerado') ? 'no_remunerado' : 'no_remunerado');

    const modalId = 'permiso-review-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[80] flex items-center justify-center p-3 sm:p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4 animate-scale-up">
            <div class="flex justify-between items-center border-b border-slate-100 pb-3">
                <div>
                    <p class="text-[10px] font-extrabold uppercase text-teal-600">${escapeHtml(permit.consecutive || 'GH-FT-06')} · REVISIÓN</p>
                    <h3 class="text-base font-black text-slate-800">${escapeHtml(permit.employeeName || 'Colaborador')}</h3>
                </div>
                <button type="button" id="perm-rev-close" class="text-slate-400 hover:text-slate-600"><i class="fa-solid fa-xmark text-lg"></i></button>
            </div>

            <div class="bg-slate-50 rounded-xl p-3 border border-slate-200 text-xs space-y-1">
                <p><strong>Tipo:</strong> ${escapeHtml(permit.permitCategory)}${permit.otherCategoryDetail ? ` (${escapeHtml(permit.otherCategoryDetail)})` : ''}</p>
                <p><strong>Fechas:</strong> ${escapeHtml(permit.startDate)} al ${escapeHtml(permit.endDate || permit.startDate)} · <strong>Horario:</strong> ${escapeHtml(formatTime12h(permit.startTime))} – ${escapeHtml(formatTime12h(permit.endTime))}</p>
                <p><strong>Tiempo:</strong> ${Number(permit.totalDays || 0)} día(s) / ${Number(permit.totalHours || 0)} hora(s)</p>
                <p><strong>Motivo:</strong> ${escapeHtml(permit.reason || '')}</p>
                ${permit.supportUrl ? `<p><a href="${escapeHtml(permit.supportUrl)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 font-bold underline"><i class="fa-solid fa-paperclip mr-1"></i>Abrir soporte adjunto</a></p>` : ''}
            </div>

            <form id="perm-review-form" class="space-y-4">
                <div>
                    <label class="block text-xs font-bold text-slate-600 uppercase mb-1.5">4. Decisión *</label>
                    <div class="grid grid-cols-2 gap-2.5">
                        <label class="flex items-center gap-2 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 cursor-pointer text-xs font-bold text-emerald-900">
                            <input type="radio" name="decision" value="approved" ${permit.status !== 'rejected' ? 'checked' : ''} class="text-emerald-600">
                            <span><i class="fa-solid fa-circle-check mr-1 text-emerald-600"></i> Aprobado</span>
                        </label>
                        <label class="flex items-center gap-2 p-3 rounded-xl border border-rose-200 bg-rose-50/50 cursor-pointer text-xs font-bold text-rose-900">
                            <input type="radio" name="decision" value="rejected" ${permit.status === 'rejected' ? 'checked' : ''} class="text-rose-600">
                            <span><i class="fa-solid fa-circle-xmark mr-1 text-rose-600"></i> No Aprobado</span>
                        </label>
                    </div>
                </div>

                <div>
                    <label class="block text-xs font-bold text-slate-600 uppercase mb-1.5">5. Clasificación Nómina (Remunerado / No Remunerado) *</label>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label class="flex items-start gap-2 p-3 rounded-xl border border-indigo-200 bg-indigo-50/50 cursor-pointer text-xs text-indigo-950">
                            <input type="radio" name="remunerationType" value="remunerado" ${defaultRem === 'remunerado' ? 'checked' : ''} class="mt-0.5 text-indigo-600">
                            <div>
                                <span class="font-bold block">Remunerado</span>
                                <span class="text-[10px] text-indigo-700">Conserva salario, descuenta auxilio de transporte.</span>
                            </div>
                        </label>
                        <label class="flex items-start gap-2 p-3 rounded-xl border border-slate-300 bg-slate-50 cursor-pointer text-xs text-slate-900">
                            <input type="radio" name="remunerationType" value="no_remunerado" ${defaultRem !== 'remunerado' ? 'checked' : ''} class="mt-0.5 text-slate-700">
                            <div>
                                <span class="font-bold block">No Remunerado</span>
                                <span class="text-[10px] text-slate-600">Descuenta el día de salario y auxilio en nómina.</span>
                            </div>
                        </label>
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">Días a afectar en Nómina</label>
                        <input type="number" name="totalDays" step="0.25" min="0.25" value="${Number(permit.totalDays || 1)}" class="w-full border border-slate-300 rounded-xl p-2 text-sm font-bold text-slate-800">
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">¿Adjunta soporte verificado?</label>
                        <select name="supportAttachedVerified" class="w-full border border-slate-300 rounded-xl p-2 text-sm font-bold text-slate-800 bg-white">
                            <option value="si" ${(permit.supportAttachedVerified ?? permit.hasSupport) ? 'selected' : ''}>SÍ</option>
                            <option value="no" ${!(permit.supportAttachedVerified ?? permit.hasSupport) ? 'selected' : ''}>NO</option>
                        </select>
                    </div>
                </div>

                <div>
                    <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">Motivo de la decisión *</label>
                    <input type="text" name="decisionReason" value="${escapeHtml(permit.decisionReason || '')}" required placeholder="Ej: Autorizado según soporte presentado..." class="w-full border border-slate-300 rounded-xl p-2.5 text-xs sm:text-sm">
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">Recibido Por (Gestión Humana)</label>
                        <input type="text" name="receivedBy" value="${escapeHtml(permit.receivedBy || reviewerName)}" class="w-full border border-slate-300 rounded-xl p-2 text-xs">
                    </div>
                    <div>
                        <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">Fecha de Recibido</label>
                        <input type="date" name="receivedDate" value="${escapeHtml(permit.receivedDate || getLocalISODate(new Date()))}" class="w-full border border-slate-300 rounded-xl p-2 text-xs">
                    </div>
                </div>

                <div>
                    <label class="block text-[11px] font-bold text-slate-600 uppercase mb-1">Observaciones exclusivas Gestión Humana / SST</label>
                    <textarea name="hrObservations" rows="2" placeholder="Observaciones adicionales..." class="w-full border border-slate-300 rounded-xl p-2 text-xs">${escapeHtml(permit.hrObservations || '')}</textarea>
                </div>

                <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button type="button" id="perm-rev-cancel" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600">Cancelar</button>
                    <button type="submit" id="perm-rev-save" class="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5">
                        <i class="fa-solid fa-check"></i> Guardar Decisión
                    </button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    document.getElementById('perm-rev-close')?.addEventListener('click', close);
    document.getElementById('perm-rev-cancel')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

    const form = document.getElementById('perm-review-form');
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('perm-rev-save');
        const origHtml = btn?.innerHTML || 'Guardar';
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

        try {
            const fd = new FormData(form);
            const decision = String(fd.get('decision') || 'approved');
            const remunerationType = String(fd.get('remunerationType') || 'no_remunerado');
            const totalDays = Math.max(0.25, Number(fd.get('totalDays')) || permit.totalDays || 1);
            const decisionReason = String(fd.get('decisionReason') || '').trim();

            await updateDoc(doc(_db, "permission_requests", permit.id), {
                status: decision,
                remunerationType,
                totalDays,
                decisionReason,
                reviewedBy: currentUser?.uid || null,
                reviewedByName: reviewerName,
                reviewedByRole: String(_getCurrentUserRole() || '').toLowerCase(),
                reviewedAt: serverTimestamp(),
                receivedBy: String(fd.get('receivedBy') || reviewerName).trim(),
                receivedDate: String(fd.get('receivedDate') || getLocalISODate(new Date())),
                hrObservations: String(fd.get('hrObservations') || '').trim(),
                supportAttachedVerified: fd.get('supportAttachedVerified') === 'si',
                updatedAt: serverTimestamp()
            });

            if (permit.userId) {
                const statusWord = decision === 'approved' ? 'APROBADA' : 'NO APROBADA';
                const remWord = decision === 'approved'
                    ? (remunerationType === 'remunerado' ? ' (Remunerado)' : ' (No Remunerado)')
                    : '';
                sendNotification(
                    permit.userId,
                    `Solicitud de Permiso ${statusWord}`,
                    `Tu solicitud ${permit.consecutive || ''} para ${permit.startDate} fue ${statusWord}${remWord}. Motivo: ${decisionReason}`,
                    'permit'
                ).catch(() => null);
            }

            window.showToast?.('Decisión guardada y sincronizada con Nómina.', 'success');
            close();
            if (typeof options.onReviewed === 'function') options.onReviewed();
        } catch (err) {
            console.error('Error guardando revisión de permiso:', err);
            window.showToast?.('No se pudo guardar: ' + err.message, 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
        }
    });
}

/**
 * Abre un modal rápido desde el Dashboard para revisar quién ha solicitado permiso (Admin / SST).
 */
export async function openPendingPermitsModal() {
    if (!canApproveOrCreatePermits()) {
        window.showToast?.('Solo Administrador o SST pueden revisar solicitudes de permiso.', 'warning');
        return;
    }

    const modalId = 'pending-permits-quick-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[74] flex items-center justify-center p-3 sm:p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-scale-up">
            <div class="bg-gradient-to-r from-teal-700 to-emerald-700 text-white px-5 py-4 flex justify-between items-center shrink-0">
                <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-base">
                        <i class="fa-solid fa-file-signature"></i>
                    </div>
                    <div>
                        <h3 class="text-base sm:text-lg font-black leading-tight">Solicitudes de Permiso Pendientes</h3>
                        <p class="text-[11px] text-teal-100">Revisa quién solicitó permiso, aprueba/niega y clasifica en nómina.</p>
                    </div>
                </div>
                <button type="button" id="pending-permits-close" class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div id="pending-permits-modal-body" class="p-4 sm:p-5 overflow-y-auto custom-scrollbar flex-1 space-y-3">
                <div class="flex items-center justify-center py-12"><div class="loader"></div></div>
            </div>

            <div class="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-between items-center gap-2 shrink-0">
                <button type="button" id="pending-permits-go-module" class="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1.5">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> Abrir módulo completo e historial
                </button>
                <button type="button" id="pending-permits-dismiss" class="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700">
                    Cerrar
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    document.getElementById('pending-permits-close')?.addEventListener('click', close);
    document.getElementById('pending-permits-dismiss')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

    document.getElementById('pending-permits-go-module')?.addEventListener('click', async () => {
        close();
        if (typeof window.navigateToView === 'function') {
            await window.navigateToView('permisos');
        }
    });

    const loadPendingList = async () => {
        const body = document.getElementById('pending-permits-modal-body');
        if (!body) return;
        body.innerHTML = `<div class="flex items-center justify-center py-10"><div class="loader"></div></div>`;

        try {
            const snap = await getDocs(query(collection(_db, 'permission_requests'), where('status', '==', 'pending')));
            const pendingList = sortPermitsDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })));

            pendingList.forEach(p => {
                const idx = allPermitsCache.findIndex(x => x.id === p.id);
                if (idx >= 0) allPermitsCache[idx] = p;
                else allPermitsCache.push(p);
            });

            if (pendingList.length === 0) {
                body.innerHTML = `
                    <div class="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center">
                        <div class="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3 text-xl">
                            <i class="fa-solid fa-check-double"></i>
                        </div>
                        <p class="text-sm font-bold text-slate-700">¡Todo al día! No hay solicitudes de permiso pendientes.</p>
                        <p class="text-xs text-slate-500 mt-1">Puedes consultar el historial completo de empleados desde el módulo Permisos.</p>
                    </div>
                `;
                return;
            }

            body.innerHTML = pendingList.map(p => {
                const dateLabel = p.endDate && p.endDate !== p.startDate
                    ? `${escapeHtml(p.startDate)} al ${escapeHtml(p.endDate)}`
                    : escapeHtml(p.startDate || 'N/A');
                const timeLabel = (p.startTime && p.endTime)
                    ? `${formatTime12h(p.startTime)} – ${formatTime12h(p.endTime)}`
                    : 'Jornada';
                const catLabel = p.permitCategory === 'Otro' && p.otherCategoryDetail
                    ? `Otro (${p.otherCategoryDetail})`
                    : (p.permitCategory || 'Permiso');

                return `
                    <div class="bg-white rounded-xl border border-slate-200 hover:border-teal-300 shadow-sm p-4 space-y-2.5 transition-all">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div class="min-w-0">
                                <div class="flex flex-wrap items-center gap-2">
                                    ${p.consecutive ? `<span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHtml(p.consecutive)}</span>` : ''}
                                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">Pendiente</span>
                                    ${p.requestedBy && p.userId && p.requestedBy !== p.userId && p.requestedByName ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200"><i class="fa-solid fa-user-pen"></i> Solicitado por: ${escapeHtml(p.requestedByName)}</span>` : ''}
                                </div>
                                <h4 class="text-sm sm:text-base font-black text-slate-800 mt-1">${escapeHtml(p.employeeName || 'Colaborador')} <span class="text-xs font-semibold text-slate-400">· ${escapeHtml(p.documentType || 'C.C')} ${escapeHtml(p.documentNumber || '')}</span></h4>
                                <p class="text-xs font-bold text-teal-700">${escapeHtml(catLabel)} · ${escapeHtml(p.position || 'Colaborador')}</p>
                            </div>
                            <div class="flex flex-wrap gap-2 shrink-0">
                                <button type="button" data-quick-perm-action="review" data-perm-id="${escapeHtml(p.id)}" class="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm">
                                    <i class="fa-solid fa-gavel"></i> Revisar / Decidir
                                </button>
                                <button type="button" data-quick-perm-action="print" data-perm-id="${escapeHtml(p.id)}" class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1" title="Ver formato GH-FT-06">
                                    <i class="fa-solid fa-print"></i>
                                </button>
                            </div>
                        </div>
                        <div class="bg-slate-50 rounded-lg px-3 py-2 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                            <span><strong class="text-slate-700">Fecha:</strong> ${dateLabel} (${escapeHtml(timeLabel)})</span>
                            <span><strong class="text-slate-700">Tiempo:</strong> ${Number(p.totalDays || 0)}d / ${Number(p.totalHours || 0)}h</span>
                            ${p.supportUrl ? `<a href="${escapeHtml(p.supportUrl)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 font-bold underline"><i class="fa-solid fa-paperclip mr-1"></i>Soporte</a>` : ''}
                        </div>
                        <p class="text-xs text-slate-600"><strong class="text-slate-700">Motivo:</strong> ${escapeHtml(p.reason || '')}</p>
                    </div>
                `;
            }).join('');

            body.querySelectorAll('[data-quick-perm-action]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.dataset.permId;
                    const act = btn.dataset.quickPermAction;
                    if (act === 'review') {
                        openPermitReviewModal(id, { onReviewed: loadPendingList });
                    } else if (act === 'print') {
                        openPermitPrintableModal(id);
                    }
                });
            });
        } catch (err) {
            console.error('Error cargando permisos pendientes:', err);
            body.innerHTML = `<div class="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">Error cargando solicitudes: ${escapeHtml(err.message)}</div>`;
        }
    };

    await loadPendingList();
}

/**
 * Abre la vista imprimible / PDF del formato oficial GH-FT-06.
 */
export async function openPermitPrintableModal(permitId) {
    let permit = allPermitsCache.find(p => p.id === permitId);
    if (!permit) {
        const snap = await getDoc(doc(_db, "permission_requests", permitId));
        if (!snap.exists()) {
            window.showToast?.('No se encontró el registro.', 'error');
            return;
        }
        permit = { id: snap.id, ...snap.data() };
    }

    const mark = (cond) => cond ? '☒' : '☐';
    const [sy, sm, sd] = (permit.startDate || '').split('-');
    const [ey, em, ed] = (permit.endDate || permit.startDate || '').split('-');

    const modalId = 'permiso-print-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[85] flex items-center justify-center p-3 sm:p-5 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
            <div class="px-5 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2 shrink-0">
                <span class="text-xs font-black text-slate-700">Vista Oficial Formato GH-FT-06 · ${escapeHtml(permit.consecutive || '')}</span>
                <div class="flex items-center gap-2">
                    <button type="button" id="perm-print-action" class="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5">
                        <i class="fa-solid fa-print"></i> Imprimir / Guardar PDF
                    </button>
                    <button type="button" id="perm-print-close" class="w-8 h-8 rounded-lg bg-white border border-slate-300 text-slate-600 hover:text-slate-900 flex items-center justify-center">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>

            <div id="perm-printable-sheet" class="p-6 sm:p-8 overflow-y-auto text-xs text-slate-900 bg-white space-y-4">
                <table class="w-full border-collapse border border-slate-800 text-xs">
                    <tbody>
                        <tr>
                            <td rowspan="2" class="border border-slate-800 p-2 w-44 text-center align-middle">
                                <img src="recursos/logo.png" alt="Vidrios Éxito" class="h-12 mx-auto object-contain">
                                <span class="text-[9px] font-bold block mt-1">DISTRIBUIDORA ALUMINIO Y VIDRIOS ÉXITO S.A.S.</span>
                            </td>
                            <td class="border border-slate-800 p-2 text-center font-black text-sm">GESTIÓN HUMANA</td>
                            <td class="border border-slate-800 p-2 w-48 font-bold">
                                <div>CÓDIGO: ${escapeHtml(permit.code || 'GH-FT-06')}</div>
                                <div>VERSIÓN: ${escapeHtml(permit.version || '1')}</div>
                            </td>
                        </tr>
                        <tr>
                            <td class="border border-slate-800 p-2 text-center font-black">SOLICITUD DE LICENCIA O PERMISOS</td>
                            <td class="border border-slate-800 p-2 font-bold">FECHA: ${escapeHtml(permit.startDate || '')} · ${escapeHtml(permit.consecutive || '')}</td>
                        </tr>
                    </tbody>
                </table>

                <table class="w-full border-collapse border border-slate-800 text-xs">
                    <thead>
                        <tr class="bg-slate-200"><th colspan="4" class="border border-slate-800 p-1.5 text-center font-black uppercase">1. Datos del Solicitante</th></tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td colspan="4" class="border border-slate-800 p-2"><strong>NOMBRE COMPLETO DEL COLABORADOR:</strong> ${escapeHtml(permit.employeeName)}</td>
                        </tr>
                        <tr>
                            <td class="border border-slate-800 p-2 font-bold w-40">Documento de identidad:</td>
                            <td class="border border-slate-800 p-2">${mark(permit.documentType === 'C.C')} C.C &nbsp;&nbsp; ${mark(permit.documentType === 'PPT')} PPT</td>
                            <td colspan="2" class="border border-slate-800 p-2"><strong>Número:</strong> ${escapeHtml(permit.documentNumber || 'N/A')}</td>
                        </tr>
                        <tr>
                            <td class="border border-slate-800 p-2 font-bold">Cargo:</td>
                            <td colspan="3" class="border border-slate-800 p-2">${escapeHtml(permit.position || 'Colaborador')}</td>
                        </tr>
                    </tbody>
                </table>

                <table class="w-full border-collapse border border-slate-800 text-xs">
                    <thead>
                        <tr class="bg-slate-200"><th colspan="4" class="border border-slate-800 p-1.5 text-center font-black uppercase">2. Detalle del Permiso Solicitado</th></tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td colspan="2" class="border border-slate-800 p-2">${mark(permit.permitCategory === 'Cita Médica u Odontológica')} Cita Médica u Odontológica</td>
                            <td colspan="2" class="border border-slate-800 p-2">${mark(permit.permitCategory === 'Asunto Académico (No Remunerado)')} Asunto Académico (No Remunerado)</td>
                        </tr>
                        <tr>
                            <td colspan="2" class="border border-slate-800 p-2">${mark(permit.permitCategory === 'Diligencia Personal (No Remunerado)')} Diligencia Personal (No Remunerado)</td>
                            <td colspan="2" class="border border-slate-800 p-2">${mark(permit.permitCategory === 'Otro')} Otro: ${escapeHtml(permit.otherCategoryDetail || '________')}</td>
                        </tr>
                        <tr>
                            <td class="border border-slate-800 p-2 font-bold">Fecha(s) del Permiso:</td>
                            <td class="border border-slate-800 p-2"><strong>Desde:</strong> ${escapeHtml(`${sd || ''}/${sm || ''}/${sy || ''}`)}</td>
                            <td colspan="2" class="border border-slate-800 p-2"><strong>Hasta:</strong> ${escapeHtml(`${ed || ''}/${em || ''}/${ey || ''}`)}</td>
                        </tr>
                        <tr>
                            <td class="border border-slate-800 p-2 font-bold">Horario del Permiso:</td>
                            <td class="border border-slate-800 p-2"><strong>Desde:</strong> ${escapeHtml(formatTime12h(permit.startTime))}</td>
                            <td colspan="2" class="border border-slate-800 p-2"><strong>Hasta:</strong> ${escapeHtml(formatTime12h(permit.endTime))}</td>
                        </tr>
                        <tr>
                            <td colspan="2" class="border border-slate-800 p-2"><strong>Tiempo Total Solicitado — Horas:</strong> ${Number(permit.totalHours || 0)}</td>
                            <td colspan="2" class="border border-slate-800 p-2"><strong>Días:</strong> ${Number(permit.totalDays || 0)}</td>
                        </tr>
                        <tr>
                            <td colspan="4" class="border border-slate-800 p-2"><strong>Motivo Detallado de la Solicitud:</strong><br>${escapeHtml(permit.reason || '')}</td>
                        </tr>
                    </tbody>
                </table>

                <table class="w-full border-collapse border border-slate-800 text-[11px]">
                    <thead>
                        <tr class="bg-slate-200"><th class="border border-slate-800 p-1.5 text-center font-black uppercase">3. Términos, Condiciones y Efectos Laborales</th></tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td class="border border-slate-800 p-2.5 space-y-1.5">
                                <p>Al radicar esta solicitud, el colaborador reconoce y acepta: suspensión temporal del salario y/o auxilio de transporte según clasificación Remunerado/No Remunerado aprobada; aportes de Salud y Pensión conforme a ley (suspensión ARL en no remunerado); descuento en cesantías/vacaciones si aplica; y radicación con 3 días hábiles salvo fuerza mayor.</p>
                                <p><strong>Soportes:</strong> SÍ ${mark(permit.hasSupport)} &nbsp; NO ${mark(!permit.hasSupport)} &nbsp; | &nbsp; <strong>¿Cuál?:</strong> ${escapeHtml(permit.supportDescription || 'N/A')}</p>
                                <p><strong>${mark(permit.acceptedTerms)} Acepto expresamente las condiciones laborales y los efectos salariales descritos.</strong> <span class="text-slate-500">(${escapeHtml(permit.acceptedTermsAt || '')})</span></p>
                            </td>
                        </tr>
                    </tbody>
                </table>

                <table class="w-full border-collapse border border-slate-800 text-xs">
                    <thead>
                        <tr class="bg-slate-200"><th colspan="2" class="border border-slate-800 p-1.5 text-center font-black uppercase">4. Firmas y Aprobación</th></tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td class="border border-slate-800 p-2.5"><strong>Solicitante:</strong> ${escapeHtml(permit.applicantSignatureName || permit.employeeName)}</td>
                            <td class="border border-slate-800 p-2.5"><strong>Jefe Inmediato / Revisor:</strong> ${escapeHtml(permit.reviewedByName || 'Pendiente')}</td>
                        </tr>
                        <tr>
                            <td colspan="2" class="border border-slate-800 p-2.5">
                                <strong>DECISIÓN:</strong> &nbsp; ${mark(permit.status === 'approved')} Aprobado &nbsp;&nbsp;&nbsp; ${mark(permit.status === 'rejected')} No Aprobado &nbsp;&nbsp;&nbsp; ${mark(permit.status === 'pending')} Pendiente
                                <div class="mt-1"><strong>Motivo:</strong> ${escapeHtml(permit.decisionReason || '________________')}</div>
                            </td>
                        </tr>
                    </tbody>
                </table>

                <table class="w-full border-collapse border border-slate-800 text-xs">
                    <thead>
                        <tr class="bg-slate-200"><th colspan="2" class="border border-slate-800 p-1.5 text-center font-black uppercase">5. Espacio Exclusivo para Gestión Humana</th></tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td class="border border-slate-800 p-2"><strong>Recibido Por:</strong> ${escapeHtml(permit.receivedBy || 'N/A')}</td>
                            <td class="border border-slate-800 p-2"><strong>Fecha de Recibido:</strong> ${escapeHtml(permit.receivedDate || formatTimestampReadable(permit.reviewedAt))}</td>
                        </tr>
                        <tr>
                            <td colspan="2" class="border border-slate-800 p-2"><strong>Observaciones:</strong> ${escapeHtml(permit.hrObservations || 'Ninguna')}</td>
                        </tr>
                        <tr>
                            <td class="border border-slate-800 p-2"><strong>Tipo según ley y reglamento:</strong><br>${mark(permit.remunerationType === 'remunerado')} Remunerado &nbsp;&nbsp; ${mark(permit.remunerationType === 'no_remunerado')} No Remunerado</td>
                            <td class="border border-slate-800 p-2"><strong>¿Adjunta soporte?:</strong><br>SÍ ${mark(permit.supportAttachedVerified)} &nbsp;&nbsp; NO ${mark(!permit.supportAttachedVerified)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    document.getElementById('perm-print-close')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

    document.getElementById('perm-print-action')?.addEventListener('click', () => {
        const sheet = document.getElementById('perm-printable-sheet');
        if (!sheet) return;
        const win = window.open('', '_blank', 'width=900,height=700');
        if (!win) {
            window.showToast?.('El navegador bloqueó la ventana de impresión.', 'warning');
            return;
        }
        win.document.write(`
            <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
            <title>Permiso ${escapeHtml(permit.consecutive || 'GH-FT-06')}</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 11px; color: #111; margin: 20px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
                th, td { border: 1px solid #1e293b; padding: 6px; text-align: left; vertical-align: top; }
                th { background: #e2e8f0; text-align: center; font-weight: bold; }
                img { max-height: 48px; }
            </style>
            </head><body>${sheet.innerHTML}</body></html>
        `);
        win.document.close();
        win.focus();
        setTimeout(() => { win.print(); }, 250);
    });
}
