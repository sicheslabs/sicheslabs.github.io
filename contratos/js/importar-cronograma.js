/**
 * Importadores de cronogramas de cobro personalizados (no equidistantes):
 * - Gantt (JSON): extraerHitosGanttJson(texto, filtroPrefijo = "COBRO")
 * - Excel (.xlsx) y CSV (.csv): parsearCsvTexto, mapearFilasCronograma, importarArchivoExcelOCsv
 * - Generador de plantilla CSV UTF-8 lista para descargar.
 */

import { Decimal } from "./decimal.js";
import {
  EstadoCuotaManual,
  esClaveDiariaValida,
  parsearMontoEntrada,
} from "./contratos.js";
import { leerPrimeraHojaXlsx } from "./xlsx-lector.js";

// --- Normalización de textos, fechas y hashes deterministas ---

function normalizarClaveEncabezado(raw) {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function hashCorto(texto) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36).slice(0, 6);
}

/** Convierte un serial numérico de fecha de Excel (sistema 1900) a YYYY-MM-DD. */
export function serialExcelAFechaIso(serial) {
  const num = typeof serial === "number" ? serial : Number(String(serial).trim());
  if (!Number.isFinite(num) || num < 20000 || num > 100000) return null;
  const dias = Math.floor(num);
  const ms = Date.UTC(1899, 11, 30) + dias * 86_400_000;
  const d = new Date(ms);
  const iso = `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  return esClaveDiariaValida(iso) ? iso : null;
}

/** Normaliza fecha desde YYYY-MM-DD, ISO con hora, DD/MM/YYYY o serial Excel a YYYY-MM-DD. */
export function normalizarFechaImportada(valor) {
  if (valor == null) return null;
  if (typeof valor === "number") return serialExcelAFechaIso(valor);
  const s = String(valor).trim();
  if (!s) return null;

  // YYYY-MM-DD o ISO con hora
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const iso = s.slice(0, 10);
    return esClaveDiariaValida(iso) ? iso : null;
  }

  // DD/MM/YYYY o DD-MM-YYYY
  const mLat = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (mLat) {
    const dd = mLat[1].padStart(2, "0");
    const mm = mLat[2].padStart(2, "0");
    const yyyy = mLat[3];
    const iso = `${yyyy}-${mm}-${dd}`;
    return esClaveDiariaValida(iso) ? iso : null;
  }

  // Serial Excel guardado como string numérico puro (ej. "46246" o "46246.0")
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    return serialExcelAFechaIso(Number(s));
  }

  return null;
}

function parsearMontoCelda(valor) {
  if (valor == null) return null;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return null;
    try {
      return Decimal.parse(String(valor));
    } catch {
      return null;
    }
  }
  const limpio = String(valor)
    .replace(/[$ARSars\u00A0]/g, "")
    .trim();
  if (!limpio) return null;
  return parsearMontoEntrada(limpio);
}

function parsearBooleanoEstimada(valor) {
  if (typeof valor === "boolean") return valor;
  const s = String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  return s === "si" || s === "true" || s === "1" || s === "x";
}

function parsearEstadoCelda(valor) {
  const s = String(valor ?? "").trim().toUpperCase();
  if (s === EstadoCuotaManual.PENDIENTE || s === EstadoCuotaManual.FACTURADA || s === EstadoCuotaManual.PAGADA) {
    return s;
  }
  return null;
}

function ordenarHitos(hitos) {
  return [...hitos].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

// --- 1. Importador de Gantt (JSON) ---

function separarCodigoYDescripcion(nombre) {
  const texto = String(nombre ?? "").trim();
  const idx = texto.indexOf(" - ");
  if (idx > 0) {
    return {
      codigo: texto.slice(0, idx).trim(),
      etiqueta: texto.slice(idx + 3).trim(),
    };
  }
  return { codigo: "", etiqueta: texto };
}

/**
 * Extrae hitos de cobro desde un JSON de Gantt (`{ tasks: [{ uid, name, start, bl?: { s }, pct?, est? }] }`).
 * - Detecta fechaBaseSugerida desde `GC100` o tarea que contenga "INICIO DEL CONTRATO".
 * - Filtra tareas cuya descripción (o nombre) empiece con `filtroPrefijo` (default `"COBRO"`, case-insensitive).
 */
export function extraerHitosGanttJson(texto, filtroPrefijo = "COBRO") {
  let raw;
  try {
    raw = typeof texto === "string" ? JSON.parse(texto) : texto;
  } catch {
    return { ok: false, mensaje: "El archivo no es un JSON válido de Gantt." };
  }

  if (!raw || typeof raw !== "object" || !Array.isArray(raw.tasks)) {
    return { ok: false, mensaje: "El JSON de Gantt debe contener un arreglo «tasks»." };
  }
  if (raw.tasks.length === 0) {
    return { ok: false, mensaje: "El archivo de Gantt no contiene tareas." };
  }

  const prefijoNorm = String(filtroPrefijo ?? "COBRO").trim().toLowerCase();
  let fechaBaseSugerida = null;
  let tituloSugerido = typeof raw.name === "string" && raw.name.trim()
    ? raw.name.trim()
    : (typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : "");

  const hitos = [];
  const idsUsados = new Set();

  for (let i = 0; i < raw.tasks.length; i++) {
    const t = raw.tasks[i];
    if (!t || typeof t !== "object") continue;

    const nombre = String(t.name ?? "").trim();
    const { codigo, etiqueta } = separarCodigoYDescripcion(nombre);
    const fecha = normalizarFechaImportada(t.start);

    if (!tituloSugerido && i === 0 && nombre && !etiqueta.toLowerCase().startsWith(prefijoNorm)) {
      tituloSugerido = etiqueta || nombre;
    }

    // Detección de fecha base sugerida: GC100 o "INICIO DEL CONTRATO"
    const esInicioContrato = codigo.toUpperCase() === "GC100" ||
      nombre.toUpperCase().includes("INICIO DEL CONTRATO");
    if (esInicioContrato && fecha && !fechaBaseSugerida) {
      fechaBaseSugerida = fecha;
    }

    const coincidePrefijo = !prefijoNorm ||
      etiqueta.toLowerCase().startsWith(prefijoNorm) ||
      nombre.toLowerCase().startsWith(prefijoNorm);
    if (!coincidePrefijo) continue;

    if (!fecha) {
      return {
        ok: false,
        mensaje: `La tarea de Gantt «${nombre || `#${i + 1}`}» no tiene una fecha «start» válida.`,
      };
    }

    const uidRaw = t.uid != null && String(t.uid).trim() ? String(t.uid).trim() : `gantt-${i + 1}-${hashCorto(`${fecha}|${nombre}`)}`;
    if (idsUsados.has(uidRaw)) {
      return {
        ok: false,
        mensaje: `El archivo de Gantt tiene un identificador uid duplicado («${uidRaw}»).`,
      };
    }
    idsUsados.add(uidRaw);

    const fechaBaseline = t.bl && typeof t.bl === "object"
      ? normalizarFechaImportada(t.bl.s ?? t.bl.start)
      : normalizarFechaImportada(t.fechaBaseline ?? t.baseline);

    const montoCrudo = t.montoBase ?? t.monto_base ?? t.monto ?? t.cost;
    const montoDec = montoCrudo != null ? parsearMontoCelda(montoCrudo) : null;
    const pct = typeof t.pct === "number" && Number.isFinite(t.pct)
      ? t.pct
      : (typeof t.pct === "string" && t.pct.trim() !== "" && Number.isFinite(Number(t.pct)) ? Number(t.pct) : null);

    hitos.push({
      id: uidRaw,
      codigo,
      etiqueta: etiqueta || nombre,
      fecha,
      fechaBaseline: fechaBaseline || null,
      montoBase: montoDec && montoDec.isPositive() ? montoDec.toPlainString() : "",
      esEstimada: Boolean(t.est),
      pctAvanceOrigen: pct,
      estadoInicial: pct === 100 ? EstadoCuotaManual.PAGADA : null,
    });
  }

  if (hitos.length === 0) {
    return {
      ok: false,
      mensaje: `No se encontraron tareas que empiecen con «${filtroPrefijo}» en el JSON de Gantt.`,
    };
  }

  return {
    ok: true,
    fechaBaseSugerida,
    tituloSugerido,
    hitos: ordenarHitos(hitos),
  };
}

// --- 2. Parser CSV propio (detecta `;` o `,` y BOM UTF-8) ---

function detectarDelimitadorCsv(texto) {
  let enComillas = false;
  let puntosYComa = 0;
  let comas = 0;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (ch === '"') {
      enComillas = !enComillas;
    } else if (!enComillas && (ch === "\n" || ch === "\r")) {
      if (puntosYComa > 0 || comas > 0) break;
    } else if (!enComillas) {
      if (ch === ";") puntosYComa += 1;
      else if (ch === ",") comas += 1;
    }
  }
  return puntosYComa >= comas && puntosYComa > 0 ? ";" : ",";
}

export function parsearCsvTexto(textoOriginal) {
  const limpio = String(textoOriginal ?? "").replace(/^\uFEFF/, "");
  if (!limpio.trim()) return [];
  const sep = detectarDelimitadorCsv(limpio);

  const filas = [];
  let celdas = [];
  let campo = "";
  let enComillas = false;
  let filaNum = 1;
  let filaInicio = 1;

  for (let i = 0; i < limpio.length; i++) {
    const ch = limpio[i];
    if (enComillas) {
      if (ch === '"') {
        if (limpio[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else {
          enComillas = false;
        }
      } else {
        if (ch === "\n") filaNum += 1;
        campo += ch;
      }
    } else if (ch === '"') {
      enComillas = true;
    } else if (ch === sep) {
      celdas.push(campo);
      campo = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && limpio[i + 1] === "\n") i += 1;
      celdas.push(campo);
      filas.push({ fila: filaInicio, celdas });
      celdas = [];
      campo = "";
      filaNum += 1;
      filaInicio = filaNum;
    } else {
      campo += ch;
    }
  }

  if (campo.length > 0 || celdas.length > 0) {
    celdas.push(campo);
    filas.push({ fila: filaInicio, celdas });
  }

  return filas;
}

// --- 3. Mapeador común para Excel (.xlsx) y CSV (.csv) ---

const ALIAS_COLUMNAS = {
  fecha: ["fecha"],
  monto_base: ["monto_base", "monto", "importe", "valor_base"],
  id: ["id"],
  codigo: ["codigo", "cod", "hito"],
  etiqueta: ["etiqueta", "concepto", "descripcion", "detalle"],
  fecha_baseline: ["fecha_baseline", "baseline", "fecha_base_hito"],
  estimada: ["estimada", "es_estimada"],
  estado: ["estado"],
};

function normalizarEntradaFilas(filas) {
  if (!Array.isArray(filas)) return [];
  return filas.map((item, idx) => {
    if (Array.isArray(item)) return { fila: idx + 1, celdas: item };
    return { fila: item.fila ?? idx + 1, celdas: Array.isArray(item.celdas) ? item.celdas : [] };
  });
}

function esFilaVacia(celdas) {
  return celdas.every((c) => c == null || String(c).trim() === "");
}

function esFilaTotal(celdas, idxFecha, idxId) {
  const f = idxFecha >= 0 ? String(celdas[idxFecha] ?? "").trim() : "";
  const id = idxId >= 0 ? String(celdas[idxId] ?? "").trim() : "";
  if (f || id) return false;
  return celdas.some((c) => {
    const t = normalizarClaveEncabezado(c);
    return t === "total" || t === "total_base" || t === "subtotal" || t.startsWith("total_");
  });
}

/**
 * Mapea y valida filas de Excel o CSV al formato de hitos de cronograma personalizado.
 * - Exige columnas obligatorias `fecha` y `monto_base` (con alias).
 * - Ignora filas vacías y filas resumen tipo `TOTAL BASE`.
 * - Rechaza con detalle `{ fila, campo, mensaje }` ante fecha inválida, monto <= 0 o id duplicado.
 */
export function mapearFilasCronograma(filasEntrada) {
  const filas = normalizarEntradaFilas(filasEntrada).filter((f) => !esFilaVacia(f.celdas));
  if (filas.length === 0) {
    return {
      ok: false,
      errores: [{ fila: 1, campo: "archivo", mensaje: "El archivo está vacío." }],
      mensaje: "El archivo está vacío.",
    };
  }

  const encabezado = filas[0];
  const headersNorm = encabezado.celdas.map(normalizarClaveEncabezado);

  const colIdx = {};
  for (const [canon, aliases] of Object.entries(ALIAS_COLUMNAS)) {
    colIdx[canon] = headersNorm.findIndex((h) => aliases.includes(h));
  }

  const errores = [];
  if (colIdx.fecha < 0) {
    errores.push({
      fila: encabezado.fila,
      campo: "fecha",
      mensaje: "Falta la columna obligatoria «fecha».",
    });
  }
  if (colIdx.monto_base < 0) {
    errores.push({
      fila: encabezado.fila,
      campo: "monto_base",
      mensaje: "Falta la columna obligatoria «monto_base» (alias aceptados: monto, importe, valor_base).",
    });
  }
  if (errores.length > 0) {
    return {
      ok: false,
      errores,
      mensaje: errores.map((e) => e.mensaje).join(" "),
    };
  }

  const hitos = [];
  const estadosIniciales = {};
  const idsVistos = new Map();
  const advertencias = [];
  let totalBase = Decimal.ZERO;

  for (let i = 1; i < filas.length; i++) {
    const { fila, celdas } = filas[i];
    if (esFilaTotal(celdas, colIdx.fecha, colIdx.id)) {
      advertencias.push(`Fila ${fila} ignorada por ser una fila de totales.`);
      continue;
    }

    const rawFecha = celdas[colIdx.fecha];
    const rawMonto = celdas[colIdx.monto_base];
    const rawId = colIdx.id >= 0 ? celdas[colIdx.id] : "";
    const rawCodigo = colIdx.codigo >= 0 ? celdas[colIdx.codigo] : "";
    const rawEtiqueta = colIdx.etiqueta >= 0 ? celdas[colIdx.etiqueta] : "";
    const rawBaseline = colIdx.fecha_baseline >= 0 ? celdas[colIdx.fecha_baseline] : "";
    const rawEstimada = colIdx.estimada >= 0 ? celdas[colIdx.estimada] : "";
    const rawEstado = colIdx.estado >= 0 ? celdas[colIdx.estado] : "";

    const fecha = normalizarFechaImportada(rawFecha);
    if (!fecha) {
      errores.push({
        fila,
        campo: "fecha",
        mensaje: `Fila ${fila}: fecha inválida («${String(rawFecha ?? "").trim()}»). Usá AAAA-MM-DD o DD/MM/AAAA.`,
      });
    }

    const montoDec = parsearMontoCelda(rawMonto);
    if (!montoDec || !montoDec.isPositive()) {
      errores.push({
        fila,
        campo: "monto_base",
        mensaje: `Fila ${fila}: monto_base inválido o menor/igual a cero («${String(rawMonto ?? "").trim()}»).`,
      });
    }

    let fechaBaseline = null;
    if (rawBaseline != null && String(rawBaseline).trim() !== "") {
      fechaBaseline = normalizarFechaImportada(rawBaseline);
      if (!fechaBaseline) {
        errores.push({
          fila,
          campo: "fecha_baseline",
          mensaje: `Fila ${fila}: fecha_baseline inválida («${String(rawBaseline).trim()}»).`,
        });
      }
    }

    const codigo = String(rawCodigo ?? "").trim();
    const etiqueta = String(rawEtiqueta ?? "").trim();
    const idExplicito = String(rawId ?? "").trim();
    const idFinal = idExplicito || `imp-${fila}-${hashCorto(`${fecha || ""}|${codigo}|${etiqueta}|${montoDec ? montoDec.toPlainString() : ""}`)}`;

    if (idsVistos.has(idFinal)) {
      errores.push({
        fila,
        campo: "id",
        mensaje: `Fila ${fila}: el id «${idFinal}» está duplicado (ya apareció en la fila ${idsVistos.get(idFinal)}).`,
      });
    } else {
      idsVistos.set(idFinal, fila);
    }

    if (fecha && montoDec && montoDec.isPositive()) {
      const estadoInicial = parsearEstadoCelda(rawEstado);
      if (estadoInicial) estadosIniciales[idFinal] = estadoInicial;
      totalBase = totalBase.add(montoDec);
      hitos.push({
        id: idFinal,
        codigo,
        etiqueta,
        fecha,
        fechaBaseline,
        montoBase: montoDec.toPlainString(),
        esEstimada: parsearBooleanoEstimada(rawEstimada),
        pctAvanceOrigen: null,
        estadoInicial,
      });
    }
  }

  if (errores.length > 0) {
    return {
      ok: false,
      errores,
      mensaje: errores.slice(0, 3).map((e) => e.mensaje).join(" "),
    };
  }

  if (hitos.length === 0) {
    return {
      ok: false,
      errores: [{ fila: 2, campo: "archivo", mensaje: "No se encontraron hitos válidos en el archivo." }],
      mensaje: "No se encontraron hitos válidos en el archivo.",
    };
  }

  return {
    ok: true,
    hitos: ordenarHitos(hitos),
    estadosIniciales,
    totalBase: totalBase.setScale(2),
    advertencias,
  };
}

/** Excel en español guarda «CSV (delimitado por comas)» en Windows-1252; si no es UTF-8 válido, se lee así. */
function decodificarCsv(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Punto de entrada unificado para importar un archivo `.xlsx` o `.csv` desde navegador o Node. */
export async function importarArchivoExcelOCsv(nombreArchivo, contenido) {
  const lower = String(nombreArchivo ?? "").toLowerCase();
  try {
    if (lower.endsWith(".xlsx")) {
      const filas = await leerPrimeraHojaXlsx(contenido);
      return mapearFilasCronograma(filas);
    }
    const texto = typeof contenido === "string"
      ? contenido
      : decodificarCsv(contenido instanceof Uint8Array ? contenido : new Uint8Array(contenido));
    const filas = parsearCsvTexto(texto);
    return mapearFilasCronograma(filas);
  } catch (err) {
    const msg = err?.message || "No se pudo leer el archivo seleccionado.";
    return { ok: false, errores: [{ fila: 1, campo: "archivo", mensaje: msg }], mensaje: msg };
  }
}

/** Genera una plantilla CSV UTF-8 (con BOM y `;`) lista para abrir directo en Excel en español. */
export function generarPlantillaCsv() {
  const lineas = [
    "id;codigo;etiqueta;fecha;fecha_baseline;monto_base;estimada;estado",
    "10;A120;COBRO INICIO Y PLAN DE TRABAJO;2026-08-12;2026-08-12;1100000;NO;PAGADA",
    "80;F160;COBRO ENTREGA FINAL;2027-02-10;2027-01-20;2700000;SI;PENDIENTE",
  ];
  return `\uFEFF${lineas.join("\r\n")}\r\n`;
}
