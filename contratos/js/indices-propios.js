/**
 * Motor de Índices propios (máximo 5 por usuario) para Contratos al Día.
 * - Aritmética decimal exacta en Decimal (BigInt), escala interna 10, redondeo HALF_UP.
 * - Modos de carga: NIVEL (niveles acumulados > 0) y PCT_MENSUAL (% mensual compuesto).
 * - Empalme opcional desde cualquier índice oficial (mensual directo o diario mensualizado a cierre de mes).
 * - Integración limpia con el catálogo en memoria sin modificar `indices-contratos.json`.
 */

import { Decimal } from "./decimal.js";

const ESCALA_INTERNA_PROPIO = 10;
const ZONA_AR_PROPIO = "America/Argentina/Buenos_Aires";

export const MAX_INDICES_PROPIOS = 5;
export const MAX_MESES_INDICE_PROPIO = 60;
export const PREFIJO_INDICE_PROPIO = "propio_";

export const ModoCargaIndicePropio = Object.freeze({
  NIVEL: "NIVEL",
  PCT_MENSUAL: "PCT_MENSUAL",
});

export const REZAGO_INDICE_PROPIO_DEFECTO = Object.freeze({
  meses: 0,
  dias: 0,
  diasHabiles: false,
  modo: "ULTIMO_PUBLICADO",
});

const MENOS_CIEN = Decimal.parse("-100");
const RE_CLAVE_MENSUAL = /^\d{4}-\d{2}$/;

function esClaveMensualValida(clave) {
  if (typeof clave !== "string" || !RE_CLAVE_MENSUAL.test(clave)) return false;
  const m = Number(clave.slice(5, 7));
  return m >= 1 && m <= 12;
}

function hoyArgentina(fecha = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_AR_PROPIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(fecha);
  const y = partes.find((p) => p.type === "year").value;
  const m = partes.find((p) => p.type === "month").value;
  const d = partes.find((p) => p.type === "day").value;
  return `${y}-${m}-${d}`;
}

function parsearMontoEntrada(texto) {
  if (texto == null) return null;
  if (texto instanceof Decimal) return texto;
  const limpio = String(texto).trim().replace(/\s+/g, "");
  if (!limpio) return null;
  let norm = limpio;
  if (limpio.includes(",") && limpio.includes(".")) {
    norm = limpio.lastIndexOf(",") > limpio.lastIndexOf(".")
      ? limpio.replace(/\./g, "").replace(",", ".")
      : limpio.replace(/,/g, "");
  } else if (limpio.includes(",")) {
    norm = limpio.replace(",", ".");
  } else if (limpio.includes(".")) {
    const partes = limpio.split(".");
    const sonMiles = partes.length > 2 ||
      (partes.length === 2 && partes[1].length === 3 && partes[0].length >= 1 && partes[0].length <= 3);
    norm = sonMiles ? partes.join("") : limpio;
  }
  try {
    return Decimal.parse(norm);
  } catch {
    return null;
  }
}

/** Avanza un mes sobre una clave `YYYY-MM`. */
export function siguienteMesYM(ym) {
  if (!esClaveMensualValida(ym)) return hoyArgentina().slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const total = y * 12 + (m - 1) + 1;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
}

/** Genera un ID estable con prefijo `propio_` único respecto de [existentes]. */
export function generarIdIndicePropio(nombreCorto, existentes = []) {
  const baseSlug = String(nombreCorto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28) || "indice";

  const usados = new Set(existentes.map((x) => (typeof x === "string" ? x : x?.id)).filter(Boolean));
  let candidato = `${PREFIJO_INDICE_PROPIO}${baseSlug}`;
  let suf = 2;
  while (usados.has(candidato)) {
    candidato = `${PREFIJO_INDICE_PROPIO}${baseSlug}_${suf}`;
    suf += 1;
  }
  return candidato;
}

/** Verifica si se puede agregar un nuevo índice propio respetando el máximo de 5. */
export function validarLimiteIndicesPropios(existentes = [], editandoId = null) {
  if (editandoId && existentes.some((i) => i.id === editandoId)) {
    return { ok: true };
  }
  if (existentes.length >= MAX_INDICES_PROPIOS) {
    return {
      ok: false,
      mensaje: `Alcanzaste el límite máximo de ${MAX_INDICES_PROPIOS} índices propios. Eliminá o editá uno existente.`,
    };
  }
  return { ok: true };
}

/** Parsea un porcentaje mensual (admite signos negativos, coma o punto decimal y símbolo `%`). */
export function parsearPorcentajeEntrada(texto) {
  if (texto == null) return null;
  if (texto instanceof Decimal) return texto;
  const limpio = String(texto)
    .replace(/%/g, "")
    .replace(/\u2212/g, "-")
    .replace(/\s+/g, "")
    .trim();
  if (!limpio) return null;
  const neg = limpio.startsWith("-");
  const sinSigno = limpio.replace(/^[+-]/, "");
  if (!sinSigno) return null;
  const mag = parsearMontoEntrada(sinSigno);
  if (!mag) return null;
  return neg ? mag.neg() : mag;
}

function ahoraIsoArgentina(ahora = new Date()) {
  const hora = new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONA_AR_PROPIO,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(ahora);
  return `${hoyArgentina(ahora)}T${hora}-03:00`;
}

/**
 * Empalma historia oficial desde [serieOrigen] hasta [hastaClave] (por defecto la última disponible),
 * tomando hasta [cantidadMeses] meses.
 * - Si [serieOrigen] es MENSUAL, copia sus valores exactos hasta `hastaClave`.
 * - Si [serieOrigen] es DIARIO, mensualiza tomando el último valor publicado de cada mes calendario.
 */
export function empalmarDesdeIndice(serieOrigen, hastaClave = null, cantidadMeses = 12) {
  if (!serieOrigen || !serieOrigen.valores || !Array.isArray(serieOrigen.clavesOrdenadas) || serieOrigen.clavesOrdenadas.length === 0) {
    return { ok: false, mensaje: "El índice de origen no tiene datos disponibles para empalmar." };
  }
  const cant = Math.max(1, Math.min(MAX_MESES_INDICE_PROPIO, Number.parseInt(String(cantidadMeses), 10) || 12));

  if (serieOrigen.frecuencia === "MENSUAL") {
    const limite = hastaClave && esClaveMensualValida(hastaClave)
      ? hastaClave
      : serieOrigen.ultimaClave;
    const elegibles = serieOrigen.clavesOrdenadas.filter((k) => k <= limite);
    if (elegibles.length === 0) {
      return { ok: false, mensaje: `No hay datos de ${serieOrigen.nombre} hasta ${limite}.` };
    }
    const seleccion = elegibles.slice(-cant);
    const valoresEmpalmados = {};
    for (const k of seleccion) {
      valoresEmpalmados[k] = Decimal.parse(serieOrigen.valores[k]).toPlainString();
    }
    const ultima = seleccion[seleccion.length - 1];
    return {
      ok: true,
      empalmadoDesde: { indiceId: serieOrigen.id, hastaClave: ultima },
      valoresEmpalmados,
      baseNivel: valoresEmpalmados[ultima],
      cantidadCopiada: seleccion.length,
      fueMensualizado: false,
      aviso: null,
    };
  }

  // Serie DIARIA: agrupar por YYYY-MM conservando el último valor publicado de cada mes calendario
  const cierrePorMes = new Map();
  for (const claveDia of serieOrigen.clavesOrdenadas) {
    const ym = claveDia.slice(0, 7);
    if (!esClaveMensualValida(ym)) continue;
    cierrePorMes.set(ym, Decimal.parse(serieOrigen.valores[claveDia]).toPlainString());
  }
  const mesesOrdenados = [...cierrePorMes.keys()].sort();
  if (mesesOrdenados.length === 0) {
    return { ok: false, mensaje: `No se pudieron mensualizar los datos de ${serieOrigen.nombre}.` };
  }
  const limiteYM = hastaClave
    ? (esClaveMensualValida(hastaClave) ? hastaClave : hastaClave.slice(0, 7))
    : mesesOrdenados[mesesOrdenados.length - 1];
  const elegibles = mesesOrdenados.filter((ym) => ym <= limiteYM);
  if (elegibles.length === 0) {
    return { ok: false, mensaje: `No hay datos de ${serieOrigen.nombre} hasta ${limiteYM}.` };
  }
  const seleccion = elegibles.slice(-cant);
  const valoresEmpalmados = {};
  for (const ym of seleccion) {
    valoresEmpalmados[ym] = cierrePorMes.get(ym);
  }
  const ultima = seleccion[seleccion.length - 1];
  return {
    ok: true,
    empalmadoDesde: { indiceId: serieOrigen.id, hastaClave: ultima },
    valoresEmpalmados,
    baseNivel: valoresEmpalmados[ultima],
    cantidadCopiada: seleccion.length,
    fueMensualizado: true,
    aviso: `Se mensualizó ${serieOrigen.nombre} (diario) tomando el último valor publicado de cada mes calendario.`,
  };
}

/**
 * Valida y compila un índice propio en niveles exactos (`Decimal`, escala interna 10).
 * Devuelve `{ ok: true, indice }` o `{ ok: false, mensaje, errores }`.
 */
export function compilarIndicePropio(borrador, catalogoOficial = null, existentes = []) {
  const errores = {};
  const nombreCorto = String(borrador?.nombreCorto ?? "").replace(/\s+/g, " ").trim();
  if (!nombreCorto) {
    errores.nombreCorto = "Ingresá un nombre corto (ej. INF-PROY o SAL-27).";
  } else if (nombreCorto.length > 20) {
    errores.nombreCorto = "El nombre corto puede tener hasta 20 caracteres.";
  } else if (/[\r\n\t<>]/.test(nombreCorto)) {
    errores.nombreCorto = "El nombre corto contiene caracteres no permitidos.";
  }

  const descripcion = String(borrador?.descripcion ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  const modoCarga = borrador?.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL
    ? ModoCargaIndicePropio.PCT_MENSUAL
    : borrador?.modoCarga === ModoCargaIndicePropio.NIVEL
      ? ModoCargaIndicePropio.NIVEL
      : null;
  if (!modoCarga) {
    errores.modoCarga = "Elegí un modo de carga válido (NIVEL o PCT_MENSUAL).";
  }

  let empalmadoDesde = null;
  if (borrador?.empalmadoDesde && typeof borrador.empalmadoDesde === "object") {
    const srcId = String(borrador.empalmadoDesde.indiceId ?? "").trim();
    const hasta = String(borrador.empalmadoDesde.hastaClave ?? "").trim();
    if (!srcId || !esClaveMensualValida(hasta)) {
      errores.empalme = "Los datos del empalme (índice de origen y mes límite) son inválidos.";
    } else {
      empalmadoDesde = { indiceId: srcId, hastaClave: hasta };
    }
  }

  // Recoger valores históricos empalmados (para PCT_MENSUAL sin bloquear los 60 meses de entrada)
  const historicosEmpalme = {};
  if (empalmadoDesde && modoCarga === ModoCargaIndicePropio.PCT_MENSUAL) {
    const fuenteHist = borrador.valoresEmpalmados || borrador.valores || null;
    if (fuenteHist && typeof fuenteHist === "object") {
      for (const [k, v] of Object.entries(fuenteHist)) {
        if (esClaveMensualValida(k) && k <= empalmadoDesde.hastaClave) {
          try {
            const dec = Decimal.parse(v);
            if (dec.isPositive()) historicosEmpalme[k] = dec.toPlainString();
          } catch {
            // ignorar
          }
        }
      }
    }
    if (Object.keys(historicosEmpalme).length === 0 && catalogoOficial?.indices?.[empalmadoDesde.indiceId]) {
      const emp = empalmarDesdeIndice(catalogoOficial.indices[empalmadoDesde.indiceId], empalmadoDesde.hastaClave, 12);
      if (emp.ok) Object.assign(historicosEmpalme, emp.valoresEmpalmados);
    }
  }

  // Validar entradas del usuario (1..60 claves YYYY-MM)
  const entradaRaw = borrador?.valoresEntrada;
  if (!entradaRaw || typeof entradaRaw !== "object" || Array.isArray(entradaRaw)) {
    errores.valoresEntrada = "Cargá al menos 1 mes en el índice propio.";
  }

  const clavesEntrada = entradaRaw && typeof entradaRaw === "object" && !Array.isArray(entradaRaw)
    ? Object.keys(entradaRaw).sort()
    : [];

  if (clavesEntrada.length < 1) {
    errores.valoresEntrada = "Cargá al menos 1 mes en el índice propio.";
  } else if (clavesEntrada.length > MAX_MESES_INDICE_PROPIO) {
    errores.valoresEntrada = `Podés cargar hasta ${MAX_MESES_INDICE_PROPIO} meses por índice propio (tenés ${clavesEntrada.length}).`;
  }

  const valoresEntrada = {};
  const valoresCompilados = {};
  let baseNivelStr = null;

  if (!errores.modoCarga && !errores.valoresEntrada) {
    if (modoCarga === ModoCargaIndicePropio.NIVEL) {
      for (const ym of clavesEntrada) {
        if (!esClaveMensualValida(ym)) {
          errores.valoresEntrada = `La clave «${ym}» no tiene formato AAAA-MM válido.`;
          break;
        }
        const dec = parsearMontoEntrada(entradaRaw[ym]);
        if (!dec || !dec.isPositive()) {
          errores.valoresEntrada = `El valor del mes ${ym} debe ser un número mayor que cero.`;
          break;
        }
        const plain = dec.toPlainString();
        valoresEntrada[ym] = plain;
        valoresCompilados[ym] = plain;
      }
    } else {
      // Modo PCT_MENSUAL: baseNivel default "100" o último nivel del empalme
      const baseCruda = empalmadoDesde && historicosEmpalme[empalmadoDesde.hastaClave]
        ? historicosEmpalme[empalmadoDesde.hastaClave]
        : (borrador.baseNivel != null && String(borrador.baseNivel).trim() !== ""
          ? borrador.baseNivel
          : "100");
      const baseDec = parsearMontoEntrada(baseCruda);
      if (!baseDec || !baseDec.isPositive()) {
        errores.baseNivel = "El nivel base debe ser un número mayor que cero (por defecto 100).";
      } else {
        baseNivelStr = baseDec.toPlainString();
        // Incorporar primero la historia empalmada (claves <= hastaClave)
        for (const [k, v] of Object.entries(historicosEmpalme)) {
          valoresCompilados[k] = v;
        }
        let nivelAnterior = baseDec;
        for (const ym of clavesEntrada) {
          if (!esClaveMensualValida(ym)) {
            errores.valoresEntrada = `La clave «${ym}» no tiene formato AAAA-MM válido.`;
            break;
          }
          if (empalmadoDesde && ym <= empalmadoDesde.hastaClave) {
            errores.valoresEntrada = `El mes proyectado ${ym} debe ser posterior al cierre del empalme (${empalmadoDesde.hastaClave}).`;
            break;
          }
          const pct = parsearPorcentajeEntrada(entradaRaw[ym]);
          if (!pct) {
            errores.valoresEntrada = `El porcentaje del mes ${ym} no es válido.`;
            break;
          }
          if (pct.cmp(MENOS_CIEN) <= 0) {
            errores.valoresEntrada = `El porcentaje del mes ${ym} debe ser mayor que -100%.`;
            break;
          }
          valoresEntrada[ym] = pct.toPlainString();
          const factor = Decimal.ONE.add(pct.div(Decimal.HUNDRED, ESCALA_INTERNA_PROPIO));
          nivelAnterior = nivelAnterior.mul(factor).setScale(ESCALA_INTERNA_PROPIO);
          valoresCompilados[ym] = nivelAnterior.toFixedString(ESCALA_INTERNA_PROPIO);
        }
      }
    }
  }

  // Validar ID y límite de 5 índices propios
  const idExistente = typeof borrador?.id === "string" && borrador.id.trim().startsWith(PREFIJO_INDICE_PROPIO)
    ? borrador.id.trim()
    : null;
  const checkLimite = validarLimiteIndicesPropios(existentes, idExistente);
  if (!checkLimite.ok) {
    errores.limite = checkLimite.mensaje;
  }

  if (Object.keys(errores).length > 0) {
    const mensaje = Object.values(errores)[0];
    return { ok: false, mensaje, errores };
  }

  const idFinal = idExistente || generarIdIndicePropio(nombreCorto, existentes);

  return {
    ok: true,
    indice: {
      id: idFinal,
      nombreCorto,
      descripcion,
      frecuencia: "MENSUAL",
      modoCarga,
      baseNivel: modoCarga === ModoCargaIndicePropio.PCT_MENSUAL ? baseNivelStr : null,
      empalmadoDesde,
      valoresEntrada,
      valores: valoresCompilados,
      actualizado: typeof borrador?.actualizado === "string" && borrador.actualizado.trim()
        ? borrador.actualizado
        : ahoraIsoArgentina(),
    },
  };
}

/**
 * Construye el catálogo efectivo combinando [catalogoOficial] con [indicesPropios]
 * sin mutar el catálogo oficial ni modificar `indices-contratos.json`.
 */
export function construirCatalogoEfectivo(catalogoOficial, indicesPropios = []) {
  if (!catalogoOficial || !catalogoOficial.indices) return catalogoOficial;
  const indices = { ...catalogoOficial.indices };

  for (const raw of indicesPropios || []) {
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id.startsWith(PREFIJO_INDICE_PROPIO)) {
      continue;
    }
    const valsRaw = raw.valores;
    if (!valsRaw || typeof valsRaw !== "object") continue;

    const valoresDec = {};
    let valido = true;
    for (const [k, v] of Object.entries(valsRaw)) {
      if (!esClaveMensualValida(k)) {
        valido = false;
        break;
      }
      try {
        const dec = Decimal.parse(v);
        if (!dec.isPositive()) {
          valido = false;
          break;
        }
        valoresDec[k] = dec;
      } catch {
        valido = false;
        break;
      }
    }
    const clavesOrdenadas = Object.keys(valoresDec).sort();
    if (!valido || clavesOrdenadas.length === 0) continue;

    const desc = typeof raw.descripcion === "string" ? raw.descripcion.trim() : "";
    indices[raw.id] = {
      id: raw.id,
      nombre: raw.nombreCorto || raw.id,
      frecuencia: "MENSUAL",
      fuente: desc ? `Índice propio · ${desc}` : "Índice propio",
      descripcion: desc,
      esPropio: true,
      modoCarga: raw.modoCarga || ModoCargaIndicePropio.NIVEL,
      empalmadoDesde: raw.empalmadoDesde || null,
      valores: valoresDec,
      clavesOrdenadas,
      primeraClave: clavesOrdenadas[0],
      ultimaClave: clavesOrdenadas[clavesOrdenadas.length - 1],
    };
  }

  return {
    ...catalogoOficial,
    indices,
  };
}

/** Genera `cantidad` meses consecutivos con el mismo valor (ej. repetir `2,5%` por 12 meses). */
export function generarAutocompletarMeses(mesInicio, cantidad, valorTexto) {
  if (!esClaveMensualValida(mesInicio)) {
    return { ok: false, mensaje: "Ingresá un mes de inicio válido (AAAA-MM)." };
  }
  const cant = Number.parseInt(String(cantidad), 10);
  if (!Number.isInteger(cant) || cant < 1 || cant > MAX_MESES_INDICE_PROPIO) {
    return { ok: false, mensaje: `La cantidad de meses debe estar entre 1 y ${MAX_MESES_INDICE_PROPIO}.` };
  }
  const val = String(valorTexto ?? "").trim();
  if (!val) {
    return { ok: false, mensaje: "Ingresá el valor a repetir." };
  }
  const entradas = [];
  let cursor = mesInicio;
  for (let i = 0; i < cant; i++) {
    entradas.push({ clave: cursor, valor: val });
    cursor = siguienteMesYM(cursor);
  }
  return { ok: true, entradas };
}

function normalizarClaveMesPegada(raw) {
  const s = String(raw ?? "").trim();
  if (esClaveMensualValida(s)) return s;
  // Aceptar MM/AAAA o MM-AAAA
  const m = /^(\d{1,2})[/-](\d{4})$/.exec(s);
  if (m) {
    const ym = `${m[2]}-${m[1].padStart(2, "0")}`;
    return esClaveMensualValida(ym) ? ym : null;
  }
  // Aceptar AAAA-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ym = s.slice(0, 7);
    return esClaveMensualValida(ym) ? ym : null;
  }
  return null;
}

/**
 * Parsea texto pegado desde Excel/CSV:
 * - Dos columnas (`AAAA-MM<tab>valor` o `AAAA-MM;valor` o `MM/AAAA<tab>valor`)
 * - Una columna de valores consecutivos comenzando desde [mesInicioConsecutivo].
 */
export function parsearPegadoMensual(texto, mesInicioConsecutivo, modoCarga = ModoCargaIndicePropio.NIVEL) {
  const lineas = String(texto ?? "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lineas.length === 0) {
    return { ok: false, mensaje: "Pegá al menos una fila con datos." };
  }

  const entradas = [];
  let cursor = esClaveMensualValida(mesInicioConsecutivo)
    ? mesInicioConsecutivo
    : hoyArgentina().slice(0, 7);

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    const partes = linea.includes("\t")
      ? linea.split("\t")
      : linea.includes(";")
        ? linea.split(";")
        : null;

    if (partes && partes.length >= 2) {
      const clave = normalizarClaveMesPegada(partes[0]);
      const rawVal = partes[1].trim();
      // Ignorar fila de encabezado si es la primera
      if (!clave && i === 0) continue;
      if (!clave) {
        return { ok: false, mensaje: `Fila ${i + 1}: mes inválido («${partes[0].trim()}»). Usá AAAA-MM o MM/AAAA.` };
      }
      const parsed = modoCarga === ModoCargaIndicePropio.PCT_MENSUAL
        ? parsearPorcentajeEntrada(rawVal)
        : parsearMontoEntrada(rawVal);
      if (!parsed) {
        return { ok: false, mensaje: `Fila ${i + 1}: valor numérico inválido («${rawVal}»).` };
      }
      entradas.push({ clave, valor: parsed.toPlainString() });
      cursor = siguienteMesYM(clave);
    } else {
      const parsed = modoCarga === ModoCargaIndicePropio.PCT_MENSUAL
        ? parsearPorcentajeEntrada(linea)
        : parsearMontoEntrada(linea);
      if (!parsed) {
        if (i === 0) continue; // encabezado de 1 columna
        return { ok: false, mensaje: `Fila ${i + 1}: valor numérico inválido («${linea}»).` };
      }
      entradas.push({ clave: cursor, valor: parsed.toPlainString() });
      cursor = siguienteMesYM(cursor);
    }
  }

  if (entradas.length === 0) {
    return { ok: false, mensaje: "No se encontraron valores válidos en el texto pegado." };
  }
  return { ok: true, entradas };
}

/**
 * Verifica si un índice propio puede eliminarse de forma segura:
 * - Bloquea si algún contrato (vigente, finalizado o archivado) lo usa como `indiceId`.
 * - Si solo aparece en `indicesComparacion`, permite borrarlo avisando cuáles se limpiarán.
 */
export function verificarBorradoIndicePropio(indiceId, contratos = []) {
  const contratosPactados = [];
  const contratosComparados = [];

  for (const c of contratos || []) {
    if (!c) continue;
    if (c.indiceId === indiceId) {
      contratosPactados.push({ id: c.id, nombre: c.nombre || "Contrato sin nombre", archivado: Boolean(c.archivado) });
    } else if (Array.isArray(c.indicesComparacion) && c.indicesComparacion.includes(indiceId)) {
      contratosComparados.push({ id: c.id, nombre: c.nombre || "Contrato sin nombre", archivado: Boolean(c.archivado) });
    }
  }

  if (contratosPactados.length > 0) {
    const nombres = contratosPactados
      .map((c) => (c.archivado ? `${c.nombre} (archivado)` : c.nombre))
      .join(", ");
    return {
      puedeBorrar: false,
      contratosPactados,
      contratosComparados,
      mensaje: `No podés eliminar este índice porque es el índice pactado de: ${nombres}. Cambiá el índice en esos contratos primero.`,
    };
  }

  return {
    puedeBorrar: true,
    contratosPactados: [],
    contratosComparados,
    mensaje: contratosComparados.length > 0
      ? `Se quitará automáticamente de la comparativa de ${contratosComparados.length} contrato(s).`
      : null,
  };
}

/** Quita [indiceId] de `indicesComparacion` y `rezagosComparacion` de todos los contratos. */
export function quitarIndicePropioDeComparaciones(indiceId, contratos = []) {
  return (contratos || []).map((c) => {
    const tieneComp = Array.isArray(c.indicesComparacion) && c.indicesComparacion.includes(indiceId);
    const tieneRez = c.rezagosComparacion && Object.prototype.hasOwnProperty.call(c.rezagosComparacion, indiceId);
    if (!tieneComp && !tieneRez) return c;
    const nuevaComp = (c.indicesComparacion || []).filter((id) => id !== indiceId);
    let nuevosRez = c.rezagosComparacion;
    if (tieneRez) {
      nuevosRez = { ...c.rezagosComparacion };
      delete nuevosRez[indiceId];
    }
    return {
      ...c,
      indicesComparacion: nuevaComp,
      ...(nuevosRez ? { rezagosComparacion: nuevosRez } : {}),
    };
  });
}
