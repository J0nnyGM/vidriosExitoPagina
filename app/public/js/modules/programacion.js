// js/modules/programacion.js

import { db } from '../core/firebase-config.js';
import {
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    limit,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { normalizeString, isUserIncapacitatedOnDate } from '../core/utils.js';

const DIAS_SEMANA_UPPER = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
const MESES_UPPER = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const DIAS_SEMANA_CAP = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_CAP = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

let _db = db;
let _getUsersMap = () => window.usersMap || new Map();
let _getCurrentUser = () => window.currentUser || null;
let _getCurrentUserRole = () => window.currentUserRole || 'operario';

let activeTab = 'calendario';
let selectedDateStr = '';
let calendarMonthDate = null;
let monthSchedulesMap = new Map();
let projectsCache = [];
let companyNameCache = null;
let unsubscribeSelectedDay = null;
let currentDaySchedule = null;

/**
 * Inicializa el módulo de Programación de Obras y Cuadrillas.
 */
export function initProgramacion(firestoreDb, deps = {}) {
    _db = firestoreDb || db;
    if (typeof deps.getUsersMap === 'function') _getUsersMap = deps.getUsersMap;
    if (typeof deps.getCurrentUser === 'function') _getCurrentUser = deps.getCurrentUser;
    if (typeof deps.getCurrentUserRole === 'function') _getCurrentUserRole = deps.getCurrentUserRole;
}

/**
 * Formatea un objeto Date en YYYY-MM-DD usando la zona horaria local.
 */
export function getLocalISODate(dateObj = new Date()) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/**
 * Suma o resta días calendario sobre una fecha YYYY-MM-DD de forma segura.
 */
export function addDaysToISODate(isoDate, offsetDays) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    dt.setDate(dt.getDate() + offsetDays);
    return getLocalISODate(dt);
}

/**
 * Devuelve la fecha en español formato largo: "LUNES 7 DE DICIEMBRE DE 2026".
 */
export function formatSpanishLongDate(isoDate, uppercase = false) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    if (uppercase) {
        return `${DIAS_SEMANA_UPPER[dt.getDay()]} ${d} DE ${MESES_UPPER[dt.getMonth()]} DE ${y}`;
    }
    return `${DIAS_SEMANA_CAP[dt.getDay()]} ${d} de ${MESES_CAP[dt.getMonth()]} de ${y}`;
}

/**
 * Convierte hora HH:mm (24h) a formato 12h tipo "7:30 am" / "3:30 pm".
 */
export function formatTime12h(hhmm) {
    if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return hhmm || '';
    const [rawH, rawM] = hhmm.split(':').map(Number);
    if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
    const suffix = rawH >= 12 ? 'pm' : 'am';
    const hour12 = rawH % 12 === 0 ? 12 : rawH % 12;
    return `${hour12}:${String(rawM).padStart(2, '0')} ${suffix}`;
}

/**
 * Calcula duración en minutos entre startTime y endTime (HH:mm).
 */
export function calculateDurationMinutes(startTime, endTime) {
    if (!startTime || !endTime || !startTime.includes(':') || !endTime.includes(':')) return 0;
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
    let diff = (eh * 60 + em) - (sh * 60 + sm);
    if (diff < 0) diff += 24 * 60;
    return diff;
}

/**
 * Formatea una duración en minutos como texto legible (ej: "8h", "8h 30m").
 */
export function formatMinutesToHoursLabel(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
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

function getMemberDisplayName(uid, fallbackName = '') {
    const users = _getUsersMap();
    const u = users && typeof users.get === 'function' ? users.get(uid) : null;
    if (u) {
        const full = `${u.firstName || ''} ${u.lastName || ''}`.trim();
        if (full) return full;
    }
    return fallbackName || 'Colaborador';
}

function resolveGroupMembers(group, usersMapOverride) {
    const users = usersMapOverride || _getUsersMap();
    const snapshotMap = new Map();
    if (Array.isArray(group?.membersSnapshot)) {
        group.membersSnapshot.forEach(item => {
            if (item && item.uid) snapshotMap.set(item.uid, item.name || '');
        });
    }

    const memberIds = Array.isArray(group?.memberIds) ? group.memberIds : [];
    const registered = memberIds.map(uid => {
        const u = users && typeof users.get === 'function' ? users.get(uid) : null;
        const name = u
            ? (`${u.firstName || ''} ${u.lastName || ''}`.trim() || snapshotMap.get(uid) || 'Colaborador')
            : (snapshotMap.get(uid) || 'Colaborador');
        return {
            uid,
            name,
            photo: u?.profilePhotoURL || '',
            role: u?.role || '',
            isGuest: false
        };
    });

    const guests = Array.isArray(group?.guestMembers)
        ? group.guestMembers.filter(Boolean).map(name => ({
            uid: null,
            name: String(name).trim(),
            photo: '',
            role: 'Externo',
            isGuest: true
        }))
        : [];

    return [...registered, ...guests];
}

export const ADMIN_PROGRAMACION_ROLES = new Set(['admin', 'nomina']);

/**
 * Clasifica al personal activo no asignado a ninguna cuadrilla del día:
 * - workshopMembers: personal operativo sobrante que asiste al taller.
 * - manuallyExcluded: personal operativo excluido manualmente para ese día.
 * - adminOmitted: personal administrativo (admin/nómina), omitido salvo que esté programado en una cuadrilla.
 * - incapacitatedOmitted: personal con incapacidad vigente en esa fecha.
 */
export function computeDayTallerBreakdown(groups = [], usersMap = _getUsersMap(), isoDate = '', excludedIds = [], options = {}) {
    const adminRoles = options.adminRoles instanceof Set ? options.adminRoles : ADMIN_PROGRAMACION_ROLES;
    const assignedIds = new Set();
    if (Array.isArray(groups)) {
        groups.forEach(g => {
            if (Array.isArray(g?.memberIds)) {
                g.memberIds.forEach(uid => {
                    if (uid) assignedIds.add(uid);
                });
            }
        });
    }

    const excludedSet = new Set(Array.isArray(excludedIds) ? excludedIds : []);
    const workshopMembers = [];
    const manuallyExcluded = [];
    const adminOmitted = [];
    const incapacitatedOmitted = [];

    if (usersMap && typeof usersMap.forEach === 'function') {
        usersMap.forEach((u, uid) => {
            if (!u || u.status !== 'active') return;
            if (assignedIds.has(uid)) return;

            const name = `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || 'Colaborador';
            const role = String(u.role || 'operario').trim().toLowerCase();
            const entry = { uid, name, role, photo: u.profilePhotoURL || '' };

            if (isoDate && isUserIncapacitatedOnDate(u, isoDate)) {
                incapacitatedOmitted.push(entry);
                return;
            }
            if (adminRoles.has(role)) {
                adminOmitted.push(entry);
                return;
            }
            if (excludedSet.has(uid)) {
                manuallyExcluded.push(entry);
                return;
            }
            workshopMembers.push(entry);
        });
    }

    const byName = (a, b) => a.name.localeCompare(b.name, 'es');
    workshopMembers.sort(byName);
    manuallyExcluded.sort(byName);
    adminOmitted.sort(byName);
    incapacitatedOmitted.sort(byName);

    return { workshopMembers, manuallyExcluded, adminOmitted, incapacitatedOmitted };
}

/**
 * Devuelve el personal operativo sobrante que debe aparecer en "ASISTENCIA AL TALLER".
 * El personal administrativo (admin/nómina) queda excluido a menos que esté programado en una cuadrilla.
 */
export function getUnassignedTallerMembers(groups = [], usersMap = _getUsersMap(), isoDate = '', options = {}) {
    const excludedIds = Array.isArray(options?.excludedIds) ? options.excludedIds : [];
    const { workshopMembers } = computeDayTallerBreakdown(groups, usersMap, isoDate, excludedIds, options);
    return workshopMembers;
}

/**
 * Construye el mensaje formateado para WhatsApp configurado para la empresa,
 * incluyendo nota general del día (si existe) y bloque ASISTENCIA AL TALLER para el personal operativo sobrante.
 */
export function buildWhatsAppScheduleMessage(isoDate, groups = [], companyName = 'VIDRIOS ÉXITO', extraOptions = {}) {
    const cleanCompany = (companyName || 'VIDRIOS ÉXITO').trim().toUpperCase();
    const headerDate = formatSpanishLongDate(isoDate, true);
    const headerLine = `*PROGRAMACIÓN ${cleanCompany}, ${headerDate}* 🪟🏗️`;

    const {
        dailyNote = '',
        unassignedTallerMembers = [],
        includeTaller = true,
        tallerTitle = 'ASISTENCIA AL TALLER',
        tallerNote = ''
    } = extraOptions || {};

    const cleanDailyNote = String(dailyNote || '').trim();
    const hasGroups = Array.isArray(groups) && groups.length > 0;
    const tallerList = includeTaller !== false && Array.isArray(unassignedTallerMembers)
        ? unassignedTallerMembers.filter(Boolean)
        : [];
    const hasTaller = tallerList.length > 0;

    if (!hasGroups && !hasTaller && !cleanDailyNote) {
        return `${headerLine}\n\nSin cuadrillas programadas para esta fecha.`;
    }

    const topParts = [headerLine];
    if (cleanDailyNote) {
        topParts.push(`📌 *Nota:* ${cleanDailyNote}`);
    }
    const headerSection = topParts.join('\n\n');

    const blocks = (hasGroups ? groups : []).map(group => {
        const groupTitle = (group.groupName || 'CUADRILLA').trim().toUpperCase();
        const code = (group.projectCode || '').trim().toUpperCase();
        const rawProjName = (group.projectName || 'OBRA POR DEFINIR').trim().toUpperCase();

        // Evitar repetir código si el nombre de la obra ya inicia con el código
        const obraHeadline = code && !rawProjName.startsWith(code)
            ? `${code} ${rawProjName}`
            : rawProjName;

        const address = (group.address || 'Por confirmar').trim();
        const logistics = (group.logistics || 'Estándar de obra').trim();
        const scheduleRange = (group.startTime && group.endTime)
            ? `${formatTime12h(group.startTime)} – ${formatTime12h(group.endTime)}`
            : (group.scheduleLabel || '7:30 am – 4:30 pm');

        const members = resolveGroupMembers(group);
        const memberLines = members.length > 0
            ? members.map(m => `•\t${m.name}`).join('\n')
            : '•\tPor asignar';

        const lines = [
            groupTitle,
            obraHeadline,
            `Código: ${code || 'S/C'}`,
            `Dirección: ${address}`,
            `Logística: ${logistics}`,
            `Horario de obra: ${scheduleRange}`
        ];

        if (group.notes && group.notes.trim()) {
            lines.push(`Observación: ${group.notes.trim()}`);
        }

        return `${lines.join('\n')}\n\n${memberLines}`;
    });

    if (hasTaller) {
        const cleanTallerTitle = (tallerTitle || 'ASISTENCIA AL TALLER').trim().toUpperCase();
        const tallerHeader = [cleanTallerTitle];
        const cleanTallerNote = String(tallerNote || '').trim();
        if (cleanTallerNote) {
            tallerHeader.push(`Nota: ${cleanTallerNote}`);
        }
        const tallerMembersLines = tallerList.map(m => `•\t${typeof m === 'string' ? m : (m.name || 'Colaborador')}`).join('\n');
        blocks.push(`${tallerHeader.join('\n')}\n\n${tallerMembersLines}`);
    }

    if (blocks.length === 0) {
        return `${headerSection}\n\nSin cuadrillas programadas para esta fecha.`;
    }

    return `${headerSection}\n\n${blocks.join('\n\n\n\n')}`;
}

/**
 * Calcula los días a mostrar para la vista del personal:
 * - Siempre incluye el día actual (todayStr) primero.
 * - Si tiene programación en días posteriores (date > todayStr), incluye hasta los próximos 3 días donde está programado.
 * - Si NO tiene programación futura, devuelve únicamente el día actual.
 */
export function buildStaffVisibleSchedule(scheduleDocs = [], userId, todayStr = getLocalISODate()) {
    if (!userId) {
        return {
            todayDate: todayStr,
            todayGroups: [],
            todayNote: '',
            todayScheduleDoc: null,
            upcomingDays: []
        };
    }

    const todayGroups = [];
    const upcomingDays = [];
    let todayScheduleDoc = null;

    const sortedDocs = [...scheduleDocs]
        .filter(d => d && d.date && d.date >= todayStr)
        .sort((a, b) => a.date.localeCompare(b.date));

    for (const dayDoc of sortedDocs) {
        const matchingGroups = (dayDoc.groups || []).filter(
            g => Array.isArray(g.memberIds) && g.memberIds.includes(userId)
        );
        if (dayDoc.date === todayStr) {
            todayScheduleDoc = dayDoc;
            todayGroups.push(...matchingGroups);
        } else if (matchingGroups.length > 0 && upcomingDays.length < 3) {
            upcomingDays.push({
                date: dayDoc.date,
                dailyNote: String(dayDoc.dailyNote || '').trim(),
                groups: matchingGroups
            });
        }
    }

    return {
        todayDate: todayStr,
        todayGroups,
        todayNote: String(todayScheduleDoc?.dailyNote || '').trim(),
        todayScheduleDoc,
        upcomingDays
    };
}

/**
 * Calcula el resumen acumulado de tiempo por obra a partir de documentos de programación.
 */
export function aggregateTimeByProject(scheduleDocs = [], options = {}) {
    const { startDate = '', endDate = '', searchTerm = '', usersMap = _getUsersMap() } = options;
    const normSearch = normalizeString(searchTerm || '');
    const projectTotals = new Map();

    const sortedDocs = [...scheduleDocs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    for (const dayDoc of sortedDocs) {
        const dateStr = dayDoc.date;
        if (!dateStr) continue;
        if (startDate && dateStr < startDate) continue;
        if (endDate && dateStr > endDate) continue;

        for (const group of (dayDoc.groups || [])) {
            const members = resolveGroupMembers(group, usersMap);
            const code = (group.projectCode || '').trim();
            const projName = (group.projectName || 'Obra sin nombre').trim();
            const key = group.projectId
                ? `id:${group.projectId}`
                : `name:${normalizeString(code ? `${code}_${projName}` : projName)}`;

            if (normSearch) {
                const haystack = normalizeString([
                    projName,
                    code,
                    group.groupName,
                    group.address,
                    ...members.map(m => m.name)
                ].join(' '));
                if (!haystack.includes(normSearch)) continue;
            }

            if (!projectTotals.has(key)) {
                projectTotals.set(key, {
                    key,
                    projectId: group.projectId || '',
                    projectCode: code,
                    projectName: projName,
                    address: group.address || '',
                    uniqueDates: new Set(),
                    shiftCount: 0,
                    totalBlockMinutes: 0,
                    totalPersonMinutes: 0,
                    collaborators: new Map(),
                    logs: []
                });
            }

            const agg = projectTotals.get(key);
            if (!agg.address && group.address) agg.address = group.address;
            if (!agg.projectCode && code) agg.projectCode = code;

            const durMins = typeof group.durationMinutes === 'number' && group.durationMinutes > 0
                ? group.durationMinutes
                : calculateDurationMinutes(group.startTime || '07:30', group.endTime || '16:30');

            agg.uniqueDates.add(dateStr);
            agg.shiftCount += 1;
            agg.totalBlockMinutes += durMins;
            agg.totalPersonMinutes += durMins * Math.max(members.length, 0);

            for (const m of members) {
                const mKey = m.uid || `guest:${normalizeString(m.name)}`;
                if (!agg.collaborators.has(mKey)) {
                    agg.collaborators.set(mKey, {
                        uid: m.uid,
                        name: m.name,
                        photo: m.photo,
                        uniqueDates: new Set(),
                        shifts: 0,
                        totalMinutes: 0
                    });
                }
                const col = agg.collaborators.get(mKey);
                col.uniqueDates.add(dateStr);
                col.shifts += 1;
                col.totalMinutes += durMins;
            }

            agg.logs.push({
                date: dateStr,
                groupName: group.groupName || 'Cuadrilla',
                startTime: group.startTime || '',
                endTime: group.endTime || '',
                durationMinutes: durMins,
                logistics: group.logistics || '',
                members: members.map(m => m.name)
            });
        }
    }

    return Array.from(projectTotals.values()).map(item => ({
        ...item,
        daysCount: item.uniqueDates.size,
        collaboratorsList: Array.from(item.collaborators.values())
            .map(c => ({ ...c, daysCount: c.uniqueDates.size }))
            .sort((a, b) => b.totalMinutes - a.totalMinutes)
    })).sort((a, b) => b.totalPersonMinutes - a.totalPersonMinutes || b.totalBlockMinutes - a.totalBlockMinutes);
}

async function fetchCompanyName() {
    if (companyNameCache) return companyNameCache;
    try {
        const snap = await getDoc(doc(_db, "system", "generalConfig"));
        if (snap.exists()) {
            const data = snap.data();
            const rawName = data.empresa?.nombre || data.empresaNombre || data.nombre || '';
            if (rawName && rawName.trim()) {
                companyNameCache = rawName.trim();
                return companyNameCache;
            }
        }
    } catch (e) {
        console.warn("No se pudo cargar nombre de empresa para Programación:", e);
    }
    companyNameCache = 'VIDRIOS ÉXITO';
    return companyNameCache;
}

async function fetchProjectsList() {
    try {
        const snap = await getDocs(collection(_db, "projects"));
        projectsCache = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(p => p.status !== 'archived')
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } catch (e) {
        console.warn("Error cargando lista de proyectos:", e);
        projectsCache = [];
    }
    return projectsCache;
}

function getMonthBounds(dateObj) {
    const y = dateObj.getFullYear();
    const m = dateObj.getMonth();
    const start = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m + 1, 0).getDate();
    const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { year: y, month: m, start, end, lastDay };
}

async function loadMonthSchedules(dateObj) {
    const { start, end } = getMonthBounds(dateObj);
    try {
        const q = query(
            collection(_db, "work_schedules"),
            where("date", ">=", start),
            where("date", "<=", end),
            orderBy("date", "asc")
        );
        const snap = await getDocs(q);
        monthSchedulesMap.clear();
        snap.forEach(d => {
            monthSchedulesMap.set(d.id, { id: d.id, ...d.data() });
        });
    } catch (e) {
        console.error("Error cargando calendario mensual:", e);
    }
}

export async function loadProgramacionView() {
    const container = document.getElementById('programacion-view');
    if (!container) return;

    const user = _getCurrentUser();
    const role = _getCurrentUserRole();
    const isAdmin = role === 'admin';

    if (!selectedDateStr) selectedDateStr = getLocalISODate(new Date());
    if (!calendarMonthDate) {
        const [y, m] = selectedDateStr.split('-').map(Number);
        calendarMonthDate = new Date(y, m - 1, 1, 12, 0, 0);
    }

    if (typeof window.usersMapPromise === 'object' && window.usersMapPromise !== null) {
        try { await window.usersMapPromise; } catch (_) {}
    }

    if (!isAdmin) {
        await renderStaffProgramacionShell(container, user);
        return;
    }

    // Vista Administrador
    container.innerHTML = `
        <div class="space-y-6 animate-fade-in">
            <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative overflow-hidden">
                <div class="absolute top-0 right-0 w-36 h-36 bg-teal-50 rounded-full -mr-16 -mt-16 opacity-60 pointer-events-none"></div>
                <div class="flex items-center gap-3.5 sm:gap-4 relative z-10 w-full md:w-auto">
                    <div class="w-11 h-11 sm:w-12 sm:h-12 bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-xl flex items-center justify-center text-xl sm:text-2xl shadow-md shrink-0">
                        <i class="fa-solid fa-calendar-days"></i>
                    </div>
                    <div class="min-w-0">
                        <h1 class="text-xl sm:text-2xl font-black text-slate-800 tracking-tight leading-tight">Programación de Obras</h1>
                        <p class="text-xs text-slate-500 font-medium mt-0.5">Organiza cuadrillas, controla tiempos por obra y comparte por WhatsApp</p>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 relative z-10 w-full md:w-auto">
                    <button type="button" id="prog-new-group-top-btn" class="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-sm shadow-sm flex items-center justify-center gap-2 transition-all">
                        <i class="fa-solid fa-plus"></i> Agregar Cuadrilla
                    </button>
                </div>
            </div>

            <div class="border-b border-slate-200">
                <nav id="prog-tabs-nav" class="-mb-px flex space-x-6 sm:space-x-8 overflow-x-auto no-scrollbar">
                    <button type="button" data-prog-tab="calendario" class="prog-tab-btn whitespace-nowrap py-3.5 px-1 border-b-2 font-bold text-sm transition-all flex items-center gap-2 border-emerald-600 text-emerald-700">
                        <i class="fa-regular fa-calendar-check"></i> Calendario & Cuadrillas
                    </button>
                    <button type="button" data-prog-tab="tiempos" class="prog-tab-btn whitespace-nowrap py-3.5 px-1 border-b-2 font-bold text-sm transition-all flex items-center gap-2 border-transparent text-slate-500 hover:text-slate-700">
                        <i class="fa-solid fa-stopwatch"></i> Tiempo por Obra
                    </button>
                    <button type="button" data-prog-tab="personal" class="prog-tab-btn whitespace-nowrap py-3.5 px-1 border-b-2 font-bold text-sm transition-all flex items-center gap-2 border-transparent text-slate-500 hover:text-slate-700">
                        <i class="fa-solid fa-user-check"></i> Mi Programación
                    </button>
                </nav>
            </div>

            <div id="prog-tab-content" class="min-h-[420px]">
                <div class="flex items-center justify-center py-16"><div class="loader"></div></div>
            </div>
        </div>
    `;

    container.querySelectorAll('.prog-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchAdminTab(btn.dataset.progTab));
    });

    const topBtn = document.getElementById('prog-new-group-top-btn');
    if (topBtn) {
        topBtn.addEventListener('click', () => {
            if (activeTab !== 'calendario') switchAdminTab('calendario');
            openGroupFormModal();
        });
    }

    await Promise.all([fetchCompanyName(), fetchProjectsList()]);
    switchAdminTab(activeTab);
}

async function switchAdminTab(tabName) {
    activeTab = tabName || 'calendario';
    document.querySelectorAll('.prog-tab-btn').forEach(btn => {
        const isCurrent = btn.dataset.progTab === activeTab;
        btn.className = `prog-tab-btn whitespace-nowrap py-3.5 px-1 border-b-2 font-bold text-sm transition-all flex items-center gap-2 ${
            isCurrent
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
        }`;
    });

    const content = document.getElementById('prog-tab-content');
    if (!content) return;

    if (activeTab === 'calendario') {
        await renderAdminCalendarWorkspace(content);
    } else if (activeTab === 'tiempos') {
        await renderTimeByProjectTab(content);
    } else if (activeTab === 'personal') {
        await renderStaffScheduleContent(content, _getCurrentUser());
    }
}

async function renderStaffProgramacionShell(container, user) {
    container.innerHTML = `
        <div class="space-y-6 animate-fade-in">
            <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 relative overflow-hidden">
                <div class="absolute top-0 right-0 w-32 h-32 bg-teal-50 rounded-full -mr-16 -mt-16 opacity-60 pointer-events-none"></div>
                <div class="w-11 h-11 sm:w-12 sm:h-12 bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-xl flex items-center justify-center text-xl sm:text-2xl shadow-md shrink-0 relative z-10">
                    <i class="fa-solid fa-calendar-user"></i>
                </div>
                <div class="min-w-0 relative z-10">
                    <h1 class="text-xl sm:text-2xl font-black text-slate-800 tracking-tight leading-tight">Mi Programación</h1>
                    <p class="text-xs text-slate-500 font-medium mt-0.5">Obra asignada, horario y compañeros de equipo</p>
                </div>
            </div>
            <div id="staff-prog-body" class="min-h-[300px]">
                <div class="flex items-center justify-center py-16"><div class="loader"></div></div>
            </div>
        </div>
    `;
    const body = document.getElementById('staff-prog-body');
    await renderStaffScheduleContent(body, user);
}

async function renderStaffScheduleContent(targetEl, user) {
    if (!targetEl) return;
    if (!user) {
        targetEl.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-slate-500">Inicia sesión para consultar tu programación.</div>`;
        return;
    }

    targetEl.innerHTML = `<div class="flex items-center justify-center py-14"><div class="loader"></div></div>`;

    const todayStr = getLocalISODate(new Date());
    try {
        const q = query(
            collection(_db, "work_schedules"),
            where("date", ">=", todayStr),
            orderBy("date", "asc"),
            limit(30)
        );
        const snap = await getDocs(q);
        const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const { todayDate, todayGroups, todayNote, todayScheduleDoc, upcomingDays } = buildStaffVisibleSchedule(docs, user.uid, todayStr);
        const currentUserInfo = _getUsersMap().get(user.uid);
        const currentRole = String(currentUserInfo?.role || _getCurrentUserRole() || 'operario').trim().toLowerCase();
        const isAdminRole = ADMIN_PROGRAMACION_ROLES.has(currentRole);

        let tallerTeammates = [];
        let isAssignedToTallerToday = false;
        if (todayGroups.length === 0 && todayScheduleDoc && !isAdminRole && todayScheduleDoc.includeTaller !== false) {
            const breakdown = computeDayTallerBreakdown(
                todayScheduleDoc.groups || [],
                _getUsersMap(),
                todayDate,
                todayScheduleDoc.excludedTallerIds || []
            );
            tallerTeammates = breakdown.workshopMembers;
            isAssignedToTallerToday = tallerTeammates.some(m => m.uid === user.uid);
        }

        const renderAssignmentCard = (group, isToday) => {
            const members = resolveGroupMembers(group);
            const scheduleLabel = (group.startTime && group.endTime)
                ? `${formatTime12h(group.startTime)} – ${formatTime12h(group.endTime)}`
                : 'Por confirmar';
            const obraTitle = group.projectCode && !(group.projectName || '').toUpperCase().startsWith(group.projectCode.toUpperCase())
                ? `${group.projectCode} · ${group.projectName || 'Obra asignada'}`
                : (group.projectName || 'Obra asignada');

            const membersHtml = members.map(m => {
                const isSelf = m.uid === user.uid;
                const initials = m.name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'C';
                return `
                    <div class="flex items-center gap-2.5 px-3 py-2 rounded-xl border ${isSelf ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-slate-50 border-slate-200/80 text-slate-700'}">
                        ${m.photo
                            ? `<img src="${escapeHtml(m.photo)}" class="w-8 h-8 rounded-full object-cover border border-white shadow-sm shrink-0" alt="${escapeHtml(m.name)}">`
                            : `<div class="w-8 h-8 rounded-full ${isSelf ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'} flex items-center justify-center text-xs font-bold shrink-0">${escapeHtml(initials)}</div>`
                        }
                        <div class="min-w-0">
                            <p class="text-xs font-bold truncate">${escapeHtml(m.name)} ${isSelf ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white font-bold">Tú</span>' : ''}</p>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div class="bg-white rounded-2xl shadow-sm border ${isToday ? 'border-emerald-200' : 'border-slate-200/80'} overflow-hidden">
                    <div class="${isToday ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white' : 'bg-slate-800 text-white'} px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="min-w-0">
                            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/20 inline-block mb-1">${escapeHtml(group.groupName || 'Cuadrilla')}</span>
                            <h3 class="text-base sm:text-lg font-black leading-snug break-words">${escapeHtml(obraTitle)}</h3>
                        </div>
                        <div class="text-xs font-bold bg-white/15 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-center shrink-0">
                            <i class="fa-regular fa-clock"></i> ${escapeHtml(scheduleLabel)}
                        </div>
                    </div>
                    <div class="p-4 sm:p-5 space-y-4">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                            <div class="bg-slate-50 rounded-xl p-3 border border-slate-100">
                                <p class="text-[10px] font-bold uppercase text-slate-400">Código</p>
                                <p class="font-bold text-slate-800 mt-0.5">${escapeHtml(group.projectCode || 'N/A')}</p>
                            </div>
                            <div class="bg-slate-50 rounded-xl p-3 border border-slate-100">
                                <p class="text-[10px] font-bold uppercase text-slate-400">Dirección</p>
                                <p class="font-bold text-slate-800 mt-0.5 break-words">${escapeHtml(group.address || 'Por confirmar')}</p>
                            </div>
                            <div class="bg-slate-50 rounded-xl p-3 border border-slate-100">
                                <p class="text-[10px] font-bold uppercase text-slate-400">Logística</p>
                                <p class="font-bold text-slate-800 mt-0.5 break-words">${escapeHtml(group.logistics || 'Estándar de obra')}</p>
                            </div>
                        </div>
                        ${group.notes ? `
                            <div class="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900">
                                <span class="font-bold uppercase text-[10px] block text-amber-700 mb-0.5">Observación</span>
                                ${escapeHtml(group.notes)}
                            </div>
                        ` : ''}
                        <div>
                            <p class="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
                                <i class="fa-solid fa-users text-emerald-600"></i> Con quién estás asignado (${members.length})
                            </p>
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                ${membersHtml}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        };

        const renderTallerCard = () => {
            const membersHtml = tallerTeammates.map(m => {
                const isSelf = m.uid === user.uid;
                const initials = m.name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'C';
                return `
                    <div class="flex items-center gap-2.5 px-3 py-2 rounded-xl border ${isSelf ? 'bg-amber-50 border-amber-300 text-amber-950' : 'bg-slate-50 border-slate-200/80 text-slate-700'}">
                        ${m.photo
                            ? `<img src="${escapeHtml(m.photo)}" class="w-8 h-8 rounded-full object-cover border border-white shadow-sm shrink-0" alt="${escapeHtml(m.name)}">`
                            : `<div class="w-8 h-8 rounded-full ${isSelf ? 'bg-amber-600 text-white' : 'bg-slate-200 text-slate-700'} flex items-center justify-center text-xs font-bold shrink-0">${escapeHtml(initials)}</div>`
                        }
                        <div class="min-w-0">
                            <p class="text-xs font-bold truncate">${escapeHtml(m.name)} ${isSelf ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-600 text-white font-bold">Tú</span>' : ''}</p>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div class="bg-white rounded-2xl shadow-sm border border-amber-200 overflow-hidden">
                    <div class="bg-gradient-to-r from-amber-600 to-orange-600 text-white px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="min-w-0">
                            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/20 inline-block mb-1">Asignación del día</span>
                            <h3 class="text-base sm:text-lg font-black leading-snug break-words"><i class="fa-solid fa-warehouse mr-1.5"></i>Asistencia al Taller</h3>
                        </div>
                    </div>
                    <div class="p-4 sm:p-5 space-y-4">
                        <p class="text-xs sm:text-sm text-slate-600">Hoy no tienes salida a obra externa; debes presentarte en el taller según el horario indicado en la nota general.</p>
                        <div>
                            <p class="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
                                <i class="fa-solid fa-users text-amber-600"></i> Personal en taller (${tallerTeammates.length})
                            </p>
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                ${membersHtml}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        };

        const todayNoteHtml = todayNote
            ? `
                <div class="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5">
                    <i class="fa-solid fa-bullhorn text-amber-600 mt-0.5 shrink-0"></i>
                    <div>
                        <span class="font-extrabold uppercase text-[10px] tracking-wider text-amber-700 block">Nota del día</span>
                        <span class="font-semibold">${escapeHtml(todayNote)}</span>
                    </div>
                </div>
            `
            : '';

        let todayBodyHtml = '';
        let todayBadgeText = 'Sin asignación hoy';
        let todayBadgeClass = 'bg-slate-100 text-slate-600';

        if (todayGroups.length > 0) {
            todayBodyHtml = `<div class="space-y-4">${todayGroups.map(g => renderAssignmentCard(g, true)).join('')}</div>`;
            todayBadgeText = `${todayGroups.length} asignación(es)`;
            todayBadgeClass = 'bg-emerald-100 text-emerald-700';
        } else if (isAssignedToTallerToday) {
            todayBodyHtml = renderTallerCard();
            todayBadgeText = 'Asistencia al Taller';
            todayBadgeClass = 'bg-amber-100 text-amber-800';
        } else {
            todayBodyHtml = `
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 sm:p-8 text-center">
                    <div class="w-14 h-14 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3 text-2xl">
                        <i class="fa-regular fa-calendar-xmark"></i>
                    </div>
                    <h3 class="text-base font-bold text-slate-700">${isAdminRole ? 'Sin salida a obra programada' : 'No estás programado para hoy'}</h3>
                    <p class="text-xs text-slate-500 mt-1">${isAdminRole ? 'El personal administrativo solo aparece en cuadrillas cuando es programado directamente en una obra.' : 'Si requieres confirmación de tu cuadrilla u horario, consulta con administración.'}</p>
                </div>
            `;
        }

        const todaySectionHtml = `
            <section class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h2 class="text-sm sm:text-base font-black text-slate-800 uppercase tracking-wide flex items-center gap-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                        Hoy — ${escapeHtml(formatSpanishLongDate(todayDate, false))}
                    </h2>
                    <span class="text-xs font-bold px-2.5 py-1 rounded-full ${todayBadgeClass}">
                        ${escapeHtml(todayBadgeText)}
                    </span>
                </div>
                ${todayNoteHtml}
                ${todayBodyHtml}
            </section>
        `;

        // Solo mostrar próximos días (máx. 3) si el colaborador tiene programación futura asignada
        const upcomingSectionHtml = upcomingDays.length > 0
            ? `
                <section class="space-y-4 pt-2">
                    <div class="flex items-center justify-between">
                        <h2 class="text-sm sm:text-base font-black text-slate-800 uppercase tracking-wide flex items-center gap-2">
                            <i class="fa-solid fa-forward text-indigo-600"></i>
                            Próximos días programados (${upcomingDays.length})
                        </h2>
                    </div>
                    <div class="space-y-5">
                        ${upcomingDays.map(day => `
                            <div class="space-y-2.5">
                                <div class="flex flex-wrap items-center gap-2">
                                    <p class="text-xs font-extrabold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-lg inline-block">
                                        <i class="fa-regular fa-calendar mr-1.5"></i>${escapeHtml(formatSpanishLongDate(day.date, false))}
                                    </p>
                                    ${day.dailyNote ? `<span class="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg"><i class="fa-solid fa-bullhorn mr-1"></i>${escapeHtml(day.dailyNote)}</span>` : ''}
                                </div>
                                <div class="space-y-3">
                                    ${day.groups.map(g => renderAssignmentCard(g, false)).join('')}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </section>
            `
            : '';

        targetEl.innerHTML = `<div class="space-y-6">${todaySectionHtml}${upcomingSectionHtml}</div>`;
    } catch (error) {
        console.error("Error cargando mi programación:", error);
        targetEl.innerHTML = `
            <div class="bg-red-50 border border-red-200 rounded-2xl p-6 text-center text-red-700">
                <p class="font-bold">No se pudo cargar tu programación.</p>
                <p class="text-xs mt-1">${escapeHtml(error.message)}</p>
            </div>
        `;
    }
}

async function renderAdminCalendarWorkspace(container) {
    await loadMonthSchedules(calendarMonthDate);

    container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div class="lg:col-span-5 xl:col-span-4 space-y-5">
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5">
                    <div class="flex items-center justify-between mb-4">
                        <button type="button" id="prog-prev-month" class="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors">
                            <i class="fa-solid fa-chevron-left"></i>
                        </button>
                        <h3 id="prog-calendar-month-label" class="text-sm sm:text-base font-black text-slate-800 uppercase tracking-wide"></h3>
                        <button type="button" id="prog-next-month" class="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors">
                            <i class="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>
                    <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-extrabold text-slate-400 uppercase mb-2">
                        <span>Lun</span><span>Mar</span><span>Mié</span><span>Jue</span><span>Vie</span><span>Sáb</span><span>Dom</span>
                    </div>
                    <div id="prog-calendar-grid" class="grid grid-cols-7 gap-1 sm:gap-1.5"></div>
                    <div class="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <button type="button" id="prog-today-btn" class="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-colors">
                            Ir a Hoy
                        </button>
                        <input type="date" id="prog-date-picker" value="${selectedDateStr}" class="text-xs font-bold border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 bg-slate-50">
                    </div>
                </div>

                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-3">
                    <div class="flex items-center justify-between gap-2">
                        <h3 class="text-sm font-black text-slate-800 flex items-center gap-2">
                            <i class="fa-brands fa-whatsapp text-green-600 text-lg"></i> Mensaje WhatsApp
                        </h3>
                        <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200">Listo para enviar</span>
                    </div>
                    <pre id="prog-whatsapp-preview" class="bg-slate-900 text-slate-100 text-xs p-3.5 rounded-xl whitespace-pre-wrap break-words font-sans max-h-72 overflow-y-auto custom-scrollbar leading-relaxed"></pre>
                    <div class="flex flex-col sm:flex-row gap-2">
                        <button type="button" id="prog-copy-wa-btn" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors border border-slate-200">
                            <i class="fa-regular fa-copy"></i> Copiar Texto
                        </button>
                        <button type="button" id="prog-send-wa-btn" class="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm transition-colors">
                            <i class="fa-brands fa-whatsapp text-sm"></i> Enviar WhatsApp
                        </button>
                    </div>
                </div>
            </div>

            <div class="lg:col-span-7 xl:col-span-8 space-y-4">
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div class="min-w-0">
                        <p class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600">Programación del día</p>
                        <h2 id="prog-selected-date-title" class="text-lg sm:text-xl font-black text-slate-800 capitalize">${escapeHtml(formatSpanishLongDate(selectedDateStr, false))}</h2>
                    </div>
                    <div class="flex flex-wrap gap-2 w-full sm:w-auto">
                        <button type="button" id="prog-copy-prev-day-btn" class="flex-1 sm:flex-none bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-2 rounded-xl text-xs border border-slate-200 flex items-center justify-center gap-1.5 transition-colors">
                            <i class="fa-regular fa-clone"></i> Copiar de otra fecha
                        </button>
                        <button type="button" id="prog-add-group-btn" class="flex-1 sm:flex-none bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-sm flex items-center justify-center gap-1.5 transition-colors">
                            <i class="fa-solid fa-plus"></i> Nueva Cuadrilla
                        </button>
                    </div>
                </div>

                <div id="prog-day-note-panel"></div>

                <div id="prog-day-groups-container" class="space-y-4">
                    <div class="flex items-center justify-center py-12"><div class="loader"></div></div>
                </div>

                <div id="prog-day-taller-panel"></div>
            </div>
        </div>
    `;

    renderCalendarGrid();
    subscribeToSelectedDay(selectedDateStr);

    document.getElementById('prog-prev-month')?.addEventListener('click', async () => {
        calendarMonthDate = new Date(calendarMonthDate.getFullYear(), calendarMonthDate.getMonth() - 1, 1, 12, 0, 0);
        await loadMonthSchedules(calendarMonthDate);
        renderCalendarGrid();
    });
    document.getElementById('prog-next-month')?.addEventListener('click', async () => {
        calendarMonthDate = new Date(calendarMonthDate.getFullYear(), calendarMonthDate.getMonth() + 1, 1, 12, 0, 0);
        await loadMonthSchedules(calendarMonthDate);
        renderCalendarGrid();
    });
    document.getElementById('prog-today-btn')?.addEventListener('click', () => {
        selectCalendarDate(getLocalISODate(new Date()));
    });
    document.getElementById('prog-date-picker')?.addEventListener('change', (e) => {
        if (e.target.value) selectCalendarDate(e.target.value);
    });
    document.getElementById('prog-add-group-btn')?.addEventListener('click', () => openGroupFormModal());
    document.getElementById('prog-copy-prev-day-btn')?.addEventListener('click', () => openCopyScheduleModal());
    document.getElementById('prog-copy-wa-btn')?.addEventListener('click', copyWhatsAppMessage);
    document.getElementById('prog-send-wa-btn')?.addEventListener('click', sendWhatsAppMessage);
}

async function selectCalendarDate(newDateStr) {
    selectedDateStr = newDateStr;
    const picker = document.getElementById('prog-date-picker');
    if (picker) picker.value = newDateStr;

    const titleEl = document.getElementById('prog-selected-date-title');
    if (titleEl) titleEl.textContent = formatSpanishLongDate(newDateStr, false);

    const [y, m] = newDateStr.split('-').map(Number);
    if (!calendarMonthDate || calendarMonthDate.getFullYear() !== y || (calendarMonthDate.getMonth() + 1) !== m) {
        calendarMonthDate = new Date(y, m - 1, 1, 12, 0, 0);
        await loadMonthSchedules(calendarMonthDate);
    }

    renderCalendarGrid();
    subscribeToSelectedDay(newDateStr);
}

function renderCalendarGrid() {
    const labelEl = document.getElementById('prog-calendar-month-label');
    const gridEl = document.getElementById('prog-calendar-grid');
    if (!labelEl || !gridEl || !calendarMonthDate) return;

    const { year, month, lastDay } = getMonthBounds(calendarMonthDate);
    labelEl.textContent = `${MESES_UPPER[month]} ${year}`;

    const firstDayWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // 0 = Lunes ... 6 = Domingo
    const todayStr = getLocalISODate(new Date());

    let html = '';
    for (let i = 0; i < firstDayWeekday; i++) {
        html += `<div class="h-10 sm:h-12 rounded-xl bg-slate-50/40"></div>`;
    }

    for (let d = 1; d <= lastDay; d++) {
        const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const sched = monthSchedulesMap.get(iso);
        const groupCount = Array.isArray(sched?.groups) ? sched.groups.length : 0;
        const hasNote = Boolean(sched?.dailyNote && String(sched.dailyNote).trim());
        const isSelected = iso === selectedDateStr;
        const isToday = iso === todayStr;

        let cellClasses = 'border-slate-100 bg-white hover:bg-slate-50 text-slate-700';
        if (isSelected) {
            cellClasses = 'border-emerald-600 bg-emerald-600 text-white shadow-sm';
        } else if (groupCount > 0) {
            cellClasses = 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900';
        } else if (hasNote) {
            cellClasses = 'border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-900';
        } else if (isToday) {
            cellClasses = 'border-indigo-300 bg-indigo-50/60 text-indigo-800';
        }

        html += `
            <button type="button" data-cal-date="${iso}" class="prog-cal-day relative h-10 sm:h-12 rounded-xl border text-xs font-bold flex flex-col items-center justify-center transition-all ${cellClasses}">
                <span>${d}</span>
                ${groupCount > 0
                    ? `<span class="text-[9px] leading-none mt-0.5 font-extrabold ${isSelected ? 'text-emerald-100' : 'text-emerald-600'}">${groupCount} gr.</span>`
                    : (hasNote ? `<span class="text-[9px] leading-none mt-0.5 font-extrabold ${isSelected ? 'text-emerald-100' : 'text-amber-600'}">nota</span>` : '')
                }
            </button>
        `;
    }

    gridEl.innerHTML = html;
    gridEl.querySelectorAll('.prog-cal-day').forEach(btn => {
        btn.addEventListener('click', () => selectCalendarDate(btn.dataset.calDate));
    });
}

function subscribeToSelectedDay(isoDate) {
    if (typeof unsubscribeSelectedDay === 'function') {
        unsubscribeSelectedDay();
        unsubscribeSelectedDay = null;
    }

    const groupsContainer = document.getElementById('prog-day-groups-container');
    if (groupsContainer) {
        groupsContainer.innerHTML = `<div class="flex items-center justify-center py-12"><div class="loader"></div></div>`;
    }

    const dayRef = doc(_db, "work_schedules", isoDate);
    unsubscribeSelectedDay = onSnapshot(dayRef, (docSnap) => {
        currentDaySchedule = docSnap.exists()
            ? {
                dailyNote: '',
                includeTaller: true,
                tallerNote: '',
                excludedTallerIds: [],
                ...docSnap.data(),
                id: docSnap.id
            }
            : {
                id: isoDate,
                date: isoDate,
                groups: [],
                dailyNote: '',
                includeTaller: true,
                tallerNote: '',
                excludedTallerIds: []
            };

        monthSchedulesMap.set(isoDate, currentDaySchedule);
        renderCalendarGrid();
        renderDayNotePanel(currentDaySchedule);
        renderDayGroupsList(currentDaySchedule);
        renderDayTallerPanel(currentDaySchedule);
        updateWhatsAppPreview();
    }, (error) => {
        console.error("Error escuchando programación del día:", error);
        if (groupsContainer) {
            groupsContainer.innerHTML = `<div class="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl text-sm">Error al cargar la fecha seleccionada: ${escapeHtml(error.message)}</div>`;
        }
    });
}

function renderDayGroupsList(daySchedule) {
    const container = document.getElementById('prog-day-groups-container');
    if (!container) return;

    const groups = Array.isArray(daySchedule?.groups) ? daySchedule.groups : [];
    if (groups.length === 0) {
        container.innerHTML = `
            <div class="bg-white rounded-2xl shadow-sm border-2 border-dashed border-slate-200 p-8 sm:p-12 text-center">
                <div class="w-16 h-16 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i class="fa-solid fa-people-group"></i>
                </div>
                <h3 class="text-base font-bold text-slate-700">No hay cuadrillas programadas para esta fecha</h3>
                <p class="text-xs text-slate-500 mt-1 mb-4">Agrega un grupo de trabajo con obra, logística, horario y personal asignado.</p>
                <button type="button" id="prog-empty-add-btn" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs shadow-sm inline-flex items-center gap-2 transition-colors">
                    <i class="fa-solid fa-plus"></i> Programar Primera Cuadrilla
                </button>
            </div>
        `;
        document.getElementById('prog-empty-add-btn')?.addEventListener('click', () => openGroupFormModal());
        return;
    }

    container.innerHTML = groups.map((g, index) => {
        const members = resolveGroupMembers(g);
        const durMins = g.durationMinutes || calculateDurationMinutes(g.startTime || '07:30', g.endTime || '16:30');
        const scheduleLabel = (g.startTime && g.endTime)
            ? `${formatTime12h(g.startTime)} – ${formatTime12h(g.endTime)}`
            : 'Por definir';
        const obraHeadline = g.projectCode && !(g.projectName || '').toUpperCase().startsWith(g.projectCode.toUpperCase())
            ? `${g.projectCode} · ${g.projectName || 'Obra'}`
            : (g.projectName || 'Obra');

        return `
            <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
                <div class="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">${escapeHtml(g.groupName || `Grupo ${index + 1}`)}</span>
                            <span class="text-[11px] font-bold text-slate-500"><i class="fa-regular fa-clock mr-1"></i>${escapeHtml(scheduleLabel)} (${escapeHtml(formatMinutesToHoursLabel(durMins))})</span>
                        </div>
                        <h3 class="text-base font-black text-slate-800 mt-1 break-words">${escapeHtml(obraHeadline)}</h3>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${index > 0 ? `<button type="button" data-action-group="up" data-idx="${index}" class="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs flex items-center justify-center" title="Subir"><i class="fa-solid fa-arrow-up"></i></button>` : ''}
                        ${index < groups.length - 1 ? `<button type="button" data-action-group="down" data-idx="${index}" class="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs flex items-center justify-center" title="Bajar"><i class="fa-solid fa-arrow-down"></i></button>` : ''}
                        <button type="button" data-action-group="edit" data-idx="${index}" class="px-2.5 h-8 rounded-lg bg-white border border-slate-200 hover:bg-blue-50 hover:text-blue-600 text-slate-600 text-xs font-bold flex items-center gap-1" title="Editar"><i class="fa-solid fa-pen"></i> <span class="hidden sm:inline">Editar</span></button>
                        <button type="button" data-action-group="delete" data-idx="${index}" class="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-600 text-slate-400 text-xs flex items-center justify-center" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                    </div>
                </div>
                <div class="p-4 sm:p-5 space-y-3">
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                            <span class="text-[10px] font-bold uppercase text-slate-400 block">Código</span>
                            <span class="font-bold text-slate-800">${escapeHtml(g.projectCode || 'S/C')}</span>
                        </div>
                        <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                            <span class="text-[10px] font-bold uppercase text-slate-400 block">Dirección</span>
                            <span class="font-bold text-slate-800 break-words">${escapeHtml(g.address || 'Por definir')}</span>
                        </div>
                        <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                            <span class="text-[10px] font-bold uppercase text-slate-400 block">Logística</span>
                            <span class="font-bold text-slate-800 break-words">${escapeHtml(g.logistics || 'Estándar de obra')}</span>
                        </div>
                    </div>
                    ${g.notes ? `<p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"><strong>Obs:</strong> ${escapeHtml(g.notes)}</p>` : ''}
                    <div>
                        <p class="text-[11px] font-bold uppercase text-slate-400 mb-2">Personal asignado (${members.length})</p>
                        <div class="flex flex-wrap gap-2">
                            ${members.length > 0
                                ? members.map(m => `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${m.isGuest ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-700 border border-slate-200'}"><i class="fa-solid fa-user text-[10px] opacity-70"></i> ${escapeHtml(m.name)}</span>`).join('')
                                : '<span class="text-xs text-slate-400 italic">Sin personal asignado</span>'
                            }
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('[data-action-group]').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = parseInt(btn.dataset.idx, 10);
            const action = btn.dataset.actionGroup;
            if (action === 'edit') openGroupFormModal(idx);
            else if (action === 'delete') confirmDeleteGroup(idx);
            else if (action === 'up') reorderGroup(idx, idx - 1);
            else if (action === 'down') reorderGroup(idx, idx + 1);
        });
    });
}

function renderDayNotePanel(daySchedule) {
    const panel = document.getElementById('prog-day-note-panel');
    if (!panel) return;

    const currentNote = String(daySchedule?.dailyNote || '');
    const activeInput = document.getElementById('prog-daily-note-input');
    if (activeInput && document.activeElement === activeInput) {
        return;
    }

    const presets = [
        'Llegada 6:30 am puntual',
        'Llegada 7:00 am puntual',
        'Llegada 7:30 am puntual',
        'Llegada 7:00 am con EPP completo'
    ];

    panel.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-amber-200/80 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <span class="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-xs">
                        <i class="fa-solid fa-bullhorn"></i>
                    </span>
                    <div>
                        <h3 class="text-xs sm:text-sm font-black text-slate-800">Nota General del Día / Hora de Llegada</h3>
                        <p class="text-[11px] text-slate-500">Se muestra arriba del mensaje de WhatsApp y en la vista del personal.</p>
                    </div>
                </div>
                ${currentNote.trim() ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Nota activa</span>' : ''}
            </div>
            <div class="flex flex-col sm:flex-row gap-2">
                <input type="text" id="prog-daily-note-input" value="${escapeHtml(currentNote)}" placeholder="Ej: Llegada a las 7:00 am puntual con dotación y EPP..." class="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none">
                <div class="flex gap-2 shrink-0">
                    <button type="button" id="prog-save-note-btn" class="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-colors">
                        <i class="fa-solid fa-floppy-disk"></i> Guardar Nota
                    </button>
                    ${currentNote.trim() ? `<button type="button" id="prog-clear-note-btn" class="bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold px-3 py-2 rounded-xl text-xs transition-colors" title="Quitar nota"><i class="fa-solid fa-eraser"></i></button>` : ''}
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-[10px] font-bold uppercase text-slate-400 mr-1">Sugerencias:</span>
                ${presets.map(p => `<button type="button" data-note-preset="${escapeHtml(p)}" class="prog-note-preset text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-amber-100 hover:text-amber-900 text-slate-700 border border-slate-200/80 transition-colors">${escapeHtml(p)}</button>`).join('')}
            </div>
        </div>
    `;

    const noteInput = document.getElementById('prog-daily-note-input');
    const saveBtn = document.getElementById('prog-save-note-btn');

    const saveDailyNote = async (val) => {
        const cleanVal = String(val ?? '').trim();
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Guardando...';
        }
        try {
            await persistDaySchedule(selectedDateStr, { dailyNote: cleanVal });
            window.showToast?.(cleanVal ? 'Nota del día guardada.' : 'Nota del día eliminada.', 'success');
        } catch (err) {
            console.error('Error guardando nota del día:', err);
            const isPerm = err?.code === 'permission-denied' || String(err?.message || '').includes('Missing or insufficient permissions');
            window.showToast?.(
                isPerm
                    ? 'Permiso denegado en Firestore ("work_schedules"). Despliega firestore.rules en tu proyecto vidriosexitoorganizador (npm run deploy:rules).'
                    : ('No se pudo guardar la nota: ' + err.message),
                'error'
            );
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Nota';
            }
        }
    };

    noteInput?.addEventListener('input', () => {
        if (!currentDaySchedule) {
            currentDaySchedule = { id: selectedDateStr, date: selectedDateStr, groups: [] };
        }
        currentDaySchedule.dailyNote = noteInput.value;
        updateWhatsAppPreview();
    });
    noteInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            saveDailyNote(noteInput.value);
        }
    });
    saveBtn?.addEventListener('click', () => saveDailyNote(noteInput?.value || ''));
    document.getElementById('prog-clear-note-btn')?.addEventListener('click', () => saveDailyNote(''));
    panel.querySelectorAll('.prog-note-preset').forEach(btn => {
        btn.addEventListener('click', () => {
            const preset = btn.dataset.notePreset || '';
            if (noteInput) noteInput.value = preset;
            saveDailyNote(preset);
        });
    });
}

function renderDayTallerPanel(daySchedule) {
    const panel = document.getElementById('prog-day-taller-panel');
    if (!panel) return;

    const groups = Array.isArray(daySchedule?.groups) ? daySchedule.groups : [];
    const includeTaller = daySchedule?.includeTaller !== false;
    const excludedIds = Array.isArray(daySchedule?.excludedTallerIds) ? daySchedule.excludedTallerIds : [];

    const {
        workshopMembers,
        manuallyExcluded,
        adminOmitted,
        incapacitatedOmitted
    } = computeDayTallerBreakdown(groups, _getUsersMap(), selectedDateStr, excludedIds);

    panel.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div class="flex items-center gap-2.5">
                    <span class="w-8 h-8 rounded-xl bg-slate-800 text-white flex items-center justify-center text-xs shrink-0">
                        <i class="fa-solid fa-warehouse"></i>
                    </span>
                    <div>
                        <h3 class="text-sm font-black text-slate-800">Asistencia al Taller (Personal Sobrante)</h3>
                        <p class="text-[11px] text-slate-500">Personal operativo sin obra asignada hoy. Administrativos omitidos si no están en cuadrilla.</p>
                    </div>
                </div>
                <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl shrink-0">
                    <input type="checkbox" id="prog-include-taller-cb" ${includeTaller ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500">
                    <span>Incluir en WhatsApp</span>
                </label>
            </div>

            ${includeTaller ? `
                <div>
                    <p class="text-[11px] font-bold uppercase text-slate-400 mb-2">Salen en "ASISTENCIA AL TALLER" (${workshopMembers.length})</p>
                    <div class="flex flex-wrap gap-2">
                        ${workshopMembers.length > 0
                            ? workshopMembers.map(m => `
                                <span class="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                                    <span>${escapeHtml(m.name)}</span>
                                    <button type="button" data-exclude-taller="${escapeHtml(m.uid)}" class="w-4 h-4 rounded-full hover:bg-amber-200 text-amber-700 flex items-center justify-center text-[10px]" title="Omitir de taller este día">
                                        <i class="fa-solid fa-xmark"></i>
                                    </button>
                                </span>
                            `).join('')
                            : '<span class="text-xs text-slate-400 italic">Todo el personal operativo disponible ya está asignado a cuadrillas o excluido.</span>'
                        }
                    </div>
                </div>
            ` : '<p class="text-xs text-slate-500 italic">El bloque ASISTENCIA AL TALLER está oculto en el mensaje de WhatsApp para esta fecha.</p>'}

            ${manuallyExcluded.length > 0 ? `
                <div class="pt-1">
                    <p class="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Omitidos manualmente hoy (clic para volver a incluir):</p>
                    <div class="flex flex-wrap gap-1.5">
                        ${manuallyExcluded.map(m => `
                            <button type="button" data-restore-taller="${escapeHtml(m.uid)}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 border border-dashed border-slate-300 transition-colors">
                                <i class="fa-solid fa-plus text-[9px]"></i> ${escapeHtml(m.name)}
                            </button>
                        `).join('')}
                    </div>
                </div>
            ` : ''}

            <div class="pt-2 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span><i class="fa-solid fa-user-tie mr-1 text-slate-400"></i><strong>${adminOmitted.length}</strong> administrativo(s) oculto(s) por defecto${adminOmitted.length > 0 ? `: ${escapeHtml(adminOmitted.map(a => a.name).join(', '))}` : ''}</span>
                ${incapacitatedOmitted.length > 0 ? `<span class="text-red-600"><i class="fa-solid fa-notes-medical mr-1"></i><strong>${incapacitatedOmitted.length}</strong> con incapacidad (${escapeHtml(incapacitatedOmitted.map(i => i.name).join(', '))})</span>` : ''}
            </div>
        </div>
    `;

    document.getElementById('prog-include-taller-cb')?.addEventListener('change', async (e) => {
        try {
            await persistDaySchedule(selectedDateStr, { includeTaller: !!e.target.checked });
        } catch (err) {
            console.error('Error actualizando taller:', err);
            window.showToast?.('No se pudo actualizar la opción de taller.', 'error');
        }
    });

    panel.querySelectorAll('[data-exclude-taller]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const uid = btn.dataset.excludeTaller;
            if (!uid) return;
            const nextExcluded = Array.from(new Set([...excludedIds, uid]));
            try {
                await persistDaySchedule(selectedDateStr, { excludedTallerIds: nextExcluded });
            } catch (err) {
                console.error('Error excluyendo de taller:', err);
                window.showToast?.('Error al actualizar lista de taller.', 'error');
            }
        });
    });

    panel.querySelectorAll('[data-restore-taller]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const uid = btn.dataset.restoreTaller;
            if (!uid) return;
            const nextExcluded = excludedIds.filter(id => id !== uid);
            try {
                await persistDaySchedule(selectedDateStr, { excludedTallerIds: nextExcluded });
            } catch (err) {
                console.error('Error restaurando a taller:', err);
                window.showToast?.('Error al restaurar colaborador a taller.', 'error');
            }
        });
    });
}

function getCurrentWhatsAppOptions(daySchedule = currentDaySchedule, isoDate = selectedDateStr) {
    const groups = Array.isArray(daySchedule?.groups) ? daySchedule.groups : [];
    const includeTaller = daySchedule?.includeTaller !== false;
    const excludedIds = Array.isArray(daySchedule?.excludedTallerIds) ? daySchedule.excludedTallerIds : [];
    const unassignedTallerMembers = includeTaller
        ? getUnassignedTallerMembers(groups, _getUsersMap(), isoDate, { excludedIds })
        : [];
    return {
        dailyNote: daySchedule?.dailyNote || '',
        tallerNote: daySchedule?.tallerNote || '',
        includeTaller,
        unassignedTallerMembers
    };
}

function updateWhatsAppPreview() {
    const previewEl = document.getElementById('prog-whatsapp-preview');
    if (!previewEl) return;
    const msg = buildWhatsAppScheduleMessage(
        selectedDateStr,
        currentDaySchedule?.groups || [],
        companyNameCache || 'VIDRIOS ÉXITO',
        getCurrentWhatsAppOptions()
    );
    previewEl.textContent = msg;
}

async function copyWhatsAppMessage() {
    const msg = buildWhatsAppScheduleMessage(
        selectedDateStr,
        currentDaySchedule?.groups || [],
        companyNameCache || 'VIDRIOS ÉXITO',
        getCurrentWhatsAppOptions()
    );
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(msg);
        } else {
            const ta = document.createElement('textarea');
            ta.value = msg;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
        window.showToast?.('Mensaje de programación copiado para WhatsApp.', 'success');
    } catch (err) {
        console.error('Error al copiar:', err);
        window.showToast?.('No se pudo copiar automáticamente. Selecciona el texto manualmente.', 'warning');
    }
}

function sendWhatsAppMessage() {
    const msg = buildWhatsAppScheduleMessage(
        selectedDateStr,
        currentDaySchedule?.groups || [],
        companyNameCache || 'VIDRIOS ÉXITO',
        getCurrentWhatsAppOptions()
    );
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
}

async function persistDaySchedule(isoDate, updates = {}) {
    const user = _getCurrentUser();
    const docRef = doc(_db, "work_schedules", isoDate);
    const base = (currentDaySchedule && currentDaySchedule.date === isoDate)
        ? currentDaySchedule
        : (monthSchedulesMap.get(isoDate) || { groups: [], dailyNote: '', includeTaller: true, tallerNote: '', excludedTallerIds: [] });

    const groups = updates.groups !== undefined ? updates.groups : (Array.isArray(base.groups) ? base.groups : []);
    const dailyNote = updates.dailyNote !== undefined ? updates.dailyNote : (base.dailyNote || '');
    const includeTaller = updates.includeTaller !== undefined ? updates.includeTaller : (base.includeTaller !== false);
    const tallerNote = updates.tallerNote !== undefined ? updates.tallerNote : (base.tallerNote || '');
    const excludedTallerIds = updates.excludedTallerIds !== undefined
        ? updates.excludedTallerIds
        : (Array.isArray(base.excludedTallerIds) ? base.excludedTallerIds : []);

    const hasContent = groups.length > 0 || String(dailyNote).trim() !== '' || String(tallerNote).trim() !== '' || includeTaller === false || excludedTallerIds.length > 0;
    if (!hasContent) {
        await deleteDoc(docRef);
        monthSchedulesMap.delete(isoDate);
        return;
    }

    await setDoc(docRef, {
        date: isoDate,
        groups,
        dailyNote,
        includeTaller,
        tallerNote,
        excludedTallerIds,
        updatedAt: serverTimestamp(),
        updatedBy: user?.uid || null
    }, { merge: true });
}

async function persistGroupsForDate(isoDate, groups) {
    return persistDaySchedule(isoDate, { groups });
}

async function reorderGroup(fromIdx, toIdx) {
    const groups = [...(currentDaySchedule?.groups || [])];
    if (toIdx < 0 || toIdx >= groups.length) return;
    const [moved] = groups.splice(fromIdx, 1);
    groups.splice(toIdx, 0, moved);
    try {
        await persistGroupsForDate(selectedDateStr, groups);
    } catch (e) {
        console.error('Error reordenando grupo:', e);
        window.showToast?.('Error al reordenar: ' + e.message, 'error');
    }
}

function confirmDeleteGroup(idx) {
    const groups = [...(currentDaySchedule?.groups || [])];
    const group = groups[idx];
    if (!group) return;

    const doDelete = async () => {
        try {
            groups.splice(idx, 1);
            await persistGroupsForDate(selectedDateStr, groups);
            window.showToast?.('Cuadrilla eliminada de la programación.', 'info');
        } catch (e) {
            console.error('Error eliminando cuadrilla:', e);
            window.showToast?.('No se pudo eliminar: ' + e.message, 'error');
        }
    };

    if (typeof window.openConfirmModal === 'function') {
        window.openConfirmModal(`¿Eliminar "${group.groupName}" (${group.projectName}) del ${formatSpanishLongDate(selectedDateStr, false)}?`, doDelete);
    } else if (confirm(`¿Eliminar "${group.groupName}"?`)) {
        doDelete();
    }
}

function openGroupFormModal(editIndex = null) {
    const isEdit = editIndex !== null && editIndex !== undefined;
    const existingGroups = currentDaySchedule?.groups || [];
    const editingGroup = isEdit ? existingGroups[editIndex] : null;

    // Colaboradores ya asignados ese día en OTROS grupos
    const assignedElsewhere = new Set();
    existingGroups.forEach((g, idx) => {
        if (idx !== editIndex && Array.isArray(g.memberIds)) {
            g.memberIds.forEach(uid => assignedElsewhere.add(uid));
        }
    });

    const users = _getUsersMap();
    const activeUsers = [];
    if (users && typeof users.forEach === 'function') {
        users.forEach((u, uid) => {
            if (u.status === 'active') {
                activeUsers.push({
                    uid,
                    name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || 'Colaborador',
                    role: u.role || 'operario',
                    photo: u.profilePhotoURL || '',
                    incap: isUserIncapacitatedOnDate(u, selectedDateStr),
                    alreadyInOtherGroup: assignedElsewhere.has(uid)
                });
            }
        });
    }
    activeUsers.sort((a, b) => a.name.localeCompare(b.name));

    const selectedMemberSet = new Set(editingGroup?.memberIds || []);
    const projectOptions = projectsCache.map(p => {
        const selected = editingGroup?.projectId === p.id ? 'selected' : '';
        return `<option value="${escapeHtml(p.id)}" ${selected}>${escapeHtml(p.name || 'Proyecto')}${p.location ? ` (${escapeHtml(p.location)})` : ''}</option>`;
    }).join('');

    const modalId = 'prog-group-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-scale-up">
            <div class="bg-gradient-to-r from-emerald-600 to-teal-700 px-5 py-4 flex justify-between items-center text-white shrink-0">
                <div>
                    <h3 class="text-base sm:text-lg font-black">${isEdit ? 'Editar Cuadrilla' : 'Nueva Cuadrilla / Frente de Obra'}</h3>
                    <p class="text-xs text-emerald-100">${escapeHtml(formatSpanishLongDate(selectedDateStr, false))}</p>
                </div>
                <button type="button" id="prog-modal-close" class="text-white/80 hover:text-white text-xl p-1"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <form id="prog-group-form" class="flex-1 min-h-0 flex flex-col">
                <div class="p-4 sm:p-6 overflow-y-auto space-y-4 custom-scrollbar flex-1">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Grupo / Cuadrilla / Vehículo <span class="text-red-500">*</span></label>
                            <input type="text" name="groupName" required value="${escapeHtml(editingGroup?.groupName || `CUADRILLA ${existingGroups.length + 1}`)}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: CUADRILLA 1 CARRO JUNIOR">
                        </div>

                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Vincular con Obra Registrada (Opcional)</label>
                            <select name="projectId" id="prog-project-select" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm bg-white focus:ring-2 focus:ring-emerald-500 outline-none">
                                <option value="">-- Obra personalizada / ingreso manual --</option>
                                ${projectOptions}
                            </select>
                        </div>

                        <div>
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Código de Obra</label>
                            <input type="text" name="projectCode" id="prog-project-code" value="${escapeHtml(editingGroup?.projectCode || '')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-mono uppercase focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: OB-104">
                        </div>

                        <div>
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Nombre de la Obra <span class="text-red-500">*</span></label>
                            <input type="text" name="projectName" id="prog-project-name" required value="${escapeHtml(editingGroup?.projectName || '')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: TORRES DEL PARQUE">
                        </div>

                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Dirección</label>
                            <input type="text" name="address" id="prog-project-address" value="${escapeHtml(editingGroup?.address || '')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: Cra. 54 No. 54C - 33">
                        </div>

                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Logística / Equipo</label>
                            <input type="text" name="logistics" value="${escapeHtml(editingGroup?.logistics || '')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: Andamio, Ventosas y Taladro / Camioneta NPR">
                        </div>

                        <div>
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Hora Inicio <span class="text-red-500">*</span></label>
                            <input type="time" name="startTime" required value="${escapeHtml(editingGroup?.startTime || '07:30')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none">
                        </div>
                        <div>
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Hora Fin <span class="text-red-500">*</span></label>
                            <input type="time" name="endTime" required value="${escapeHtml(editingGroup?.endTime || '16:30')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none">
                        </div>

                        <div class="sm:col-span-2">
                            <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Observación (Opcional)</label>
                            <input type="text" name="notes" value="${escapeHtml(editingGroup?.notes || '')}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Indicaciones adicionales para la cuadrilla...">
                        </div>
                    </div>

                    <div class="border-t border-slate-200 pt-4 space-y-2.5">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <label class="text-xs font-extrabold text-slate-700 uppercase">Personal Asignado (<span id="prog-member-count">${selectedMemberSet.size}</span>)</label>
                            <input type="text" id="prog-member-search" placeholder="Filtrar colaborador..." class="text-xs border border-slate-300 rounded-lg px-3 py-1.5 w-full sm:w-52 outline-none focus:ring-2 focus:ring-emerald-500">
                        </div>
                        <div id="prog-members-checklist" class="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/40 custom-scrollbar">
                            ${activeUsers.length === 0
                                ? '<p class="p-4 text-xs text-slate-400 text-center">No hay usuarios activos disponibles.</p>'
                                : activeUsers.map(u => `
                                    <label class="prog-member-row flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-white cursor-pointer" data-search="${escapeHtml(normalizeString(`${u.name} ${u.role}`))}">
                                        <div class="flex items-center gap-2.5 min-w-0">
                                            <input type="checkbox" class="prog-member-cb h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500" value="${escapeHtml(u.uid)}" ${selectedMemberSet.has(u.uid) ? 'checked' : ''}>
                                            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(u.name)}</span>
                                            <span class="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">${escapeHtml(u.role)}</span>
                                        </div>
                                        <div class="flex items-center gap-1 shrink-0">
                                            ${u.incap ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">Incapacitado</span>' : ''}
                                            ${u.alreadyInOtherGroup ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">Otro grupo hoy</span>' : ''}
                                        </div>
                                    </label>
                                `).join('')
                            }
                        </div>
                        <div>
                            <label class="block text-[11px] font-bold text-slate-500 mb-1">Personal externo / sin usuario en app (separado por comas, opcional)</label>
                            <input type="text" name="guestMembersRaw" value="${escapeHtml((editingGroup?.guestMembers || []).join(', '))}" class="w-full border border-slate-300 rounded-xl p-2 text-xs focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="Ej: Conductor Externo, Ayudante temporal">
                        </div>
                    </div>
                </div>

                <div class="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap justify-end gap-2 shrink-0">
                    <button type="button" id="prog-modal-cancel" class="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs hover:bg-slate-100">Cancelar</button>
                    <button type="submit" id="prog-modal-save" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm flex items-center gap-2">
                        <i class="fa-solid fa-floppy-disk"></i> ${isEdit ? 'Guardar Cambios' : 'Guardar Cuadrilla'}
                    </button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(modal);

    const closeModal = () => modal.remove();
    document.getElementById('prog-modal-close')?.addEventListener('click', closeModal);
    document.getElementById('prog-modal-cancel')?.addEventListener('click', closeModal);

    // Auto-rellenar campos al elegir un proyecto registrado
    const projSelect = document.getElementById('prog-project-select');
    projSelect?.addEventListener('change', () => {
        const proj = projectsCache.find(p => p.id === projSelect.value);
        if (!proj) return;
        const nameInput = document.getElementById('prog-project-name');
        const codeInput = document.getElementById('prog-project-code');
        const addrInput = document.getElementById('prog-project-address');
        if (nameInput) nameInput.value = proj.name || '';
        if (codeInput && !codeInput.value.trim()) codeInput.value = proj.code || `PR-${proj.id.slice(0, 4).toUpperCase()}`;
        if (addrInput) addrInput.value = [proj.address, proj.location].filter(Boolean).join(', ');
    });

    // Búsqueda y contador de colaboradores
    const searchInput = document.getElementById('prog-member-search');
    const countSpan = document.getElementById('prog-member-count');
    searchInput?.addEventListener('input', () => {
        const term = normalizeString(searchInput.value.trim());
        modal.querySelectorAll('.prog-member-row').forEach(row => {
            const match = !term || (row.dataset.search || '').includes(term);
            row.classList.toggle('hidden', !match);
        });
    });
    modal.querySelectorAll('.prog-member-cb').forEach(cb => {
        cb.addEventListener('change', () => {
            if (countSpan) countSpan.textContent = modal.querySelectorAll('.prog-member-cb:checked').length;
        });
    });

    const form = document.getElementById('prog-group-form');
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const saveBtn = document.getElementById('prog-modal-save');
        const origHtml = saveBtn?.innerHTML || 'Guardar';
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Guardando...';
        }

        try {
            const fd = new FormData(form);
            const selectedIds = Array.from(modal.querySelectorAll('.prog-member-cb:checked')).map(cb => cb.value);
            const guestRaw = String(fd.get('guestMembersRaw') || '').trim();
            const guestMembers = guestRaw
                ? guestRaw.split(',').map(s => s.trim()).filter(Boolean)
                : [];

            if (selectedIds.length === 0 && guestMembers.length === 0) {
                throw new Error('Selecciona al menos un colaborador para esta cuadrilla.');
            }

            const startTime = String(fd.get('startTime') || '07:30');
            const endTime = String(fd.get('endTime') || '16:30');
            const durationMinutes = calculateDurationMinutes(startTime, endTime);

            const membersSnapshot = selectedIds.map(uid => ({
                uid,
                name: getMemberDisplayName(uid)
            }));

            const groupPayload = {
                id: editingGroup?.id || `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                groupName: String(fd.get('groupName') || '').trim(),
                projectId: String(fd.get('projectId') || '').trim(),
                projectCode: String(fd.get('projectCode') || '').trim().toUpperCase(),
                projectName: String(fd.get('projectName') || '').trim(),
                address: String(fd.get('address') || '').trim(),
                logistics: String(fd.get('logistics') || '').trim(),
                startTime,
                endTime,
                durationMinutes,
                notes: String(fd.get('notes') || '').trim(),
                memberIds: selectedIds,
                membersSnapshot,
                guestMembers
            };

            const nextGroups = [...(currentDaySchedule?.groups || [])];
            if (isEdit) nextGroups[editIndex] = groupPayload;
            else nextGroups.push(groupPayload);

            await persistGroupsForDate(selectedDateStr, nextGroups);
            window.showToast?.(isEdit ? 'Cuadrilla actualizada.' : 'Cuadrilla agregada a la programación.', 'success');
            closeModal();
        } catch (err) {
            console.error('Error guardando cuadrilla:', err);
            window.showToast?.(err.message || 'No se pudo guardar la cuadrilla.', 'error');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.innerHTML = origHtml;
            }
        }
    });
}

function openCopyScheduleModal() {
    const yesterdayStr = addDaysToISODate(selectedDateStr, -1);
    const modalId = 'prog-copy-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-4 animate-scale-up">
            <div class="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 class="text-base font-black text-slate-800">Copiar Programación</h3>
                <button type="button" id="prog-copy-close" class="text-slate-400 hover:text-slate-600"><i class="fa-solid fa-xmark text-lg"></i></button>
            </div>
            <p class="text-xs text-slate-600">Trae las cuadrillas, obras y personal de una fecha anterior hacia <strong>${escapeHtml(formatSpanishLongDate(selectedDateStr, false))}</strong>.</p>
            <div>
                <label class="block text-xs font-bold text-slate-600 uppercase mb-1">Fecha origen</label>
                <input type="date" id="prog-copy-source-date" value="${yesterdayStr}" class="w-full border border-slate-300 rounded-xl p-2.5 text-sm font-bold text-slate-800">
            </div>
            <label class="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" id="prog-copy-replace-cb" class="rounded text-emerald-600">
                <span>Reemplazar cuadrillas existentes del día destino</span>
            </label>
            <div class="flex justify-end gap-2 pt-2">
                <button type="button" id="prog-copy-cancel" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600">Cancelar</button>
                <button type="button" id="prog-copy-confirm" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5">
                    <i class="fa-regular fa-clone"></i> Copiar
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    const close = () => modal.remove();
    document.getElementById('prog-copy-close')?.addEventListener('click', close);
    document.getElementById('prog-copy-cancel')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

    document.getElementById('prog-copy-confirm')?.addEventListener('click', async () => {
        const srcDate = document.getElementById('prog-copy-source-date')?.value;
        const replace = !!document.getElementById('prog-copy-replace-cb')?.checked;
        const btn = document.getElementById('prog-copy-confirm');
        if (!srcDate || srcDate === selectedDateStr) {
            window.showToast?.('Selecciona una fecha origen diferente.', 'warning');
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Copiando...'; }
        try {
            const srcSnap = await getDoc(doc(_db, "work_schedules", srcDate));
            const srcData = srcSnap.exists() ? srcSnap.data() : null;
            if (!srcData || !Array.isArray(srcData.groups) || srcData.groups.length === 0) {
                throw new Error('No hay cuadrillas guardadas en esa fecha.');
            }
            const cloned = srcData.groups.map(g => ({
                ...g,
                id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
            }));
            const targetGroups = replace ? cloned : [...(currentDaySchedule?.groups || []), ...cloned];
            const updates = { groups: targetGroups };
            if (srcData.dailyNote && (replace || !currentDaySchedule?.dailyNote)) {
                updates.dailyNote = srcData.dailyNote;
            }
            if (replace && typeof srcData.includeTaller === 'boolean') {
                updates.includeTaller = srcData.includeTaller;
            }
            await persistDaySchedule(selectedDateStr, updates);
            window.showToast?.(`Se copiaron ${cloned.length} cuadrilla(s).`, 'success');
            close();
        } catch (err) {
            window.showToast?.(err.message || 'No se pudo copiar.', 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-regular fa-clone"></i> Copiar'; }
        }
    });
}

async function renderTimeByProjectTab(container) {
    const today = new Date();
    const { start, end } = getMonthBounds(today);

    container.innerHTML = `
        <div class="space-y-6">
            <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-4">
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                        <h2 class="text-base sm:text-lg font-black text-slate-800">Tiempo Acumulado por Obra</h2>
                        <p class="text-xs text-slate-500">Calculado desde las jornadas programadas por cuadrilla y colaborador</p>
                    </div>
                    <button type="button" id="prog-export-csv-btn" class="w-full sm:w-auto bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors">
                        <i class="fa-solid fa-file-csv"></i> Exportar CSV
                    </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                        <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Desde</label>
                        <input type="date" id="prog-report-start" value="${start}" class="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold text-slate-700">
                    </div>
                    <div>
                        <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Hasta</label>
                        <input type="date" id="prog-report-end" value="${end}" class="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold text-slate-700">
                    </div>
                    <div>
                        <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Buscar obra o persona</label>
                        <input type="text" id="prog-report-search" placeholder="Nombre, código..." class="w-full border border-slate-300 rounded-xl p-2 text-xs text-slate-700">
                    </div>
                    <div class="flex items-end gap-2">
                        <button type="button" id="prog-report-filter-btn" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-3 rounded-xl text-xs shadow-sm">
                            Consultar
                        </button>
                        <button type="button" id="prog-report-all-btn" class="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-3 rounded-xl text-xs border border-slate-200">
                            Todo
                        </button>
                    </div>
                </div>
            </div>

            <div id="prog-time-results">
                <div class="flex items-center justify-center py-12"><div class="loader"></div></div>
            </div>
        </div>
    `;

    let allScheduleDocs = [];
    let latestAggregated = [];

    const drawResults = () => {
        const resEl = document.getElementById('prog-time-results');
        if (!resEl) return;
        const startVal = document.getElementById('prog-report-start')?.value || '';
        const endVal = document.getElementById('prog-report-end')?.value || '';
        const searchVal = document.getElementById('prog-report-search')?.value || '';

        latestAggregated = aggregateTimeByProject(allScheduleDocs, {
            startDate: startVal,
            endDate: endVal,
            searchTerm: searchVal
        });

        const totalObras = latestAggregated.length;
        const totalBlockHours = latestAggregated.reduce((s, o) => s + o.totalBlockMinutes, 0);
        const totalPersonHours = latestAggregated.reduce((s, o) => s + o.totalPersonMinutes, 0);

        const kpiHtml = `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4">
                    <p class="text-[11px] font-bold uppercase text-slate-400">Obras en Periodo</p>
                    <p class="text-2xl font-black text-slate-800 mt-1">${totalObras}</p>
                </div>
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4">
                    <p class="text-[11px] font-bold uppercase text-slate-400">Tiempo de Cuadrillas</p>
                    <p class="text-2xl font-black text-emerald-700 mt-1">${formatMinutesToHoursLabel(totalBlockHours)}</p>
                </div>
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4">
                    <p class="text-[11px] font-bold uppercase text-slate-400">Horas-Hombre Totales</p>
                    <p class="text-2xl font-black text-indigo-700 mt-1">${formatMinutesToHoursLabel(totalPersonHours)}</p>
                </div>
            </div>
        `;

        if (latestAggregated.length === 0) {
            resEl.innerHTML = `${kpiHtml}
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-8 text-center text-slate-500 text-sm">
                    No hay programaciones registradas en el rango seleccionado.
                </div>`;
            return;
        }

        const cardsHtml = latestAggregated.map(proj => {
            const title = proj.projectCode && !proj.projectName.toUpperCase().startsWith(proj.projectCode.toUpperCase())
                ? `${proj.projectCode} · ${proj.projectName}`
                : proj.projectName;

            return `
                <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
                    <div class="p-4 sm:p-5 bg-slate-50 border-b border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                        <div class="min-w-0">
                            <h3 class="text-base font-black text-slate-800 break-words">${escapeHtml(title)}</h3>
                            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(proj.address || 'Sin dirección registrada')}</p>
                        </div>
                        <div class="flex flex-wrap gap-2 shrink-0">
                            <span class="px-3 py-1 rounded-full text-xs font-bold bg-white border border-slate-200 text-slate-700">${proj.daysCount} día(s)</span>
                            <span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">${formatMinutesToHoursLabel(proj.totalBlockMinutes)} obra</span>
                            <span class="px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">${formatMinutesToHoursLabel(proj.totalPersonMinutes)} H-H</span>
                        </div>
                    </div>

                    <div class="p-4 sm:p-5 space-y-4">
                        <div class="overflow-x-auto rounded-xl border border-slate-200">
                            <table class="w-full text-xs text-left">
                                <thead class="bg-slate-50 text-slate-500 uppercase font-bold border-b border-slate-200">
                                    <tr>
                                        <th class="px-4 py-2.5">Colaborador</th>
                                        <th class="px-4 py-2.5 text-center">Días</th>
                                        <th class="px-4 py-2.5 text-center">Turnos</th>
                                        <th class="px-4 py-2.5 text-right">Tiempo Total</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${proj.collaboratorsList.map(c => `
                                        <tr class="hover:bg-slate-50/70">
                                            <td class="px-4 py-2.5 font-bold text-slate-800">${escapeHtml(c.name)}</td>
                                            <td class="px-4 py-2.5 text-center">${c.daysCount}</td>
                                            <td class="px-4 py-2.5 text-center">${c.shifts}</td>
                                            <td class="px-4 py-2.5 text-right font-extrabold text-emerald-700">${formatMinutesToHoursLabel(c.totalMinutes)}</td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        </div>

                        <details class="group">
                            <summary class="text-xs font-bold text-indigo-600 cursor-pointer hover:underline select-none">
                                Ver detalle cronológico (${proj.logs.length} jornada(s))
                            </summary>
                            <div class="mt-3 overflow-x-auto rounded-xl border border-slate-100">
                                <table class="w-full text-xs text-left">
                                    <thead class="bg-slate-50 text-slate-500 uppercase">
                                        <tr>
                                            <th class="px-3 py-2">Fecha</th>
                                            <th class="px-3 py-2">Cuadrilla</th>
                                            <th class="px-3 py-2">Horario</th>
                                            <th class="px-3 py-2">Duración</th>
                                            <th class="px-3 py-2">Equipo</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${proj.logs.map(l => `
                                            <tr>
                                                <td class="px-3 py-2 font-mono whitespace-nowrap">${escapeHtml(l.date)}</td>
                                                <td class="px-3 py-2 font-bold">${escapeHtml(l.groupName)}</td>
                                                <td class="px-3 py-2 whitespace-nowrap">${escapeHtml(formatTime12h(l.startTime))} – ${escapeHtml(formatTime12h(l.endTime))}</td>
                                                <td class="px-3 py-2 font-bold text-emerald-700">${formatMinutesToHoursLabel(l.durationMinutes)}</td>
                                                <td class="px-3 py-2">${escapeHtml(l.members.join(', '))}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </details>
                    </div>
                </div>
            `;
        }).join('');

        resEl.innerHTML = `${kpiHtml}<div class="space-y-4">${cardsHtml}</div>`;
    };

    try {
        const snap = await getDocs(query(collection(_db, "work_schedules"), orderBy("date", "desc")));
        allScheduleDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        drawResults();
    } catch (e) {
        console.error('Error cargando historial de programación:', e);
        const resEl = document.getElementById('prog-time-results');
        if (resEl) resEl.innerHTML = `<div class="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl text-sm">Error cargando datos: ${escapeHtml(e.message)}</div>`;
    }

    document.getElementById('prog-report-filter-btn')?.addEventListener('click', drawResults);
    document.getElementById('prog-report-search')?.addEventListener('input', drawResults);
    document.getElementById('prog-report-all-btn')?.addEventListener('click', () => {
        const sEl = document.getElementById('prog-report-start');
        const eEl = document.getElementById('prog-report-end');
        if (sEl) sEl.value = '';
        if (eEl) eEl.value = '';
        drawResults();
    });

    document.getElementById('prog-export-csv-btn')?.addEventListener('click', () => {
        if (!latestAggregated.length) {
            window.showToast?.('No hay datos para exportar.', 'warning');
            return;
        }
        const rows = [['Código', 'Obra', 'Días', 'Turnos', 'Horas Cuadrilla', 'Horas-Hombre', 'Colaborador', 'Días Colaborador', 'Horas Colaborador']];
        latestAggregated.forEach(p => {
            p.collaboratorsList.forEach(c => {
                rows.push([
                    p.projectCode || '',
                    p.projectName || '',
                    p.daysCount,
                    p.shiftCount,
                    (p.totalBlockMinutes / 60).toFixed(2),
                    (p.totalPersonMinutes / 60).toFixed(2),
                    c.name,
                    c.daysCount,
                    (c.totalMinutes / 60).toFixed(2)
                ]);
            });
        });
        const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Tiempo_Por_Obra_${getLocalISODate()}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });
}
