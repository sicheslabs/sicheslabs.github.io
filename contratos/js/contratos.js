/**
 * Motor financiero de Contratos al Día (réplica exacta de Contratos.kt y FormatoIndices).
 * - Cálculos en aritmética decimal exacta (BigInt via Decimal, escala interna 10, montos a 2 decimales HALF_UP).
 * - Rezagos (ULTIMO_PUBLICADO, MESES_ATRAS, días corridos y hábiles), retroceso en días no hábiles y marca esProvisoria.
 * - Zona horaria oficial: America/Argentina/Buenos_Aires.
 */

import { Decimal } from "./decimal.js";
import {
  MAX_INDICES_PROPIOS,
  compilarIndicePropio,
  construirCatalogoEfectivo,
} from "./indices-propios.js";

export const ESCALA_INTERNA = 10;
export const ESCALA_MONTO = 2;
export const ZONA_AR = "America/Argentina/Buenos_Aires";

export const FrecuenciaIndice = Object.freeze({
  MENSUAL: "MENSUAL",
  DIARIO: "DIARIO",
});

export const ModoRezago = Object.freeze({
  ULTIMO_PUBLICADO: "ULTIMO_PUBLICADO",
  MESES_ATRAS: "MESES_ATRAS",
});

export const ModoCronograma = Object.freeze({
  PERIODICO: "PERIODICO",
  PERSONALIZADO: "PERSONALIZADO",
});

export const Periodicidad = Object.freeze({
  MENSUAL: { id: "MENSUAL", meses: 1, etiqueta: "Mensual" },
  BIMESTRAL: { id: "BIMESTRAL", meses: 2, etiqueta: "Bimestral" },
  TRIMESTRAL: { id: "TRIMESTRAL", meses: 3, etiqueta: "Trimestral" },
  CUATRIMESTRAL: { id: "CUATRIMESTRAL", meses: 4, etiqueta: "Cuatrimestral" },
  SEMESTRAL: { id: "SEMESTRAL", meses: 6, etiqueta: "Semestral" },
  ANUAL: { id: "ANUAL", meses: 12, etiqueta: "Anual" },
});

export const ResultadoRelativo = Object.freeze({
  GANO: "GANO",
  PERDIO: "PERDIO",
  EMPATO: "EMPATO",
});

export const EstadoCuota = Object.freeze({
  PAGADA: { id: "PAGADA", etiqueta: "Pagada" },
  FACTURADA: { id: "FACTURADA", etiqueta: "Facturada" },
  PENDIENTE: { id: "PENDIENTE", etiqueta: "Pendiente" },
  PROVISORIA: { id: "PROVISORIA", etiqueta: "Provisoria" },
});

export const EstadoCuotaManual = Object.freeze({
  PENDIENTE: "PENDIENTE",
  FACTURADA: "FACTURADA",
  PAGADA: "PAGADA",
});

export const EstadoContrato = Object.freeze({
  VIGENTE: { id: "VIGENTE", etiqueta: "Vigente" },
  FINALIZADO: { id: "FINALIZADO", etiqueta: "Finalizado" },
  ARCHIVADO: { id: "ARCHIVADO", etiqueta: "Archivado" },
});

// --- Utilidades de fechas calendario (sin desfasajes por zona horaria local) ---

const RE_MENSUAL = /^(\d{4})-(\d{2})$/;
const RE_DIARIA = /^(\d{4})-(\d{2})-(\d{2})$/;

function diasDelMes(anio, mes) {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

export function esClaveMensualValida(clave) {
  const m = RE_MENSUAL.exec(clave);
  if (!m) return false;
  const mes = parseInt(m[2], 10);
  return mes >= 1 && mes <= 12;
}

export function esClaveDiariaValida(clave) {
  const m = RE_DIARIA.exec(clave);
  if (!m) return false;
  const anio = parseInt(m[1], 10);
  const mes = parseInt(m[2], 10);
  const dia = parseInt(m[3], 10);
  if (mes < 1 || mes > 12) return false;
  return dia >= 1 && dia <= diasDelMes(anio, mes);
}

export function hoyArgentina(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_AR,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ahora);
  const y = partes.find((p) => p.type === "year").value;
  const m = partes.find((p) => p.type === "month").value;
  const d = partes.find((p) => p.type === "day").value;
  return `${y}-${m}-${d}`;
}

/** Replica java.time.LocalDate.plusMonths (ajusta fin de mes al último día válido). */
export function sumarMesesFecha(isoFecha, meses) {
  const m = RE_DIARIA.exec(isoFecha);
  if (!m) throw new Error(`Fecha ISO inválida: ${isoFecha}`);
  const anio0 = parseInt(m[1], 10);
  const mes0 = parseInt(m[2], 10);
  const dia0 = parseInt(m[3], 10);
  const totalMeses = anio0 * 12 + (mes0 - 1) + meses;
  const anio = Math.floor(totalMeses / 12);
  const mes = ((totalMeses % 12) + 12) % 12 + 1;
  const dia = Math.min(dia0, diasDelMes(anio, mes));
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export function restarDiasFecha(isoFecha, dias) {
  const m = RE_DIARIA.exec(isoFecha);
  if (!m) throw new Error(`Fecha ISO inválida: ${isoFecha}`);
  const ms = Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)) - dias * 86_400_000;
  const d = new Date(ms);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** Diferencia exacta en días calendario (`isoA - isoB`). Positivo si isoA es posterior a isoB. */
export function diferenciaDiasFecha(isoA, isoB) {
  const ma = RE_DIARIA.exec(isoA);
  const mb = RE_DIARIA.exec(isoB);
  if (!ma || !mb) return 0;
  const msA = Date.UTC(parseInt(ma[1], 10), parseInt(ma[2], 10) - 1, parseInt(ma[3], 10));
  const msB = Date.UTC(parseInt(mb[1], 10), parseInt(mb[2], 10) - 1, parseInt(mb[3], 10));
  return Math.round((msA - msB) / 86_400_000);
}

export function restarMesesYM(isoFecha, meses) {
  const m = RE_DIARIA.exec(isoFecha);
  if (!m) throw new Error(`Fecha ISO inválida: ${isoFecha}`);
  const total = parseInt(m[1], 10) * 12 + (parseInt(m[2], 10) - 1) - meses;
  const anio = Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12 + 1;
  return `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}`;
}

// --- Regla de rezago ---

export function normalizarRezago(rezago = {}) {
  const meses = Number.isInteger(rezago.meses) ? rezago.meses : 0;
  const dias = Number.isInteger(rezago.dias) ? rezago.dias : 0;
  const diasHabiles = Boolean(rezago.diasHabiles);
  const modo = rezago.modo || (meses > 0 || dias > 0 ? ModoRezago.MESES_ATRAS : ModoRezago.ULTIMO_PUBLICADO);
  return {
    meses,
    dias,
    diasHabiles,
    modo,
    mesesEfectivos: modo === ModoRezago.ULTIMO_PUBLICADO ? 0 : meses,
    diasEfectivos: modo === ModoRezago.ULTIMO_PUBLICADO ? 0 : dias,
  };
}

export function etiquetaRezago(rezago, frecuencia) {
  const r = normalizarRezago(rezago);
  if (r.modo === ModoRezago.ULTIMO_PUBLICADO) return "Último publicado";
  if (frecuencia === FrecuenciaIndice.MENSUAL) {
    if (r.mesesEfectivos === 0) return "Último publicado";
    return r.mesesEfectivos === 1 ? "1 mes atrás" : `${r.mesesEfectivos} meses atrás`;
  }
  if (r.diasEfectivos === 0) return "Último publicado";
  if (r.diasHabiles) {
    return r.diasEfectivos === 1 ? "1 día hábil atrás" : `${r.diasEfectivos} días hábiles atrás`;
  }
  return r.diasEfectivos === 1 ? "1 día corrido atrás" : `${r.diasEfectivos} días corridos atrás`;
}

// --- Lectura y validación estricta de indices-contratos.json (equivalente a FormatoIndices) ---

function esFechaIsoValida(iso) {
  if (typeof iso !== "string" || !iso.trim()) return false;
  if (iso.length === 10) return esClaveDiariaValida(iso);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(iso)) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t);
}

/**
 * Parsea `indices-contratos.json` preservando los valores numéricos como strings exactos
 * para convertirlos directamente a [Decimal] sin pérdida por IEEE-754.
 */
export function leerCatalogoIndices(texto) {
  try {
    const raw = JSON.parse(texto, (_k, val, ctx) => {
      if (typeof val === "number") {
        return { __numRaw: ctx && typeof ctx.source === "string" ? ctx.source : String(val) };
      }
      return val;
    });
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (!raw.version || raw.version.__numRaw !== "1") return null;
    if (!esFechaIsoValida(raw.actualizado)) return null;
    if (!raw.indices || typeof raw.indices !== "object" || Array.isArray(raw.indices)) return null;

    const entries = Object.entries(raw.indices);
    if (entries.length === 0) return null;

    const indices = {};
    for (const [id, item] of entries) {
      if (!id.trim() || !item || typeof item !== "object" || Array.isArray(item)) return null;
      if (typeof item.nombre !== "string" || !item.nombre.trim()) return null;
      if (typeof item.frecuencia !== "string") return null;
      const frecuencia = item.frecuencia.toUpperCase();
      if (frecuencia !== FrecuenciaIndice.MENSUAL && frecuencia !== FrecuenciaIndice.DIARIO) return null;
      if (!item.valores || typeof item.valores !== "object" || Array.isArray(item.valores)) return null;

      const pares = Object.entries(item.valores);
      if (pares.length === 0) return null;

      const valores = {};
      for (const [clave, v] of pares) {
        const claveOk = frecuencia === FrecuenciaIndice.MENSUAL
          ? esClaveMensualValida(clave)
          : esClaveDiariaValida(clave);
        if (!claveOk) return null;
        if (!v || typeof v !== "object" || typeof v.__numRaw !== "string") return null;
        const dec = Decimal.parse(v.__numRaw);
        if (!dec.isPositive()) return null;
        valores[clave] = dec;
      }

      const clavesOrdenadas = Object.keys(valores).sort();
      indices[id] = {
        id,
        nombre: item.nombre,
        frecuencia,
        fuente: typeof item.fuente === "string" ? item.fuente : "",
        valores,
        clavesOrdenadas,
        primeraClave: clavesOrdenadas[0],
        ultimaClave: clavesOrdenadas[clavesOrdenadas.length - 1],
      };
    }

    return {
      version: 1,
      actualizado: raw.actualizado,
      indices,
    };
  } catch {
    return null;
  }
}

export function noRetrocedeCatalogo(nuevo, actual) {
  for (const [id, serieActual] of Object.entries(actual.indices)) {
    const serieNueva = nuevo.indices[id];
    if (!serieNueva) return false;
    if (serieNueva.frecuencia !== serieActual.frecuencia) return false;
    if (serieNueva.clavesOrdenadas.length < serieActual.clavesOrdenadas.length) return false;
    if (serieActual.ultimaClave && serieNueva.ultimaClave < serieActual.ultimaClave) return false;
  }
  return true;
}

export function validarCatalogoRemoto(texto, respaldo) {
  const candidato = leerCatalogoIndices(texto);
  if (!candidato) return null;
  return noRetrocedeCatalogo(candidato, respaldo) ? candidato : null;
}

// --- Búsqueda binaria en claves ordenadas ---

/** Devuelve el mayor índice i tal que arr[i] <= target, o -1 si no existe. */
function floorIndex(arr, target) {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/** Devuelve el mayor índice i tal que arr[i] < target, o -1 si no existe. */
function lowerIndex(arr, target) {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

// --- Resolución de valores de índice (1:1 con resolverValorIndice en Contratos.kt) ---

export function resolverValorIndice(serie, fechaIso, rezagoInput = {}) {
  const rezago = normalizarRezago(rezagoInput);
  if (rezago.meses < 0 || rezago.dias < 0) {
    return { ok: false, mensaje: "El rezago no puede ser negativo." };
  }
  const claves = serie.clavesOrdenadas;
  if (!claves || claves.length === 0) {
    return { ok: false, mensaje: `El índice ${serie.nombre} no tiene datos cargados.` };
  }

  if (serie.frecuencia === FrecuenciaIndice.MENSUAL) {
    const claveObjetivo = restarMesesYM(fechaIso, rezago.mesesEfectivos);
    const primera = claves[0];
    const ultima = claves[claves.length - 1];

    if (claveObjetivo < primera) {
      return {
        ok: false,
        mensaje: `No hay datos de ${serie.nombre} para ${claveObjetivo} (disponible desde ${primera}).`,
      };
    }
    if (claveObjetivo > ultima) {
      return {
        ok: true,
        lectura: {
          claveObjetivo,
          claveAplicada: ultima,
          valor: serie.valores[ultima],
          esProvisoria: true,
          ajustadaPorDiaNoHabil: false,
        },
      };
    }
    if (serie.valores[claveObjetivo]) {
      return {
        ok: true,
        lectura: {
          claveObjetivo,
          claveAplicada: claveObjetivo,
          valor: serie.valores[claveObjetivo],
          esProvisoria: false,
          ajustadaPorDiaNoHabil: false,
        },
      };
    }
    const idx = floorIndex(claves, claveObjetivo);
    if (idx < 0) {
      return { ok: false, mensaje: `No se encontró un dato previo de ${serie.nombre} para ${claveObjetivo}.` };
    }
    const claveAplicada = claves[idx];
    return {
      ok: true,
      lectura: {
        claveObjetivo,
        claveAplicada,
        valor: serie.valores[claveAplicada],
        esProvisoria: false,
        ajustadaPorDiaNoHabil: false,
      },
    };
  }

  // Frecuencia DIARIO
  const primera = claves[0];
  const ultima = claves[claves.length - 1];

  if (rezago.diasEfectivos > 0 && rezago.diasHabiles) {
    const diaPrevio = restarDiasFecha(fechaIso, 1);
    if (diaPrevio > ultima) {
      return {
        ok: true,
        lectura: {
          claveObjetivo: fechaIso,
          claveAplicada: ultima,
          valor: serie.valores[ultima],
          esProvisoria: true,
          ajustadaPorDiaNoHabil: false,
        },
      };
    }
    let idx = lowerIndex(claves, fechaIso);
    if (idx < 0) {
      return {
        ok: false,
        mensaje: `No hay suficientes días hábiles anteriores de ${serie.nombre} para ${fechaIso} (disponible desde ${primera}).`,
      };
    }
    const destinoIdx = idx - (rezago.diasEfectivos - 1);
    if (destinoIdx < 0) {
      return {
        ok: false,
        mensaje: `No hay suficientes días hábiles anteriores de ${serie.nombre} para ${fechaIso} (disponible desde ${primera}).`,
      };
    }
    const claveAplicada = claves[destinoIdx];
    return {
      ok: true,
      lectura: {
        claveObjetivo: fechaIso,
        claveAplicada,
        valor: serie.valores[claveAplicada],
        esProvisoria: false,
        ajustadaPorDiaNoHabil: false,
      },
    };
  }

  const claveObjetivo = restarDiasFecha(fechaIso, rezago.diasEfectivos);
  if (claveObjetivo < primera) {
    return {
      ok: false,
      mensaje: `No hay datos de ${serie.nombre} para ${claveObjetivo} (disponible desde ${primera}).`,
    };
  }
  if (claveObjetivo > ultima) {
    return {
      ok: true,
      lectura: {
        claveObjetivo,
        claveAplicada: ultima,
        valor: serie.valores[ultima],
        esProvisoria: true,
        ajustadaPorDiaNoHabil: false,
      },
    };
  }
  if (serie.valores[claveObjetivo]) {
    return {
      ok: true,
      lectura: {
        claveObjetivo,
        claveAplicada: claveObjetivo,
        valor: serie.valores[claveObjetivo],
        esProvisoria: false,
        ajustadaPorDiaNoHabil: false,
      },
    };
  }
  const idx = floorIndex(claves, claveObjetivo);
  if (idx < 0) {
    return { ok: false, mensaje: `No hay dato hábil anterior de ${serie.nombre} para ${claveObjetivo}.` };
  }
  const claveAplicada = claves[idx];
  return {
    ok: true,
    lectura: {
      claveObjetivo,
      claveAplicada,
      valor: serie.valores[claveAplicada],
      esProvisoria: false,
      ajustadaPorDiaNoHabil: true,
    },
  };
}

// --- Liquidación de contrato (1:1 con liquidarContrato en Contratos.kt) ---

export function estadoDeCuota(cuota, fechaReferencia) {
  if (cuota.estadoManual === EstadoCuotaManual.PAGADA) return EstadoCuota.PAGADA;
  if (cuota.estadoManual === EstadoCuotaManual.FACTURADA) return EstadoCuota.FACTURADA;
  if (cuota.estadoManual === EstadoCuotaManual.PENDIENTE) {
    return cuota.esProvisoria ? EstadoCuota.PROVISORIA : EstadoCuota.PENDIENTE;
  }
  if (cuota.montoFacturadoReal != null) return EstadoCuota.PAGADA;
  if (cuota.esProvisoria) return EstadoCuota.PROVISORIA;
  if (cuota.fecha < fechaReferencia) return EstadoCuota.PAGADA;
  return EstadoCuota.PENDIENTE;
}

export function contarCuotasPagas(cronograma, fechaReferencia = cronograma.fechaReferencia) {
  return cronograma.cuotas.filter((c) => estadoDeCuota(c, fechaReferencia).id === "PAGADA").length;
}

export function estadoDeContrato(cronograma, fechaReferencia = cronograma.fechaReferencia) {
  if (cronograma.contrato.archivado) return EstadoContrato.ARCHIVADO;
  const pagas = contarCuotasPagas(cronograma, fechaReferencia);
  if (pagas >= cronograma.cuotas.length || cronograma.proximaCuota == null) {
    return EstadoContrato.FINALIZADO;
  }
  return EstadoContrato.VIGENTE;
}

export function duplicarContrato(contrato, nuevoId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`) {
  const baseNombre = (contrato.nombre || "Contrato").trim();
  const nombreCopia = baseNombre.endsWith("(copia)") ? baseNombre : `${baseNombre} (copia)`;
  const modoCronograma = contrato.modoCronograma === ModoCronograma.PERSONALIZADO
    ? ModoCronograma.PERSONALIZADO
    : ModoCronograma.PERIODICO;
  const cuotasPersonalizadas = Array.isArray(contrato.cuotasPersonalizadas)
    ? contrato.cuotasPersonalizadas.map((h) => ({ ...h }))
    : [];
  return {
    ...contrato,
    id: nuevoId,
    nombre: nombreCopia,
    modoCronograma,
    usarFechaBaseline: Boolean(contrato.usarFechaBaseline),
    cuotasPersonalizadas,
    archivado: false,
    montosFacturados: {},
    registrosCuotas: {},
  };
}

/** Al pasar de Personalizado a Periódico, los registros de un hito no deben caer en la cuota con ese número. */
function idsDeHitos(contrato) {
  return new Set((contrato.cuotasPersonalizadas || []).map((h) => String(h.id)));
}

function tieneDatosRegistro(reg) {
  return Boolean(reg && (reg.estado || (reg.montoReal != null && String(reg.montoReal).trim() !== "") || (reg.nota && reg.nota.trim())));
}

/**
 * Devuelve las cuotas/hitos con registros cargados que se perderían al editar:
 * - En PERIODICO: números de cuota > nuevaCantidad.
 * - En PERSONALIZADO: IDs (o códigos/etiquetas) de hitos que desaparecen respecto de `nuevoValor` (array de hitos).
 */
export function cuotasConRegistrosAfectados(contrato, nuevoValor) {
  if (contrato.modoCronograma === ModoCronograma.PERSONALIZADO || Array.isArray(nuevoValor)) {
    const idsVigentes = new Set(
      (Array.isArray(nuevoValor) ? nuevoValor : []).map((h) => (typeof h === "string" ? h : String(h?.id ?? ""))),
    );
    const afectados = new Set();
    for (const [k, v] of Object.entries(contrato.montosFacturados || {})) {
      if (v != null && String(v).trim() !== "" && !idsVigentes.has(String(k))) afectados.add(String(k));
    }
    for (const [k, reg] of Object.entries(contrato.registrosCuotas || {})) {
      if (tieneDatosRegistro(reg) && !idsVigentes.has(String(k))) afectados.add(String(k));
    }
    return [...afectados].sort();
  }

  const nuevaCantidad = Number(nuevoValor);
  const idsHitos = idsDeHitos(contrato);
  const afectados = new Set();
  for (const [k, reg] of Object.entries(contrato.registrosCuotas || {})) {
    if (idsHitos.has(k) && tieneDatosRegistro(reg)) afectados.add(k);
  }
  for (const k of Object.keys(contrato.montosFacturados || {})) {
    const n = parseInt(k, 10);
    if (n > nuevaCantidad && !idsHitos.has(k)) afectados.add(n);
  }
  for (const [k, reg] of Object.entries(contrato.registrosCuotas || {})) {
    const n = parseInt(k, 10);
    if (n > nuevaCantidad && !idsHitos.has(k) && tieneDatosRegistro(reg)) {
      afectados.add(n);
    }
  }
  return [...afectados].sort((a, b) => a - b);
}

export function variacionRelativa(actual, referencia) {
  if (referencia.isZero()) return Decimal.ZERO.setScale(ESCALA_INTERNA);
  return actual.sub(referencia).div(referencia, ESCALA_INTERNA);
}

function resultadoDe(dif) {
  const s = dif.sign();
  if (s > 0) return ResultadoRelativo.GANO;
  if (s < 0) return ResultadoRelativo.PERDIO;
  return ResultadoRelativo.EMPATO;
}

function ordenarHitosPersonalizados(hitos) {
  return [...hitos].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    const idA = String(a.id);
    const idB = String(b.id);
    return idA < idB ? -1 : idA > idB ? 1 : 0;
  });
}

function liquidarContratoPersonalizado(catalogo, contrato, fechaReferencia) {
  if (!esClaveDiariaValida(contrato.fechaBase)) {
    return { ok: false, mensaje: "Ingresá una fecha base válida en formato AAAA-MM-DD." };
  }
  const rezago = normalizarRezago(contrato.rezago);
  if (rezago.meses < 0 || rezago.dias < 0) {
    return { ok: false, mensaje: "El rezago no puede ser negativo." };
  }
  const serie = catalogo.indices[contrato.indiceId];
  if (!serie) {
    return { ok: false, mensaje: `No se encontró el índice «${contrato.indiceId}» en el catálogo.` };
  }

  const rawHitos = Array.isArray(contrato.cuotasPersonalizadas) ? contrato.cuotasPersonalizadas : [];
  if (rawHitos.length === 0) {
    return { ok: false, mensaje: "Cargá al menos un hito de cobro en el cronograma personalizado." };
  }

  const idsVistos = new Set();
  const validados = [];
  for (let i = 0; i < rawHitos.length; i++) {
    const h = rawHitos[i];
    const id = String(h?.id ?? "").trim();
    if (!id) {
      return { ok: false, mensaje: `El hito #${i + 1} no tiene un identificador (id) válido.` };
    }
    if (idsVistos.has(id)) {
      return { ok: false, mensaje: `Hay hitos con identificador duplicado («${id}»).` };
    }
    idsVistos.add(id);

    if (!esClaveDiariaValida(h.fecha)) {
      return { ok: false, mensaje: `El hito «${h.codigo || id}» tiene una fecha inválida.` };
    }
    if (h.fecha < contrato.fechaBase) {
      return {
        ok: false,
        mensaje: `La fecha del hito «${h.codigo || id}» (${h.fecha}) no puede ser anterior a la fecha base (${contrato.fechaBase}).`,
      };
    }
    const fechaBaseline = h.fechaBaseline ? String(h.fechaBaseline).trim() : null;
    if (fechaBaseline && !esClaveDiariaValida(fechaBaseline)) {
      return { ok: false, mensaje: `El hito «${h.codigo || id}» tiene una fecha baseline inválida.` };
    }
    let montoBase;
    try {
      montoBase = Decimal.parse(h.montoBase);
    } catch {
      return { ok: false, mensaje: `El hito «${h.codigo || id}» tiene un monto base inválido.` };
    }
    if (!montoBase.isPositive()) {
      return { ok: false, mensaje: `El monto base del hito «${h.codigo || id}» tiene que ser mayor que cero.` };
    }

    validados.push({
      id,
      codigo: String(h.codigo ?? "").trim(),
      etiqueta: String(h.etiqueta ?? "").trim(),
      fecha: h.fecha,
      fechaBaseline,
      montoBase,
      esEstimada: Boolean(h.esEstimada),
      pctAvanceOrigen: typeof h.pctAvanceOrigen === "number" && Number.isFinite(h.pctAvanceOrigen)
        ? h.pctAvanceOrigen
        : null,
    });
  }

  const rBase = resolverValorIndice(serie, contrato.fechaBase, rezago);
  if (!rBase.ok) return { ok: false, mensaje: rBase.mensaje };
  const lecturaBase = rBase.lectura;

  const ordenados = ordenarHitosPersonalizados(validados);
  const usarFechaBaseline = Boolean(contrato.usarFechaBaseline);
  const montosFact = contrato.montosFacturados || {};
  const registros = contrato.registrosCuotas || {};

  // Detectar si el contrato ya usa claves por id estable (evitar fallback numérico si ya hay claves de id)
  const hayClavesPorId = ordenados.some(
    (h) => Object.prototype.hasOwnProperty.call(registros, h.id) || Object.prototype.hasOwnProperty.call(montosFact, h.id),
  );

  const cuotas = [];
  let totalNominal = Decimal.ZERO.setScale(ESCALA_MONTO);
  let totalActualizado = Decimal.ZERO.setScale(ESCALA_MONTO);

  for (let i = 0; i < ordenados.length; i++) {
    const h = ordenados[i];
    const numero = i + 1;
    const fechaIndice = usarFechaBaseline && h.fechaBaseline ? h.fechaBaseline : h.fecha;
    const rCuota = resolverValorIndice(serie, fechaIndice, rezago);
    if (!rCuota.ok) return { ok: false, mensaje: rCuota.mensaje };
    const lecturaCuota = rCuota.lectura;

    const coeficiente = lecturaCuota.valor.div(lecturaBase.valor, ESCALA_INTERNA);
    const variacionAcumulada = coeficiente.sub(Decimal.ONE);
    const montoActualizado = h.montoBase.mul(lecturaCuota.valor).div(lecturaBase.valor, ESCALA_MONTO);
    const montoBaseRedondeado = h.montoBase.setScale(ESCALA_MONTO);

    const reg = Object.prototype.hasOwnProperty.call(registros, h.id)
      ? registros[h.id]
      : (!hayClavesPorId ? (registros[numero] ?? registros[String(numero)] ?? null) : null);
    const rawReal = reg?.montoReal ??
      (Object.prototype.hasOwnProperty.call(montosFact, h.id)
        ? montosFact[h.id]
        : (!hayClavesPorId ? (montosFact[numero] ?? montosFact[String(numero)]) : null));

    const montoFacturadoReal = rawReal != null && String(rawReal).trim() !== ""
      ? Decimal.parse(rawReal).setScale(ESCALA_MONTO)
      : null;
    const diferenciaFacturado = montoFacturadoReal != null
      ? montoFacturadoReal.sub(montoActualizado).setScale(ESCALA_MONTO)
      : null;
    const estadoManual = reg?.estado && EstadoCuotaManual[reg.estado] ? reg.estado : null;
    const nota = typeof reg?.nota === "string" ? reg.nota : "";
    const desvioDiasBaseline = h.fechaBaseline ? diferenciaDiasFecha(h.fecha, h.fechaBaseline) : 0;

    totalNominal = totalNominal.add(montoBaseRedondeado);
    totalActualizado = totalActualizado.add(montoActualizado);

    cuotas.push({
      numero,
      id: h.id,
      codigo: h.codigo,
      etiqueta: h.etiqueta,
      fecha: h.fecha,
      fechaBaseline: h.fechaBaseline,
      fechaIndice,
      desvioDiasBaseline,
      esEstimada: h.esEstimada,
      pctAvanceOrigen: h.pctAvanceOrigen,
      montoBase: montoBaseRedondeado,
      montoActualizado,
      coeficiente,
      variacionAcumulada,
      lecturaIndice: lecturaCuota,
      esProvisoria: lecturaBase.esProvisoria || lecturaCuota.esProvisoria,
      montoFacturadoReal,
      diferenciaFacturado,
      estadoManual,
      nota,
    });
  }

  const proximaCuota = cuotas.find((c) => {
    const est = estadoDeCuota(c, fechaReferencia);
    return est.id !== "PAGADA" && c.fecha >= fechaReferencia;
  }) || cuotas.find((c) => c.fecha >= fechaReferencia) || null;
  const cantidadProvisorias = cuotas.filter((c) => c.esProvisoria).length;

  return {
    ok: true,
    cronograma: {
      contrato: {
        ...contrato,
        modoCronograma: ModoCronograma.PERSONALIZADO,
        usarFechaBaseline,
        montoTotal: totalNominal,
        cantidadCuotas: ordenados.length,
        fechaPrimeraCuota: ordenados[0].fecha,
        rezago,
        archivado: Boolean(contrato.archivado),
      },
      indice: serie,
      lecturaBase,
      cuotas,
      proximaCuota,
      totalNominal,
      totalActualizado,
      fechaReferencia,
      tieneCuotasProvisorias: cantidadProvisorias > 0,
      cantidadProvisorias,
      variacionTotal: variacionRelativa(totalActualizado, totalNominal),
    },
  };
}

export function liquidarContrato(catalogo, contrato, fechaReferencia = hoyArgentina()) {
  if (contrato?.modoCronograma === ModoCronograma.PERSONALIZADO) {
    return liquidarContratoPersonalizado(catalogo, contrato, fechaReferencia);
  }

  const montoTotal = Decimal.parse(contrato.montoTotal);
  if (!montoTotal.isPositive()) {
    return { ok: false, mensaje: "Ingresá un monto total mayor que cero." };
  }
  if (!Number.isInteger(contrato.cantidadCuotas) || contrato.cantidadCuotas < 1) {
    return { ok: false, mensaje: "La cantidad de cuotas tiene que ser al menos 1." };
  }
  if (!esClaveDiariaValida(contrato.fechaBase) || !esClaveDiariaValida(contrato.fechaPrimeraCuota)) {
    return { ok: false, mensaje: "Ingresá fechas válidas en formato AAAA-MM-DD." };
  }
  if (contrato.fechaPrimeraCuota < contrato.fechaBase) {
    return { ok: false, mensaje: "La fecha de la primera cuota no puede ser anterior a la fecha base." };
  }
  const rezago = normalizarRezago(contrato.rezago);
  if (rezago.meses < 0 || rezago.dias < 0) {
    return { ok: false, mensaje: "El rezago no puede ser negativo." };
  }
  const perObj = typeof contrato.periodicidad === "string"
    ? Periodicidad[contrato.periodicidad]
    : contrato.periodicidad || Periodicidad.MENSUAL;
  if (!perObj) {
    return { ok: false, mensaje: "Periodicidad no válida." };
  }

  const serie = catalogo.indices[contrato.indiceId];
  if (!serie) {
    return { ok: false, mensaje: `No se encontró el índice «${contrato.indiceId}» en el catálogo.` };
  }

  const rBase = resolverValorIndice(serie, contrato.fechaBase, rezago);
  if (!rBase.ok) return { ok: false, mensaje: rBase.mensaje };
  const lecturaBase = rBase.lectura;

  const cantDec = Decimal.fromInt(contrato.cantidadCuotas);
  const cuotaBaseRedondeada = montoTotal.div(cantDec, ESCALA_MONTO);
  const denominador = lecturaBase.valor.mul(cantDec);
  const montosFact = contrato.montosFacturados || {};
  const registros = contrato.registrosCuotas || {};

  const cuotas = [];
  let totalActualizado = Decimal.ZERO.setScale(ESCALA_MONTO);

  for (let n = 1; n <= contrato.cantidadCuotas; n++) {
    const fechaCuota = sumarMesesFecha(contrato.fechaPrimeraCuota, (n - 1) * perObj.meses);
    const rCuota = resolverValorIndice(serie, fechaCuota, rezago);
    if (!rCuota.ok) return { ok: false, mensaje: rCuota.mensaje };
    const lecturaCuota = rCuota.lectura;

    const coeficiente = lecturaCuota.valor.div(lecturaBase.valor, ESCALA_INTERNA);
    const variacionAcumulada = coeficiente.sub(Decimal.ONE);
    const montoActualizado = montoTotal.mul(lecturaCuota.valor).div(denominador, ESCALA_MONTO);

    const reg = registros[n] ?? registros[String(n)] ?? null;
    const rawReal = reg?.montoReal ?? montosFact[n] ?? montosFact[String(n)];
    const montoFacturadoReal = rawReal != null && String(rawReal).trim() !== ""
      ? Decimal.parse(rawReal).setScale(ESCALA_MONTO)
      : null;
    const diferenciaFacturado = montoFacturadoReal != null
      ? montoFacturadoReal.sub(montoActualizado).setScale(ESCALA_MONTO)
      : null;
    const estadoManual = reg?.estado && EstadoCuotaManual[reg.estado] ? reg.estado : null;
    const nota = typeof reg?.nota === "string" ? reg.nota : "";

    totalActualizado = totalActualizado.add(montoActualizado);

    cuotas.push({
      numero: n,
      id: String(n),
      codigo: "",
      etiqueta: "",
      fecha: fechaCuota,
      fechaBaseline: null,
      fechaIndice: fechaCuota,
      desvioDiasBaseline: 0,
      esEstimada: false,
      pctAvanceOrigen: null,
      montoBase: cuotaBaseRedondeada,
      montoActualizado,
      coeficiente,
      variacionAcumulada,
      lecturaIndice: lecturaCuota,
      esProvisoria: lecturaBase.esProvisoria || lecturaCuota.esProvisoria,
      montoFacturadoReal,
      diferenciaFacturado,
      estadoManual,
      nota,
    });
  }

  const totalNominal = montoTotal.setScale(ESCALA_MONTO);
  const proximaCuota = cuotas.find((c) => {
    const est = estadoDeCuota(c, fechaReferencia);
    return est.id !== "PAGADA" && c.fecha >= fechaReferencia;
  }) || cuotas.find((c) => c.fecha >= fechaReferencia) || null;
  const cantidadProvisorias = cuotas.filter((c) => c.esProvisoria).length;

  return {
    ok: true,
    cronograma: {
      contrato: {
        ...contrato,
        modoCronograma: ModoCronograma.PERIODICO,
        usarFechaBaseline: false,
        montoTotal,
        periodicidad: perObj.id,
        rezago,
        archivado: Boolean(contrato.archivado),
      },
      indice: serie,
      lecturaBase,
      cuotas,
      proximaCuota,
      totalNominal,
      totalActualizado,
      fechaReferencia,
      tieneCuotasProvisorias: cantidadProvisorias > 0,
      cantidadProvisorias,
      variacionTotal: variacionRelativa(totalActualizado, totalNominal),
    },
  };
}

// --- Comparativa en paralelo (1:1 con compararContrato / compararConIndices) ---

export function compararContrato(
  catalogo,
  contrato,
  indiceAlternativoId,
  fechaReferencia = hoyArgentina(),
  rezagoAlternativo = null,
) {
  const rPact = liquidarContrato(catalogo, contrato, fechaReferencia);
  if (!rPact.ok) return { ok: false, mensaje: rPact.mensaje };
  const pactado = rPact.cronograma;

  const contratoAlt = {
    ...contrato,
    indiceId: indiceAlternativoId,
    rezago: rezagoAlternativo || contrato.rezago,
  };
  const rAlt = liquidarContrato(catalogo, contratoAlt, fechaReferencia);
  if (!rAlt.ok) return { ok: false, mensaje: rAlt.mensaje };
  const alternativo = rAlt.cronograma;

  let acumPactado = Decimal.ZERO.setScale(ESCALA_MONTO);
  let acumAlternativo = Decimal.ZERO.setScale(ESCALA_MONTO);

  const cuotas = pactado.cuotas.map((p, i) => {
    const a = alternativo.cuotas[i];
    const diferenciaPesos = p.montoActualizado.sub(a.montoActualizado).setScale(ESCALA_MONTO);
    const diferenciaPorcentual = variacionRelativa(p.montoActualizado, a.montoActualizado);
    acumPactado = acumPactado.add(p.montoActualizado);
    acumAlternativo = acumAlternativo.add(a.montoActualizado);
    const diferenciaAcumuladaPesos = acumPactado.sub(acumAlternativo).setScale(ESCALA_MONTO);
    const diferenciaAcumuladaPorcentual = variacionRelativa(acumPactado, acumAlternativo);
    return {
      numero: p.numero,
      id: p.id,
      codigo: p.codigo || "",
      etiqueta: p.etiqueta || "",
      fecha: p.fecha,
      montoPactado: p.montoActualizado,
      montoAlternativo: a.montoActualizado,
      diferenciaPesos,
      diferenciaPorcentual,
      acumuladoPactado: acumPactado,
      acumuladoAlternativo: acumAlternativo,
      diferenciaAcumuladaPesos,
      diferenciaAcumuladaPorcentual,
      esProvisoria: p.esProvisoria || a.esProvisoria,
      resultado: resultadoDe(diferenciaPesos),
    };
  });

  const diferenciaTotalPesos = pactado.totalActualizado.sub(alternativo.totalActualizado).setScale(ESCALA_MONTO);
  const diferenciaTotalPorcentual = variacionRelativa(pactado.totalActualizado, alternativo.totalActualizado);

  return {
    ok: true,
    comparativa: {
      indiceAlternativoId: alternativo.indice.id,
      indiceAlternativoNombre: alternativo.indice.nombre,
      rezagoPactado: pactado.contrato.rezago,
      rezagoAlternativo: alternativo.contrato.rezago,
      cronogramaPactado: pactado,
      cronogramaAlternativo: alternativo,
      cuotas,
      totalPactado: pactado.totalActualizado,
      totalAlternativo: alternativo.totalActualizado,
      diferenciaTotalPesos,
      diferenciaTotalPorcentual,
      resultadoTotal: resultadoDe(diferenciaTotalPesos),
      tieneCuotasProvisorias: cuotas.some((c) => c.esProvisoria),
    },
  };
}

/**
 * Resuelve el rezago efectivo para un índice alternativo al comparar:
 * - Si hay un rezago explícito en [rezagosPorIndice] (o `contrato.rezagosComparacion`), lo usa.
 * - Si el índice alternativo es propio (`esPropio === true` o `id` con prefijo `propio_`),
 *   arranca con rezago 0 (`ULTIMO_PUBLICADO` / mes exacto) en vez de heredar el rezago del oficial.
 * - En caso contrario reutiliza el rezago del contrato.
 */
export function resolverRezagoComparativo(catalogo, contrato, altId, rezagosPorIndice = null) {
  const mapa = rezagosPorIndice || contrato?.rezagosComparacion || null;
  if (mapa && mapa[altId]) {
    return normalizarRezago(mapa[altId]);
  }
  const serieAlt = catalogo?.indices?.[altId];
  if (serieAlt?.esPropio || String(altId || "").startsWith("propio_")) {
    return normalizarRezago({ meses: 0, dias: 0, diasHabiles: false, modo: ModoRezago.ULTIMO_PUBLICADO });
  }
  return normalizarRezago(contrato?.rezago);
}

export function compararConIndices(
  catalogo,
  contrato,
  indicesAlternativos = contrato.indicesComparacion || [],
  fechaReferencia = hoyArgentina(),
  rezagosPorIndice = null,
) {
  const base = indicesAlternativos.length > 0 ? indicesAlternativos : Object.keys(catalogo.indices);
  const objetivos = [...new Set(base.filter((id) => id !== contrato.indiceId))];
  const resultado = {};
  for (const altId of objetivos) {
    const rezAlt = resolverRezagoComparativo(catalogo, contrato, altId, rezagosPorIndice);
    resultado[altId] = compararContrato(catalogo, contrato, altId, fechaReferencia, rezAlt);
  }
  return resultado;
}

// --- Contrato de ejemplo precargable ---

export function contratoEjemplo(id = "ejemplo-ipc-100") {
  return {
    id,
    nombre: "Ejemplo: $100 en 10 cuotas por IPC",
    montoTotal: "100.00",
    cantidadCuotas: 10,
    fechaBase: "2026-04-01",
    fechaPrimeraCuota: "2026-05-01",
    periodicidad: "MENSUAL",
    indiceId: "ipc",
    rezago: { meses: 1, dias: 0, diasHabiles: false, modo: ModoRezago.MESES_ATRAS },
    indicesComparacion: ["bna_divisa_v", "uva", "icl"],
    archivado: false,
    montosFacturados: {},
    registrosCuotas: {},
  };
}

// --- Parseo de entrada y validación de formulario ---

export function parsearMontoEntrada(texto) {
  const limpio = String(texto ?? "").trim().replace(/\s+/g, "");
  if (!limpio) return null;
  let normalizado = limpio;
  if (limpio.includes(",") && limpio.includes(".")) {
    normalizado = limpio.lastIndexOf(",") > limpio.lastIndexOf(".")
      ? limpio.replace(/\./g, "").replace(",", ".")
      : limpio.replace(/,/g, "");
  } else if (limpio.includes(",")) {
    normalizado = limpio.replace(",", ".");
  } else if (limpio.includes(".")) {
    // En formato argentino: "1.200.000" o "1.200" son miles; "100.50" o "100.5" es decimal con punto.
    const partes = limpio.split(".");
    const sonMiles = partes.length > 2 || (partes.length === 2 && partes[1].length === 3 && partes[0].length >= 1 && partes[0].length <= 3);
    normalizado = sonMiles ? partes.join("") : limpio;
  }
  try {
    return Decimal.parse(normalizado);
  } catch {
    return null;
  }
}

/**
 * Formatea una entrada de monto en pesos argentinos a medida que el usuario escribe:
 * agrega puntos de miles (.) y conserva la coma decimal (,) con hasta 2 decimales.
 * Ejemplos: "1200000" -> "1.200.000", "1200000,5" -> "1.200.000,5", "0,75" -> "0,75".
 */
export function formatearMontoEnVivo(texto) {
  const raw = String(texto ?? "").replace(/\./g, "");
  let ent = "";
  let frac = "";
  let tieneComa = false;

  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      if (tieneComa) {
        if (frac.length < 2) frac += ch;
      } else {
        ent += ch;
      }
    } else if (ch === "," && !tieneComa) {
      tieneComa = true;
    }
  }

  if (!ent && !tieneComa) return "";
  if (!ent && tieneComa) ent = "0";
  // Quitar ceros a la izquierda innecesarios (pero conservar un único "0")
  ent = ent.replace(/^0+(?=\d)/, "");
  const entConMiles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return tieneComa ? `${entConMiles},${frac}` : entConMiles;
}

/**
 * Pasa un monto pegado a formato argentino (coma decimal, sin miles), venga con punto o coma decimal:
 * "1200000.50" -> "1200000,50", "1,200,000.50" -> "1200000,50", "1.200.000" -> "1200000".
 */
export function normalizarMontoPegado(texto) {
  const limpio = String(texto ?? "").replace(/[^\d.,]/g, "").replace(/^\.+|\.+$/g, "");
  const puntos = limpio.split(".").length - 1;
  const comas = limpio.split(",").length - 1;
  let decimal = "";
  if (puntos && comas) decimal = limpio.lastIndexOf(",") > limpio.lastIndexOf(".") ? "," : ".";
  else if (comas === 1) decimal = ",";
  else if (puntos === 1 && !/^\d{1,3}\.\d{3}$/.test(limpio)) decimal = ".";
  if (!decimal) return limpio.replace(/[.,]/g, "");
  const corte = limpio.lastIndexOf(decimal);
  return `${limpio.slice(0, corte).replace(/[.,]/g, "")},${limpio.slice(corte + 1)}`;
}

/**
 * Resuelve un punto escrito a mano. Si después quedaron uno o dos dígitos era un decimal ("1200000.50");
 * si quedaron más, separaba miles ("1.200"). digitosAntes: cuántos dígitos había al escribir el último punto.
 */
export function resolverPuntoEscrito(texto, digitosAntes) {
  const digitos = String(texto ?? "").replace(/\./g, "");
  const despues = digitos.length - digitosAntes;
  if (!digitosAntes || digitos.includes(",") || despues < 1 || despues > 2) return texto;
  return formatearMontoEnVivo(`${digitos.slice(0, digitosAntes)},${digitos.slice(digitosAntes)}`);
}

export function validarBorradorContrato(borrador, catalogo, fechaReferencia = hoyArgentina()) {
  const errores = {};
  const modoCronograma = borrador.modoCronograma === ModoCronograma.PERSONALIZADO
    ? ModoCronograma.PERSONALIZADO
    : ModoCronograma.PERIODICO;

  if (!borrador.nombre || !borrador.nombre.trim()) {
    errores.nombre = "Ingresá un nombre para identificar el contrato.";
  }

  const modo = borrador.modoRezago || ModoRezago.ULTIMO_PUBLICADO;
  const mesesRez = parseInt(String(borrador.mesesRezago ?? "0").trim(), 10);
  const diasRez = parseInt(String(borrador.diasRezago ?? "0").trim(), 10);
  if (modo === ModoRezago.MESES_ATRAS) {
    if (!Number.isInteger(mesesRez) || mesesRez < 0 || mesesRez > 24) {
      errores.rezago = "Ingresá un rezago en meses entre 0 y 24.";
    } else if (!Number.isInteger(diasRez) || diasRez < 0 || diasRez > 90) {
      errores.rezago = "Ingresá un rezago en días entre 0 y 90.";
    }
  }

  let montoTotalStr = "";
  let cantidadCuotas = 0;
  let fechaPrimeraCuota = borrador.fechaPrimeraCuota;
  let hitosNormalizados = [];

  if (modoCronograma === ModoCronograma.PERSONALIZADO) {
    if (!esClaveDiariaValida(borrador.fechaBase)) {
      errores.fechas = "Seleccioná una fecha base válida.";
    }
    const rawHitos = Array.isArray(borrador.cuotasPersonalizadas) ? borrador.cuotasPersonalizadas : [];
    if (rawHitos.length === 0) {
      errores.hitos = "Agregá o importá al menos un hito de cobro.";
    } else {
      const idsVistos = new Set();
      let suma = Decimal.ZERO;
      for (let i = 0; i < rawHitos.length; i++) {
        const h = rawHitos[i];
        const id = String(h?.id ?? "").trim() || `hito-${i + 1}`;
        if (idsVistos.has(id)) {
          errores.hitos = `El identificador «${id}» está repetido en el cronograma.`;
          break;
        }
        idsVistos.add(id);

        if (!esClaveDiariaValida(h.fecha)) {
          errores.hitos = `El hito #${i + 1} (${h.codigo || id}) tiene una fecha inválida.`;
          break;
        }
        if (esClaveDiariaValida(borrador.fechaBase) && h.fecha < borrador.fechaBase) {
          errores.hitos = `El hito #${i + 1} (${h.codigo || id}) tiene fecha anterior a la fecha base.`;
          break;
        }
        const fBase = h.fechaBaseline ? String(h.fechaBaseline).trim() : null;
        if (fBase && !esClaveDiariaValida(fBase)) {
          errores.hitos = `El hito #${i + 1} (${h.codigo || id}) tiene una fecha baseline inválida.`;
          break;
        }
        const montoH = parsearMontoEntrada(h.montoBase);
        if (!montoH || !montoH.isPositive()) {
          errores.hitos = `Ingresá un monto base mayor que cero para el hito #${i + 1} (${h.codigo || h.etiqueta || id}).`;
          break;
        }
        suma = suma.add(montoH);
        hitosNormalizados.push({
          id,
          codigo: String(h.codigo ?? "").trim(),
          etiqueta: String(h.etiqueta ?? "").trim(),
          fecha: h.fecha,
          fechaBaseline: fBase,
          montoBase: montoH.toPlainString(),
          esEstimada: Boolean(h.esEstimada),
          pctAvanceOrigen: typeof h.pctAvanceOrigen === "number" && Number.isFinite(h.pctAvanceOrigen)
            ? h.pctAvanceOrigen
            : null,
        });
      }
      if (!errores.hitos) {
        hitosNormalizados = ordenarHitosPersonalizados(hitosNormalizados);
        montoTotalStr = suma.setScale(ESCALA_MONTO).toPlainString();
        cantidadCuotas = hitosNormalizados.length;
        fechaPrimeraCuota = hitosNormalizados[0].fecha;
      }
    }
  } else {
    const monto = parsearMontoEntrada(borrador.montoTotal);
    if (!String(borrador.montoTotal ?? "").trim()) {
      errores.montoTotal = "Ingresá el monto total del contrato.";
    } else if (!monto) {
      errores.montoTotal = "Ingresá un monto numérico válido (ej. 1200000 o 100,50).";
    } else if (!monto.isPositive()) {
      errores.montoTotal = "El monto total tiene que ser mayor que cero.";
    } else {
      montoTotalStr = monto.toPlainString();
    }

    const cuotas = parseInt(String(borrador.cantidadCuotas ?? "").trim(), 10);
    if (!String(borrador.cantidadCuotas ?? "").trim()) {
      errores.cantidadCuotas = "Ingresá la cantidad de cuotas.";
    } else if (!Number.isInteger(cuotas) || cuotas < 1) {
      errores.cantidadCuotas = "La cantidad de cuotas tiene que ser al menos 1.";
    } else if (cuotas > 360) {
      errores.cantidadCuotas = "Ingresá hasta 360 cuotas.";
    } else {
      cantidadCuotas = cuotas;
    }

    if (!esClaveDiariaValida(borrador.fechaBase) || !esClaveDiariaValida(borrador.fechaPrimeraCuota)) {
      errores.fechas = "Seleccioná fechas válidas.";
    } else if (borrador.fechaPrimeraCuota < borrador.fechaBase) {
      errores.fechas = "La primera cuota no puede ser anterior a la fecha base.";
    }
  }

  if (Object.keys(errores).length > 0) {
    return { valido: false, errores, contrato: null };
  }

  const rezago = modo === ModoRezago.ULTIMO_PUBLICADO
    ? { meses: 0, dias: 0, diasHabiles: false, modo: ModoRezago.ULTIMO_PUBLICADO }
    : { meses: mesesRez, dias: diasRez, diasHabiles: Boolean(borrador.diasHabiles), modo: ModoRezago.MESES_ATRAS };

  const compFiltrada = (borrador.indicesComparacion || [])
    .filter((id) => id !== borrador.indiceId && catalogo.indices[id]);
  const indicesComparacion = compFiltrada.length > 0
    ? compFiltrada
    : Object.keys(catalogo.indices).filter((id) => id !== borrador.indiceId).slice(0, 2);

  const factFiltrados = {};
  const regsFiltrados = {};
  if (modoCronograma === ModoCronograma.PERSONALIZADO) {
    const idsSet = new Set(hitosNormalizados.map((h) => h.id));
    for (const [k, v] of Object.entries(borrador.montosFacturados || {})) {
      if (idsSet.has(String(k))) factFiltrados[String(k)] = v;
    }
    for (const [k, reg] of Object.entries(borrador.registrosCuotas || {})) {
      if (idsSet.has(String(k)) && reg) regsFiltrados[String(k)] = reg;
    }
  } else {
    const idsHitos = idsDeHitos(borrador);
    for (const [k, v] of Object.entries(borrador.montosFacturados || {})) {
      const n = parseInt(k, 10);
      if (n >= 1 && n <= cantidadCuotas && !idsHitos.has(k)) factFiltrados[n] = v;
    }
    for (const [k, reg] of Object.entries(borrador.registrosCuotas || {})) {
      const n = parseInt(k, 10);
      if (n >= 1 && n <= cantidadCuotas && reg && !idsHitos.has(k)) regsFiltrados[n] = reg;
    }
  }

  const rezagosComp = {};
  if (borrador.rezagosComparacion && typeof borrador.rezagosComparacion === "object") {
    for (const [k, r] of Object.entries(borrador.rezagosComparacion)) {
      if (k !== borrador.indiceId && r && typeof r === "object") {
        const nr = normalizarRezago(r);
        rezagosComp[k] = { meses: nr.meses, dias: nr.dias, diasHabiles: nr.diasHabiles, modo: nr.modo };
      }
    }
  }

  const contrato = {
    id: borrador.id && String(borrador.id).trim() ? borrador.id : `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    nombre: borrador.nombre.trim(),
    modoCronograma,
    usarFechaBaseline: modoCronograma === ModoCronograma.PERSONALIZADO ? Boolean(borrador.usarFechaBaseline) : false,
    cuotasPersonalizadas: modoCronograma === ModoCronograma.PERSONALIZADO ? hitosNormalizados : [],
    montoTotal: montoTotalStr,
    cantidadCuotas,
    fechaBase: borrador.fechaBase,
    fechaPrimeraCuota,
    periodicidad: borrador.periodicidad || "MENSUAL",
    indiceId: borrador.indiceId,
    rezago,
    indicesComparacion,
    ...(Object.keys(rezagosComp).length > 0 ? { rezagosComparacion: rezagosComp } : {}),
    archivado: Boolean(borrador.archivado),
    montosFacturados: factFiltrados,
    registrosCuotas: regsFiltrados,
  };

  const chequeo = liquidarContrato(catalogo, contrato, fechaReferencia);
  if (!chequeo.ok) {
    return { valido: false, errores: { general: chequeo.mensaje }, contrato: null };
  }

  return { valido: true, errores: {}, contrato };
}

// --- Formateadores en español rioplatense (1:1 con Contratos.kt) ---

const MENOS = "\u2212";

export function formatoNumero(valor, decimales = 2) {
  const d = Decimal.parse(valor).setScale(decimales);
  const neg = d.isNegative();
  const s = d.abs().toFixedString(decimales);
  const [ent, frac] = s.split(".");
  const entMiles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const cuerpo = decimales > 0 ? `${entMiles},${frac}` : entMiles;
  return (neg ? MENOS : "") + cuerpo;
}

export function formatoPesos(valor) {
  const d = Decimal.parse(valor).setScale(ESCALA_MONTO);
  if (d.isNegative()) return `${MENOS}$ ${formatoNumero(d.abs(), 2)}`;
  return `$ ${formatoNumero(d, 2)}`;
}

export function formatoDiferenciaPesos(valor) {
  const d = Decimal.parse(valor).setScale(ESCALA_MONTO);
  if (d.isPositive()) return `+$ ${formatoNumero(d, 2)}`;
  if (d.isNegative()) return `${MENOS}$ ${formatoNumero(d.abs(), 2)}`;
  return "$ 0,00";
}

export function formatoPct(fraccion, decimales = 2) {
  const pct = Decimal.parse(fraccion).mul(Decimal.HUNDRED);
  return `${formatoNumero(pct, decimales)}%`;
}

export function formatoDiferenciaPct(fraccion, decimales = 2) {
  const pct = Decimal.parse(fraccion).mul(Decimal.HUNDRED).setScale(decimales);
  if (pct.isPositive()) return `+${formatoNumero(pct, decimales)}%`;
  if (pct.isNegative()) return `${MENOS}${formatoNumero(pct.abs(), decimales)}%`;
  return `${formatoNumero(Decimal.ZERO, decimales)}%`;
}

/** ISO 8601 → DD/MM/AAAA en hora de Buenos Aires. */
export function fechaLocal(iso) {
  if (typeof iso !== "string" || !iso) return "";
  if (iso.length === 10 && esClaveDiariaValida(iso)) return fechaCorta(iso);
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const partes = new Intl.DateTimeFormat("es-AR", {
    timeZone: ZONA_AR,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date(ms));
  const d = partes.find((p) => p.type === "day").value;
  const m = partes.find((p) => p.type === "month").value;
  const y = partes.find((p) => p.type === "year").value;
  return `${d}/${m}/${y}`;
}

/** AAAA-MM-DD → DD/MM/AAAA. */
export function fechaCorta(iso) {
  if (!esClaveDiariaValida(iso)) return iso;
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** AAAA-MM → MM/AAAA; AAAA-MM-DD → DD/MM/AAAA. */
export function formatoClaveIndice(clave) {
  if (!clave) return "—";
  if (clave.length === 7 && esClaveMensualValida(clave)) {
    return `${clave.slice(5, 7)}/${clave.slice(0, 4)}`;
  }
  if (clave.length === 10 && esClaveDiariaValida(clave)) {
    return fechaCorta(clave);
  }
  return clave;
}

export function sonDatosDesactualizados(actualizadoIso, hoy = hoyArgentina(), umbralDias = 10) {
  let fechaDatos;
  if (typeof actualizadoIso === "string" && actualizadoIso.length === 10 && esClaveDiariaValida(actualizadoIso)) {
    fechaDatos = actualizadoIso;
  } else {
    const ms = Date.parse(actualizadoIso);
    if (!Number.isFinite(ms)) return true;
    fechaDatos = hoyArgentina(new Date(ms));
  }
  return fechaDatos < restarDiasFecha(hoy, umbralDias);
}

// --- Portabilidad de cartera (Exportar / Importar .json compatible con Android y Web) ---

export const TIPO_CARTERA = "cartera-contratos-sicheslabs";

export function exportarCarteraJson(contratos, ahora = new Date(), indicesPropios = []) {
  const iso = `${hoyArgentina(ahora)}T${new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONA_AR,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(ahora)}-03:00`;

  const limpios = contratos.map((c) => {
    const rez = normalizarRezago(c.rezago);
    const modoCronograma = c.modoCronograma === ModoCronograma.PERSONALIZADO
      ? ModoCronograma.PERSONALIZADO
      : ModoCronograma.PERIODICO;
    const cuotasPers = modoCronograma === ModoCronograma.PERSONALIZADO && Array.isArray(c.cuotasPersonalizadas)
      ? c.cuotasPersonalizadas.map((h) => ({
          id: String(h.id),
          codigo: String(h.codigo ?? ""),
          etiqueta: String(h.etiqueta ?? ""),
          fecha: h.fecha,
          fechaBaseline: h.fechaBaseline || null,
          montoBase: Decimal.parse(h.montoBase).toPlainString(),
          esEstimada: Boolean(h.esEstimada),
          pctAvanceOrigen: typeof h.pctAvanceOrigen === "number" && Number.isFinite(h.pctAvanceOrigen)
            ? h.pctAvanceOrigen
            : null,
        }))
      : [];

    const montosFact = {};
    for (const [k, v] of Object.entries(c.montosFacturados || {})) {
      if (v != null && String(v).trim() !== "") montosFact[String(k)] = Decimal.parse(v).toPlainString();
    }
    const regs = {};
    for (const [k, reg] of Object.entries(c.registrosCuotas || {})) {
      if (!reg) continue;
      regs[String(k)] = {
        estado: reg.estado || null,
        montoReal: reg.montoReal != null && String(reg.montoReal).trim() !== "" ? Decimal.parse(reg.montoReal).toPlainString() : null,
        nota: typeof reg.nota === "string" ? reg.nota : "",
      };
    }

    const rezagosComp = {};
    if (c.rezagosComparacion && typeof c.rezagosComparacion === "object") {
      for (const [k, r] of Object.entries(c.rezagosComparacion)) {
        if (!r || typeof r !== "object") continue;
        const nr = normalizarRezago(r);
        rezagosComp[String(k)] = { meses: nr.meses, dias: nr.dias, diasHabiles: nr.diasHabiles, modo: nr.modo };
      }
    }

    const baseObj = {
      id: c.id,
      nombre: c.nombre,
      modoCronograma,
      usarFechaBaseline: modoCronograma === ModoCronograma.PERSONALIZADO ? Boolean(c.usarFechaBaseline) : false,
      montoTotal: Decimal.parse(c.montoTotal).toPlainString(),
      cantidadCuotas: c.cantidadCuotas,
      fechaBase: c.fechaBase,
      fechaPrimeraCuota: c.fechaPrimeraCuota,
      periodicidad: typeof c.periodicidad === "string" ? c.periodicidad : (c.periodicidad?.id || "MENSUAL"),
      indiceId: c.indiceId,
      rezago: { meses: rez.meses, dias: rez.dias, diasHabiles: rez.diasHabiles, modo: rez.modo },
      indicesComparacion: [...(c.indicesComparacion || [])],
      ...(Object.keys(rezagosComp).length > 0 ? { rezagosComparacion: rezagosComp } : {}),
      archivado: Boolean(c.archivado),
      montosFacturados: montosFact,
      registrosCuotas: regs,
    };
    if (modoCronograma === ModoCronograma.PERSONALIZADO) {
      baseObj.cuotasPersonalizadas = cuotasPers;
    }
    return baseObj;
  });

  const payload = {
    version: 1,
    tipo: TIPO_CARTERA,
    exportado: iso,
    contratos: limpios,
  };
  if (Array.isArray(indicesPropios) && indicesPropios.length > 0) {
    payload.indicesPropios = indicesPropios.map((p) => ({
      id: p.id,
      nombreCorto: p.nombreCorto,
      descripcion: p.descripcion || "",
      frecuencia: "MENSUAL",
      modoCarga: p.modoCarga,
      baseNivel: p.baseNivel ?? null,
      empalmadoDesde: p.empalmadoDesde ? { ...p.empalmadoDesde } : null,
      valoresEntrada: { ...(p.valoresEntrada || {}) },
      valores: { ...(p.valores || {}) },
      actualizado: p.actualizado || iso,
    }));
  }

  return JSON.stringify(payload, null, 2);
}

/** En el respaldo el punto siempre es decimal: «1.877» es 1,877 y no 1877 como si se escribiera a mano. */
function numeroDeRespaldo(v) {
  if (v == null || String(v).trim() === "") return v;
  try {
    return Decimal.parse(v);
  } catch {
    return v;
  }
}

/**
 * Valida un archivo JSON de cartera antes de importar y lo compara contra [actuales]
 * para detectar conflictos sin pisar ni duplicar silenciosamente.
 * Soporta campo opcional `indicesPropios` (manteniendo 100% compatibilidad con respaldos viejos).
 */
export function analizarImportacionCartera(texto, actuales = [], catalogo = null, indicesPropiosActuales = []) {
  try {
    const raw = JSON.parse(texto);
    let listaRaw;
    let indicesPropiosRaw = [];
    if (Array.isArray(raw)) {
      listaRaw = raw;
    } else if (raw && typeof raw === "object" && raw.version === 1 && Array.isArray(raw.contratos)) {
      if (raw.tipo && raw.tipo !== TIPO_CARTERA) {
        return { ok: false, mensaje: "El archivo no corresponde a una cartera de Contratos al Día." };
      }
      listaRaw = raw.contratos;
      if (raw.indicesPropios != null) {
        if (!Array.isArray(raw.indicesPropios)) {
          return { ok: false, mensaje: "El campo indicesPropios del archivo tiene un formato inválido." };
        }
        indicesPropiosRaw = raw.indicesPropios;
      }
    } else {
      return { ok: false, mensaje: "Formato de archivo inválido. Esperaba un respaldo .json de Contratos al Día." };
    }

    if (listaRaw.length === 0 && indicesPropiosRaw.length === 0) {
      return { ok: false, mensaje: "El archivo no contiene contratos ni índices propios para importar." };
    }

    // Validar y compilar los índices propios del respaldo antes de validar contratos
    const indicesPropiosImportados = [];
    const idsPropiosVistos = new Set();
    for (let i = 0; i < indicesPropiosRaw.length; i++) {
      const itemP = indicesPropiosRaw[i];
      if (!itemP || typeof itemP !== "object") {
        return { ok: false, mensaje: `Índice propio #${i + 1} con formato inválido.` };
      }
      const comp = compilarIndicePropio(
        {
          ...itemP,
          baseNivel: numeroDeRespaldo(itemP.baseNivel),
          valoresEntrada: itemP.valoresEntrada && typeof itemP.valoresEntrada === "object" && !Array.isArray(itemP.valoresEntrada)
            ? Object.fromEntries(Object.entries(itemP.valoresEntrada).map(([k, v]) => [k, numeroDeRespaldo(v)]))
            : itemP.valoresEntrada,
        },
        catalogo,
        [],
      );
      if (!comp.ok) {
        return { ok: false, mensaje: `Índice propio #${i + 1} (${itemP.nombreCorto || itemP.id || "sin nombre"}): ${comp.mensaje}` };
      }
      if (idsPropiosVistos.has(comp.indice.id)) {
        return { ok: false, mensaje: `El archivo contiene un índice propio duplicado («${comp.indice.id}»).` };
      }
      idsPropiosVistos.add(comp.indice.id);
      indicesPropiosImportados.push(comp.indice);
    }

    if (indicesPropiosImportados.length > MAX_INDICES_PROPIOS) {
      return {
        ok: false,
        mensaje: `El archivo contiene ${indicesPropiosImportados.length} índices propios y el máximo permitido es ${MAX_INDICES_PROPIOS}.`,
      };
    }

    const idsPropiosActuales = new Set((indicesPropiosActuales || []).map((p) => p.id));
    const indicesPropiosNuevos = indicesPropiosImportados.filter((p) => !idsPropiosActuales.has(p.id));
    const indicesPropiosExistentes = indicesPropiosImportados.filter((p) => idsPropiosActuales.has(p.id));

    if ((indicesPropiosActuales || []).length + indicesPropiosNuevos.length > MAX_INDICES_PROPIOS) {
      return {
        ok: false,
        mensaje: `Al importar se superarían los ${MAX_INDICES_PROPIOS} índices propios permitidos (tenés ${indicesPropiosActuales.length} y el archivo suma ${indicesPropiosNuevos.length} nuevos).`,
      };
    }

    const catalogoEfectivo = catalogo
      ? construirCatalogoEfectivo(catalogo, [...(indicesPropiosActuales || []), ...indicesPropiosImportados])
      : null;

    const importados = [];
    for (let i = 0; i < listaRaw.length; i++) {
      const item = listaRaw[i];
      if (!item || typeof item !== "object") {
        return { ok: false, mensaje: `Contrato #${i + 1} con formato inválido.` };
      }
      if (typeof item.nombre !== "string" || !item.nombre.trim()) {
        return { ok: false, mensaje: `El contrato #${i + 1} no tiene nombre.` };
      }
      const modoCronograma = item.modoCronograma === ModoCronograma.PERSONALIZADO
        ? ModoCronograma.PERSONALIZADO
        : ModoCronograma.PERIODICO;
      if (item.modoCronograma != null &&
        item.modoCronograma !== ModoCronograma.PERIODICO &&
        item.modoCronograma !== ModoCronograma.PERSONALIZADO) {
        return { ok: false, mensaje: `Modo de cronograma inválido en «${item.nombre}».` };
      }
      if (typeof item.indiceId !== "string" || !item.indiceId.trim()) {
        return { ok: false, mensaje: `Índice faltante en «${item.nombre}».` };
      }
      if (catalogoEfectivo && !catalogoEfectivo.indices[item.indiceId]) {
        return { ok: false, mensaje: `El índice «${item.indiceId}» de «${item.nombre}» no existe en el catálogo actual.` };
      }

      let montoStr;
      let cuotas;
      let fechaPrimeraCuota;
      let periodicidad = item.periodicidad || "MENSUAL";
      let cuotasPersonalizadas = [];

      if (modoCronograma === ModoCronograma.PERSONALIZADO) {
        if (!esClaveDiariaValida(item.fechaBase)) {
          return { ok: false, mensaje: `Fecha base inválida en «${item.nombre}».` };
        }
        if (!Array.isArray(item.cuotasPersonalizadas) || item.cuotasPersonalizadas.length === 0) {
          return { ok: false, mensaje: `El contrato personalizado «${item.nombre}» no tiene hitos.` };
        }
        const idsHitos = new Set();
        let sumaBase = Decimal.ZERO;
        for (let hi = 0; hi < item.cuotasPersonalizadas.length; hi++) {
          const h = item.cuotasPersonalizadas[hi];
          const hId = String(h?.id ?? "").trim();
          if (!hId || idsHitos.has(hId)) {
            return { ok: false, mensaje: `ID de hito inválido o duplicado en «${item.nombre}».` };
          }
          idsHitos.add(hId);
          if (!esClaveDiariaValida(h.fecha) || h.fecha < item.fechaBase) {
            return { ok: false, mensaje: `Fecha inválida en hito «${h.codigo || hId}» de «${item.nombre}».` };
          }
          const fBl = h.fechaBaseline ? String(h.fechaBaseline).trim() : null;
          if (fBl && !esClaveDiariaValida(fBl)) {
            return { ok: false, mensaje: `Fecha baseline inválida en hito «${h.codigo || hId}» de «${item.nombre}».` };
          }
          let mH;
          try {
            mH = Decimal.parse(h.montoBase);
          } catch {
            return { ok: false, mensaje: `Monto base inválido en hito «${h.codigo || hId}» de «${item.nombre}».` };
          }
          if (!mH.isPositive()) {
            return { ok: false, mensaje: `El monto base del hito «${h.codigo || hId}» debe ser > 0.` };
          }
          sumaBase = sumaBase.add(mH);
          cuotasPersonalizadas.push({
            id: hId,
            codigo: String(h.codigo ?? "").trim(),
            etiqueta: String(h.etiqueta ?? "").trim(),
            fecha: h.fecha,
            fechaBaseline: fBl,
            montoBase: mH.toPlainString(),
            esEstimada: Boolean(h.esEstimada),
            pctAvanceOrigen: typeof h.pctAvanceOrigen === "number" && Number.isFinite(h.pctAvanceOrigen)
              ? h.pctAvanceOrigen
              : null,
          });
        }
        cuotasPersonalizadas = ordenarHitosPersonalizados(cuotasPersonalizadas);
        montoStr = sumaBase.setScale(ESCALA_MONTO).toPlainString();
        cuotas = cuotasPersonalizadas.length;
        fechaPrimeraCuota = cuotasPersonalizadas[0].fecha;
        if (!Periodicidad[periodicidad]) periodicidad = "MENSUAL";
      } else {
        let monto;
        try {
          monto = Decimal.parse(item.montoTotal);
        } catch {
          return { ok: false, mensaje: `Monto total inválido en «${item.nombre}».` };
        }
        if (!monto.isPositive()) {
          return { ok: false, mensaje: `El monto total de «${item.nombre}» debe ser mayor que cero.` };
        }
        cuotas = Number(item.cantidadCuotas);
        if (!Number.isInteger(cuotas) || cuotas < 1 || cuotas > 360) {
          return { ok: false, mensaje: `Cantidad de cuotas inválida en «${item.nombre}».` };
        }
        if (!esClaveDiariaValida(item.fechaBase) || !esClaveDiariaValida(item.fechaPrimeraCuota) || item.fechaPrimeraCuota < item.fechaBase) {
          return { ok: false, mensaje: `Fechas inválidas en «${item.nombre}».` };
        }
        if (!Periodicidad[periodicidad]) {
          return { ok: false, mensaje: `Periodicidad inválida en «${item.nombre}».` };
        }
        montoStr = monto.toPlainString();
        fechaPrimeraCuota = item.fechaPrimeraCuota;
      }

      const rez = normalizarRezago(item.rezago || {});
      const montosFact = {};
      const regs = {};

      if (modoCronograma === ModoCronograma.PERSONALIZADO) {
        const idsSet = new Set(cuotasPersonalizadas.map((h) => h.id));
        for (const [k, v] of Object.entries(item.montosFacturados || {})) {
          if (idsSet.has(String(k)) && v != null && String(v).trim() !== "") {
            const dec = Decimal.parse(v);
            if (!dec.isNegative()) montosFact[String(k)] = dec.toPlainString();
          }
        }
        for (const [k, r] of Object.entries(item.registrosCuotas || {})) {
          if (idsSet.has(String(k)) && r && typeof r === "object") {
            const est = r.estado && EstadoCuotaManual[r.estado] ? r.estado : null;
            let mReal = null;
            if (r.montoReal != null && String(r.montoReal).trim() !== "") {
              const dec = Decimal.parse(r.montoReal);
              if (!dec.isNegative()) mReal = dec.toPlainString();
            }
            const nota = typeof r.nota === "string" ? r.nota.slice(0, 180) : "";
            regs[String(k)] = { estado: est, montoReal: mReal, nota };
            if (mReal != null) montosFact[String(k)] = mReal;
          }
        }
      } else {
        for (const [k, v] of Object.entries(item.montosFacturados || {})) {
          const n = parseInt(k, 10);
          if (n >= 1 && n <= cuotas && v != null && String(v).trim() !== "") {
            const dec = Decimal.parse(v);
            if (!dec.isNegative()) montosFact[n] = dec.toPlainString();
          }
        }
        for (const [k, r] of Object.entries(item.registrosCuotas || {})) {
          const n = parseInt(k, 10);
          if (n >= 1 && n <= cuotas && r && typeof r === "object") {
            const est = r.estado && EstadoCuotaManual[r.estado] ? r.estado : null;
            let mReal = null;
            if (r.montoReal != null && String(r.montoReal).trim() !== "") {
              const dec = Decimal.parse(r.montoReal);
              if (!dec.isNegative()) mReal = dec.toPlainString();
            }
            const nota = typeof r.nota === "string" ? r.nota.slice(0, 180) : "";
            regs[n] = { estado: est, montoReal: mReal, nota };
            if (mReal != null) montosFact[n] = mReal;
          }
        }
      }

      const rezagosCompImp = {};
      if (item.rezagosComparacion && typeof item.rezagosComparacion === "object") {
        for (const [k, r] of Object.entries(item.rezagosComparacion)) {
          if (!r || typeof r !== "object") continue;
          const nr = normalizarRezago(r);
          rezagosCompImp[String(k)] = { meses: nr.meses, dias: nr.dias, diasHabiles: nr.diasHabiles, modo: nr.modo };
        }
      }

      importados.push({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `imp-${Date.now()}-${i}`,
        nombre: item.nombre.trim(),
        modoCronograma,
        usarFechaBaseline: modoCronograma === ModoCronograma.PERSONALIZADO ? Boolean(item.usarFechaBaseline) : false,
        cuotasPersonalizadas,
        montoTotal: montoStr,
        cantidadCuotas: cuotas,
        fechaBase: item.fechaBase,
        fechaPrimeraCuota,
        periodicidad,
        indiceId: item.indiceId,
        rezago: { meses: rez.meses, dias: rez.dias, diasHabiles: rez.diasHabiles, modo: rez.modo },
        indicesComparacion: Array.isArray(item.indicesComparacion) ? item.indicesComparacion.filter((x) => typeof x === "string") : [],
        ...(Object.keys(rezagosCompImp).length > 0 ? { rezagosComparacion: rezagosCompImp } : {}),
        archivado: Boolean(item.archivado),
        montosFacturados: montosFact,
        registrosCuotas: regs,
      });
    }

    const idsActuales = new Set(actuales.map((c) => c.id));
    const nuevos = importados.filter((c) => !idsActuales.has(c.id));
    const existentes = importados.filter((c) => idsActuales.has(c.id));

    return {
      ok: true,
      importados,
      nuevos,
      existentes,
      indicesPropiosImportados,
      indicesPropiosNuevos,
      indicesPropiosExistentes,
      exportado: typeof raw?.exportado === "string" ? raw.exportado : null,
    };
  } catch {
    return { ok: false, mensaje: "No se pudo leer el archivo JSON. Verificá que no esté dañado." };
  }
}

/** Aplica la importación según estrategia: "solo_nuevos" o "actualizar_existentes". */
export function aplicarImportacionCartera(
  actuales,
  importados,
  estrategia = "solo_nuevos",
  indicesPropiosActuales = [],
  indicesPropiosImportados = [],
) {
  const mapa = new Map(actuales.map((c) => [c.id, c]));
  let agregados = 0;
  let actualizados = 0;
  let omitidos = 0;
  for (const c of importados) {
    if (mapa.has(c.id)) {
      if (estrategia === "actualizar_existentes") {
        mapa.set(c.id, c);
        actualizados += 1;
      } else {
        omitidos += 1;
      }
    } else {
      mapa.set(c.id, c);
      agregados += 1;
    }
  }

  const mapaProp = new Map((indicesPropiosActuales || []).map((p) => [p.id, p]));
  let indicesAgregados = 0;
  let indicesActualizados = 0;
  let indicesOmitidos = 0;
  for (const p of indicesPropiosImportados || []) {
    if (mapaProp.has(p.id)) {
      if (estrategia === "actualizar_existentes") {
        mapaProp.set(p.id, p);
        indicesActualizados += 1;
      } else {
        indicesOmitidos += 1;
      }
    } else if (mapaProp.size < MAX_INDICES_PROPIOS) {
      mapaProp.set(p.id, p);
      indicesAgregados += 1;
    } else {
      indicesOmitidos += 1;
    }
  }

  return {
    contratos: [...mapa.values()],
    agregados,
    actualizados,
    omitidos,
    indicesPropios: [...mapaProp.values()],
    indicesAgregados,
    indicesActualizados,
    indicesOmitidos,
  };
}
