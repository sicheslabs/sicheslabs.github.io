/**
 * Modelo único de informe de contrato y gráficos SVG comparativos (réplica de InformeContrato.kt).
 * Alimenta tanto la vista previa en pantalla como la impresión / "Guardar como PDF" del navegador.
 */

import { Decimal } from "./decimal.js";
import {
  Periodicidad,
  ResultadoRelativo,
  compararConIndices,
  estadoDeCuota,
  etiquetaRezago,
  fechaCorta,
  fechaLocal,
  formatoClaveIndice,
  formatoDiferenciaPct,
  formatoDiferenciaPesos,
  formatoNumero,
  formatoPesos,
  hoyArgentina,
  liquidarContrato,
} from "./contratos.js";

export const FUENTES_CONTRATOS = Object.freeze({
  INDEC: "https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31",
  DATOS_GOB: "https://datos.gob.ar/series/",
  BCRA: "https://www.bcra.gob.ar/estadisticas-indicadores/",
  BNA: "https://www.bna.com.ar/Personas",
  POLITICA_PRIVACIDAD: "https://sicheslabs.com/politica-de-privacidad.html",
  AVISO_INDEPENDIENTE:
    "Contratos al Día es una app independiente de Siches Labs. No es una app oficial y no " +
    "representa al INDEC, al BCRA, al Banco Nación ni a ningún otro organismo público.",
});

export const PALETA_COMPARATIVA_HEX = [
  "#2A9D8F", // Verde azulado (dólar)
  "#C78200", // Ámbar oscuro
  "#3B6EB5", // Azul acero
  "#B85042", // Terracota
  "#6C8E3E", // Oliva
  "#8E4A85", // Ciruela
  "#0F766E", // Petróleo
  "#B45309", // Cobre
  "#4F46E5", // Índigo
];

const COLOR_POR_INDICE = Object.freeze({
  bna_divisa_v: "#2A9D8F",
  bna_billete_v: "#0F766E",
  a3500: "#3B6EB5",
  uva: "#C78200",
  uvi: "#B45309",
  icl: "#B85042",
  cer: "#8E4A85",
  icc: "#6C8E3E",
  ipim: "#4F46E5",
  ipc: "#475569",
});

/** Devuelve un color estable y distinguible para cada índice alternativo en chips, curvas y PDF. */
export function colorIndiceComparativa(indiceId, indiceFallback = 0) {
  return COLOR_POR_INDICE[indiceId] || PALETA_COMPARATIVA_HEX[indiceFallback % PALETA_COMPARATIVA_HEX.length];
}

export function armarInformeContrato(
  catalogo,
  contrato,
  indicesAlternativos = [],
  fechaReferencia = hoyArgentina(),
  rezagosAlternativos = null,
) {
  const r = liquidarContrato(catalogo, contrato, fechaReferencia);
  if (!r.ok) return null;
  const crono = r.cronograma;

  const alternativosElegidos = indicesAlternativos.length > 0
    ? indicesAlternativos
    : (contrato.indicesComparacion && contrato.indicesComparacion.length > 0
      ? contrato.indicesComparacion
      : Object.keys(catalogo.indices).filter((id) => id !== contrato.indiceId).slice(0, 3));

  const compMapa = compararConIndices(
    catalogo,
    contrato,
    alternativosElegidos,
    fechaReferencia,
    rezagosAlternativos || contrato.rezagosComparacion || null,
  );
  const comparativasOk = Object.values(compMapa)
    .filter((x) => x.ok)
    .map((x) => x.comparativa);

  const esPersonalizado = crono.contrato.modoCronograma === "PERSONALIZADO";
  const perObj = Periodicidad[crono.contrato.periodicidad] || Periodicidad.MENSUAL;
  const emitido = `Emitido el ${fechaCorta(fechaReferencia)} · Índices actualizados al ${fechaLocal(catalogo.actualizado)}`;
  const rezagoTxt = etiquetaRezago(crono.contrato.rezago, crono.indice.frecuencia);
  const detalleModo = esPersonalizado
    ? `Cronograma personalizado (${crono.cuotas.length} hitos${crono.contrato.usarFechaBaseline ? " · índice por fecha baseline" : ""})`
    : `${contrato.cantidadCuotas} cuotas (${perObj.etiqueta.toLowerCase()}) · 1ª cuota: ${fechaCorta(contrato.fechaPrimeraCuota)}`;
  const meta =
    `Monto nominal: ${formatoPesos(crono.totalNominal)} · ${detalleModo} · Base: ${fechaCorta(contrato.fechaBase)} · ` +
    `Índice: ${crono.indice.nombre} (${rezagoTxt})`;

  const prox = crono.proximaCuota;
  const proxPagada = prox ? estadoDeCuota(prox, fechaReferencia).id === "PAGADA" : false;
  const mostrarEstimadaProx = Boolean(prox?.esEstimada) && !proxPagada;
  const nombreProx = prox && (prox.codigo || prox.etiqueta)
    ? `${prox.codigo ? `${prox.codigo} · ` : ""}${prox.etiqueta || `Hito ${prox.numero}`}`
    : (prox ? `Cuota ${prox.numero} de ${crono.cuotas.length}` : "");
  const proximaCuota = prox
    ? {
        titulo: `Próxima cuota a facturar (${nombreProx})`,
        monto: formatoPesos(prox.montoActualizado),
        detalle:
          `Vencimiento: ${fechaCorta(prox.fecha)} · Factor ×${formatoNumero(prox.coeficiente, 4)} ` +
          `(${formatoDiferenciaPct(prox.variacionAcumulada)}) · Índice usado: ${formatoClaveIndice(prox.lecturaIndice.claveAplicada)}` +
          (mostrarEstimadaProx ? " · Fecha estimada" : "") +
          (prox.esProvisoria ? " · Provisoria (último dato oficial disponible)" : ""),
        esProvisoria: prox.esProvisoria,
        esEstimada: Boolean(prox.esEstimada),
        mostrarFechaEstimada: mostrarEstimadaProx,
      }
    : {
        titulo: `Contrato finalizado (${crono.cuotas.length} cuotas)`,
        monto: formatoPesos(crono.totalActualizado),
        detalle: `Última cuota vencida el ${fechaCorta(crono.cuotas[crono.cuotas.length - 1].fecha)} (${formatoPesos(crono.cuotas[crono.cuotas.length - 1].montoActualizado)}).`,
        esProvisoria: crono.tieneCuotasProvisorias,
        esEstimada: false,
        mostrarFechaEstimada: false,
      };

  const cuotaRef = prox || crono.cuotas[crono.cuotas.length - 1];
  const tarjetas = [
    {
      titulo: prox ? "Próxima cuota" : "Última cuota",
      valor: formatoPesos(cuotaRef.montoActualizado),
      detalle: prox ? `Cuota ${prox.numero} · ${fechaCorta(prox.fecha)}` : fechaCorta(cuotaRef.fecha),
    },
    {
      titulo: "Total actualizado",
      valor: formatoPesos(crono.totalActualizado),
      detalle: crono.tieneCuotasProvisorias
        ? `Incluye ${crono.cantidadProvisorias} cuota(s) provisoria(s)`
        : "Todas las cuotas definitivas",
    },
    {
      titulo: "Variación acumulada",
      valor: formatoDiferenciaPct(crono.variacionTotal),
      detalle: `Sobre ${formatoPesos(crono.totalNominal)} nominales`,
    },
    {
      titulo: "Índice base",
      valor: formatoNumero(crono.lecturaBase.valor, 2),
      detalle: `${crono.indice.nombre} (${formatoClaveIndice(crono.lecturaBase.claveAplicada)})`,
    },
  ];

  const cronograma = crono.cuotas.map((c) => {
    const est = estadoDeCuota(c, fechaReferencia);
    const desvio = c.desvioDiasBaseline || 0;
    const desvioTexto = desvio !== 0 ? `${desvio > 0 ? "+" : "\u2212"}${Math.abs(desvio)} d vs. baseline` : "";
    const esEstimada = Boolean(c.esEstimada);
    return {
      numero: c.numero,
      id: c.id,
      codigo: c.codigo || "",
      etiqueta: c.etiqueta || "",
      fecha: fechaCorta(c.fecha),
      fechaBaseline: c.fechaBaseline ? fechaCorta(c.fechaBaseline) : null,
      desvioDiasBaseline: desvio,
      desvioTexto,
      esEstimada,
      mostrarFechaEstimada: esEstimada && est.id !== "PAGADA",
      indiceAplicado: formatoClaveIndice(c.lecturaIndice.claveAplicada),
      factor: `×${formatoNumero(c.coeficiente, 4)}`,
      montoBase: formatoPesos(c.montoBase),
      montoActualizado: formatoPesos(c.montoActualizado),
      montoFacturadoReal: c.montoFacturadoReal ? formatoPesos(c.montoFacturadoReal) : null,
      nota: c.nota || "",
      estadoId: est.id,
      estado: est.etiqueta,
      esProvisoria: c.esProvisoria,
    };
  });

  const escalaDesvioPct = calcularEscalaDesvio(
    comparativasOk.map((comp) => comp.diferenciaTotalPorcentual.toNumber() * 100),
  );

  const etiquetaRezagoCorta = (rez, freq) => {
    const t = etiquetaRezago(rez, freq);
    return t === "Último publicado" ? "sin rezago" : t;
  };
  const rezPactCorto = etiquetaRezagoCorta(crono.contrato.rezago, crono.indice.frecuencia);

  const comparativas = comparativasOk.map((comp) => {
    const maxTotal = Math.max(comp.totalPactado.toNumber(), comp.totalAlternativo.toNumber(), 1);
    const difPctNum = comp.diferenciaTotalPorcentual.toNumber() * 100;
    const verbo = comp.resultadoTotal === ResultadoRelativo.GANO
      ? "Ganaste"
      : comp.resultadoTotal === ResultadoRelativo.PERDIO
        ? "Perdiste"
        : "Empataste";
    const frase = comp.resultadoTotal === ResultadoRelativo.EMPATO
      ? `Contra ${comp.indiceAlternativoNombre} el acumulado dio el mismo resultado.`
      : `${verbo} ${formatoDiferenciaPesos(comp.diferenciaTotalPesos)} (${formatoDiferenciaPct(comp.diferenciaTotalPorcentual)}) en el total acumulado frente a ${comp.indiceAlternativoNombre}.`;

    const anchoDesvioMitadPct = Math.abs(difPctNum) < 0.005
      ? 0
      : Math.min(50, Math.max(2, (Math.abs(difPctNum) / escalaDesvioPct) * 50));

    const rezAltCorto = etiquetaRezagoCorta(
      comp.rezagoAlternativo || comp.cronogramaAlternativo.contrato.rezago,
      comp.cronogramaAlternativo.indice.frecuencia,
    );
    const leyendaRezago = `${crono.indice.nombre} (${rezPactCorto}) vs ${comp.indiceAlternativoNombre} (${rezAltCorto})`;

    return {
      indiceId: comp.indiceAlternativoId,
      indiceNombre: comp.indiceAlternativoNombre,
      esPropio: Boolean(comp.cronogramaAlternativo.indice.esPropio),
      etiquetaRezagoPactado: rezPactCorto,
      etiquetaRezagoAlternativo: rezAltCorto,
      leyendaRezago,
      totalPactado: formatoPesos(comp.totalPactado),
      totalAlternativo: formatoPesos(comp.totalAlternativo),
      diferenciaPesos: formatoDiferenciaPesos(comp.diferenciaTotalPesos),
      diferenciaPct: formatoDiferenciaPct(comp.diferenciaTotalPorcentual),
      diferenciaPctNum: difPctNum,
      escalaDesvioPct,
      anchoDesvioMitadPct,
      resultado: comp.resultadoTotal,
      frase,
      fraccionPactado: Math.min(1, Math.max(0.02, comp.totalPactado.toNumber() / maxTotal)),
      fraccionAlternativo: Math.min(1, Math.max(0.02, comp.totalAlternativo.toNumber() / maxTotal)),
      montosPorCuota: comp.cronogramaAlternativo.cuotas.map((c) => c.montoActualizado.toNumber()),
      variacionesPorCuota: comp.cronogramaAlternativo.cuotas.map((c) => c.variacionAcumulada.toNumber() * 100),
      acumuladosPorCuota: comp.cuotas.map((c) => c.acumuladoAlternativo.toNumber()),
      tieneProvisorias: comp.tieneCuotasProvisorias,
    };
  });

  let acumPactado = 0;
  const acumuladosPactadoPorCuota = crono.cuotas.map((c) => {
    acumPactado += c.montoActualizado.toNumber();
    return Number(acumPactado.toFixed(2));
  });
  const variacionesPactadoPorCuota = crono.cuotas.map((c) => c.variacionAcumulada.toNumber() * 100);

  const usaIndicePropio = Boolean(crono.indice.esPropio) ||
    comparativasOk.some((c) => Boolean(c.cronogramaAlternativo.indice.esPropio));

  const notas = [];
  if (usaIndicePropio) {
    notas.push("Incluye valores cargados manualmente por el usuario (índice propio).");
  }
  if (crono.tieneCuotasProvisorias) {
    notas.push(
      `Las cuotas marcadas como «Provisoria» se calcularon con el último dato oficial disponible al ${fechaLocal(catalogo.actualizado)} y deberán reliquidarse cuando se publique el índice definitivo.`
    );
  }
  notas.push(
    "Los importes se calculan en aritmética decimal exacta (10 decimales internos y redondeo final a 2 decimales HALF_UP). En índices diarios, los días no hábiles toman el último día hábil anterior."
  );
  notas.push(
    "Este informe es una referencia de cálculo. No constituye asesoramiento contable, legal ni impositivo; verificá siempre las cláusulas firmadas de tu contrato."
  );
  notas.push(FUENTES_CONTRATOS.AVISO_INDEPENDIENTE);

  const idsFuentes = [...new Set([contrato.indiceId, ...comparativasOk.map((c) => c.indiceAlternativoId)])];
  const fuentes = idsFuentes
    .map((id) => catalogo.indices[id])
    .filter(Boolean)
    .map((s) => `${s.nombre}: ${s.fuente || "Organismo oficial"} (último dato: ${formatoClaveIndice(s.ultimaClave)}).`);
  fuentes.push(
    `Fuentes oficiales: INDEC (${FUENTES_CONTRATOS.INDEC}) · datos.gob.ar (${FUENTES_CONTRATOS.DATOS_GOB}) · BCRA (${FUENTES_CONTRATOS.BCRA}) · BNA (${FUENTES_CONTRATOS.BNA})`
  );

  return {
    titulo: "Informe de contrato",
    nombreContrato: contrato.nombre?.trim() || "Contrato sin nombre",
    esPersonalizado,
    modoGraficoDefecto: esPersonalizado ? "porcentaje" : "pesos",
    emitido,
    meta,
    indicePactadoNombre: crono.indice.nombre,
    indicePactadoEsPropio: Boolean(crono.indice.esPropio),
    usaIndicePropio,
    proximaCuota,
    tarjetas,
    cronograma,
    etiquetasCuotas: crono.cuotas.map((c) => c.codigo || `C${c.numero}`),
    montosPactadosPorCuota: crono.cuotas.map((c) => c.montoActualizado.toNumber()),
    variacionesPactadoPorCuota,
    acumuladosPactadoPorCuota,
    escalaDesvioPct,
    comparativas,
    tieneProvisorias: crono.tieneCuotasProvisorias,
    notas,
    fuentes,
  };
}

/** Calcula una escala simétrica limpia (±%) para barras divergentes de desvío. */
export function calcularEscalaDesvio(porcentajes) {
  const maxAbs = (porcentajes || []).reduce((m, v) => Math.max(m, Math.abs(Number(v) || 0)), 0);
  if (maxAbs <= 0) return 5;
  const objetivo = maxAbs * 1.15;
  const escalones = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
  for (const s of escalones) {
    if (objetivo <= s) return s;
  }
  return Math.ceil(objetivo / 25) * 25;
}

// --- Gráficos SVG (interpolación cúbica monótona, 1:1 con InformeContrato.kt) ---

export function escHtml(t) {
  return String(t)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function f1(v) {
  return Number(v).toFixed(1);
}

export function trazoMonotono(xs, ys) {
  const n = xs.length;
  if (n === 0) return "";
  let d = `M${f1(xs[0])} ${f1(ys[0])}`;
  if (n === 1) return d;
  if (n === 2) return `${d} L${f1(xs[1])} ${f1(ys[1])}`;

  const h = [];
  const s = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
    s.push(h[i] === 0 ? 0 : (ys[i + 1] - ys[i]) / h[i]);
  }
  const m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const pp = (s[i - 1] * h[i] + s[i] * h[i - 1]) / (h[i - 1] + h[i]);
    m[i] = s[i - 1] * s[i] <= 0
      ? 0
      : (s[i - 1] > 0 ? 1 : -1) * Math.min(Math.abs(s[i - 1]), Math.abs(s[i]), 0.5 * Math.abs(pp));
  }
  m[0] = (3 * s[0] - m[1]) / 2;
  m[n - 1] = (3 * s[n - 2] - m[n - 2]) / 2;
  if (m[0] * s[0] <= 0) m[0] = 0;
  else if (Math.abs(m[0]) > 3 * Math.abs(s[0])) m[0] = 3 * s[0];
  if (m[n - 1] * s[n - 2] <= 0) m[n - 1] = 0;
  else if (Math.abs(m[n - 1]) > 3 * Math.abs(s[n - 2])) m[n - 1] = 3 * s[n - 2];

  for (let i = 0; i < n - 1; i++) {
    const dx = h[i] / 3;
    d += ` C${f1(xs[i] + dx)} ${f1(ys[i] + m[i] * dx)} ${f1(xs[i + 1] - dx)} ${f1(ys[i + 1] - m[i + 1] * dx)} ${f1(xs[i + 1])} ${f1(ys[i + 1])}`;
  }
  return d;
}

function formatoEjePct(valorPct) {
  const redondeado = Math.abs(valorPct) < 0.05 ? 0 : valorPct;
  const txt = formatoNumero(Decimal.parse(Math.abs(redondeado).toFixed(1)), 1);
  return redondeado < 0 ? `\u2212${txt}%` : `+${txt}%`;
}

function formatoEjePesos(valor, usarCompactoMillones) {
  if (usarCompactoMillones) {
    const enMillones = valor / 1_000_000;
    const decs = Math.abs(enMillones) >= 100 ? 0 : 1;
    return `$ ${formatoNumero(Decimal.parse(enMillones.toFixed(decs)), decs)} M`;
  }
  return formatoPesos(Decimal.parse(valor.toFixed(2)));
}

/** Genera el gráfico SVG de curvas comparativas usado tanto en Detalle como en el Informe imprimible. */
export function svgCurvasComparativa(etiquetas, seriePactada, seriesAlternativas, opciones = {}) {
  const n = etiquetas.length;
  if (n === 0) return "";
  const modo = opciones.modo || "pesos"; // "porcentaje" | "acumulado" | "pesos"
  const esPct = modo === "porcentaje";
  const w = 640;
  const hh = 224;
  const der = 14;
  const arr = 14;
  const aba = 28;

  const todos = [...seriePactada.valores, ...seriesAlternativas.flatMap((s) => s.valores)];
  const rawMin = Math.min(...todos);
  const rawMax = Math.max(...todos);

  let minV;
  let maxV;
  if (esPct) {
    const piso = Math.min(0, rawMin);
    const techo = Math.max(0, rawMax);
    const span = Math.max(techo - piso, 1);
    minV = piso < 0 ? piso - span * 0.08 : 0;
    maxV = techo + span * 0.08;
  } else if (modo === "acumulado") {
    minV = 0;
    maxV = Math.max(rawMax * 1.06, 1);
  } else {
    minV = Math.max(0, rawMin) * 0.92;
    maxV = Math.max(rawMax * 1.05, minV + 1);
  }

  const usarCompactoMillones = !esPct && maxV >= 1_000_000;
  const izq = esPct ? 58 : (usarCompactoMillones ? 72 : 84);
  const y = (v) => arr + ((maxV - v) / (maxV - minV)) * (hh - arr - aba);
  const x = (i) => (n === 1 ? (izq + w - der) / 2 : izq + (i * (w - izq - der)) / (n - 1));

  const ariaLabel = opciones.ariaLabel || (
    esPct
      ? "Variación acumulada en porcentaje respecto de la fecha base"
      : modo === "acumulado"
        ? "Evolución del total acumulado actualizado en pesos"
        : "Evolución comparativa por cuota en pesos"
  );

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${hh}" width="100%" role="img" aria-label="${escHtml(ariaLabel)}">`;

  const span = maxV - minV;
  const marcas = esPct
    ? [minV, minV + span / 3, minV + (2 * span) / 3, maxV]
    : [minV, (minV + maxV) / 2, maxV];

  for (const v of marcas) {
    const yy = f1(y(v));
    const etiquetaY = esPct ? formatoEjePct(v) : formatoEjePesos(v, usarCompactoMillones);
    svg += `<line x1="${f1(izq)}" x2="${f1(w - der)}" y1="${yy}" y2="${yy}" stroke="#E7E3F1" stroke-width="1"/>`;
    svg += `<text x="${f1(izq - 6)}" y="${f1(y(v) + 4)}" font-size="10" text-anchor="end" fill="#5E5873">${escHtml(etiquetaY)}</text>`;
  }

  if (esPct && minV < -0.01 && maxV > 0.01) {
    const y0 = f1(y(0));
    svg += `<line x1="${f1(izq)}" x2="${f1(w - der)}" y1="${y0}" y2="${y0}" stroke="#4B3F72" stroke-opacity="0.35" stroke-width="1.2" stroke-dasharray="4 3"/>`;
  }

  const xs = Array.from({ length: n }, (_, i) => x(i));
  seriesAlternativas.forEach((serie, idx) => {
    const color = serie.color || PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length];
    const ys = serie.valores.map(y);
    if (ys.length >= 2) {
      svg += `<path d="${trazoMonotono(xs.slice(0, ys.length), ys)}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>`;
    }
    if (ys.length > 0) {
      svg += `<circle cx="${f1(xs[ys.length - 1])}" cy="${f1(ys[ys.length - 1])}" r="3.8" fill="${color}"/>`;
    }
  });

  const ysPact = seriePactada.valores.map(y);
  if (ysPact.length >= 2) {
    svg += `<path d="${trazoMonotono(xs.slice(0, ysPact.length), ysPact)}" fill="none" stroke="#4B3F72" stroke-width="3.4" stroke-linecap="round"/>`;
  }
  if (ysPact.length > 0) {
    svg += `<circle cx="${f1(xs[ysPact.length - 1])}" cy="${f1(ysPact[ysPact.length - 1])}" r="4.8" fill="#4B3F72"/>`;
  }

  const ult = n - 1;
  const indicesEje = n > 6
    ? [...new Set([0, Math.round(ult * 0.25), Math.round(ult * 0.5), Math.round(ult * 0.75), ult])]
    : [...new Set([0, Math.floor(ult / 2), ult])];
  for (const i of indicesEje) {
    const anc = i === 0 ? "start" : i === ult ? "end" : "middle";
    svg += `<text x="${f1(x(i))}" y="${f1(hh - 6)}" font-size="10.5" text-anchor="${anc}" fill="#5E5873">${escHtml(etiquetas[i])}</text>`;
  }
  svg += "</svg>";
  return svg;
}

/** Arma un nombre de archivo seguro para el PDF del informe incluyendo el nombre del contrato. */
export function nombreArchivoInformePdf(nombreContrato, fechaIso = hoyArgentina()) {
  const limpio = String(nombreContrato ?? "")
    .replace(/[/\\:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "Contrato";
  const sufijoFecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fechaIso || "")) ? ` (${fechaIso})` : "";
  return `Informe - ${limpio}${sufijoFecha}`;
}

/** Construye el SVG comparativo directamente desde un modelo de informe en el modo elegido. */
export function svgComparativaDesdeInforme(inf, modoSolicitado) {
  if (!inf || !inf.comparativas || inf.comparativas.length === 0) return "";
  const modo = modoSolicitado || inf.modoGraficoDefecto || (inf.esPersonalizado ? "porcentaje" : "pesos");
  const valoresPactado = modo === "porcentaje"
    ? inf.variacionesPactadoPorCuota
    : modo === "acumulado"
      ? inf.acumuladosPactadoPorCuota
      : inf.montosPactadosPorCuota;
  const seriesAlt = inf.comparativas.map((c, idx) => ({
    nombre: c.indiceNombre,
    color: colorIndiceComparativa(c.indiceId, idx),
    valores: modo === "porcentaje"
      ? c.variacionesPorCuota
      : modo === "acumulado"
        ? c.acumuladosPorCuota
        : c.montosPorCuota,
  }));
  return svgCurvasComparativa(
    inf.etiquetasCuotas,
    { nombre: inf.indicePactadoNombre, valores: valoresPactado },
    seriesAlt,
    { modo },
  );
}
