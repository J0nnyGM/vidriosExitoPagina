// public/js/modules/liquidaciones.js
// Módulo de Liquidaciones Globales de Contratos y Formato Oficial
// Distribuidora Aluminio y Vidrios Éxito SAS · NIT. 900.284.049-3

import {
    doc,
    getDoc,
    collection,
    query,
    where,
    getDocs,
    orderBy
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { db } from '../core/firebase-config.js';

export const LIQUIDATION_MOTIVES = [
    { value: 'TERMINACION', label: 'TERMINACIÓN DE CONTRATO' },
    { value: 'VOLUNTARIO', label: 'RENUNCIA VOLUNTARIA' },
    { value: 'JUSTA_CAUSA', label: 'DESPIDO JUSTA CAUSA' },
    { value: 'SIN_JUSTA_CAUSA', label: 'DESPIDO SIN JUSTA CAUSA' }
];

const MONTHS_SHORT_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const copFormatter = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
});

const numberFormatter = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
});

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function round2(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * 100) / 100;
}

export function isAdminRole(role) {
    const r = String(role || '').trim().toLowerCase();
    return r === 'admin' || r === 'administrador';
}

export function toISODateLocal(val) {
    if (!val) return '';
    if (typeof val === 'string') {
        const match = val.trim().match(/^(\d{4}-\d{2}-\d{2})/);
        if (match) return match[1];
    }
    let d = null;
    if (typeof val?.toDate === 'function') {
        d = val.toDate();
    } else if (val instanceof Date) {
        d = val;
    } else {
        d = new Date(val);
    }
    if (!d || Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function parseISODateLocal(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') return null;
    const clean = isoStr.trim().split('T')[0];
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
}

export function formatShortEsDate(isoStr) {
    const d = parseISODateLocal(isoStr);
    if (!d) return isoStr || '-';
    const dd = String(d.getDate()).padStart(2, '0');
    const mon = MONTHS_SHORT_ES[d.getMonth()] || '';
    const yy = String(d.getFullYear()).slice(-2);
    return `${dd}-${mon}-${yy}`;
}

/**
 * Diferencia comercial en años de 360 días (30 días/mes, inclusivo).
 */
export function calculateDays360(startInput, endInput) {
    const start = typeof startInput === 'string' ? parseISODateLocal(startInput) : (startInput ? new Date(startInput) : null);
    const end = typeof endInput === 'string' ? parseISODateLocal(endInput) : (endInput ? new Date(endInput) : null);
    if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;

    let day1 = start.getDate();
    const month1 = start.getMonth();
    const year1 = start.getFullYear();

    let day2 = end.getDate();
    const month2 = end.getMonth();
    const year2 = end.getFullYear();

    if (day1 === 31) day1 = 30;
    if (day2 === 31) day2 = 30;

    const isEndFeb = month2 === 1 && (day2 === 28 || day2 === 29);
    if (isEndFeb) day2 = 30;

    const sAbs = (year1 * 360) + (month1 * 30) + day1;
    const eAbs = (year2 * 360) + (month2 * 30) + day2;
    if (eAbs < sAbs) return 0;

    return (eAbs - sAbs) + 1;
}

/**
 * Convierte un monto entero en COP a letras en español (ej. "UN MILLÓN SETECIENTOS DOS MIL OCHENTA Y TRES PESOS M/CTE").
 */
export function numeroALetrasCOP(rawNumber) {
    const n = Math.round(Number(rawNumber) || 0);
    if (n === 0) return 'CERO PESOS M/CTE';
    if (n < 0) return `MENOS ${numeroALetrasCOP(Math.abs(n))}`;

    const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
    const especiales = {
        10: 'DIEZ', 11: 'ONCE', 12: 'DOCE', 13: 'TRECE', 14: 'CATORCE', 15: 'QUINCE',
        16: 'DIECISÉIS', 17: 'DIECISIETE', 18: 'DIECIOCHO', 19: 'DIECINUEVE',
        20: 'VEINTE', 21: 'VEINTIÚN', 22: 'VEINTIDÓS', 23: 'VEINTITRÉS', 24: 'VEINTICUATRO',
        25: 'VEINTICINCO', 26: 'VEINTISÉIS', 27: 'VEINTISIETE', 28: 'VEINTIOCHO', 29: 'VEINTINUEVE'
    };
    const decenas = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
    const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

    const convertirMenor1000 = (val) => {
        if (val === 0) return '';
        if (val === 100) return 'CIEN';
        const c = Math.floor(val / 100);
        const resto = val % 100;
        const parts = [];
        if (c > 0) parts.push(centenas[c]);
        if (resto > 0) {
            if (resto < 10) parts.push(unidades[resto]);
            else if (especiales[resto]) parts.push(especiales[resto]);
            else {
                const d = Math.floor(resto / 10);
                const u = resto % 10;
                parts.push(u > 0 ? `${decenas[d]} Y ${unidades[u]}` : decenas[d]);
            }
        }
        return parts.join(' ');
    };

    const convertirMillones = (val) => {
        if (val >= 1000000) {
            const millones = Math.floor(val / 1000000);
            const resto = val % 1000000;
            const millTxt = millones === 1 ? 'UN MILLÓN' : `${convertirMenor1000(millones)} MILLONES`;
            return resto > 0 ? `${millTxt} ${convertirMillones(resto)}` : millTxt;
        }
        if (val >= 1000) {
            const miles = Math.floor(val / 1000);
            const resto = val % 1000;
            const milesTxt = miles === 1 ? 'MIL' : `${convertirMenor1000(miles)} MIL`;
            return resto > 0 ? `${milesTxt} ${convertirMenor1000(resto)}` : milesTxt;
        }
        return convertirMenor1000(val);
    };

    const texto = convertirMillones(n).replace(/\s+/g, ' ').trim();
    const moneda = n === 1 ? 'PESO M/CTE' : 'PESOS M/CTE';
    return `${texto} ${moneda}`;
}

/**
 * Calcula las fechas de corte sugeridas para Prima, Cesantías, Intereses y Vacaciones
 * según historial de pagos previos (consignación anual a fondo / prima pagada en semestre / vacaciones).
 */
export function detectEmployeeSettlementDefaults(user, payments = [], loans = [], defaultEndDateISO = '', config = {}, unpaidBonusAmount = 0) {
    const startISO = toISODateLocal(
        user.contractStartDate || user.contractDate || user.fechaIngreso || user.fechaInicio || user.startDate || user.createdAt
    ) || `${new Date().getFullYear()}-01-01`;

    const userContractEndISO = toISODateLocal(user.contractEndDate || user.endDate);
    const endISO = userContractEndISO || defaultEndDateISO || toISODateLocal(new Date());

    const startDate = parseISODateLocal(startISO);
    const endDate = parseISODateLocal(endISO) || new Date();
    const endYear = endDate.getFullYear();
    const semesterStartISO = `${endYear}-${endDate.getMonth() >= 6 ? '07' : '01'}-01`;

    let lastCesantiasYear = 0;
    let anticiposCesantias = 0;
    let primaPagadaSemestre = 0;
    let diasVacacionesYaPagados = 0;

    payments.forEach(p => {
        const concepto = String(p.concepto || '').toLowerCase();
        const det = p.details || {};
        if (concepto.includes('fondo') && concepto.includes('cesant')) {
            const y = det.anioLiquidado
                ? parseInt(det.anioLiquidado, 10)
                : (p.createdAt?.toDate ? p.createdAt.toDate().getFullYear() - 1 : 0);
            if (y > lastCesantiasYear) lastCesantiasYear = y;
        }
    });

    let cesantiasStartISO = startISO;
    if (lastCesantiasYear > 0) {
        const candidate = `${lastCesantiasYear + 1}-01-01`;
        if (candidate > cesantiasStartISO && candidate <= endISO) {
            cesantiasStartISO = candidate;
        }
    }

    const primaStartISO = startISO > semesterStartISO ? startISO : semesterStartISO;
    const semesterStartDate = parseISODateLocal(semesterStartISO);
    const cesStartDate = parseISODateLocal(cesantiasStartISO);

    payments.forEach(p => {
        let pDate = null;
        if (p.createdAt?.toDate) pDate = p.createdAt.toDate();
        else if (p.paymentDate) pDate = parseISODateLocal(p.paymentDate);
        if (!pDate || Number.isNaN(pDate.getTime())) return;

        const pISO = toISODateLocal(pDate);
        const concepto = String(p.concepto || '').toLowerCase();
        const det = p.details || {};

        if (concepto.includes('prima') && semesterStartDate && pISO >= semesterStartISO) {
            primaPagadaSemestre += Number(p.monto) || 0;
        }
        if (concepto.includes('cesant') && !concepto.includes('interes') && !concepto.includes('fondo')) {
            if (cesStartDate && pISO >= cesantiasStartISO) {
                anticiposCesantias += Number(p.monto) || 0;
            }
        }
        if (concepto.includes('vacaciones')) {
            if (det.diasPagados) diasVacacionesYaPagados += Number(det.diasPagados) || 0;
            else if (det.dias) diasVacacionesYaPagados += Number(det.dias) || 0;
        }
    });

    let prestamosPendientes = 0;
    loans.forEach(l => {
        if (!l.status || l.status === 'active') {
            prestamosPendientes += Number(l.balance) || 0;
        }
    });

    const minWage = Number(config.salarioMinimo) || 1300000;
    const auxCfg = Number(config.auxilioTransporte) || 0;
    const sueldoBasico = Number(user.salarioBasico) || 0;
    const deduccionSobreMinimo = user.deduccionSobreMinimo === true || user.deduccionSobreMinimo === 'true';
    const baseSalario = deduccionSobreMinimo ? minWage : sueldoBasico;
    const diferenciaMinimoMensual = deduccionSobreMinimo ? Math.max(0, sueldoBasico - minWage) : 0;
    const auxilioTransporte = (baseSalario <= minWage * 2 || deduccionSobreMinimo) ? auxCfg : 0;

    return {
        userId: user.id || user.uid || '',
        fullName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || 'Colaborador',
        cedula: user.idNumber || 'N/A',
        bankName: user.bankName || '',
        accountNumber: user.accountNumber || '',
        email: user.email || '',
        role: user.role || 'operario',
        contractType: user.contractType || (userContractEndISO ? 'fijo' : 'indefinido'),
        contractAgreedEndDate: userContractEndISO,
        hasExplicitContractEnd: Boolean(userContractEndISO),
        motivo: userContractEndISO ? 'TERMINACION' : 'TERMINACION',
        startDate: startISO,
        endDate: endISO,
        prestacionesStartDate: startISO,
        primaStartDate: primaStartISO,
        cesantiasStartDate: cesantiasStartISO,
        interesesStartDate: cesantiasStartISO,
        vacacionesStartDate: startISO,
        salarioRealMensual: sueldoBasico,
        sueldoBasico: baseSalario,
        auxilioTransporte,
        horasExtrasBase: 0,
        sancionesDias: 0,
        primaPagadaSemestre,
        anticiposCesantias,
        diasVacacionesYaPagados: round2(diasVacacionesYaPagados),
        diasVacacionesTomadosOverride: null,
        includeQuincena: false,
        quincenaDays: 15,
        diasSueldoPendiente: 0,
        diasAuxPendiente: 0,
        rodamientoMensual: Math.max(0, Number(user.rodamiento) || 0),
        diferenciaMinimoMensual,
        bonificacionM2Pendiente: Math.max(0, Math.round(Number(unpaidBonusAmount) || 0)),
        bonificacionNoSalarialOverride: null,
        bonificacionNoSalarial: 0,
        indemnizacionValor: 0,
        adelantoVacacionesDias: 0,
        prestamosValor: Math.round(prestamosPendientes),
        descuentoAutorizadoValor: 0,
        descuentoAutorizadoNota: '',
        salarioMinimo: minWage,
        deduccionSobreMinimo,
        porcentajeSalud: Number(config.porcentajeSalud) || 4,
        porcentajePension: Number(config.porcentajePension) || 4,
        saludOverride: null,
        pensionOverride: null,
        selected: true
    };
}

/**
 * Estima los días de quincena pendientes según la fecha de terminación de contrato.
 */
export function estimateQuincenaPendingDays(endDateISO, fallbackDays = 15) {
    const d = parseISODateLocal(endDateISO);
    if (!d) return fallbackDays;
    const day = d.getDate();
    if (day <= 15) return Math.max(1, day);
    if (day >= 30 || (d.getMonth() === 1 && (day === 28 || day === 29))) return 15;
    return Math.max(1, day - 15);
}

/**
 * Activa o desactiva el pago de quincena dentro de un registro de liquidación.
 */
export function applyQuincenaToggleToRecord(record, checked, customDays = null) {
    const enabled = Boolean(checked);
    record.includeQuincena = enabled;
    if (!enabled) {
        record.diasSueldoPendiente = 0;
        record.diasAuxPendiente = 0;
        return record;
    }
    const parsed = customDays !== null && customDays !== undefined ? Number(customDays) : NaN;
    const days = Number.isFinite(parsed) && parsed >= 0
        ? parsed
        : (Number(record.quincenaDays) > 0 ? Number(record.quincenaDays) : estimateQuincenaPendingDays(record.endDate, 15));
    record.quincenaDays = days;
    record.diasSueldoPendiente = days;
    record.diasAuxPendiente = (Number(record.auxilioTransporte) || 0) > 0 ? days : 0;
    return record;
}

/**
 * Calcula todos los rubros de una liquidación final replicando exactamente el formato histórico
 * Distribuidora Aluminio y Vidrios Éxito SAS (NIT. 900.284.049-3).
 */
export function computeLiquidacionRecord(item) {
    const sueldoBasico = Math.max(0, Number(item.sueldoBasico) || 0);
    const auxilioTransporte = Math.max(0, Number(item.auxilioTransporte) || 0);
    const horasExtrasBase = Math.max(0, Number(item.horasExtrasBase) || 0);
    const totalBaseLiquidacion = sueldoBasico + auxilioTransporte + horasExtrasBase;
    const sancionesDias = Math.max(0, Number(item.sancionesDias) || 0);

    const startISO = item.startDate;
    const endISO = item.endDate;
    const prestacionesStartISO = item.prestacionesStartDate || startISO;
    const primaStartISO = item.primaStartDate || startISO;
    const cesantiasStartISO = item.cesantiasStartDate || prestacionesStartISO;
    const interesesStartISO = item.interesesStartDate || cesantiasStartISO;
    const vacacionesStartISO = item.vacacionesStartDate || startISO;

    const tiempoTotalLaborado = calculateDays360(startISO, endISO);
    const diasPrima = Math.max(0, calculateDays360(primaStartISO, endISO) - sancionesDias);
    const diasCesantias = Math.max(0, calculateDays360(cesantiasStartISO, endISO) - sancionesDias);
    const diasIntereses = Math.max(0, calculateDays360(interesesStartISO, endISO) - sancionesDias);
    const totalDiasVacaciones = calculateDays360(vacacionesStartISO, endISO);

    const rawDiasVacacionesCausados = (totalDiasVacaciones * 15) / 360;
    const diasVacacionesCausados = round2(rawDiasVacacionesCausados);
    const diasVacacionesYaPagados = Math.max(0, Number(item.diasVacacionesYaPagados) || 0);
    const hasManualVacOverride = item.diasVacacionesTomadosOverride !== null && item.diasVacacionesTomadosOverride !== undefined && item.diasVacacionesTomadosOverride !== '';
    const rawDiasVacacionesLiquidar = hasManualVacOverride
        ? Math.max(0, Number(item.diasVacacionesTomadosOverride) || 0)
        : Math.max(0, rawDiasVacacionesCausados - diasVacacionesYaPagados);
    const diasVacacionesTomados = round2(rawDiasVacacionesLiquidar);

    const vacacionesValor = Math.round((sueldoBasico / 30) * rawDiasVacacionesLiquidar);
    const cesantiasBrutas = (totalBaseLiquidacion / 360) * diasCesantias;
    const cesantiasValor = Math.round(Math.max(0, cesantiasBrutas - (Number(item.anticiposCesantias) || 0)));
    const interesesCesantiasValor = Math.round(((cesantiasValor / 360) * diasIntereses) * 0.12);
    const primaBruta = (totalBaseLiquidacion / 360) * diasPrima;
    const primaValor = Math.round(Math.max(0, primaBruta - (Number(item.primaPagadaSemestre) || 0)));

    const diasSueldoPendiente = Math.max(0, Number(item.diasSueldoPendiente) || 0);
    const diasAuxPendiente = Math.max(0, Number(item.diasAuxPendiente) || 0);
    const includeQuincena = Boolean(item.includeQuincena || diasSueldoPendiente > 0 || diasAuxPendiente > 0);
    const sueldoPorPagarValor = Math.round((sueldoBasico / 30) * diasSueldoPendiente);
    const auxTranspPendienteValor = Math.round((auxilioTransporte / 30) * diasAuxPendiente);
    const rodamientoMensual = Math.max(0, Number(item.rodamientoMensual) || 0);
    const diferenciaMinimoMensual = item.diferenciaMinimoMensual !== undefined
        ? Math.max(0, Number(item.diferenciaMinimoMensual) || 0)
        : (item.deduccionSobreMinimo && item.salarioRealMensual ? Math.max(0, Number(item.salarioRealMensual) - sueldoBasico) : 0);
    const bonificacionM2Pendiente = Math.max(0, Math.round(Number(item.bonificacionM2Pendiente) || 0));
    const auxNoSalarialFijoMensual = rodamientoMensual + diferenciaMinimoMensual;
    const auxNoSalarialFijoPendiente = (auxNoSalarialFijoMensual > 0 && diasSueldoPendiente > 0)
        ? Math.round((auxNoSalarialFijoMensual / 30) * diasSueldoPendiente)
        : 0;
    const rodamientoPendiente = (rodamientoMensual > 0 && diasSueldoPendiente > 0)
        ? (diferenciaMinimoMensual === 0 ? auxNoSalarialFijoPendiente : Math.round((rodamientoMensual / 30) * diasSueldoPendiente))
        : 0;
    const diferenciaMinimoPendiente = (diferenciaMinimoMensual > 0 && diasSueldoPendiente > 0)
        ? Math.max(0, auxNoSalarialFijoPendiente - rodamientoPendiente)
        : 0;
    const autoBonificacionNoSalarial = auxNoSalarialFijoPendiente + bonificacionM2Pendiente;
    const hasManualBonifOverride = item.bonificacionNoSalarialOverride !== null
        && item.bonificacionNoSalarialOverride !== undefined
        && item.bonificacionNoSalarialOverride !== '';
    const bonificacionNoSalarial = hasManualBonifOverride
        ? Math.max(0, Math.round(Number(item.bonificacionNoSalarialOverride) || 0))
        : (autoBonificacionNoSalarial > 0
            ? autoBonificacionNoSalarial
            : Math.max(0, Math.round(Number(item.bonificacionNoSalarial) || 0)));
    const indemnizacionValor = Math.max(0, Math.round(Number(item.indemnizacionValor) || 0));

    const totalDevengos = vacacionesValor + cesantiasValor + interesesCesantiasValor + primaValor +
        sueldoPorPagarValor + auxTranspPendienteValor + bonificacionNoSalarial + indemnizacionValor;

    const pctSalud = Number(item.porcentajeSalud) || 4;
    const pctPension = Number(item.porcentajePension) || 4;
    const minWage = Number(item.salarioMinimo) || 0;
    let baseSS = 0;
    if (diasSueldoPendiente > 0) {
        if (item.deduccionSobreMinimo && minWage > 0) {
            baseSS = (minWage / 30) * diasSueldoPendiente;
        } else {
            baseSS = sueldoPorPagarValor;
            if (minWage > 0 && baseSS < (minWage / 30) * diasSueldoPendiente) {
                baseSS = (minWage / 30) * diasSueldoPendiente;
            }
        }
    }
    const saludValor = item.saludOverride !== null && item.saludOverride !== undefined
        ? Math.max(0, Math.round(Number(item.saludOverride) || 0))
        : Math.round(baseSS * (pctSalud / 100));
    const pensionValor = item.pensionOverride !== null && item.pensionOverride !== undefined
        ? Math.max(0, Math.round(Number(item.pensionOverride) || 0))
        : Math.round(baseSS * (pctPension / 100));

    const adelantoVacacionesDias = Math.max(0, Number(item.adelantoVacacionesDias) || 0);
    const adelantoVacacionesValor = Math.round((sueldoBasico / 30) * adelantoVacacionesDias);
    const prestamosValor = Math.max(0, Math.round(Number(item.prestamosValor) || 0));
    const descuentoAutorizadoValor = Math.max(0, Math.round(Number(item.descuentoAutorizadoValor) || 0));

    const totalDeducciones = saludValor + pensionValor + adelantoVacacionesValor + prestamosValor + descuentoAutorizadoValor;
    const valorLiquidacion = Math.max(0, totalDevengos - totalDeducciones);
    const valorEnLetras = numeroALetrasCOP(valorLiquidacion);

    const motiveObj = LIQUIDATION_MOTIVES.find(m => m.value === item.motivo);
    const motivoLabel = motiveObj ? motiveObj.label : (item.motivo || 'TERMINACIÓN DE CONTRATO');

    return {
        ...item,
        motivoLabel,
        sueldoBasico,
        auxilioTransporte,
        horasExtrasBase,
        totalBaseLiquidacion,
        sancionesDias,
        prestacionesStartDate: prestacionesStartISO,
        primaStartDate: primaStartISO,
        cesantiasStartDate: cesantiasStartISO,
        interesesStartDate: interesesStartISO,
        vacacionesStartDate: vacacionesStartISO,
        tiempoTotalLaborado,
        diasPrima,
        diasCesantias,
        diasIntereses,
        totalDiasVacaciones,
        diasVacacionesCausados,
        diasVacacionesTomados,
        diasVacacionesPendientes: hasManualVacOverride
            ? round2(Math.max(0, diasVacacionesCausados - diasVacacionesTomados - diasVacacionesYaPagados))
            : 0,
        vacacionesValor,
        cesantiasValor,
        interesesCesantiasValor,
        primaValor,
        includeQuincena,
        diasSueldoPendiente,
        diasAuxPendiente,
        sueldoPorPagarValor,
        auxTranspPendienteValor,
        rodamientoMensual,
        diferenciaMinimoMensual,
        auxNoSalarialFijoMensual,
        auxNoSalarialFijoPendiente,
        rodamientoPendiente,
        diferenciaMinimoPendiente,
        bonificacionM2Pendiente,
        autoBonificacionNoSalarial,
        hasManualBonifOverride,
        bonificacionNoSalarial,
        indemnizacionValor,
        totalDevengos,
        saludValor,
        pensionValor,
        adelantoVacacionesDias,
        adelantoVacacionesValor,
        prestamosValor,
        descuentoAutorizadoValor,
        totalDeducciones,
        valorLiquidacion,
        valorEnLetras
    };
}

/**
 * Construye el documento HTML imprimible / PDF con el formato exacto de
 * Distribuidora Aluminio y Vidrios Éxito SAS (NIT. 900.284.049-3), una página por liquidación.
 */
export function buildLiquidacionPrintHtml(records = [], companyInfo = {}) {
    const companyName = companyInfo.nombre || 'Distribuidora Aluminio y Vidrios Éxito SAS';
    const companyNit = companyInfo.nit || 'NIT. 900.284.049-3';
    const signatureImg = companyInfo.firmaUrl || '';

    const fmtMoney = (v) => {
        const n = Math.round(Number(v) || 0);
        return n === 0 ? '$ -' : `$ ${numberFormatter.format(n)}`;
    };
    const calcColgroup = '<colgroup><col style="width:39%"><col style="width:9%"><col style="width:4%"><col style="width:9%"><col style="width:4%"><col style="width:9%"><col style="width:9%"><col style="width:17%"></colgroup>';

    const pagesHtml = records.map(raw => {
        const r = computeLiquidacionRecord(raw);
        const notaExtra = String(r.descuentoAutorizadoNota || '').trim();
        const clausula3 = r.descuentoAutorizadoValor > 0
            ? `3. Que el trabajador(a) autoriza de manera expresa, libre y voluntaria el descuento por valor de ${copFormatter.format(r.descuentoAutorizadoValor)}${notaExtra ? ` por concepto de ${escapeHtml(notaExtra)}` : ''}.`
            : (notaExtra ? `3. ${escapeHtml(notaExtra)}` : '');

        return `
            <section class="liq-page">
                <div class="company-box">
                    <div class="company-title">${escapeHtml(companyName)}</div>
                    <div class="company-nit">${escapeHtml(companyNit)}</div>
                </div>

                <table class="meta-table">
                    <tr><td colspan="2"><strong>NOMBRE:</strong> ${escapeHtml((r.fullName || '').toUpperCase())}</td></tr>
                    <tr><td colspan="2"><strong>C.C.:</strong> ${escapeHtml(r.cedula || 'N/A')}</td></tr>
                    <tr><td colspan="2"><strong>MOTIVO DE LIQUIDACION:</strong> ${escapeHtml(r.motivoLabel)}</td></tr>
                </table>

                <div class="two-col">
                    <div class="box">
                        <div class="box-hdr">PERIODO DE LIQUIDACION</div>
                        <table class="kv-table">
                            <tr><td>FECHA INICIO DE CONTRATO</td><td class="val">${escapeHtml(formatShortEsDate(r.startDate))}</td></tr>
                            <tr><td>FECHA TERMINACION DE CONTRATO</td><td class="val">${escapeHtml(formatShortEsDate(r.endDate))}</td></tr>
                            <tr><td>TIEMPO TOTAL LABORADO</td><td class="val">${r.tiempoTotalLaborado}</td></tr>
                            <tr><td>FECHA DE INICIO LIQUIDACION PRESTACIONES SOCIALES</td><td class="val">${escapeHtml(formatShortEsDate(r.prestacionesStartDate))}</td></tr>
                        </table>
                    </div>
                    <div class="box">
                        <div class="box-hdr">SALARIO BASE DE LIQUIDACION:</div>
                        <table class="kv-table">
                            <tr><td>SUELDO BASICO:</td><td class="val boxed">${fmtMoney(r.sueldoBasico)}</td></tr>
                            <tr><td>AUXILIO DE TRANSPORTE:</td><td class="val boxed">${fmtMoney(r.auxilioTransporte)}</td></tr>
                            <tr><td>HORAS EXTRAS:</td><td class="val">${r.horasExtrasBase > 0 ? fmtMoney(r.horasExtrasBase) : ''}</td></tr>
                            <tr class="bold-row"><td>TOTAL BASE DE LIQUIDACION:</td><td class="val boxed">${fmtMoney(r.totalBaseLiquidacion)}</td></tr>
                            <tr><td>SANCIONES EN DIAS</td><td class="val">${r.sancionesDias}</td></tr>
                        </table>
                    </div>
                </div>

                <div class="two-col">
                    <div class="box">
                        <div class="box-hdr center">PRIMA</div>
                        <table class="kv-table">
                            <tr><td class="lbl-dark">FECHA DE LIQUIDACION PRIMA</td><td class="val">${escapeHtml(formatShortEsDate(r.primaStartDate))}</td></tr>
                            <tr><td class="lbl-dark">FECHA DE CORTE PRIMA</td><td class="val">${escapeHtml(formatShortEsDate(r.endDate))}</td></tr>
                            <tr><td class="lbl-dark">DIAS PRIMA</td><td class="val">${r.diasPrima}</td></tr>
                        </table>
                    </div>
                    <div class="box">
                        <div class="box-hdr center">CESANTIAS</div>
                        <table class="kv-table">
                            <tr><td class="lbl-dark">FECHA DE LIQUIDACION CESANTIAS</td><td class="val">${escapeHtml(formatShortEsDate(r.cesantiasStartDate))}</td></tr>
                            <tr><td class="lbl-dark">FECHA DE CORTE CESANTIAS</td><td class="val">${escapeHtml(formatShortEsDate(r.endDate))}</td></tr>
                            <tr><td class="lbl-dark">DIAS CESANTIAS</td><td class="val">${r.diasCesantias}</td></tr>
                        </table>
                    </div>
                </div>

                <div class="two-col">
                    <div class="box">
                        <div class="box-hdr center">VACACIONES</div>
                        <table class="kv-table">
                            <tr><td class="lbl-dark">FECHA DE LIQUIDACION VACACIONES</td><td class="val">${escapeHtml(formatShortEsDate(r.vacacionesStartDate))}</td></tr>
                            <tr><td class="lbl-dark">FECHA DE CORTE VACACIONES</td><td class="val">${escapeHtml(formatShortEsDate(r.endDate))}</td></tr>
                            <tr><td class="lbl-dark">TOTAL DIAS DE VACACIONES</td><td class="val">${r.totalDiasVacaciones}</td></tr>
                            <tr><td class="lbl-dark">DIAS TOMADOS / A LIQUIDAR VACACIONES</td><td class="val">${r.diasVacacionesTomados.toFixed(2)}</td></tr>
                            <tr><td>DIAS PENDIENTES</td><td class="val">${r.diasVacacionesPendientes.toFixed(2)}</td></tr>
                        </table>
                    </div>
                    <div class="box">
                        <div class="box-hdr center">INTERESES A LAS CESANTIAS</div>
                        <table class="kv-table">
                            <tr><td class="lbl-dark">FECHA DE LIQUIDACION INTERESES</td><td class="val">${escapeHtml(formatShortEsDate(r.interesesStartDate))}</td></tr>
                            <tr><td class="lbl-dark">FECHA DE CORTE INTERESES</td><td class="val">${escapeHtml(formatShortEsDate(r.endDate))}</td></tr>
                            <tr><td class="lbl-dark">DIAS INTERESES</td><td class="val">${r.diasIntereses}</td></tr>
                        </table>
                    </div>
                </div>

                <div class="section-bar">RESUMEN LIQUIDACION PAGOS:</div>
                <table class="calc-table">
                    ${calcColgroup}
                    <tr>
                        <td class="c-name">DIAS DE VACACIONES:</td>
                        <td class="c-num">${numberFormatter.format(r.sueldoBasico)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">30</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.diasVacacionesTomados.toFixed(2)}</td>
                        <td class="c-op"></td>
                        <td class="c-res">${fmtMoney(r.vacacionesValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">CESANTIAS:</td>
                        <td class="c-num">${numberFormatter.format(r.totalBaseLiquidacion)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">360</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.diasCesantias}</td>
                        <td class="c-op"></td>
                        <td class="c-res">${fmtMoney(r.cesantiasValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">INTERESES DE CESANTIAS:</td>
                        <td class="c-num">${numberFormatter.format(r.cesantiasValor)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">360</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.diasIntereses}</td>
                        <td class="c-op">x 12%</td>
                        <td class="c-res">${fmtMoney(r.interesesCesantiasValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">PRIMA SERVICIOS:</td>
                        <td class="c-num">${numberFormatter.format(r.totalBaseLiquidacion)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">360</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.diasPrima}</td>
                        <td class="c-op"></td>
                        <td class="c-res">${fmtMoney(r.primaValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">SUELDO POR PAGAR:</td>
                        <td class="c-num">${numberFormatter.format(r.sueldoBasico)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">30</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.diasSueldoPendiente}</td>
                        <td class="c-op"></td>
                        <td class="c-res">${fmtMoney(r.sueldoPorPagarValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">AUX. TRANSP. PENDIENTE POR CANCELAR:</td>
                        <td class="c-num">${numberFormatter.format(r.auxilioTransporte)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">30</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.diasAuxPendiente}</td>
                        <td class="c-op"></td>
                        <td class="c-res">${fmtMoney(r.auxTranspPendienteValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">BONIFICACION / AUXILIO NO SALARIAL:</td>
                        ${(r.auxNoSalarialFijoPendiente > 0 && r.bonificacionM2Pendiente === 0 && !r.hasManualBonifOverride) ? `
                            <td class="c-num">${numberFormatter.format(r.auxNoSalarialFijoMensual)}</td>
                            <td class="c-op">/</td>
                            <td class="c-num">30</td>
                            <td class="c-op">x</td>
                            <td class="c-num">${r.diasSueldoPendiente}</td>
                            <td class="c-op"></td>
                        ` : `
                            <td colspan="5"></td>
                            <td class="c-op">${r.bonificacionNoSalarial > 0 ? '1' : '0'}</td>
                        `}
                        <td class="c-res">${fmtMoney(r.bonificacionNoSalarial)}</td>
                    </tr>
                    ${r.indemnizacionValor > 0 ? `
                    <tr>
                        <td class="c-name">INDEMNIZACION DE LEY:</td>
                        <td colspan="6"></td>
                        <td class="c-res">${fmtMoney(r.indemnizacionValor)}</td>
                    </tr>` : ''}
                    <tr class="total-row">
                        <td colspan="7">TOTAL DEVENGOS</td>
                        <td class="c-res">${fmtMoney(r.totalDevengos)}</td>
                    </tr>
                </table>

                <div class="section-bar">RESUMEN DESCUENTOS LIQUIDACION:</div>
                <table class="calc-table">
                    ${calcColgroup}
                    <tr>
                        <td class="c-name">SALUD:</td>
                        <td colspan="5"></td>
                        <td class="c-op">${Number(r.porcentajeSalud || 4)}%</td>
                        <td class="c-res">${fmtMoney(r.saludValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">PENSION:</td>
                        <td colspan="5"></td>
                        <td class="c-op">${Number(r.porcentajePension || 4)}%</td>
                        <td class="c-res">${fmtMoney(r.pensionValor)}</td>
                    </tr>
                    <tr>
                        <td class="c-name">ADELANTO VACACIONES TOMADAS:</td>
                        <td class="c-num">${numberFormatter.format(r.sueldoBasico)}</td>
                        <td class="c-op">/</td>
                        <td class="c-num">30</td>
                        <td class="c-op">x</td>
                        <td class="c-num">${r.adelantoVacacionesDias.toFixed(2)}</td>
                        <td class="c-op"></td>
                        <td class="c-res">${fmtMoney(r.adelantoVacacionesValor)}</td>
                    </tr>
                    ${r.prestamosValor > 0 ? `
                    <tr>
                        <td class="c-name">DESCUENTO PRESTAMOS ACTIVOS / ANTICIPOS:</td>
                        <td colspan="6"></td>
                        <td class="c-res">${fmtMoney(r.prestamosValor)}</td>
                    </tr>` : ''}
                    ${r.descuentoAutorizadoValor > 0 ? `
                    <tr>
                        <td class="c-name">DESCUENTO AUTORIZADO${notaExtra ? ' (' + escapeHtml(notaExtra.toUpperCase()) + ')' : ''}:</td>
                        <td colspan="6"></td>
                        <td class="c-res">${fmtMoney(r.descuentoAutorizadoValor)}</td>
                    </tr>` : ''}
                    <tr class="total-row">
                        <td colspan="7">TOTAL DEDUCCIONES</td>
                        <td class="c-res">${fmtMoney(r.totalDeducciones)}</td>
                    </tr>
                </table>

                <table class="neto-table">
                    <tr>
                        <td class="neto-label">VALOR LIQUIDACION</td>
                        <td class="neto-val">${fmtMoney(r.valorLiquidacion)}</td>
                    </tr>
                </table>
                <div class="letters-bar">SON: ${escapeHtml(r.valorEnLetras)}</div>

                <div class="constancia-box">
                    <div class="const-title">SE HACE CONSTAR:</div>
                    <p>1. Que el patrono ha incorporado en la presente liquidación los importes correspondientes a salarios, horas extras, descansos compensatorios, cesantías, vacaciones, prima de servicios, auxilio de transporte, y en sí, todo concepto relacionado con salarios, prestaciones o indemnizaciones causadas al quedar extinguido el contrato de trabajo.</p>
                    <p>2. Que con el pago del dinero anotado en la presente liquidación, queda transada cualquier diferencia relativa al contrato de trabajo extinguido, o a cualquier diferencia anterior. Por lo tanto, esta transacción tiene como efecto la terminación de las obligaciones provenientes de la relación laboral que existió entre ${escapeHtml(companyName)} y el trabajador, quienes declaran estar a paz y salvo por todo concepto.</p>
                    ${clausula3 ? `<p>${clausula3}</p>` : ''}
                </div>

                <div class="sign-row">
                    <div class="sign-col">
                        <div class="sign-line"></div>
                        <div class="sign-lbl">EL EMPLEADO</div>
                        <div class="sign-sub">C.C. ${escapeHtml(r.cedula || '')}</div>
                    </div>
                    <div class="sign-col">
                        ${signatureImg ? `<img src="${escapeHtml(signatureImg)}" class="sign-img" alt="Firma">` : '<div class="sign-spacer"></div>'}
                        <div class="sign-line"></div>
                        <div class="sign-lbl">${escapeHtml(companyName)}</div>
                        <div class="sign-sub">${escapeHtml(companyNit)}</div>
                    </div>
                </div>
            </section>
        `;
    }).join('');

    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <title>Liquidaciones de Contrato - ${escapeHtml(companyName)}</title>
    <style>
        @page { size: letter; margin: 10mm 12mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 10.5px; margin: 0; padding: 12px; background: #f3f4f6; }
        .no-print-bar { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 12px; }
        .btn-print { background: #0f766e; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 12px; }
        .btn-print:hover { background: #115e59; }
        .liq-page { background: #fff; max-width: 820px; margin: 0 auto 20px auto; padding: 18px 20px; border: 1.5px solid #111827; }
        .company-box { border: 1.5px solid #111827; text-align: center; padding: 6px 10px; margin-bottom: 8px; }
        .company-title { font-weight: 800; font-size: 12px; }
        .company-nit { font-weight: 800; font-size: 11px; margin-top: 2px; }
        .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 6px; font-size: 10.5px; }
        .meta-table td { padding: 2.5px 4px; border-bottom: 1px solid #d1d5db; }
        .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 6px; }
        .box { border: 1px solid #111827; }
        .box-hdr { background: #d1d5db; border-bottom: 1px solid #111827; font-weight: 800; padding: 3px 6px; font-size: 10px; }
        .box-hdr.center { text-align: center; }
        .kv-table { width: 100%; border-collapse: collapse; font-size: 9.8px; }
        .kv-table td { padding: 2.5px 6px; }
        .kv-table td.val { text-align: right; font-weight: 700; white-space: nowrap; }
        .kv-table td.boxed { border: 1px solid #111827; min-width: 85px; }
        .kv-table tr.bold-row td { font-weight: 800; border-top: 1px solid #111827; }
        .lbl-dark { background: #374151; color: #fff; font-weight: 700; }
        .section-bar { background: #9ca3af; color: #111827; font-weight: 800; padding: 3px 6px; border: 1px solid #111827; border-bottom: none; font-size: 10px; margin-top: 6px; }
        .calc-table { width: 100%; table-layout: fixed; border-collapse: collapse; border: 1px solid #111827; font-size: 10px; }
        .calc-table td { padding: 2.5px 6px; border-bottom: 1px solid #e5e7eb; }
        .calc-table td.c-name { font-weight: 700; width: 39%; }
        .calc-table td.c-num { text-align: right; width: 9%; white-space: nowrap; }
        .calc-table td.c-op { text-align: center; width: 4%; font-weight: 700; white-space: nowrap; }
        .calc-table td.c-res { text-align: right; font-weight: 700; width: 17%; white-space: nowrap; }
        .calc-table tr.total-row td { font-weight: 800; border-top: 1.5px solid #111827; border-bottom: 1.5px solid #111827; background: #f9fafb; }
        .neto-table { width: 100%; border-collapse: collapse; margin-top: 6px; border: 1.5px solid #111827; }
        .neto-table td { padding: 5px 8px; font-weight: 800; font-size: 11.5px; }
        .neto-table td.neto-val { text-align: right; background: #f3f4f6; width: 22%; }
        .letters-bar { border: 1px solid #111827; border-top: none; padding: 4px 8px; font-weight: 800; font-size: 10px; background: #fff; }
        .constancia-box { border: 1px solid #111827; margin-top: 6px; padding: 6px 8px; font-size: 9.2px; line-height: 1.38; }
        .const-title { font-weight: 800; margin-bottom: 4px; text-decoration: underline; }
        .constancia-box p { margin: 4px 0; text-align: justify; }
        .sign-row { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 26px; padding: 0 12px; align-items: end; }
        .sign-col { text-align: center; }
        .sign-spacer { height: 42px; }
        .sign-img { height: 42px; object-fit: contain; margin: 0 auto 2px auto; display: block; }
        .sign-line { border-top: 1.5px solid #111827; margin-bottom: 3px; }
        .sign-lbl { font-weight: 800; font-size: 10px; }
        .sign-sub { font-weight: 700; font-size: 9.5px; }
        @media print {
            body { background: #fff; padding: 0; }
            .no-print-bar { display: none !important; }
            .liq-page { border: 1.5px solid #111827; margin: 0; page-break-after: always; }
            .liq-page:last-child { page-break-after: auto; }
        }
    </style>
</head>
<body>
    <div class="no-print-bar">
        <button class="btn-print" onclick="window.print()">Imprimir / Guardar PDF (${records.length})</button>
    </div>
    ${pagesHtml}
</body>
</html>`;
}

/**
 * Abre el modal de Exportación Global de Liquidaciones para contratos finalizados / por finalizar.
 */
export async function openGlobalLiquidationsModal(options = {}) {
    const _db = options.db || db;
    const usersMap = typeof options.getUsersMap === 'function' ? options.getUsersMap() : new Map();
    const config = (typeof options.getPayrollConfig === 'function' ? options.getPayrollConfig() : null) || {
        salarioMinimo: 1300000,
        auxilioTransporte: 162000,
        porcentajeSalud: 4,
        porcentajePension: 4
    };
    const getBankCode = options.getBankCode || (() => '7');
    const getProductType = options.getProductType || (() => '7');
    const cleanTextForBank = options.cleanTextForBank || ((s) => String(s || ''));

    const modalId = 'global-liquidations-modal';
    document.getElementById(modalId)?.remove();

    const modal = document.createElement('div');
    modal.id = modalId;
    modal.className = 'fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-white w-full max-w-6xl rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-scale-up">
            <div class="bg-gradient-to-r from-slate-800 via-rose-900 to-red-800 px-5 sm:px-6 py-4 flex justify-between items-center text-white shrink-0">
                <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-xl">
                        <i class="fa-solid fa-file-invoice-dollar"></i>
                    </div>
                    <div>
                        <h3 class="font-black text-base sm:text-lg">Exportación Global de Liquidaciones de Contrato</h3>
                        <p class="text-[11px] sm:text-xs text-rose-100">Formato oficial Distribuidora Aluminio y Vidrios Éxito SAS · Excel + Dispersión + PDF imprimible</p>
                    </div>
                </div>
                <button type="button" id="liq-global-close" class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div id="liq-global-body" class="p-4 sm:p-6 flex-1 overflow-y-auto custom-scrollbar bg-slate-50/70 space-y-5">
                <div class="flex flex-col items-center justify-center py-14">
                    <div class="loader mb-3"></div>
                    <p class="text-xs font-semibold text-slate-500">Cargando contratos, historial de pagos y préstamos activos...</p>
                </div>
            </div>

            <div class="bg-slate-50 border-t border-slate-200 px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 shrink-0">
                <button type="button" id="liq-global-cancel" class="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-100">
                    Cerrar
                </button>
                <div class="flex flex-col sm:flex-row gap-2">
                    <button type="button" id="liq-global-print-pdf" class="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-2 transition-colors">
                        <i class="fa-solid fa-print"></i> Imprimir / PDF Formato Liquidación
                    </button>
                    <button type="button" id="liq-global-download-xlsx" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-colors">
                        <i class="fa-solid fa-file-excel"></i> Descargar Excel Global + Dispersión
                    </button>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
    const closeModal = () => modal.remove();
    document.getElementById('liq-global-close')?.addEventListener('click', closeModal);
    document.getElementById('liq-global-cancel')?.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    try {
        // Cargar datos empresa (nombre/NIT/firma) y usuarios activos + historial
        let companyInfo = {
            nombre: 'Distribuidora Aluminio y Vidrios Éxito SAS',
            nit: 'NIT. 900.284.049-3',
            firmaUrl: ''
        };
        try {
            const cfgSnap = await getDoc(doc(_db, "system", "generalConfig"));
            if (cfgSnap.exists()) {
                const cfgData = cfgSnap.data();
                if (cfgData.empresa?.nombre) companyInfo.nombre = cfgData.empresa.nombre;
                if (cfgData.empresa?.nit) companyInfo.nit = cfgData.empresa.nit.toUpperCase().startsWith('NIT') ? cfgData.empresa.nit : `NIT. ${cfgData.empresa.nit}`;
                if (cfgData.empresa?.firmaUrl) companyInfo.firmaUrl = cfgData.empresa.firmaUrl;
            }
        } catch (e) {
            console.warn('No se pudo leer generalConfig para liquidaciones:', e);
        }

        const activeUsers = [];
        usersMap.forEach((u, uid) => {
            if (u && (u.status === 'active' || u.status === 'archived')) {
                activeUsers.push({ id: uid, ...u });
            }
        });
        activeUsers.sort((a, b) => (`${a.firstName || ''} ${a.lastName || ''}`).localeCompare(`${b.firstName || ''} ${b.lastName || ''}`, 'es'));

        const defaultEndISO = toISODateLocal(new Date());

        const records = await Promise.all(activeUsers.map(async (u) => {
            const [loansSnap, paymentsSnap, statsSnap] = await Promise.all([
                getDocs(query(collection(_db, "users", u.id, "loans"), where("status", "==", "active"))).catch(() => ({ docs: [] })),
                getDocs(query(collection(_db, "users", u.id, "paymentHistory"), orderBy("createdAt", "desc"))).catch(() => ({ docs: [] })),
                getDocs(collection(_db, "employeeStats", u.id, "monthlyStats")).catch(() => ({ docs: [] }))
            ]);
            const loans = loansSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            const payments = paymentsSnap.docs.map(d => d.data());
            const contractStartISO = toISODateLocal(
                u.contractStartDate || u.contractDate || u.fechaIngreso || u.fechaInicio || u.startDate || u.createdAt
            ) || `${new Date().getFullYear()}-01-01`;
            const minStatMonth = contractStartISO.slice(0, 7).replace('-', '_');
            let unpaidBonusAmount = 0;
            statsSnap.docs.forEach(d => {
                const st = d.data() || {};
                const docId = String(d.id || '');
                if (!st.bonificacionPagada && Number(st.totalBonificacion) > 0 && (!minStatMonth || docId >= minStatMonth)) {
                    unpaidBonusAmount += Number(st.totalBonificacion) || 0;
                }
            });
            const baseRecord = detectEmployeeSettlementDefaults(u, payments, loans, defaultEndISO, config, unpaidBonusAmount);
            // Aislamos administradores por defecto (nómina/liquidación operativa); archivados y admins disponibles solo si se filtran
            baseRecord.selected = u.status === 'active' && !isAdminRole(u.role);
            return { ...baseRecord, userStatus: u.status, isAdmin: isAdminRole(u.role) };
        }));

        const body = document.getElementById('liq-global-body');
        if (!body) return;

        let filterMode = 'active';
        let searchTerm = '';
        let batchIncludeQuincena = false;
        let batchQuincenaDays = 15;

        const renderBody = () => {
            const filtered = records.filter(r => {
                if (filterMode === 'active' && (r.userStatus !== 'active' || r.isAdmin)) return false;
                if (filterMode === 'with_end' && (!r.hasExplicitContractEnd || r.isAdmin)) return false;
                if (filterMode === 'all_operative' && r.isAdmin) return false;
                if (searchTerm && !(`${r.fullName} ${r.cedula}`).toLowerCase().includes(searchTerm)) return false;
                return true;
            });

            const computedSelected = records.filter(r => r.selected).map(computeLiquidacionRecord);
            const totalNetoGlobal = computedSelected.reduce((s, r) => s + r.valorLiquidacion, 0);

            body.innerHTML = `
                <div class="grid grid-cols-1 lg:grid-cols-4 gap-3">
                    <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                        <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center text-lg"><i class="fa-solid fa-users"></i></div>
                        <div>
                            <p class="text-[10px] font-bold uppercase text-slate-400">Contratos a Exportar</p>
                            <h4 class="text-lg font-black text-slate-800" id="liq-global-count">${computedSelected.length} colaborador(es)</h4>
                        </div>
                    </div>
                    <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-3">
                        <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-lg"><i class="fa-solid fa-vault"></i></div>
                        <div>
                            <p class="text-[10px] font-bold uppercase text-slate-400">Total Liquidación Global</p>
                            <h4 class="text-lg font-black text-emerald-700" id="liq-global-total">${copFormatter.format(totalNetoGlobal)}</h4>
                        </div>
                    </div>
                    <div class="lg:col-span-2 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm space-y-2.5">
                        <div class="flex flex-wrap items-end gap-2.5">
                            <div class="flex-1 min-w-[135px]">
                                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Fecha Global Terminación</label>
                                <input type="date" id="liq-batch-end-date" value="${escapeHtml(defaultEndISO)}" class="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800">
                            </div>
                            <div class="flex-1 min-w-[150px]">
                                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Motivo Global</label>
                                <select id="liq-batch-motive" class="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 bg-white">
                                    ${LIQUIDATION_MOTIVES.map(m => `<option value="${m.value}">${m.label}</option>`).join('')}
                                </select>
                            </div>
                            <button type="button" id="liq-apply-batch-btn" class="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0">
                                Aplicar a Seleccionados
                            </button>
                        </div>
                        <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-teal-800 bg-teal-50/80 border border-teal-200 px-3 py-1.5 rounded-lg hover:bg-teal-100/70 transition-colors">
                                <input type="checkbox" id="liq-batch-include-quincena" ${batchIncludeQuincena ? 'checked' : ''} class="w-4 h-4 text-teal-600 rounded border-teal-300 focus:ring-teal-500 cursor-pointer">
                                <span>Pagar quincena en liquidación</span>
                            </label>
                            <div class="flex items-center gap-1.5 text-xs">
                                <span class="text-[10px] font-bold uppercase text-slate-500">Días Quincena:</span>
                                <input type="number" id="liq-batch-quincena-days" value="${batchQuincenaDays}" min="0" max="90" step="0.25" class="w-16 text-center border border-teal-300 rounded-lg py-1 text-xs font-black text-teal-900 bg-white">
                            </div>
                        </div>
                    </div>
                </div>

                <div class="bg-white rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
                    <div class="flex flex-wrap items-center gap-2">
                        <select id="liq-filter-mode" class="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-50">
                            <option value="active" ${filterMode === 'active' ? 'selected' : ''}>Operativos Activos (sin Admin)</option>
                            <option value="with_end" ${filterMode === 'with_end' ? 'selected' : ''}>Con Fecha Fin Contrato</option>
                            <option value="all_operative" ${filterMode === 'all_operative' ? 'selected' : ''}>Operativos (Activos + Archivados)</option>
                            <option value="all" ${filterMode === 'all' ? 'selected' : ''}>Todos (Incluye Administradores)</option>
                        </select>
                        <button type="button" id="liq-select-visible-btn" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">Marcar visibles</button>
                        <button type="button" id="liq-unselect-visible-btn" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">Desmarcar</button>
                    </div>
                    <input type="text" id="liq-search-input" value="${escapeHtml(searchTerm)}" placeholder="Buscar por nombre o cédula..." class="border border-slate-300 rounded-lg px-3 py-1.5 text-xs w-full sm:w-64">
                </div>

                <div class="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                    <div class="overflow-x-auto">
                        <table class="w-full text-xs text-left">
                            <thead class="text-[10px] uppercase bg-slate-100 text-slate-500 border-b border-slate-200">
                                <tr>
                                    <th class="px-3 py-3 text-center w-10">Inc.</th>
                                    <th class="px-3 py-3 font-extrabold">Colaborador / Base</th>
                                    <th class="px-3 py-3 font-extrabold">Inicio → Terminación</th>
                                    <th class="px-3 py-3 font-extrabold text-center">Días (Tot / Pri / Vac)</th>
                                    <th class="px-3 py-3 font-extrabold text-center w-32">Pagar Quincena</th>
                                    <th class="px-3 py-3 font-extrabold text-right">Devengos</th>
                                    <th class="px-3 py-3 font-extrabold text-right text-rose-600">Deducciones</th>
                                    <th class="px-3 py-3 font-extrabold text-right text-emerald-700">Neto Liquidación</th>
                                    <th class="px-3 py-3 text-center">Formato</th>
                                </tr>
                            </thead>
                            <tbody id="liq-global-tbody" class="divide-y divide-slate-100">
                                ${filtered.length === 0 ? `
                                    <tr><td colspan="9" class="text-center py-8 text-slate-400">No hay colaboradores para este filtro.</td></tr>
                                ` : filtered.map(raw => {
                                    const r = computeLiquidacionRecord(raw);
                                    return `
                                        <tr data-uid="${escapeHtml(r.userId)}" class="hover:bg-slate-50">
                                            <td class="px-3 py-3 text-center">
                                                <input type="checkbox" class="liq-row-chk w-4 h-4 text-rose-600 rounded" ${r.selected ? 'checked' : ''}>
                                            </td>
                                            <td class="px-3 py-3">
                                                <p class="font-black text-slate-800">${escapeHtml(r.fullName)}</p>
                                                <p class="text-[10px] text-slate-500">C.C. ${escapeHtml(r.cedula)} · Base: ${copFormatter.format(r.totalBaseLiquidacion)}</p>
                                                ${(r.bonificacionNoSalarial > 0 || r.rodamientoMensual > 0 || r.diferenciaMinimoMensual > 0) ? `
                                                    <p class="text-[10px] text-amber-700 font-semibold mt-0.5">
                                                        Bonif./No Sal.: ${copFormatter.format(r.bonificacionNoSalarial)}
                                                        ${r.diferenciaMinimoMensual > 0 ? ` <span class="text-sky-700">(Dif. s/SMLV ${copFormatter.format(r.diferenciaMinimoMensual)}/mes)</span>` : ''}
                                                        ${r.rodamientoMensual > 0 ? ` <span class="text-slate-400">(Rod. ${copFormatter.format(r.rodamientoMensual)}/mes)</span>` : ''}
                                                    </p>
                                                ` : ''}
                                            </td>
                                            <td class="px-3 py-3 space-y-1">
                                                <div class="flex items-center gap-1 text-[10px] text-slate-500">
                                                    <span>Ini:</span>
                                                    <span class="font-bold text-slate-700">${escapeHtml(formatShortEsDate(r.startDate))}</span>
                                                </div>
                                                <input type="date" class="liq-row-end border border-slate-300 rounded px-2 py-1 text-[11px] font-bold text-slate-800" value="${escapeHtml(r.endDate)}">
                                            </td>
                                            <td class="px-3 py-3 text-center font-mono text-[11px]">
                                                <span class="font-bold text-slate-700">${r.tiempoTotalLaborado}d</span>
                                                <span class="text-slate-400"> / </span>
                                                <span class="text-indigo-700 font-bold">${r.diasPrima}p</span>
                                                <span class="text-slate-400"> / </span>
                                                <span class="text-teal-700 font-bold">${r.diasVacacionesTomados.toFixed(2)}v</span>
                                            </td>
                                            <td class="px-3 py-3 text-center">
                                                <div class="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                                                    <input type="checkbox" class="liq-row-quincena-chk w-4 h-4 text-teal-600 rounded cursor-pointer" ${r.includeQuincena ? 'checked' : ''} title="Incluir quincena pendiente (sueldo + auxilio y 4% salud/pensión)">
                                                    <input type="number" step="0.25" min="0" max="90" class="liq-row-pending-days w-12 text-center border border-slate-300 rounded px-1 py-0.5 font-bold bg-white" value="${r.diasSueldoPendiente}" title="Días de quincena a pagar">
                                                    <span class="text-[10px] text-slate-500 font-bold">d</span>
                                                </div>
                                            </td>
                                            <td class="px-3 py-3 text-right font-mono font-bold text-slate-700">${copFormatter.format(r.totalDevengos)}</td>
                                            <td class="px-3 py-3 text-right font-mono font-bold text-rose-600">-${copFormatter.format(r.totalDeducciones)}</td>
                                            <td class="px-3 py-3 text-right font-mono font-black text-emerald-700">${copFormatter.format(r.valorLiquidacion)}</td>
                                            <td class="px-3 py-3 text-center">
                                                <button type="button" class="liq-row-edit px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold" title="Editar detalle completo (descuentos, vacaciones, horas extras, cláusula 3)">
                                                    <i class="fa-solid fa-sliders"></i> Detalle
                                                </button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;

            const updateTotalsOnly = () => {
                const selectedComputed = records.filter(x => x.selected).map(computeLiquidacionRecord);
                const cntEl = document.getElementById('liq-global-count');
                const totEl = document.getElementById('liq-global-total');
                if (cntEl) cntEl.textContent = `${selectedComputed.length} colaborador(es)`;
                if (totEl) totEl.textContent = copFormatter.format(selectedComputed.reduce((s, r) => s + r.valorLiquidacion, 0));
            };

            document.getElementById('liq-filter-mode')?.addEventListener('change', (e) => {
                filterMode = e.target.value;
                renderBody();
            });
            document.getElementById('liq-search-input')?.addEventListener('input', (e) => {
                searchTerm = e.target.value.toLowerCase();
                renderBody();
            });
            document.getElementById('liq-select-visible-btn')?.addEventListener('click', () => {
                filtered.forEach(r => { r.selected = true; });
                renderBody();
            });
            document.getElementById('liq-unselect-visible-btn')?.addEventListener('click', () => {
                filtered.forEach(r => { r.selected = false; });
                renderBody();
            });
            document.getElementById('liq-batch-quincena-days')?.addEventListener('change', (e) => {
                const val = Math.max(0, Number(e.target.value) || 0);
                batchQuincenaDays = val;
                if (batchIncludeQuincena) {
                    records.forEach(r => {
                        if (r.selected) applyQuincenaToggleToRecord(r, true, batchQuincenaDays);
                    });
                    renderBody();
                }
            });
            document.getElementById('liq-batch-include-quincena')?.addEventListener('change', (e) => {
                batchIncludeQuincena = !!e.target.checked;
                const daysInputVal = Number(document.getElementById('liq-batch-quincena-days')?.value);
                if (Number.isFinite(daysInputVal) && daysInputVal >= 0) batchQuincenaDays = daysInputVal;
                records.forEach(r => {
                    if (!r.selected) return;
                    applyQuincenaToggleToRecord(r, batchIncludeQuincena, batchQuincenaDays);
                });
                renderBody();
            });
            document.getElementById('liq-apply-batch-btn')?.addEventListener('click', () => {
                const newEnd = document.getElementById('liq-batch-end-date')?.value;
                const newMotive = document.getElementById('liq-batch-motive')?.value;
                const incQ = !!document.getElementById('liq-batch-include-quincena')?.checked;
                const qDays = Math.max(0, Number(document.getElementById('liq-batch-quincena-days')?.value) || 0);
                batchIncludeQuincena = incQ;
                batchQuincenaDays = qDays;
                records.forEach(r => {
                    if (!r.selected) return;
                    if (newEnd) r.endDate = newEnd;
                    if (newMotive) r.motivo = newMotive;
                    applyQuincenaToggleToRecord(r, incQ, qDays);
                });
                renderBody();
                window.showToast?.('Parámetros globales aplicados a los colaboradores seleccionados.', 'success');
            });

            body.querySelectorAll('tr[data-uid]').forEach(tr => {
                const uid = tr.dataset.uid;
                const rec = records.find(r => r.userId === uid);
                if (!rec) return;

                tr.querySelector('.liq-row-chk')?.addEventListener('change', (e) => {
                    rec.selected = !!e.target.checked;
                    updateTotalsOnly();
                });
                tr.querySelector('.liq-row-end')?.addEventListener('change', (e) => {
                    if (e.target.value) rec.endDate = e.target.value;
                    renderBody();
                });
                tr.querySelector('.liq-row-quincena-chk')?.addEventListener('change', (e) => {
                    const checked = !!e.target.checked;
                    const batchDaysVal = Math.max(0, Number(document.getElementById('liq-batch-quincena-days')?.value) || batchQuincenaDays || 15);
                    applyQuincenaToggleToRecord(rec, checked, checked ? (rec.quincenaDays > 0 ? rec.quincenaDays : batchDaysVal) : 0);
                    renderBody();
                });
                tr.querySelector('.liq-row-pending-days')?.addEventListener('change', (e) => {
                    const d = Math.max(0, Number(e.target.value) || 0);
                    rec.includeQuincena = d > 0;
                    if (d > 0) rec.quincenaDays = d;
                    rec.diasSueldoPendiente = d;
                    rec.diasAuxPendiente = rec.auxilioTransporte > 0 ? d : 0;
                    renderBody();
                });
                tr.querySelector('.liq-row-edit')?.addEventListener('click', () => {
                    openSingleLiquidationDetailModal(rec, () => renderBody(), companyInfo);
                });
            });
        };

        renderBody();

        // Botón Imprimir / PDF (todas las liquidaciones seleccionadas en formato antiguo)
        document.getElementById('liq-global-print-pdf')?.addEventListener('click', () => {
            const selected = records.filter(r => r.selected).map(computeLiquidacionRecord);
            if (selected.length === 0) {
                window.showToast?.('Selecciona al menos un colaborador para imprimir/PDF.', 'warning');
                return;
            }
            const html = buildLiquidacionPrintHtml(selected, companyInfo);
            const win = window.open('', '_blank', 'width=960,height=800');
            if (!win) {
                window.showToast?.('Permite las ventanas emergentes para abrir el formato de impresión.', 'warning');
                return;
            }
            win.document.open();
            win.document.write(html);
            win.document.close();
        });

        // Botón Descargar Excel Global + Dispersión Bancolombia
        document.getElementById('liq-global-download-xlsx')?.addEventListener('click', async () => {
            const selected = records.filter(r => r.selected).map(computeLiquidacionRecord);
            if (selected.length === 0) {
                window.showToast?.('Selecciona al menos un colaborador para exportar.', 'warning');
                return;
            }
            try {
                await window.ensureXLSX();
                const resumenRows = selected.map(r => ({
                    'Nombre Colaborador': r.fullName,
                    'C.C.': r.cedula,
                    'Motivo Liquidación': r.motivoLabel,
                    'Inicio Contrato': r.startDate,
                    'Terminación Contrato': r.endDate,
                    'Días Laborados': r.tiempoTotalLaborado,
                    'Sueldo Básico': r.sueldoBasico,
                    'Aux. Transporte': r.auxilioTransporte,
                    'Horas Extras Base': r.horasExtrasBase,
                    'Total Base Liquidación': r.totalBaseLiquidacion,
                    'Sanciones (Días)': r.sancionesDias,
                    'Días Prima': r.diasPrima,
                    'Días Cesantías': r.diasCesantias,
                    'Días Vacaciones Liquidar': r.diasVacacionesTomados,
                    'Vacaciones ($)': r.vacacionesValor,
                    'Cesantías ($)': r.cesantiasValor,
                    'Intereses Cesantías ($)': r.interesesCesantiasValor,
                    'Prima Servicios ($)': r.primaValor,
                    'Sueldo Pendiente ($)': r.sueldoPorPagarValor,
                    'Aux. Transp. Pendiente ($)': r.auxTranspPendienteValor,
                    'Bonif. / No Salarial ($)': r.bonificacionNoSalarial,
                    'Indemnización ($)': r.indemnizacionValor,
                    'Total Devengos ($)': r.totalDevengos,
                    'Salud ($)': r.saludValor,
                    'Pensión ($)': r.pensionValor,
                    'Adelanto Vacaciones ($)': r.adelantoVacacionesValor,
                    'Préstamos Pendientes ($)': r.prestamosValor,
                    'Descuento Autorizado ($)': r.descuentoAutorizadoValor,
                    'Detalle Descuento': r.descuentoAutorizadoNota || '',
                    'Total Deducciones ($)': r.totalDeducciones,
                    'Valor Liquidación ($)': r.valorLiquidacion,
                    'Valor en Letras': r.valorEnLetras
                }));

                const bankRows = selected.map(r => ({
                    'Tipo de Identificación': 1,
                    'Número de Identificación': r.cedula,
                    'Nombre': cleanTextForBank(r.fullName.split(' ').slice(0, 1).join(' ')).toUpperCase(),
                    'Apellido': cleanTextForBank(r.fullName.split(' ').slice(1).join(' ')).toUpperCase(),
                    'Código del Banco': getBankCode(r.bankName),
                    'Tipo de Producto o Servicio': getProductType(r.bankName),
                    'Número del Producto o Servicio': r.accountNumber || 'N/A',
                    'Valor del pago o de la recarga': r.valorLiquidacion,
                    'Referencia (Opcional)': '',
                    'Correo Electrónico (Opcional)': r.email || 'dvidriosexito@gmail.com',
                    'Descripción o Detalle (Opcional)': cleanTextForBank(`Liquidacion contrato ${formatShortEsDate(r.endDate)}`)
                }));

                const wb = XLSX.utils.book_new();
                const wsResumen = XLSX.utils.json_to_sheet(resumenRows);
                const wsBanco = XLSX.utils.json_to_sheet(bankRows);
                XLSX.utils.book_append_sheet(wb, wsResumen, 'Liquidaciones Global');
                XLSX.utils.book_append_sheet(wb, wsBanco, 'Dispersión Bancaria');

                const todayStr = toISODateLocal(new Date());
                XLSX.writeFile(wb, `liquidaciones global ${todayStr}.xlsx`);
                window.showToast?.(`Excel exportado con ${selected.length} liquidación(es).`, 'success');
            } catch (err) {
                console.error('Error exportando Excel de liquidaciones:', err);
                window.showToast?.('Error al generar el Excel: ' + err.message, 'error');
            }
        });
    } catch (err) {
        console.error('Error cargando Liquidaciones Globales:', err);
        const body = document.getElementById('liq-global-body');
        if (body) {
            body.innerHTML = `<div class="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">Error cargando información: ${escapeHtml(err.message)}</div>`;
        }
    }
}

function openSingleLiquidationDetailModal(rec, onUpdated, companyInfo) {
    const subId = 'liq-single-detail-modal';
    document.getElementById(subId)?.remove();

    const initialComputed = computeLiquidacionRecord(rec);

    const sub = document.createElement('div');
    sub.id = subId;
    sub.className = 'fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto';
    sub.innerHTML = `
        <div class="bg-white w-full max-w-3xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-scale-up">
            <div class="bg-slate-800 text-white px-5 py-3.5 flex justify-between items-center shrink-0">
                <div>
                    <h4 class="font-black text-sm sm:text-base">${escapeHtml(rec.fullName)} · C.C. ${escapeHtml(rec.cedula)}</h4>
                    <p class="text-[11px] text-slate-300">Ajuste detallado de parámetros de liquidación</p>
                </div>
                <button type="button" id="liq-detail-close" class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
            <form id="liq-detail-form" class="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs">
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Motivo Liquidación</label>
                        <select name="motivo" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                            ${LIQUIDATION_MOTIVES.map(m => `<option value="${m.value}" ${rec.motivo === m.value ? 'selected' : ''}>${m.label}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Inicio Contrato</label>
                        <input type="date" name="startDate" value="${escapeHtml(rec.startDate)}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Terminación Contrato</label>
                        <input type="date" name="endDate" value="${escapeHtml(rec.endDate)}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Inicio Liquid. Prima</label>
                        <input type="date" name="primaStartDate" value="${escapeHtml(rec.primaStartDate)}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Inicio Liquid. Cesantías</label>
                        <input type="date" name="cesantiasStartDate" value="${escapeHtml(rec.cesantiasStartDate)}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Sanciones (Días)</label>
                        <input type="number" step="0.5" min="0" name="sancionesDias" value="${rec.sancionesDias}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div class="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                        <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-teal-800 bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-lg">
                            <input type="checkbox" id="liq-detail-quincena-chk" ${(rec.includeQuincena || rec.diasSueldoPendiente > 0) ? 'checked' : ''} class="w-4 h-4 text-teal-600 rounded">
                            <span>Pagar quincena en esta liquidación (Sueldo + Aux. y Salud/Pensión)</span>
                        </label>
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Sueldo Básico</label>
                        <input type="number" min="0" name="sueldoBasico" id="liq-detail-sueldo" value="${rec.sueldoBasico}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Auxilio Transporte</label>
                        <input type="number" min="0" name="auxilioTransporte" id="liq-detail-aux" value="${rec.auxilioTransporte}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Horas Extras (Base)</label>
                        <input type="number" min="0" name="horasExtrasBase" value="${rec.horasExtrasBase}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Días Sueldo Por Pagar</label>
                        <input type="number" step="0.25" min="0" max="90" name="diasSueldoPendiente" id="liq-detail-dias-sueldo" value="${rec.diasSueldoPendiente}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Días Aux. Transp. Pend.</label>
                        <input type="number" step="0.25" min="0" max="90" name="diasAuxPendiente" id="liq-detail-dias-aux" value="${rec.diasAuxPendiente}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                    </div>
                    <div>
                        <label class="block font-bold text-slate-500 uppercase mb-1">Bonif. / Aux. No Salarial ($)</label>
                        <input type="number" min="0" name="bonificacionNoSalarial" id="liq-detail-bonif" value="${initialComputed.bonificacionNoSalarial}" class="w-full border border-slate-300 rounded-lg p-2 font-bold">
                        <p class="text-[10px] text-slate-400 mt-0.5">${initialComputed.diferenciaMinimoMensual > 0 ? `Dif. s/SMLV: ${copFormatter.format(initialComputed.diferenciaMinimoMensual)}/mes · ` : ''}Rod.: ${copFormatter.format(initialComputed.rodamientoMensual || 0)}/mes · Bono M²: ${copFormatter.format(initialComputed.bonificacionM2Pendiente || 0)}</p>
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-rose-50/70 p-3 rounded-xl border border-rose-200">
                    <div>
                        <label class="block font-bold text-rose-800 uppercase mb-1">Adelanto Vacaciones (Días)</label>
                        <input type="number" step="0.01" min="0" name="adelantoVacacionesDias" value="${rec.adelantoVacacionesDias}" class="w-full border border-rose-300 rounded-lg p-2 font-bold bg-white">
                    </div>
                    <div>
                        <label class="block font-bold text-rose-800 uppercase mb-1">Préstamos Pendientes ($)</label>
                        <input type="number" min="0" name="prestamosValor" value="${rec.prestamosValor}" class="w-full border border-rose-300 rounded-lg p-2 font-bold bg-white">
                    </div>
                    <div>
                        <label class="block font-bold text-rose-800 uppercase mb-1">Descuento Autorizado ($)</label>
                        <input type="number" min="0" name="descuentoAutorizadoValor" value="${rec.descuentoAutorizadoValor}" class="w-full border border-rose-300 rounded-lg p-2 font-bold bg-white">
                    </div>
                    <div class="sm:col-span-2">
                        <label class="block font-bold text-rose-800 uppercase mb-1">Concepto Descuento Autorizado (Cláusula 3)</label>
                        <input type="text" name="descuentoAutorizadoNota" value="${escapeHtml(rec.descuentoAutorizadoNota)}" placeholder="Ej: reposición de línea de vida / herramienta no restituida..." class="w-full border border-rose-300 rounded-lg p-2 bg-white">
                    </div>
                    <div>
                        <label class="block font-bold text-rose-800 uppercase mb-1">Indemnización ($)</label>
                        <input type="number" min="0" name="indemnizacionValor" value="${rec.indemnizacionValor}" class="w-full border border-rose-300 rounded-lg p-2 font-bold bg-white">
                    </div>
                </div>

                <div class="flex flex-wrap justify-between items-center gap-2 pt-2 border-t border-slate-200">
                    <button type="button" id="liq-detail-print-one" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold">
                        <i class="fa-solid fa-print mr-1"></i> Vista Previa Formato
                    </button>
                    <div class="flex gap-2">
                        <button type="button" id="liq-detail-cancel" class="px-4 py-2 rounded-lg border border-slate-300 text-slate-600 font-bold">Cancelar</button>
                        <button type="submit" class="px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold">Aplicar Cambios</button>
                    </div>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(sub);
    const closeSub = () => sub.remove();
    document.getElementById('liq-detail-close')?.addEventListener('click', closeSub);
    document.getElementById('liq-detail-cancel')?.addEventListener('click', closeSub);

    const detailQuincenaChk = document.getElementById('liq-detail-quincena-chk');
    const detailDiasSueldo = document.getElementById('liq-detail-dias-sueldo');
    const detailDiasAux = document.getElementById('liq-detail-dias-aux');
    const detailAuxVal = document.getElementById('liq-detail-aux');
    const detailBonifInput = document.getElementById('liq-detail-bonif');
    let bonifManuallyEdited = rec.bonificacionNoSalarialOverride !== null && rec.bonificacionNoSalarialOverride !== undefined;

    const refreshAutoBonifPreview = () => {
        if (bonifManuallyEdited || !detailBonifInput) return;
        const dQ = Math.max(0, Number(detailDiasSueldo?.value) || 0);
        const rodMes = Math.max(0, Number(rec.rodamientoMensual) || 0);
        const difMinMes = Math.max(0, Number(rec.diferenciaMinimoMensual) || 0);
        const fijoMes = rodMes + difMinMes;
        const m2Pend = Math.max(0, Number(rec.bonificacionM2Pendiente) || 0);
        const autoVal = ((fijoMes > 0 && dQ > 0) ? Math.round((fijoMes / 30) * dQ) : 0) + m2Pend;
        detailBonifInput.value = String(autoVal);
    };

    detailBonifInput?.addEventListener('input', () => {
        bonifManuallyEdited = true;
    });

    detailQuincenaChk?.addEventListener('change', () => {
        if (detailQuincenaChk.checked) {
            const suggested = Number(rec.quincenaDays) > 0 ? Number(rec.quincenaDays) : 15;
            if (detailDiasSueldo) detailDiasSueldo.value = String(suggested);
            if (detailDiasAux) detailDiasAux.value = (Number(detailAuxVal?.value) || 0) > 0 ? String(suggested) : '0';
        } else {
            if (detailDiasSueldo) detailDiasSueldo.value = '0';
            if (detailDiasAux) detailDiasAux.value = '0';
        }
        refreshAutoBonifPreview();
    });
    detailDiasSueldo?.addEventListener('input', () => {
        if (detailQuincenaChk) detailQuincenaChk.checked = (Number(detailDiasSueldo.value) || 0) > 0;
        refreshAutoBonifPreview();
    });

    const form = document.getElementById('liq-detail-form');
    const applyFormValues = () => {
        const fd = new FormData(form);
        rec.motivo = String(fd.get('motivo') || 'TERMINACION');
        rec.startDate = String(fd.get('startDate') || rec.startDate);
        rec.endDate = String(fd.get('endDate') || rec.endDate);
        rec.primaStartDate = String(fd.get('primaStartDate') || rec.primaStartDate);
        rec.cesantiasStartDate = String(fd.get('cesantiasStartDate') || rec.cesantiasStartDate);
        rec.interesesStartDate = rec.cesantiasStartDate;
        rec.sancionesDias = Math.max(0, Number(fd.get('sancionesDias')) || 0);
        rec.sueldoBasico = Math.max(0, Number(fd.get('sueldoBasico')) || 0);
        rec.auxilioTransporte = Math.max(0, Number(fd.get('auxilioTransporte')) || 0);
        rec.horasExtrasBase = Math.max(0, Number(fd.get('horasExtrasBase')) || 0);
        rec.diasSueldoPendiente = Math.max(0, Number(fd.get('diasSueldoPendiente')) || 0);
        rec.diasAuxPendiente = Math.max(0, Number(fd.get('diasAuxPendiente')) || 0);
        rec.includeQuincena = Boolean(detailQuincenaChk?.checked || rec.diasSueldoPendiente > 0 || rec.diasAuxPendiente > 0);
        if (rec.diasSueldoPendiente > 0) rec.quincenaDays = rec.diasSueldoPendiente;

        const submittedBonif = Math.max(0, Math.round(Number(fd.get('bonificacionNoSalarial')) || 0));
        const rodMes = Math.max(0, Number(rec.rodamientoMensual) || 0);
        const difMinMes = Math.max(0, Number(rec.diferenciaMinimoMensual) || 0);
        const fijoMes = rodMes + difMinMes;
        const m2Pend = Math.max(0, Number(rec.bonificacionM2Pendiente) || 0);
        const autoExpected = ((fijoMes > 0 && rec.diasSueldoPendiente > 0) ? Math.round((fijoMes / 30) * rec.diasSueldoPendiente) : 0) + m2Pend;
        if (bonifManuallyEdited && submittedBonif !== autoExpected) {
            rec.bonificacionNoSalarialOverride = submittedBonif;
            rec.bonificacionNoSalarial = submittedBonif;
        } else {
            rec.bonificacionNoSalarialOverride = null;
            rec.bonificacionNoSalarial = submittedBonif;
        }

        rec.adelantoVacacionesDias = Math.max(0, Number(fd.get('adelantoVacacionesDias')) || 0);
        rec.prestamosValor = Math.max(0, Number(fd.get('prestamosValor')) || 0);
        rec.descuentoAutorizadoValor = Math.max(0, Number(fd.get('descuentoAutorizadoValor')) || 0);
        rec.descuentoAutorizadoNota = String(fd.get('descuentoAutorizadoNota') || '').trim();
        rec.indemnizacionValor = Math.max(0, Number(fd.get('indemnizacionValor')) || 0);
    };

    document.getElementById('liq-detail-print-one')?.addEventListener('click', () => {
        applyFormValues();
        const computed = computeLiquidacionRecord(rec);
        const html = buildLiquidacionPrintHtml([computed], companyInfo);
        const win = window.open('', '_blank', 'width=960,height=800');
        if (win) {
            win.document.open();
            win.document.write(html);
            win.document.close();
        }
    });

    form?.addEventListener('submit', (e) => {
        e.preventDefault();
        applyFormValues();
        closeSub();
        if (typeof onUpdated === 'function') onUpdated();
    });
}
