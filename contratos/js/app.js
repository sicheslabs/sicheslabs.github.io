/**
 * Interfaz Web / PWA de Contratos al Día (Siches Labs) en español rioplatense.
 * Flujo CRUD completo: Lista con búsqueda/filtros/acciones rápidas, Detalle con barra fija y
 * edición por cuota (estado, monto real, nota), Formulario con protección de cambios y cuotas,
 * Informe imprimible/PDF, y Exportar/Importar cartera (.json).
 */

import { Decimal } from "./decimal.js";
import {
  EstadoContrato,
  EstadoCuotaManual,
  FrecuenciaIndice,
  ModoCronograma,
  ModoRezago,
  Periodicidad,
  ResultadoRelativo,
  analizarImportacionCartera,
  aplicarImportacionCartera,
  compararConIndices,
  contarCuotasPagas,
  contratoEjemplo,
  cuotasConRegistrosAfectados,
  duplicarContrato,
  estadoDeContrato,
  estadoDeCuota,
  etiquetaRezago,
  exportarCarteraJson,
  fechaCorta,
  fechaLocal,
  formatoClaveIndice,
  formatoDiferenciaPct,
  formatoDiferenciaPesos,
  formatoNumero,
  formatoPesos,
  formatearMontoEnVivo,
  normalizarMontoPegado,
  resolverPuntoEscrito,
  hoyArgentina,
  liquidarContrato,
  parsearMontoEntrada,
  resolverRezagoComparativo,
  sonDatosDesactualizados,
  sumarMesesFecha,
  validarBorradorContrato,
} from "./contratos.js";
import {
  MAX_INDICES_PROPIOS,
  MAX_MESES_INDICE_PROPIO,
  ModoCargaIndicePropio,
  compilarIndicePropio,
  empalmarDesdeIndice,
  generarAutocompletarMeses,
  parsearPegadoMensual,
  siguienteMesYM,
  validarLimiteIndicesPropios,
  verificarBorradoIndicePropio,
} from "./indices-propios.js";
import {
  extraerHitosGanttJson,
  generarPlantillaCsv,
  importarArchivoExcelOCsv,
} from "./importar-cronograma.js";
import { GUIA_CAMPOS, GUIA_ETIQUETAS, GUIA_INDICES } from "./ayuda.js";
import {
  descargarIcs,
  generarIcsContrato,
  generarIcsCuota,
  nombreArchivoIcs,
  urlGoogleCalendarCuota,
} from "./calendario.js";
import {
  FUENTES_CONTRATOS,
  armarInformeContrato,
  calcularEscalaDesvio,
  colorIndiceComparativa,
  escHtml,
  nombreArchivoInformePdf,
  svgComparativaDesdeInforme,
  svgCurvasComparativa,
} from "./informe.js";
import { EstadoRed, RepositorioWeb } from "./repositorio.js";

const PERIODICIDADES_FORM = [
  Periodicidad.MENSUAL,
  Periodicidad.BIMESTRAL,
  Periodicidad.TRIMESTRAL,
  Periodicidad.SEMESTRAL,
];

const repo = new RepositorioWeb();

const estado = {
  tab: "contratos",          // "contratos" | "datos"
  vista: "lista",            // "lista" | "detalle" | "formulario"
  busqueda: "",
  filtroEstado: "TODOS",     // "TODOS" | "VIGENTE" | "FINALIZADO" | "ARCHIVADO"
  contratoId: null,
  subTab: "cronograma",      // "cronograma" | "comparativa"
  modoGraficoComp: "porcentaje", // "porcentaje" | "acumulado" (en PERSONALIZADO)
  indicesComp: [],
  tablaIndiceId: "",
  menuMasAbierto: false,
  editandoId: null,
  borrador: null,
  borradorInicialJson: "",
  mostrarErrores: false,
  // modal: null | { tipo: "informe" } | { tipo: "cuota", numero, estadoSel, montoTxt, notaTxt, inicialJson, error }
  //        | { tipo: "borrar", contratoId } | { tipo: "descartarForm", destino }
  //        | { tipo: "confirmarRecorteCuotas", cuotasAfectadas, contratoPendiente }
  //        | { tipo: "importar", analisis }
  modal: null,
};

let toastTimer = null;
const TITULO_APP = document.title || "Contratos al Día — Siches Labs";

const $contenido = document.getElementById("contenido");
const $modalRoot = document.getElementById("modal-root");
const $toastRoot = document.getElementById("toast-root");
const $titulo = document.getElementById("topbar-titulo");
const $topbarAcciones = document.getElementById("topbar-acciones");
const $btnVolver = document.getElementById("btn-volver");
// El PDF está en la raíz del repositorio y se publica en la carpeta contratos/ del sitio.
const URL_MANUAL = "https://sicheslabs.com/contratos/manual-de-usuario-contratos-al-dia.pdf";
const $logo = document.getElementById("logo-destello");
const $fab = document.getElementById("fab-nuevo");
const $inputImportar = document.getElementById("input-importar-cartera");
const $inputImportarGantt = document.getElementById("input-importar-gantt");
const $inputImportarPlanilla = document.getElementById("input-importar-planilla");
const $navItems = [...document.querySelectorAll(".nav-item")];

function mostrarToast(mensaje) {
  if (toastTimer) clearTimeout(toastTimer);
  $toastRoot.innerHTML = `<div class="toast" role="status">${escHtml(mensaje)}</div>`;
  toastTimer = setTimeout(() => {
    $toastRoot.innerHTML = "";
  }, 3000);
}

function serializarBorrador(b) {
  if (!b) return "";
  return JSON.stringify({
    nombre: b.nombre,
    modoCronograma: b.modoCronograma,
    usarFechaBaseline: b.usarFechaBaseline,
    cuotasPersonalizadas: b.cuotasPersonalizadas,
    montoTotal: b.montoTotal,
    cantidadCuotas: b.cantidadCuotas,
    fechaBase: b.fechaBase,
    fechaPrimeraCuota: b.fechaPrimeraCuota,
    periodicidad: b.periodicidad,
    indiceId: b.indiceId,
    modoRezago: b.modoRezago,
    mesesRezago: b.mesesRezago,
    diasRezago: b.diasRezago,
    diasHabiles: b.diasHabiles,
    indicesComparacion: b.indicesComparacion,
    archivado: b.archivado,
  });
}

function hayCambiosEnFormulario() {
  return estado.vista === "formulario" && serializarBorrador(estado.borrador) !== estado.borradorInicialJson;
}

function crearBorradorNuevo() {
  const cat = repo.catalogo;
  const ids = Object.keys(cat.indices);
  const indiceDefecto = cat.indices.ipc ? "ipc" : ids[0] || "";
  const hoy = hoyArgentina();
  const primeroMes = `${hoy.slice(0, 7)}-01`;
  const base = sumarMesesFecha(primeroMes, -1);
  return {
    id: null,
    nombre: "",
    modoCronograma: ModoCronograma.PERIODICO,
    usarFechaBaseline: false,
    cuotasPersonalizadas: [],
    montoTotal: "",
    cantidadCuotas: "12",
    fechaBase: base,
    fechaPrimeraCuota: primeroMes,
    periodicidad: "MENSUAL",
    indiceId: indiceDefecto,
    modoRezago: ModoRezago.MESES_ATRAS,
    mesesRezago: "1",
    diasRezago: "1",
    diasHabiles: true,
    indicesComparacion: ids.filter((id) => id !== indiceDefecto).slice(0, 2),
    archivado: false,
    montosFacturados: {},
    registrosCuotas: {},
  };
}

function crearBorradorDesdeContrato(c) {
  const modoCronograma = c.modoCronograma === ModoCronograma.PERSONALIZADO
    ? ModoCronograma.PERSONALIZADO
    : ModoCronograma.PERIODICO;
  const hitos = Array.isArray(c.cuotasPersonalizadas)
    ? c.cuotasPersonalizadas.map((h) => ({
        id: String(h.id),
        codigo: String(h.codigo ?? ""),
        etiqueta: String(h.etiqueta ?? ""),
        fecha: h.fecha,
        fechaBaseline: h.fechaBaseline || "",
        montoBase: h.montoBase ? formatearMontoEnVivo(String(h.montoBase).replace(".", ",")) : "",
        esEstimada: Boolean(h.esEstimada),
        pctAvanceOrigen: h.pctAvanceOrigen ?? null,
      }))
    : [];
  return {
    id: c.id,
    nombre: c.nombre || "",
    modoCronograma,
    usarFechaBaseline: Boolean(c.usarFechaBaseline),
    cuotasPersonalizadas: hitos,
    montoTotal: formatearMontoEnVivo(String(c.montoTotal).replace(".", ",")),
    cantidadCuotas: String(c.cantidadCuotas),
    fechaBase: c.fechaBase,
    fechaPrimeraCuota: c.fechaPrimeraCuota,
    periodicidad: c.periodicidad || "MENSUAL",
    indiceId: c.indiceId,
    modoRezago: c.rezago?.modo || ModoRezago.ULTIMO_PUBLICADO,
    mesesRezago: String(c.rezago?.meses ?? 1),
    diasRezago: String(c.rezago?.dias ?? 1),
    diasHabiles: Boolean(c.rezago?.diasHabiles),
    indicesComparacion: [...(c.indicesComparacion || [])],
    rezagosComparacion: c.rezagosComparacion ? structuredClone(c.rezagosComparacion) : {},
    archivado: Boolean(c.archivado),
    montosFacturados: { ...(c.montosFacturados || {}) },
    registrosCuotas: structuredClone(c.registrosCuotas || {}),
  };
}

function abrirDetalle(id) {
  const c = repo.contratos.find((x) => x.id === id);
  if (!c) {
    volverLista();
    return;
  }
  const cat = repo.catalogo;
  const alts = (c.indicesComparacion || []).filter((x) => x !== c.indiceId && cat.indices[x]);
  estado.tab = "contratos";
  estado.vista = "detalle";
  estado.contratoId = id;
  estado.subTab = "cronograma";
  estado.indicesComp = alts.length > 0
    ? alts
    : Object.keys(cat.indices).filter((x) => x !== c.indiceId).slice(0, 2);
  estado.tablaIndiceId = estado.indicesComp[0] || "";
  estado.menuMasAbierto = false;
  estado.modal = null;
  render();
  window.scrollTo({ top: 0 });
}

function volverLista() {
  estado.vista = "lista";
  estado.contratoId = null;
  estado.editandoId = null;
  estado.menuMasAbierto = false;
  estado.modal = null;
  render();
  window.scrollTo({ top: 0 });
}

function solicitarSalirDeFormulario(destino) {
  if (hayCambiosEnFormulario()) {
    estado.modal = { tipo: "descartarForm", destino };
    renderModal();
  } else {
    ejecutarDestinoSalida(destino);
  }
}

function ejecutarDestinoSalida(destino) {
  estado.modal = null;
  if (destino === "detalle" && estado.editandoId) {
    abrirDetalle(estado.editandoId);
  } else if (destino === "datos" || destino === "propios") {
    estado.tab = destino;
    estado.vista = "lista";
    render();
  } else {
    volverLista();
  }
}

function abrirFormulario(contrato = null) {
  estado.tab = "contratos";
  estado.vista = "formulario";
  estado.editandoId = contrato ? contrato.id : null;
  estado.borrador = contrato ? crearBorradorDesdeContrato(contrato) : crearBorradorNuevo();
  estado.borradorInicialJson = serializarBorrador(estado.borrador);
  estado.mostrarErrores = false;
  estado.menuMasAbierto = false;
  estado.modal = null;
  render();
  window.scrollTo({ top: 0 });
}

function ejecutarDuplicar(id) {
  const c = repo.contratos.find((x) => x.id === id);
  if (!c) return;
  const copia = duplicarContrato(c);
  repo.guardarContrato(copia);
  estado.menuMasAbierto = false;
  mostrarToast(`Contrato duplicado: «${copia.nombre}»`);
  if (estado.vista === "detalle") abrirDetalle(copia.id);
  else render();
}

function ejecutarArchivarToggle(id) {
  const c = repo.contratos.find((x) => x.id === id);
  if (!c) return;
  const nuevoArchivado = !Boolean(c.archivado);
  repo.guardarContrato({ ...c, archivado: nuevoArchivado });
  estado.menuMasAbierto = false;
  mostrarToast(nuevoArchivado ? `Contrato «${c.nombre}» archivado` : `Contrato «${c.nombre}» reactivado`);
  render();
}

function ejecutarExportarCartera() {
  if (repo.contratos.length === 0 && repo.indicesPropios.length === 0) {
    mostrarToast("No hay contratos ni índices propios guardados para exportar.");
    return;
  }
  const contenido = exportarCarteraJson(repo.contratos, new Date(), repo.indicesPropios);
  const blob = new Blob([contenido], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `contratos-al-dia-cartera-${hoyArgentina()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const extraProp = repo.indicesPropios.length > 0
    ? ` y ${repo.indicesPropios.length} índice${repo.indicesPropios.length === 1 ? "" : "s"} propio${repo.indicesPropios.length === 1 ? "" : "s"}`
    : "";
  mostrarToast(`Cartera exportada (${repo.contratos.length} contrato${repo.contratos.length === 1 ? "" : "s"}${extraProp}).`);
}

function abrirEditorIndicePropio(indiceExistente = null) {
  if (!indiceExistente) {
    const check = validarLimiteIndicesPropios(repo.indicesPropios, null);
    if (!check.ok) {
      mostrarToast(check.mensaje);
      return;
    }
  }
  const mesActual = hoyArgentina().slice(0, 7);
  const filas = indiceExistente
    ? Object.entries(indiceExistente.valoresEntrada || {})
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([clave, valor]) => ({ clave, valor: String(valor).replace(".", ",") }))
    : [{ clave: mesActual, valor: "" }];

  const valoresEmpalmados = {};
  if (indiceExistente?.empalmadoDesde && indiceExistente.valores) {
    for (const [k, v] of Object.entries(indiceExistente.valores)) {
      if (k <= indiceExistente.empalmadoDesde.hastaClave) {
        valoresEmpalmados[k] = v;
      }
    }
  }

  const oficiales = Object.keys(repo.catalogoOficial?.indices || {});
  estado.modal = {
    tipo: "editorPropio",
    editandoId: indiceExistente?.id || null,
    nombreCorto: indiceExistente?.nombreCorto || "",
    descripcion: indiceExistente?.descripcion || "",
    modoCarga: indiceExistente?.modoCarga || ModoCargaIndicePropio.PCT_MENSUAL,
    baseNivel: indiceExistente?.baseNivel ? String(indiceExistente.baseNivel).replace(".", ",") : "100",
    empalmadoDesde: indiceExistente?.empalmadoDesde ? { ...indiceExistente.empalmadoDesde } : null,
    valoresEmpalmados,
    avisoEmpalme: null,
    empalmeOrigenId: indiceExistente?.empalmadoDesde?.indiceId || (oficiales.includes("ipc") ? "ipc" : oficiales[0] || ""),
    empalmeMeses: "12",
    filas,
    autoAnual: "",
    autoValor: "2,5",
    autoCantidad: "12",
    textoPegado: "",
    error: null,
  };
  renderModal();
}

function iniciarImportarCartera() {
  $inputImportar.value = "";
  $inputImportar.click();
}

function abrirAyuda(tab = "campos", temaId = null) {
  estado.menuMasAbierto = false;
  estado.modal = { tipo: "ayuda", tab, temaId };
  renderTopbar();
  renderModal();
  if (temaId) {
    requestAnimationFrame(() => {
      document.getElementById(`ayuda-${temaId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }
}

/** Aplica formato de miles en vivo conservando la posición relativa del cursor. */
function aplicarFormatoMontoEnInput(inputEl, onNuevoValor) {
  const valorAntes = inputEl.value;
  const cursorAntes = inputEl.selectionStart ?? valorAntes.length;
  // Contamos cuántos dígitos y comas había a la izquierda del cursor
  let significativosIzq = 0;
  for (let i = 0; i < cursorAntes; i++) {
    const ch = valorAntes[i];
    if ((ch >= "0" && ch <= "9") || ch === ",") significativosIzq += 1;
  }

  const formateado = formatearMontoEnVivo(valorAntes);
  inputEl.value = formateado;
  onNuevoValor(formateado);

  let nuevaPos = 0;
  let vistos = 0;
  while (nuevaPos < formateado.length && vistos < significativosIzq) {
    const ch = formateado[nuevaPos];
    if ((ch >= "0" && ch <= "9") || ch === ",") vistos += 1;
    nuevaPos += 1;
  }
  try {
    inputEl.setSelectionRange(nuevaPos, nuevaPos);
  } catch {
    // Algunos inputs móviles no permiten setSelectionRange
  }
}

/** Conecta un campo de monto: miles en vivo, y punto decimal tanto al pegar como al escribir. */
function enlazarCampoMonto(inputEl, onNuevoValor) {
  if (!inputEl) return;
  let digitosAntesDelPunto = 0;
  inputEl.addEventListener("input", (e) => {
    const alFinal = inputEl.selectionStart === inputEl.value.length;
    if (e.data === "." && alFinal) digitosAntesDelPunto = inputEl.value.replace(/\D/g, "").length;
    else if (inputEl.value.replace(/\D/g, "").length < digitosAntesDelPunto) digitosAntesDelPunto = 0;
    aplicarFormatoMontoEnInput(inputEl, onNuevoValor);
  });
  inputEl.addEventListener("paste", (e) => {
    const pegado = e.clipboardData?.getData("text");
    if (!pegado) return;
    e.preventDefault();
    digitosAntesDelPunto = 0;
    inputEl.setRangeText(normalizarMontoPegado(pegado), inputEl.selectionStart, inputEl.selectionEnd, "end");
    aplicarFormatoMontoEnInput(inputEl, onNuevoValor);
  });
  inputEl.addEventListener("change", () => {
    const resuelto = resolverPuntoEscrito(inputEl.value, digitosAntesDelPunto);
    digitosAntesDelPunto = 0;
    if (resuelto === inputEl.value) return;
    inputEl.value = resuelto;
    onNuevoValor(resuelto);
  });
}

// --- Badges ---

function badgeResultadoHtml(res) {
  if (res === ResultadoRelativo.GANO) return `<span class="badge badge-gano">Ganaste</span>`;
  if (res === ResultadoRelativo.PERDIO) return `<span class="badge badge-perdio">Perdiste</span>`;
  return `<span class="badge badge-empato">Empataste</span>`;
}

function badgeEstadoCuotaHtml(est) {
  if (est.id === "PAGADA") return `<span class="badge badge-pagada">Pagada</span>`;
  if (est.id === "FACTURADA") return `<span class="badge badge-facturada">Facturada</span>`;
  if (est.id === "PROVISORIA") return `<span class="badge badge-provisoria">Provisoria</span>`;
  return `<span class="badge badge-pendiente">Pendiente</span>`;
}

function badgeEstadoContratoHtml(est) {
  if (est.id === "ARCHIVADO") return `<span class="badge badge-archivado">Archivado</span>`;
  if (est.id === "FINALIZADO") return `<span class="badge badge-finalizado">Finalizado</span>`;
  return `<span class="badge badge-vigente">Vigente</span>`;
}

// --- Renderizado principal y barra superior fija ---

function renderTopbar() {
  const enSub = estado.tab === "contratos" && estado.vista !== "lista";
  $btnVolver.classList.toggle("oculto", !enSub);
  $logo.classList.toggle("oculto", enSub);

  if (estado.tab === "propios") {
    $titulo.textContent = "Índices propios";
    $topbarAcciones.innerHTML = `<span class="badge badge-propio">${repo.indicesPropios.length} / ${MAX_INDICES_PROPIOS}</span><button type="button" class="topbar-btn" data-top="ayuda-propios" aria-label="Abrir ayuda de índices propios">? Ayuda</button>`;
    $topbarAcciones.querySelector("[data-top='ayuda-propios']")?.addEventListener("click", () => abrirAyuda("campos", "indices-propios"));
    return;
  }

  if (estado.tab === "datos") {
    $titulo.textContent = "Datos y fuentes";
    $topbarAcciones.innerHTML = `<button type="button" class="topbar-btn" data-top="ayuda-indices" aria-label="Abrir ayuda">? Ayuda</button>`;
    $topbarAcciones.querySelector("[data-top='ayuda-indices']")?.addEventListener("click", () => abrirAyuda("indices"));
    return;
  }

  if (estado.vista === "formulario") {
    $titulo.textContent = estado.editandoId ? "Editar contrato" : "Nuevo contrato";
    $topbarAcciones.innerHTML = `
      ${hayCambiosEnFormulario() ? `<span class="badge badge-cambios">Sin guardar</span>` : ""}
      <button type="button" class="topbar-btn" data-top="ayuda-campos" aria-label="Abrir ayuda">? Ayuda</button>`;
    $topbarAcciones.querySelector("[data-top='ayuda-campos']")?.addEventListener("click", () => abrirAyuda("campos"));
    return;
  }

  if (estado.vista === "detalle") {
    const contrato = repo.contratos.find((c) => c.id === estado.contratoId);
    $titulo.textContent = contrato?.nombre || "Detalle";
    const archTxt = contrato?.archivado ? "Reactivar contrato" : "Archivar contrato";
    $topbarAcciones.innerHTML = `
      <button type="button" class="topbar-btn" data-top="editar">Editar</button>
      <button type="button" class="topbar-btn destacado" data-top="informe">PDF</button>
      <button type="button" class="topbar-btn" data-top="mas" aria-label="Más acciones" aria-expanded="${estado.menuMasAbierto}">⋯</button>
      ${estado.menuMasAbierto ? `
        <div class="menu-mas" role="menu">
          <button type="button" role="menuitem" data-top="exportar-excel">Exportar a Excel (.csv)</button>
          <button type="button" role="menuitem" data-top="exportar-ics">Exportar vencimientos (.ics)</button>
          <button type="button" role="menuitem" data-top="duplicar">Duplicar contrato</button>
          <button type="button" role="menuitem" data-top="archivar">${archTxt}</button>
          <button type="button" role="menuitem" data-top="ayuda-campos">Guía y ayuda (?)</button>
          <button type="button" role="menuitem" class="peligro" data-top="borrar">Eliminar contrato</button>
        </div>` : ""}`;

    $topbarAcciones.querySelector("[data-top='editar']")?.addEventListener("click", () => {
      if (contrato) abrirFormulario(contrato);
    });
    $topbarAcciones.querySelector("[data-top='informe']")?.addEventListener("click", () => {
      estado.menuMasAbierto = false;
      estado.modal = { tipo: "informe" };
      renderTopbar();
      renderModal();
    });
    $topbarAcciones.querySelector("[data-top='mas']")?.addEventListener("click", (e) => {
      e.stopPropagation();
      estado.menuMasAbierto = !estado.menuMasAbierto;
      renderTopbar();
    });
    $topbarAcciones.querySelector("[data-top='exportar-excel']")?.addEventListener("click", () => {
      if (!contrato) return;
      estado.menuMasAbierto = false;
      const res = liquidarContrato(repo.catalogo, contrato, hoyArgentina());
      if (!res.ok) {
        mostrarToast(res.mensaje);
        renderTopbar();
        return;
      }
      const crono = res.cronograma;
      const escCsv = (v) => {
        const s = String(v ?? "");
        return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const decAr = (d) => (d == null ? "" : String(d.toPlainString ? d.toPlainString() : d).replace(".", ","));
      const encabezados = [
        "numero",
        "id",
        "codigo",
        "etiqueta",
        "fecha",
        "fecha_baseline",
        "fecha_indice",
        "desvio_dias_baseline",
        "estimada",
        "estado",
        "monto_base",
        "indice",
        "clave_indice_base",
        "valor_indice_base",
        "clave_indice_cuota",
        "valor_indice_cuota",
        "coeficiente",
        "variacion_pct",
        "valor_previsto",
        "etiqueta_valor",
        "monto_facturado_real",
        "diferencia_facturado",
        "nota",
      ];
      const filas = [encabezados.join(";")];
      const baseClave = crono.lecturaBase?.claveAplicada || "";
      const baseVal = crono.lecturaBase?.valor ? decAr(crono.lecturaBase.valor) : "";
      const nomIndice = crono.indice?.nombreCorto || crono.indice?.nombre || crono.contrato.indiceId || "";
      const esPropio = Boolean(crono.indice?.esPropio);
      const fechaRef = hoyArgentina();

      for (const c of crono.cuotas) {
        const est = estadoDeCuota(c, fechaRef);
        const etiquetasVal = [];
        if (c.esProvisoria) etiquetasVal.push("PROVISORIA");
        else etiquetasVal.push("DEFINITIVA");
        if (esPropio) etiquetasVal.push("PROPIO");
        if (c.esEstimada && est.id !== "PAGADA") etiquetasVal.push("FECHA ESTIMADA");
        const varPct = c.variacionAcumulada ? decAr(c.variacionAcumulada.mul(Decimal.HUNDRED).setScale(2)) : "";
        const fila = [
          c.numero,
          c.id,
          c.codigo,
          c.etiqueta,
          c.fecha,
          c.fechaBaseline || "",
          c.fechaIndice || c.fecha,
          c.desvioDiasBaseline == null ? "" : c.desvioDiasBaseline,
          c.esEstimada ? "SI" : "NO",
          est.etiqueta || est.id,
          decAr(c.montoBase),
          nomIndice,
          baseClave,
          baseVal,
          c.lecturaIndice?.claveAplicada || "",
          c.lecturaIndice?.valor ? decAr(c.lecturaIndice.valor) : "",
          decAr(c.coeficiente),
          varPct,
          decAr(c.montoActualizado),
          etiquetasVal.join(" · "),
          decAr(c.montoFacturadoReal),
          decAr(c.diferenciaFacturado),
          c.nota || "",
        ].map(escCsv);
        filas.push(fila.join(";"));
      }

      const bom = "\uFEFF";
      const blob = new Blob([bom + filas.join("\r\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = (contrato.nombre || "contrato").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "contrato";
      a.href = url;
      a.download = `${slug}-cronograma.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      mostrarToast(`Excel (.csv) exportado con ${crono.cuotas.length} fila${crono.cuotas.length === 1 ? "" : "s"}.`);
      renderTopbar();
    });
    $topbarAcciones.querySelector("[data-top='exportar-ics']")?.addEventListener("click", () => {
      if (!contrato) return;
      estado.menuMasAbierto = false;
      const res = liquidarContrato(repo.catalogo, contrato, hoyArgentina());
      if (!res.ok) {
        mostrarToast(res.mensaje);
        renderTopbar();
        return;
      }
      const cal = generarIcsContrato(res.cronograma, { soloNoPagadas: true, diasAviso: 2 });
      if (!cal.ok) {
        mostrarToast(cal.mensaje);
        renderTopbar();
        return;
      }
      descargarIcs(cal.ics, nombreArchivoIcs(contrato.nombre));
      mostrarToast(`Calendario exportado (${cal.cantidad} vencimiento${cal.cantidad === 1 ? "" : "s"}).`);
      renderTopbar();
    });
    $topbarAcciones.querySelector("[data-top='duplicar']")?.addEventListener("click", () => {
      if (contrato) ejecutarDuplicar(contrato.id);
    });
    $topbarAcciones.querySelector("[data-top='archivar']")?.addEventListener("click", () => {
      if (contrato) ejecutarArchivarToggle(contrato.id);
    });
    $topbarAcciones.querySelector("[data-top='ayuda-campos']")?.addEventListener("click", () => abrirAyuda("campos"));
    $topbarAcciones.querySelector("[data-top='borrar']")?.addEventListener("click", () => {
      if (contrato) {
        estado.menuMasAbierto = false;
        estado.modal = { tipo: "borrar", contratoId: contrato.id };
        renderTopbar();
        renderModal();
      }
    });
    return;
  }

  $titulo.textContent = "Contratos al Día";
  $topbarAcciones.innerHTML = `<button type="button" class="topbar-btn" data-top="ayuda-general" aria-label="Abrir guía de ayuda">? Ayuda</button>`;
  $topbarAcciones.querySelector("[data-top='ayuda-general']")?.addEventListener("click", () => abrirAyuda("campos"));
}

function render() {
  if (!repo.catalogo) return;

  renderTopbar();

  $navItems.forEach((btn) => {
    btn.classList.toggle("activo", btn.dataset.tab === estado.tab);
  });

  const mostrarFab = estado.tab === "contratos" && estado.vista === "lista" && repo.contratos.length > 0;
  $fab.classList.toggle("oculto", !mostrarFab);

  let html = "";
  if (estado.tab === "propios") {
    html = renderPantallaPropios();
  } else if (estado.tab === "datos") {
    html = renderPantallaDatos();
  } else if (estado.vista === "formulario") {
    html = renderFormulario();
  } else if (estado.vista === "detalle") {
    html = renderDetalle();
  } else {
    html = renderLista();
  }
  $contenido.innerHTML = `<div class="contenedor">${html}</div>`;
  enlazarEventosContenido();
  renderModal();
}

// --- Pantalla 1: Lista con búsqueda, filtros con contador y acciones rápidas ---

function renderAvisoDiscreto(hoy) {
  const act = repo.estadoActualizacion;
  const actualizando = act.estado === EstadoRed.ACTUALIZANDO;
  if (act.estado === EstadoRed.ERROR && act.ultimoError) {
    return `
      <div class="aviso-discreto aviso-error" role="status">
        <span>${escHtml(act.ultimoError)}</span>
        <button class="aviso-btn" data-accion="reintentar-red" ${actualizando ? "disabled" : ""}>
          ${actualizando ? "Actualizando…" : "Reintentar"}
        </button>
      </div>`;
  }
  if (sonDatosDesactualizados(repo.catalogo.actualizado, hoy)) {
    return `
      <div class="aviso-discreto aviso-alerta" role="status">
        <span>Índices actualizados al ${escHtml(fechaLocal(repo.catalogo.actualizado))}. Podés actualizar para traer los últimos datos oficiales.</span>
        <button class="aviso-btn" data-accion="reintentar-red" ${actualizando ? "disabled" : ""}>
          ${actualizando ? "Actualizando…" : "Actualizar"}
        </button>
      </div>`;
  }
  return "";
}

function evaluarContratosLista(hoy) {
  return repo.contratos.map((c) => {
    const res = liquidarContrato(repo.catalogo, c, hoy);
    if (!res.ok) {
      return {
        contrato: c,
        res,
        estadoContrato: c.archivado ? EstadoContrato.ARCHIVADO : EstadoContrato.VIGENTE,
        pagas: 0,
      };
    }
    return {
      contrato: c,
      res,
      estadoContrato: estadoDeContrato(res.cronograma, hoy),
      pagas: contarCuotasPagas(res.cronograma, hoy),
    };
  });
}

function renderLista() {
  const hoy = hoyArgentina();
  const aviso = renderAvisoDiscreto(hoy);

  if (repo.contratos.length === 0) {
    return `
      ${aviso}
      <section class="tarjeta">
        <h2 class="titulo-sec" style="color:var(--violeta)">Llevá tus contratos al día</h2>
        <p class="subtexto" style="font-size:14px;line-height:1.5">
          Cargá un alquiler, servicio, cuota o acuerdo comercial para saber exactamente cuánto facturar
          en la próxima cuota y compararlo en paralelo contra IPC, dólar BNA, UVA o ICL.
        </p>
        <button class="btn-primario" data-accion="nuevo-contrato" type="button">Crear mi primer contrato</button>
        <button class="btn-secundario" data-accion="cargar-ejemplo" type="button">
          Probar con ejemplo: $100 en 10 cuotas por IPC
        </button>
        <button class="btn-mini" data-accion="importar-cartera" type="button" style="align-self:center">
          Importar cartera (.json)
        </button>
      </section>`;
  }

  const evaluados = evaluarContratosLista(hoy);
  const contadores = {
    TODOS: evaluados.length,
    VIGENTE: evaluados.filter((e) => e.estadoContrato.id === "VIGENTE").length,
    FINALIZADO: evaluados.filter((e) => e.estadoContrato.id === "FINALIZADO").length,
    ARCHIVADO: evaluados.filter((e) => e.estadoContrato.id === "ARCHIVADO").length,
  };

  const q = estado.busqueda.trim().toLowerCase();
  const filtrados = evaluados.filter((item) => {
    const matchEstado = estado.filtroEstado === "TODOS" || item.estadoContrato.id === estado.filtroEstado;
    const matchNombre = !q || (item.contrato.nombre || "").toLowerCase().includes(q);
    return matchEstado && matchNombre;
  });

  const filtros = [
    ["TODOS", `Todos (${contadores.TODOS})`],
    ["VIGENTE", `Vigentes (${contadores.VIGENTE})`],
    ["FINALIZADO", `Finalizados (${contadores.FINALIZADO})`],
    ["ARCHIVADO", `Archivados (${contadores.ARCHIVADO})`],
  ].map(([clave, etq]) => `
    <button type="button" class="chip ${estado.filtroEstado === clave ? "activo" : ""}" data-filtro-estado="${clave}">
      ${escHtml(etq)}
    </button>`).join("");

  const tarjetas = filtrados.length === 0
    ? `<div class="tarjeta"><p class="subtexto" style="font-size:14px">No hay contratos que coincidan con la búsqueda o el filtro elegido.</p></div>`
    : `<div class="grid-contratos">${filtrados.map(({ contrato: c, res, estadoContrato: estC, pagas }) => {
        const archLabel = c.archivado ? "Reactivar" : "Archivar";
        const barraAcciones = `
          <div class="acciones-tarjeta">
            <button type="button" class="btn-mini primario" data-card-accion="abrir" data-id="${escHtml(c.id)}">Abrir</button>
            <button type="button" class="btn-mini" data-card-accion="editar" data-id="${escHtml(c.id)}">Editar</button>
            <button type="button" class="btn-mini" data-card-accion="duplicar" data-id="${escHtml(c.id)}">Duplicar</button>
            <button type="button" class="btn-mini" data-card-accion="archivar" data-id="${escHtml(c.id)}">${archLabel}</button>
            <button type="button" class="btn-mini peligro" data-card-accion="borrar" data-id="${escHtml(c.id)}">Eliminar</button>
          </div>`;

        if (!res.ok) {
          return `
            <article class="tarjeta tarjeta-clickable" data-abrir-detalle="${escHtml(c.id)}">
              <div class="fila-top">
                <h3 class="titulo-card" style="color:var(--texto)">${escHtml(c.nombre || "Contrato")}</h3>
                ${badgeEstadoContratoHtml(estC)}
              </div>
              <p class="texto-error">${escHtml(res.mensaje)}</p>
              ${barraAcciones}
            </article>`;
        }

        const crono = res.cronograma;
        const prox = crono.proximaCuota;
        const esProv = prox ? prox.esProvisoria : crono.tieneCuotasProvisorias;
        const esPers = crono.contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
        const perObj = Periodicidad[crono.contrato.periodicidad] || Periodicidad.MENSUAL;
        const subModo = esPers ? `Personalizado` : perObj.etiqueta;
        const tituloProx = prox && (prox.codigo || prox.etiqueta)
          ? `Próximo hito (${prox.codigo || `#${prox.numero}`})`
          : (prox ? `Próxima cuota (#${prox.numero})` : "");

        const bloqueInferior = prox && estC.id !== "FINALIZADO"
          ? `
            <div class="fila-bottom">
              <div>
                <div class="subtexto" style="font-size:11px;font-weight:600">${escHtml(tituloProx)}</div>
                <div class="cifra" style="font-size:21px;color:var(--violeta)">${escHtml(formatoPesos(prox.montoActualizado))}</div>
              </div>
              <div class="col-der">
                <div class="subtexto" style="font-size:11px">Vence</div>
                <div class="cifra" style="font-size:14px">${escHtml(fechaCorta(prox.fecha))}</div>
              </div>
            </div>`
          : `
            <div class="fila-bottom">
              <div>
                <div class="subtexto" style="font-size:11px;font-weight:600;color:var(--dolar-texto)">Total actualizado</div>
                <div class="cifra" style="font-size:20px;color:var(--violeta)">${escHtml(formatoPesos(crono.totalActualizado))}</div>
              </div>
              <div class="subtexto">Última: ${escHtml(fechaCorta(crono.cuotas[crono.cuotas.length - 1].fecha))}</div>
            </div>`;

        return `
          <article class="tarjeta tarjeta-clickable" data-abrir-detalle="${escHtml(c.id)}">
            <div class="fila-top">
              <div>
                <h3 class="titulo-card" style="color:var(--texto);font-size:17px">${escHtml(c.nombre || "Contrato sin nombre")}</h3>
                <p class="subtexto">${escHtml(crono.indice.nombre)} · ${escHtml(subModo)} · <strong>${pagas}/${crono.cuotas.length}</strong> pagas</p>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                ${badgeEstadoContratoHtml(estC)}
                ${(prox?.esEstimada && estadoDeCuota(prox, hoy).id !== "PAGADA") ? `<span class="badge badge-estimada">Fecha estimada</span>` : ""}
                ${esProv ? `<span class="badge badge-provisoria">PROVISORIA</span>` : ""}
              </div>
            </div>
            ${bloqueInferior}
            ${barraAcciones}
          </article>`;
      }).join("")}</div>`;

  return `
    ${aviso}
    <div class="fila-entre" style="flex-wrap:wrap">
      <div>
        <h2 class="titulo-sec">Tus contratos</h2>
        <p class="subtexto">Datos oficiales al ${escHtml(fechaLocal(repo.catalogo.actualizado))}</p>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="btn-mini primario" data-accion="nuevo-contrato">+ Nuevo contrato</button>
        <button type="button" class="btn-mini" data-accion="exportar-cartera">Exportar .json</button>
        <button type="button" class="btn-mini" data-accion="importar-cartera">Importar .json</button>
      </div>
    </div>
    <input id="input-busqueda" class="buscador" type="search" placeholder="Buscar contrato por nombre…" value="${escHtml(estado.busqueda)}">
    <div class="chips" role="group" aria-label="Filtrar contratos por estado">${filtros}</div>
    ${tarjetas}`;
}

// --- Pantalla 2: Formulario alta / edición ---

function calcularResumenHitosBorrador(hitos) {
  let suma = Decimal.ZERO;
  let sinMonto = 0;
  for (const h of hitos || []) {
    const m = parsearMontoEntrada(h.montoBase);
    if (m && m.isPositive()) suma = suma.add(m);
    else sinMonto += 1;
  }
  return { cantidad: (hitos || []).length, totalBase: suma.setScale(2), sinMonto };
}

function renderChipsIndicesAgrupados(series, { esActivo, attr, claseActivo, estiloFn = null }) {
  const oficiales = series.filter((s) => !s.esPropio);
  const propios = series.filter((s) => Boolean(s.esPropio));

  const renderUno = (s, idx) => {
    const activo = esActivo(s);
    const estilo = estiloFn ? estiloFn(s, idx, activo) : "";
    const cls = activo && !estilo ? claseActivo : "";
    const badge = s.esPropio ? `<span class="badge badge-propio">Propio</span>` : "";
    return `
      <button type="button" class="chip ${cls}" ${estilo} ${attr}="${escHtml(s.id)}">
        ${escHtml(s.nombre)}${badge}
      </button>`;
  };

  let html = `<div class="grupo-indices-titulo">Oficiales</div><div class="chips">${oficiales.map(renderUno).join("")}</div>`;
  if (propios.length > 0) {
    html += `<div class="grupo-indices-titulo" style="margin-top:6px">Propios (${propios.length}/${MAX_INDICES_PROPIOS})</div><div class="chips">${propios.map((s, i) => renderUno(s, oficiales.length + i)).join("")}</div>`;
  }
  return html;
}

function renderFormulario() {
  const b = estado.borrador;
  const cat = repo.catalogo;
  const val = validarBorradorContrato(b, cat);
  const err = estado.mostrarErrores ? val.errores : {};
  const serie = cat.indices[b.indiceId];
  const esMensual = !serie || serie.frecuencia === FrecuenciaIndice.MENSUAL;
  const conCambios = hayCambiosEnFormulario();
  const esPersonalizado = b.modoCronograma === ModoCronograma.PERSONALIZADO;

  const cantNueva = parseInt(String(b.cantidadCuotas || ""), 10);
  const cuotasAfectadas = estado.editandoId
    ? (esPersonalizado
      ? cuotasConRegistrosAfectados(b, b.cuotasPersonalizadas || [])
      : (Number.isInteger(cantNueva) && cantNueva >= 1 ? cuotasConRegistrosAfectados(b, cantNueva) : []))
    : [];

  const resumenHitos = esPersonalizado ? calcularResumenHitosBorrador(b.cuotasPersonalizadas) : null;

  const chipsPeriodicidad = PERIODICIDADES_FORM.map((p) => `
    <button type="button" class="chip ${b.periodicidad === p.id ? "activo" : ""}" data-form-per="${p.id}">
      ${escHtml(p.etiqueta)}
    </button>`).join("");

  const todasSeries = Object.values(cat.indices);
  const bloqueChipsIndice = renderChipsIndicesAgrupados(todasSeries, {
    esActivo: (s) => b.indiceId === s.id,
    attr: "data-form-indice",
    claseActivo: "activo",
  });

  const bloqueChipsComp = renderChipsIndicesAgrupados(
    todasSeries.filter((s) => s.id !== b.indiceId),
    {
      esActivo: (s) => (b.indicesComparacion || []).includes(s.id),
      attr: "data-form-comp",
      claseActivo: "activo-alt",
    },
  );

  const bloqueRezagoDetalle = b.modoRezago === ModoRezago.MESES_ATRAS
    ? (esMensual
      ? `
        <div class="chips">
          ${["1", "2", "3"].map((n) => `
            <button type="button" class="chip ${String(b.mesesRezago) === n ? "activo" : ""}" data-form-meses="${n}">
              ${n === "1" ? "1 mes" : `${n} meses`}
            </button>`).join("")}
        </div>
        <div class="campo ${err.rezago ? "error" : ""}">
          <label for="f-meses-rez">Meses de rezago</label>
          <input id="f-meses-rez" type="number" inputmode="numeric" min="0" max="24" value="${escHtml(b.mesesRezago)}">
        </div>`
      : `
        <div class="campo ${err.rezago ? "error" : ""}">
          <label for="f-dias-rez">Días hacia atrás</label>
          <input id="f-dias-rez" type="number" inputmode="numeric" min="0" max="90" value="${escHtml(b.diasRezago)}">
        </div>
        <label class="switch-fila">
          <span>Contar solo días hábiles</span>
          <input id="f-dias-habiles" type="checkbox" ${b.diasHabiles ? "checked" : ""}>
        </label>`)
    : "";

  const bloquePersonalizado = esPersonalizado
    ? `
      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Cronograma personalizado (hitos de cobro)</h2>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:crear-personalizado" aria-label="Ayuda cronograma personalizado" title="¿Cómo funciona el cronograma personalizado?">?</button>
        </div>

        <div class="campo ${err.fechas ? "error" : ""}">
          <label for="f-fecha-base">Fecha base del contrato</label>
          <input id="f-fecha-base" type="date" value="${escHtml(b.fechaBase)}">
          ${err.fechas ? `<p class="texto-error">${escHtml(err.fechas)}</p>` : ""}
        </div>

        <label class="switch-fila">
          <span style="font-size:13.5px">Aplicar índice según <strong>fecha baseline</strong> cuando exista</span>
          <input id="f-usar-baseline" type="checkbox" ${b.usarFechaBaseline ? "checked" : ""}>
        </label>

        <div class="chips">
          <button type="button" class="btn-mini primario" data-accion="importar-gantt">Importar Gantt (JSON)</button>
          <button type="button" class="btn-mini primario" data-accion="importar-planilla">Importar Excel / CSV</button>
          <button type="button" class="btn-mini" data-accion="descargar-plantilla">Descargar plantilla</button>
        </div>
        <p class="subtexto" style="font-size:12px">
          Planilla Excel/CSV · Obligatorias: <strong>fecha</strong>, <strong>monto_base</strong>. Opcionales: <em>id, codigo, etiqueta, fecha_baseline, estimada, estado</em>.
        </p>
        <p class="subtexto" style="font-size:12px;margin-top:4px;display:flex;flex-wrap:wrap;gap:10px">
          <button type="button" class="aviso-btn" style="padding:0;font-size:12px;color:var(--violeta);text-decoration:underline" data-abrir-ayuda="campos:crear-personalizado">Guía cronograma</button>
          <button type="button" class="aviso-btn" style="padding:0;font-size:12px;color:var(--violeta);text-decoration:underline" data-abrir-ayuda="campos:importar-excel">Columnas Excel/CSV</button>
          <button type="button" class="aviso-btn" style="padding:0;font-size:12px;color:var(--violeta);text-decoration:underline" data-abrir-ayuda="campos:importar-gantt">Gantt JSON</button>
        </p>

        <div class="hito-resumen-bar">
          <div>
            <div class="subtexto" style="font-size:11px;font-weight:600">Hitos cargados</div>
            <div class="cifra" style="font-size:16px">${resumenHitos.cantidad} ${resumenHitos.cantidad === 1 ? "hito" : "hitos"}${resumenHitos.sinMonto > 0 ? ` (${resumenHitos.sinMonto} sin monto)` : ""}</div>
          </div>
          <div class="col-der">
            <div class="subtexto" style="font-size:11px;font-weight:600">Total base</div>
            <div id="resumen-total-base" class="cifra" style="font-size:17px;color:var(--violeta)">${escHtml(formatoPesos(resumenHitos.totalBase))}</div>
          </div>
        </div>

        ${cuotasAfectadas.length > 0 ? `
          <div class="aviso-discreto aviso-alerta">
            <span>Atención: eliminaste hitos que tenían registros cargados (${escHtml(cuotasAfectadas.join(", "))}). Los demás hitos conservan sus montos y notas.</span>
          </div>` : ""}

        ${err.hitos ? `<p class="texto-error">${escHtml(err.hitos)}</p>` : ""}

        <div id="lista-hitos-editor" style="display:flex;flex-direction:column;gap:10px">
          ${(b.cuotasPersonalizadas || []).map((h, idx) => `
            <div class="hito-item" data-hito-idx="${idx}">
              <div class="fila-entre">
                <strong style="font-size:13px;color:var(--violeta)">Hito #${idx + 1} · ID: ${escHtml(h.id)}</strong>
                <button type="button" class="btn-mini peligro" data-borrar-hito="${idx}">Quitar</button>
              </div>
              <div class="grid-dos">
                <div class="campo">
                  <label>Código (opcional)</label>
                  <input type="text" data-hito-campo="codigo" data-hito-idx="${idx}" placeholder="Ej. F160" value="${escHtml(h.codigo || "")}">
                </div>
                <div class="campo">
                  <label>Monto base ($)</label>
                  <input type="text" inputmode="decimal" data-hito-monto="${idx}" placeholder="Ej. 2.700.000" value="${escHtml(h.montoBase || "")}">
                </div>
              </div>
              <div class="campo">
                <label>Etiqueta / descripción (opcional)</label>
                <input type="text" data-hito-campo="etiqueta" data-hito-idx="${idx}" placeholder="Ej. COBRO ENTREGA FINAL" value="${escHtml(h.etiqueta || "")}">
              </div>
              <div class="grid-dos">
                <div class="campo">
                  <label>Fecha cobro</label>
                  <input type="date" data-hito-campo="fecha" data-hito-idx="${idx}" value="${escHtml(h.fecha || "")}">
                </div>
                <div class="campo">
                  <label>Fecha baseline (opc.)</label>
                  <input type="date" data-hito-campo="fechaBaseline" data-hito-idx="${idx}" value="${escHtml(h.fechaBaseline || "")}">
                </div>
              </div>
              <label class="switch-fila" style="padding:2px 0">
                <span style="font-size:13px">Fecha estimada (tentativa)</span>
                <input type="checkbox" data-hito-est="${idx}" ${h.esEstimada ? "checked" : ""}>
              </label>
            </div>`).join("")}
        </div>

        <button type="button" class="btn-secundario" data-accion="agregar-hito">+ Agregar hito</button>
      </section>`
    : `
      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Monto y cuotas</h2>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:monto" aria-label="Ayuda sobre monto y cuotas" title="¿Qué significa monto total y cuotas?">?</button>
        </div>
        <div class="grid-dos">
          <div class="campo ${err.montoTotal ? "error" : ""}">
            <label for="f-monto">Monto total ($)</label>
            <input id="f-monto" type="text" inputmode="decimal" placeholder="Ej. 1.200.000" value="${escHtml(b.montoTotal)}">
            ${err.montoTotal ? `<p class="texto-error">${escHtml(err.montoTotal)}</p>` : ""}
          </div>
          <div class="campo ${err.cantidadCuotas ? "error" : ""}">
            <label for="f-cuotas">Cantidad de cuotas</label>
            <input id="f-cuotas" type="number" inputmode="numeric" min="1" max="360" value="${escHtml(b.cantidadCuotas)}">
            ${err.cantidadCuotas ? `<p class="texto-error">${escHtml(err.cantidadCuotas)}</p>` : ""}
          </div>
        </div>
        ${cuotasAfectadas.length > 0 ? `
          <div class="aviso-discreto aviso-alerta">
            <span>Atención: al bajar la cantidad de cuotas se descartarán los registros cargados en ${cuotasAfectadas.map((n) => `#${escHtml(String(n))}`).join(", ")}. Las demás cuotas conservan sus montos y notas.</span>
          </div>` : ""}
      </section>

      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Fechas y periodicidad</h2>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:fechas" aria-label="Ayuda sobre fecha base, primera cuota y periodicidad" title="¿Qué son fecha base, primera cuota y periodicidad?">?</button>
        </div>
        <div class="grid-dos">
          <div class="campo ${err.fechas ? "error" : ""}">
            <label for="f-fecha-base">Fecha base</label>
            <input id="f-fecha-base" type="date" value="${escHtml(b.fechaBase)}">
          </div>
          <div class="campo ${err.fechas ? "error" : ""}">
            <label for="f-fecha-primera">Primera cuota</label>
            <input id="f-fecha-primera" type="date" value="${escHtml(b.fechaPrimeraCuota)}">
          </div>
        </div>
        ${err.fechas ? `<p class="texto-error">${escHtml(err.fechas)}</p>` : ""}
        <div class="fila-entre">
          <p class="subtexto" style="font-weight:600">Periodicidad</p>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:periodicidad" aria-label="Ayuda sobre periodicidad" title="¿Qué es la periodicidad?">?</button>
        </div>
        <div class="chips">${chipsPeriodicidad}</div>
      </section>`;

  return `
    <form id="form-contrato" novalidate style="display:flex;flex-direction:column;gap:14px">
      ${conCambios ? `<div class="aviso-discreto aviso-alerta"><span>Tenés cambios sin guardar en este contrato.</span></div>` : ""}

      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Datos generales</h2>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:monto" aria-label="Ayuda sobre contrato" title="¿Cómo completar el contrato?">?</button>
        </div>
        <div class="campo ${err.nombre ? "error" : ""}">
          <label for="f-nombre">Nombre del contrato</label>
          <input id="f-nombre" type="text" placeholder="Ej. Alquiler oficina, Servicio mensual, Obra EIA" value="${escHtml(b.nombre)}">
          ${err.nombre ? `<p class="texto-error">${escHtml(err.nombre)}</p>` : ""}
        </div>
        <div>
          <p class="subtexto" style="font-weight:600;margin-bottom:6px">Tipo de cronograma</p>
          <div class="segmentado" role="tablist" aria-label="Tipo de cronograma">
            <button type="button" role="tab" class="${!esPersonalizado ? "activo" : ""}" data-form-crono="${ModoCronograma.PERIODICO}">Periódico</button>
            <button type="button" role="tab" class="${esPersonalizado ? "activo" : ""}" data-form-crono="${ModoCronograma.PERSONALIZADO}">Personalizado</button>
          </div>
        </div>
      </section>

      ${bloquePersonalizado}

      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Índice pactado y rezago</h2>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="btn-mini" data-accion="nuevo-propio-inline">+ Índice propio (${repo.indicesPropios.length}/${MAX_INDICES_PROPIOS})</button>
            <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="${serie?.esPropio ? "campos:indices-propios" : `indices:${escHtml(b.indiceId)}`}" aria-label="Guía de índices" title="¿Qué indica cada índice y dónde se usa?">?</button>
          </div>
        </div>
        ${bloqueChipsIndice}
        ${serie ? `<p class="subtexto">Disponible desde ${escHtml(formatoClaveIndice(serie.primeraClave))} hasta ${escHtml(formatoClaveIndice(serie.ultimaClave))} (${serie.frecuencia.toLowerCase()}${serie.esPropio ? " · índice propio" : ""}).</p>` : ""}
        <div class="fila-entre">
          <p class="subtexto" style="font-weight:600">Regla de rezago</p>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:rezago" aria-label="Ayuda sobre regla de rezago" title="¿Qué es la regla de rezago?">?</button>
        </div>
        <div class="chips">
          <button type="button" class="chip ${b.modoRezago === ModoRezago.ULTIMO_PUBLICADO ? "activo" : ""}" data-form-modo="${ModoRezago.ULTIMO_PUBLICADO}">
            Último publicado
          </button>
          <button type="button" class="chip ${b.modoRezago === ModoRezago.MESES_ATRAS ? "activo" : ""}" data-form-modo="${ModoRezago.MESES_ATRAS}">
            ${esMensual ? "Meses atrás" : "Días atrás"}
          </button>
        </div>
        ${bloqueRezagoDetalle}
        ${err.rezago ? `<p class="texto-error">${escHtml(err.rezago)}</p>` : ""}
      </section>

      <section class="tarjeta">
        <h2 class="titulo-card">Comparar en paralelo contra</h2>
        <p class="subtexto">Elegí al menos 2 índices alternativos para ver si ganaste o perdiste.</p>
        ${bloqueChipsComp}
      </section>

      ${err.general ? `<div class="aviso-discreto aviso-error"><span>${escHtml(err.general)}</span></div>` : ""}

      <div class="grid-dos">
        <button type="button" class="btn-secundario" data-accion="cancelar-form">Cancelar</button>
        <button type="submit" class="btn-primario">${estado.editandoId ? "Guardar cambios" : "Guardar contrato"}</button>
      </div>
    </form>`;
}

// --- Pantalla 3: Detalle (Próxima cuota + Cronograma + Comparativa) ---

function renderDetalle() {
  const contrato = repo.contratos.find((c) => c.id === estado.contratoId);
  if (!contrato) return "";
  const hoy = hoyArgentina();
  const res = liquidarContrato(repo.catalogo, contrato, hoy);
  if (!res.ok) {
    return `
      <section class="tarjeta">
        <h2 class="titulo-sec">${escHtml(contrato.nombre || "Contrato")}</h2>
        <p class="texto-error">${escHtml(res.mensaje)}</p>
        <button type="button" class="btn-secundario" data-accion="editar-actual">Editar contrato</button>
      </section>`;
  }

  const crono = res.cronograma;
  const estC = estadoDeContrato(crono, hoy);
  const pagas = contarCuotasPagas(crono, hoy);
  const prox = crono.proximaCuota;
  const rezagoTxt = etiquetaRezago(crono.contrato.rezago, crono.indice.frecuencia);
  const esPers = crono.contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
  const nombreProx = prox && (prox.codigo || prox.etiqueta)
    ? `${prox.codigo ? `${prox.codigo} · ` : ""}${prox.etiqueta || `Hito ${prox.numero}`}`
    : (prox ? `Cuota ${prox.numero} de ${crono.cuotas.length}` : "");
  const desvioProxTxt = prox && prox.desvioDiasBaseline
    ? ` · ${prox.desvioDiasBaseline > 0 ? "+" : "\u2212"}${Math.abs(prox.desvioDiasBaseline)} d vs. baseline`
    : "";

  const heroCuerpo = prox && estC.id !== "FINALIZADO"
    ? `
      <div class="hero-sub" style="font-weight:600">Próxima cuota a facturar (${escHtml(nombreProx)})</div>
      <div class="cifra hero-monto">${escHtml(formatoPesos(prox.montoActualizado))}</div>
      <div class="fila-entre" style="font-size:13px;font-weight:600">
        <span>Vence ${escHtml(fechaCorta(prox.fecha))}${escHtml(desvioProxTxt)}</span>
        <span style="color:var(--sobre-violeta)">Factor ×${escHtml(formatoNumero(prox.coeficiente, 4))} (${escHtml(formatoDiferenciaPct(prox.variacionAcumulada))})</span>
      </div>
      <p class="hero-nota">
        Índice usado: ${escHtml(formatoClaveIndice(prox.lecturaIndice.claveAplicada))} (base ${escHtml(formatoClaveIndice(crono.lecturaBase.claveAplicada))})${crono.contrato.usarFechaBaseline && prox.fechaBaseline ? ` · baseline ${escHtml(fechaCorta(prox.fechaBaseline))}` : ""}${prox.esProvisoria ? " · Calculada con el último dato oficial disponible." : ""}
      </p>`
    : `
      <div class="hero-sub" style="color:var(--ambar);font-weight:700">${escHtml(estC.etiqueta)} (${pagas}/${crono.cuotas.length} pagas)</div>
      <div class="cifra hero-monto" style="color:var(--crema)">${escHtml(formatoPesos(crono.totalActualizado))}</div>
      <p class="hero-nota">Total actualizado en ${crono.cuotas.length} ${esPers ? "hitos" : "cuotas"} (${escHtml(formatoDiferenciaPct(crono.variacionTotal))} vs nominal).</p>`;

  const hero = `
    <section class="hero-violeta">
      <div class="fila-top">
        <div>
          <h2 class="hero-titulo">${escHtml(contrato.nombre || "Contrato")}</h2>
          <p class="hero-sub">${escHtml(crono.indice.nombre)} · ${escHtml(rezagoTxt)}${esPers ? " · Personalizado" : ""} · ${pagas}/${crono.cuotas.length} pagas</p>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
          ${badgeEstadoContratoHtml(estC)}
          ${(prox?.esEstimada && estadoDeCuota(prox, hoy).id !== "PAGADA") ? `<button type="button" class="badge badge-estimada" style="cursor:pointer" data-abrir-ayuda="etiquetas:fecha-estimada" title="¿Qué significa Fecha estimada?">Fecha estimada</button>` : ""}
          ${(prox?.esProvisoria || (!prox && crono.tieneCuotasProvisorias)) ? `<button type="button" class="badge badge-provisoria" style="border:0;cursor:pointer" data-abrir-ayuda="etiquetas:provisoria" title="¿Qué significa Provisoria?">PROVISORIA ?</button>` : ""}
        </div>
      </div>
      <hr class="divisor">
      ${heroCuerpo}
    </section>

    <div class="grid-dos">
      <div class="tarjeta">
        <div class="subtexto" style="font-size:11px;font-weight:600">Total actualizado</div>
        <div class="cifra" style="font-size:18px;color:var(--violeta)">${escHtml(formatoPesos(crono.totalActualizado))}</div>
        <div class="subtexto" style="font-size:11px">Nominal ${escHtml(formatoPesos(crono.totalNominal))}</div>
      </div>
      <div class="tarjeta">
        <div class="subtexto" style="font-size:11px;font-weight:600">Variación acumulada</div>
        <div class="cifra" style="font-size:18px">${escHtml(formatoDiferenciaPct(crono.variacionTotal))}</div>
        <div class="subtexto" style="font-size:11px;color:${crono.tieneCuotasProvisorias ? "var(--texto)" : "var(--dolar-texto)"}">
          ${crono.tieneCuotasProvisorias ? `${crono.cantidadProvisorias} provisoria(s)` : "Todo definitivo"}
        </div>
      </div>
    </div>

    <div class="segmentado" role="tablist">
      <button type="button" role="tab" class="${estado.subTab === "cronograma" ? "activo" : ""}" data-subtab="cronograma">Cronograma</button>
      <button type="button" role="tab" class="${estado.subTab === "comparativa" ? "activo" : ""}" data-subtab="comparativa">Comparativa</button>
    </div>`;

  const cuerpo = estado.subTab === "cronograma"
    ? renderCronograma(crono, hoy)
    : renderComparativa(contrato, crono, hoy);

  return hero + cuerpo;
}

function renderCronograma(crono, hoy) {
  const esPers = crono.contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
  const filas = crono.cuotas.map((c) => {
    const est = estadoDeCuota(c, hoy);
    const esProx = crono.proximaCuota && crono.proximaCuota.id === c.id;
    const tituloCuota = c.codigo
      ? `${c.codigo}`
      : (esPers ? `Hito ${c.numero}` : `Cuota ${c.numero}`);
    const desvioTxt = c.desvioDiasBaseline
      ? `${c.desvioDiasBaseline > 0 ? "+" : "\u2212"}${Math.abs(c.desvioDiasBaseline)} d vs. baseline`
      : "";
    const bloqueReal = c.montoFacturadoReal
      ? `
        <hr class="divisor">
        <div class="fila-entre" style="font-size:12px">
          <span style="font-weight:700;color:var(--dolar-texto)">Facturado real: ${escHtml(formatoPesos(c.montoFacturadoReal))}</span>
          <span style="font-weight:600;color:${c.diferenciaFacturado.isNegative() ? "var(--error-texto)" : "var(--texto-sec)"}">
            Dif: ${escHtml(formatoDiferenciaPesos(c.diferenciaFacturado))}
          </span>
        </div>`
      : "";
    const bloqueNota = c.nota
      ? `<div class="nota-cuota">Nota: ${escHtml(c.nota)}</div>`
      : "";

    return `
      <article class="tarjeta tarjeta-clickable ${esProx ? "tarjeta-activa" : ""}" data-editar-cuota="${escHtml(c.id)}">
        <div class="fila-top">
          <div style="flex:1;min-width:0">
            <div>
              <strong style="font-family:var(--font-display);font-size:16px">${escHtml(tituloCuota)}</strong>
              <span class="subtexto" style="margin-left:8px">${escHtml(fechaCorta(c.fecha))}</span>
            </div>
            ${c.etiqueta ? `<div style="font-size:12.5px;font-weight:600;color:var(--texto);margin-top:2px">${escHtml(c.etiqueta)}</div>` : ""}
            ${desvioTxt ? `<div style="margin-top:4px"><span class="badge badge-desvio">${escHtml(desvioTxt)}</span></div>` : ""}
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
            ${badgeEstadoCuotaHtml(est)}
            ${(c.esEstimada && est.id !== "PAGADA") ? `<span class="badge badge-estimada">Fecha estimada</span>` : ""}
          </div>
        </div>
        <div class="fila-bottom">
          <div>
            <div class="subtexto" style="font-size:11px">Calculado${esPers ? ` (base ${escHtml(formatoPesos(c.montoBase))})` : ""}</div>
            <div class="cifra" style="font-size:19px;color:var(--violeta)">${escHtml(formatoPesos(c.montoActualizado))}</div>
          </div>
          <div class="col-der">
            <div class="cifra" style="font-size:12.5px">×${escHtml(formatoNumero(c.coeficiente, 4))} (${escHtml(formatoDiferenciaPct(c.variacionAcumulada))})</div>
            <div class="subtexto" style="font-size:11px">
              Índice: ${escHtml(formatoClaveIndice(c.lecturaIndice.claveAplicada))}${c.lecturaIndice.ajustadaPorDiaNoHabil ? " (hábil ant.)" : ""}${crono.contrato.usarFechaBaseline && c.fechaBaseline ? " · bl" : ""}
            </div>
          </div>
        </div>
        ${bloqueReal}
        ${bloqueNota}
      </article>`;
  }).join("");

  return `<p class="subtexto">Tocá una cuota para actualizar su estado (Pendiente / Facturada / Pagada), monto real o nota.</p>${filas}`;
}

function renderBarraDesvioHtml({
  diferenciaPesos,
  diferenciaPct,
  resultado,
  escalaDesvioPct,
  anchoDesvioMitadPct,
  nombrePactado,
  totalPactado,
  nombreAlternativo,
  totalAlternativo,
}) {
  const clsDif = resultado === ResultadoRelativo.GANO
    ? "texto-gano"
    : resultado === ResultadoRelativo.PERDIO
      ? "texto-perdio"
      : "";
  const dir = resultado === ResultadoRelativo.GANO ? "gano" : resultado === ResultadoRelativo.PERDIO ? "perdio" : "";
  const barra = dir && anchoDesvioMitadPct > 0
    ? `<div class="desvio-barra ${dir}" style="width:${anchoDesvioMitadPct.toFixed(1)}%"></div>`
    : "";
  return `
    <div class="desvio-bloque">
      <div class="desvio-destacado">
        <span class="cifra ${clsDif}" style="font-size:15px">${escHtml(diferenciaPesos)} · ${escHtml(diferenciaPct)}</span>
        <span class="subtexto" style="font-size:11px">Escala ±${escHtml(String(escalaDesvioPct))}%</span>
      </div>
      <div class="desvio-pista" role="img" aria-label="Desvío ${escHtml(diferenciaPct)} en escala simétrica de más/menos ${escHtml(String(escalaDesvioPct))}%">
        <div class="desvio-centro"></div>
        ${barra}
      </div>
      <div class="desvio-escala">
        <span>\u2212${escHtml(String(escalaDesvioPct))}%</span>
        <span>0% (empate)</span>
        <span>+${escHtml(String(escalaDesvioPct))}%</span>
      </div>
      <div class="subtexto" style="font-size:11px">
        ${escHtml(nombrePactado)}: <strong>${escHtml(totalPactado)}</strong> vs. ${escHtml(nombreAlternativo)}: <strong>${escHtml(totalAlternativo)}</strong>
      </div>
    </div>`;
}

function etiquetaRezagoCortaUi(rez, freq) {
  const t = etiquetaRezago(rez, freq);
  return t === "Último publicado" ? "sin rezago" : t;
}

function claveSelectRezagoAlt(rez, freq) {
  if (!rez || rez.modo === ModoRezago.ULTIMO_PUBLICADO) return "0";
  if (freq === FrecuenciaIndice.MENSUAL) return `m:${rez.meses || 0}`;
  return `d:${rez.dias || 0}:${rez.diasHabiles ? 1 : 0}`;
}

function parsearSelectRezagoAlt(valor) {
  if (valor === "0") {
    return { meses: 0, dias: 0, diasHabiles: false, modo: ModoRezago.ULTIMO_PUBLICADO };
  }
  if (valor.startsWith("m:")) {
    const meses = parseInt(valor.slice(2), 10) || 1;
    return { meses, dias: 0, diasHabiles: false, modo: ModoRezago.MESES_ATRAS };
  }
  if (valor.startsWith("d:")) {
    const [, dStr, hStr] = valor.split(":");
    return { meses: 0, dias: parseInt(dStr, 10) || 1, diasHabiles: hStr === "1", modo: ModoRezago.MESES_ATRAS };
  }
  return null;
}

function renderComparativa(contrato, crono, hoy) {
  const cat = repo.catalogo;
  const disponibles = Object.values(cat.indices).filter((s) => s.id !== contrato.indiceId);
  const efectivos = estado.indicesComp.filter((id) => disponibles.some((s) => s.id === id));
  const idsUsar = efectivos.length > 0 ? efectivos : disponibles.slice(0, 2).map((s) => s.id);

  const mapa = compararConIndices(cat, contrato, idsUsar, hoy, contrato.rezagosComparacion || null);
  const comparativas = Object.values(mapa).filter((x) => x.ok).map((x) => x.comparativa);

  const bloqueChips = renderChipsIndicesAgrupados(disponibles, {
    esActivo: (s) => idsUsar.includes(s.id),
    attr: "data-toggle-comp",
    claseActivo: "activo",
    estiloFn: (s, idx, activo) => {
      if (!activo) return "";
      const col = colorIndiceComparativa(s.id, idx);
      return `style="background:${col};border-color:${col};color:#FAF8F3"`;
    },
  });

  if (comparativas.length === 0) {
    return `<section class="tarjeta"><h3 class="titulo-card">Índices alternativos</h3>${bloqueChips}</section>`;
  }

  const esPers = contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
  const modoGraf = esPers ? (estado.modoGraficoComp === "acumulado" ? "acumulado" : "porcentaje") : "pesos";
  const etiquetas = crono.cuotas.map((c) => c.codigo || `C${c.numero}`);

  let acumPact = 0;
  const acumuladosPact = crono.cuotas.map((c) => {
    acumPact += c.montoActualizado.toNumber();
    return Number(acumPact.toFixed(2));
  });

  const valoresPactado = modoGraf === "porcentaje"
    ? crono.cuotas.map((c) => c.variacionAcumulada.toNumber() * 100)
    : modoGraf === "acumulado"
      ? acumuladosPact
      : crono.cuotas.map((c) => c.montoActualizado.toNumber());

  const svg = svgCurvasComparativa(
    etiquetas,
    { nombre: crono.indice.nombre, valores: valoresPactado },
    comparativas.map((comp, idx) => ({
      nombre: comp.indiceAlternativoNombre,
      color: colorIndiceComparativa(comp.indiceAlternativoId, idx),
      valores: modoGraf === "porcentaje"
        ? comp.cronogramaAlternativo.cuotas.map((c) => c.variacionAcumulada.toNumber() * 100)
        : modoGraf === "acumulado"
          ? comp.cuotas.map((c) => c.acumuladoAlternativo.toNumber())
          : comp.cronogramaAlternativo.cuotas.map((c) => c.montoActualizado.toNumber()),
    })),
    { modo: modoGraf },
  );

  const tituloGrafico = modoGraf === "porcentaje"
    ? "Evolución de índices (% vs. fecha base)"
    : modoGraf === "acumulado"
      ? "Evolución del total acumulado ($)"
      : "Evolución cuota por cuota ($)";

  const selectorModoGraf = esPers
    ? `
      <div class="segmentado chico" role="tablist" aria-label="Modo del gráfico comparativo">
        <button type="button" role="tab" class="${modoGraf === "porcentaje" ? "activo" : ""}" data-modo-grafico="porcentaje">Variación %</button>
        <button type="button" role="tab" class="${modoGraf === "acumulado" ? "activo" : ""}" data-modo-grafico="acumulado">Acumulado $</button>
      </div>`
    : "";

  const leyenda = [
    `<span class="leyenda-item"><span class="punto" style="background:var(--violeta)"></span>${escHtml(crono.indice.nombre)} (pactado)</span>`,
    ...comparativas.map((comp, idx) => {
      const col = colorIndiceComparativa(comp.indiceAlternativoId, idx);
      return `<span class="leyenda-item"><span class="punto" style="background:${col}"></span>${escHtml(comp.indiceAlternativoNombre)}</span>`;
    }),
  ].join("");

  const tablaActiva = comparativas.find((c) => c.indiceAlternativoId === estado.tablaIndiceId) || comparativas[0];
  const escalaDesvioPct = calcularEscalaDesvio(
    comparativas.map((comp) => comp.diferenciaTotalPorcentual.toNumber() * 100),
  );
  const rezPactCorto = etiquetaRezagoCortaUi(crono.contrato.rezago, crono.indice.frecuencia);

  const tarjetasResumen = comparativas.map((comp, idx) => {
    const col = colorIndiceComparativa(comp.indiceAlternativoId, idx);
    const sel = comp.indiceAlternativoId === tablaActiva.indiceAlternativoId;
    const serieAlt = comp.cronogramaAlternativo.indice;
    const rezAltEfectivo = resolverRezagoComparativo(cat, contrato, comp.indiceAlternativoId, contrato.rezagosComparacion || null);
    const rezAltCorto = etiquetaRezagoCortaUi(rezAltEfectivo, serieAlt.frecuencia);
    const claveSel = claveSelectRezagoAlt(rezAltEfectivo, serieAlt.frecuencia);
    const opcionesRezAlt = serieAlt.frecuencia === FrecuenciaIndice.MENSUAL
      ? [
          ["0", "Sin rezago (0 m)"],
          ["m:1", "1 mes atrás"],
          ["m:2", "2 meses atrás"],
          ["m:3", "3 meses atrás"],
        ]
      : [
          ["0", "Sin rezago (0 d)"],
          ["d:1:1", "1 día hábil atrás"],
          ["d:2:1", "2 días hábiles atrás"],
          ["d:1:0", "1 día corrido atrás"],
        ];

    const difPctNum = comp.diferenciaTotalPorcentual.toNumber() * 100;
    const anchoDesvioMitadPct = Math.abs(difPctNum) < 0.005
      ? 0
      : Math.min(50, Math.max(2, (Math.abs(difPctNum) / escalaDesvioPct) * 50));
    return `
      <article class="tarjeta tarjeta-clickable" style="${sel ? `border-color:${col};border-width:1.5px` : ""}" data-sel-tabla="${escHtml(comp.indiceAlternativoId)}">
        <div class="fila-entre">
          <div class="leyenda-item" style="font-family:var(--font-display);font-size:16px">
            <span class="punto" style="background:${col}"></span>vs ${escHtml(comp.indiceAlternativoNombre)}
            ${serieAlt.esPropio ? `<span class="badge badge-propio">Propio</span>` : ""}
          </div>
          ${badgeResultadoHtml(comp.resultadoTotal)}
        </div>
        <div class="subtexto" style="font-size:11.5px">
          ${escHtml(crono.indice.nombre)} (${escHtml(rezPactCorto)}) vs ${escHtml(comp.indiceAlternativoNombre)} (${escHtml(rezAltCorto)})
        </div>
        ${renderBarraDesvioHtml({
          diferenciaPesos: formatoDiferenciaPesos(comp.diferenciaTotalPesos),
          diferenciaPct: formatoDiferenciaPct(comp.diferenciaTotalPorcentual),
          resultado: comp.resultadoTotal,
          escalaDesvioPct,
          anchoDesvioMitadPct,
          nombrePactado: crono.indice.nombre,
          totalPactado: formatoPesos(comp.totalPactado),
          nombreAlternativo: comp.indiceAlternativoNombre,
          totalAlternativo: formatoPesos(comp.totalAlternativo),
        })}
        <div class="rezago-comp-bar">
          <span class="subtexto" style="font-size:11px">Rezago de ${escHtml(comp.indiceAlternativoNombre)}:</span>
          <select class="select-compacto" data-rezago-comp-alt="${escHtml(comp.indiceAlternativoId)}" aria-label="Rezago comparativo para ${escHtml(comp.indiceAlternativoNombre)}">
            ${opcionesRezAlt.map(([v, etq]) => `<option value="${v}" ${claveSel === v ? "selected" : ""}>${escHtml(etq)}</option>`).join("")}
          </select>
        </div>
        <div class="subtexto" style="font-size:11px">${sel ? "Mostrando detalle por cuota abajo." : "Tocá para ver la tabla cuota por cuota."}</div>
      </article>`;
  }).join("");

  const filasTabla = tablaActiva.cuotas.map((c) => {
    const clsC = c.resultado === ResultadoRelativo.GANO ? "texto-gano" : c.resultado === ResultadoRelativo.PERDIO ? "texto-perdio" : "";
    const clsA = c.diferenciaAcumuladaPesos.isNegative() ? "texto-perdio" : "texto-gano";
    return `
      <tr>
        <td><strong>${escHtml(c.codigo || `C${c.numero}`)}</strong></td>
        <td class="num">${escHtml(formatoPesos(c.montoPactado))}</td>
        <td class="num">${escHtml(formatoPesos(c.montoAlternativo))}</td>
        <td class="num ${clsC}">${escHtml(formatoDiferenciaPesos(c.diferenciaPesos))} (${escHtml(formatoDiferenciaPct(c.diferenciaPorcentual))})</td>
        <td class="num ${clsA}">${escHtml(formatoDiferenciaPesos(c.diferenciaAcumuladaPesos))} (${escHtml(formatoDiferenciaPct(c.diferenciaAcumuladaPorcentual))})</td>
      </tr>`;
  }).join("");

  const filasDivergentes = [...comparativas]
    .sort((a, b) => b.diferenciaTotalPorcentual.toNumber() - a.diferenciaTotalPorcentual.toNumber())
    .map((comp) => {
      const difPctNum = comp.diferenciaTotalPorcentual.toNumber() * 100;
      const anchoPct = Math.abs(difPctNum) < 0.005
        ? 0
        : Math.min(50, Math.max(2, (Math.abs(difPctNum) / escalaDesvioPct) * 50));
      const esGano = comp.resultadoTotal === ResultadoRelativo.GANO;
      const esPerdio = comp.resultadoTotal === ResultadoRelativo.PERDIO;
      const clsTxt = esGano ? "texto-gano" : esPerdio ? "texto-perdio" : "";
      const clsBarra = esGano ? "gano" : esPerdio ? "perdio" : "";
      const esPropioAlt = Boolean(comp.cronogramaAlternativo.indice?.esPropio);
      return `
        <div class="desvio-bloque" style="cursor:pointer;padding:6px 0;border-bottom:1px solid var(--grilla-suave)" data-sel-tabla="${escHtml(comp.indiceAlternativoId)}">
          <div class="fila-entre" style="gap:8px;flex-wrap:wrap">
            <strong style="font-size:13px">${escHtml(comp.indiceAlternativoNombre)}${esPropioAlt ? ` <span class="badge badge-propio">Propio</span>` : ""}</strong>
            <span class="${clsTxt}" style="font-size:12.5px;font-weight:700;font-variant-numeric:tabular-nums">
              ${escHtml(formatoDiferenciaPct(comp.diferenciaTotalPorcentual))} (${escHtml(formatoDiferenciaPesos(comp.diferenciaTotalPesos))})
            </span>
          </div>
          <div class="desvio-pista" role="img" aria-label="${escHtml(comp.indiceAlternativoNombre)} ${escHtml(formatoDiferenciaPct(comp.diferenciaTotalPorcentual))} vs pactado">
            <span class="desvio-centro"></span>
            ${anchoPct > 0 ? `<span class="desvio-barra ${clsBarra}" style="width:${anchoPct.toFixed(2)}%"></span>` : ""}
          </div>
        </div>`;
    }).join("");
  const escFmt = escalaDesvioPct.toFixed(1).replace(".", ",");

  return `
    <section class="tarjeta">
      <h3 class="titulo-card">Índices alternativos</h3>
      <p class="subtexto">Compará tu contrato pactado (${escHtml(crono.indice.nombre)}) contra otros índices en paralelo.</p>
      ${bloqueChips}
    </section>

    <section class="tarjeta">
      <h3 class="titulo-card">Barras divergentes vs. ${escHtml(crono.indice.nombre)} (0%)</h3>
      <p class="subtexto" style="margin-bottom:8px">Referencia total pactada: <strong>${escHtml(formatoPesos(crono.totalActualizado))}</strong> · Derecha = ganaste · Izquierda = perdiste.</p>
      ${filasDivergentes}
      <div class="desvio-escala" style="margin-top:6px">
        <span>−${escFmt}%</span>
        <span>0% (pactado)</span>
        <span>+${escFmt}%</span>
      </div>
    </section>

    <section class="tarjeta">
      <div class="fila-entre" style="flex-wrap:wrap;gap:8px">
        <h3 class="titulo-card">${escHtml(tituloGrafico)}</h3>
        ${selectorModoGraf}
      </div>
      <div class="leyenda">${leyenda}</div>
      <div class="grafico-caja">${svg}</div>
      ${esPers ? `<p class="grafico-nota-eje">Eje X: secuencia cronológica de hitos (espaciado uniforme, no proporcional a días).</p>` : ""}
    </section>

    ${tarjetasResumen}

    <section class="tarjeta">
      <h3 class="titulo-card">Detalle cuota por cuota vs ${escHtml(tablaActiva.indiceAlternativoNombre)}</h3>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead>
            <tr>
              <th>#</th>
              <th class="num">Pactado</th>
              <th class="num">Alternativo</th>
              <th class="num">Dif. cuota</th>
              <th class="num">Acumulado</th>
            </tr>
          </thead>
          <tbody>${filasTabla}</tbody>
        </table>
      </div>
    </section>`;
}

// --- Pantalla 3B: Índices propios (máximo 5 por usuario) ---

function renderPantallaPropios() {
  const lista = repo.indicesPropios || [];
  const lleno = lista.length >= MAX_INDICES_PROPIOS;

  const tarjetas = lista.length === 0
    ? `
      <section class="tarjeta">
        <h3 class="titulo-card">Creá tus propios índices o proyecciones</h3>
        <p class="subtexto" style="font-size:13.5px;line-height:1.5">
          Cargá hasta <strong>${MAX_INDICES_PROPIOS} índices propios mensuales</strong> (por nivel acumulado o por % mensual compuesto),
          opcionalmente empalmados desde IPC, UVA, ICL o cualquier índice oficial para proyectar contratos futuros o comparar escenarios.
        </p>
        <button type="button" class="btn-secundario" data-abrir-ayuda="campos:indices-propios">Ver guía paso a paso</button>
        <button type="button" class="btn-primario" data-accion="nuevo-propio">Crear mi primer índice propio</button>
      </section>`
    : lista.map((p) => {
        const claves = Object.keys(p.valores || {}).sort();
        const primera = claves[0];
        const ultima = claves[claves.length - 1];
        const cantEntrada = Object.keys(p.valoresEntrada || {}).length;
        const modoTxt = p.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL ? "% mensual compuesto" : "Nivel acumulado";
        const origenEmp = p.empalmadoDesde
          ? (repo.catalogoOficial?.indices?.[p.empalmadoDesde.indiceId]?.nombre || p.empalmadoDesde.indiceId)
          : null;
        return `
          <article class="tarjeta">
            <div class="fila-top">
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <h3 class="titulo-card" style="color:var(--texto);font-size:17px">${escHtml(p.nombreCorto)}</h3>
                  <span class="badge badge-propio">Propio</span>
                  ${p.empalmadoDesde ? `<span class="badge badge-vigente">Empalmado · ${escHtml(origenEmp)}</span>` : ""}
                </div>
                ${p.descripcion ? `<p class="subtexto" style="margin-top:2px">${escHtml(p.descripcion)}</p>` : ""}
                <p class="subtexto" style="margin-top:4px">
                  ${escHtml(modoTxt)} · ${escHtml(formatoClaveIndice(primera))} → ${escHtml(formatoClaveIndice(ultima))} · <strong>${cantEntrada}/${MAX_MESES_INDICE_PROPIO}</strong> meses cargados
                </p>
              </div>
            </div>
            <div class="acciones-tarjeta">
              <button type="button" class="btn-mini primario" data-editar-propio="${escHtml(p.id)}">Editar</button>
              <button type="button" class="btn-mini peligro" data-borrar-propio="${escHtml(p.id)}">Eliminar</button>
            </div>
          </article>`;
      }).join("");

  return `
    <div class="fila-entre" style="flex-wrap:wrap;gap:8px">
      <div>
        <h2 class="titulo-sec">Índices propios</h2>
        <p class="subtexto">Guardados solo en tu dispositivo (${lista.length} / ${MAX_INDICES_PROPIOS}). Se incluyen al exportar cartera. <button type="button" class="aviso-btn" style="padding:0;font-size:inherit;color:var(--violeta);text-decoration:underline" data-abrir-ayuda="campos:indices-propios">Ver guía paso a paso</button></p>
      </div>
      <button type="button" class="btn-mini primario" data-accion="nuevo-propio" ${lleno ? "disabled" : ""}>
        ${lleno ? `Límite alcanzado (${MAX_INDICES_PROPIOS}/${MAX_INDICES_PROPIOS})` : "+ Crear índice propio"}
      </button>
    </div>
    ${tarjetas}`;
}

// --- Pantalla 4: Datos, Fuentes y Respaldo de Cartera ---

function renderPantallaDatos() {
  const cat = repo.catalogo;
  const act = repo.estadoActualizacion;
  const actualizando = act.estado === EstadoRed.ACTUALIZANDO;

  const listaIndices = Object.values(cat.indices).map((s, idx) => {
    const ultVal = s.valores[s.ultimaClave];
    const guia = GUIA_INDICES.find((g) => g.id === s.id);
    return `
      ${idx > 0 ? `<hr class="divisor">` : ""}
      <div class="fila-entre">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:6px">
            <strong style="font-size:14px">${escHtml(s.nombre)}</strong>
            <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="indices:${escHtml(s.id)}" aria-label="Ver ficha de ${escHtml(s.nombre)}">?</button>
          </div>
          <div class="subtexto">${escHtml(s.frecuencia === "MENSUAL" ? "Mensual" : "Diario")} · Desde ${escHtml(formatoClaveIndice(s.primeraClave))}</div>
          ${guia ? `<div class="subtexto" style="margin-top:2px">Uso habitual: ${escHtml(guia.mayorUso)}</div>` : ""}
        </div>
        <div class="col-der">
          <div class="cifra" style="font-size:14px;color:var(--violeta)">${escHtml(formatoClaveIndice(s.ultimaClave))}</div>
          <div class="subtexto">${escHtml(formatoNumero(ultVal, 2))}</div>
        </div>
      </div>`;
  }).join("");

  let estadoMsg = "";
  if (act.estado === EstadoRed.ERROR && act.ultimoError) {
    estadoMsg = `<div class="aviso-discreto aviso-error"><span>${escHtml(act.ultimoError)}</span></div>`;
  } else if (act.estado === EstadoRed.OK) {
    estadoMsg = `<p class="subtexto" style="color:var(--dolar-texto);font-weight:600">Índices verificados y al día.</p>`;
  }

  return `
    <h2 class="titulo-sec">Ayuda y guía de índices</h2>
    <section class="tarjeta">
      <h3 class="titulo-card">¿Qué significa cada campo, etiqueta e índice?</h3>
      <p class="subtexto" style="font-size:13px">
        Consultá la explicación paso a paso de fecha base, primera cuota, periodicidad, regla de rezago, el significado
        de cada etiqueta (Provisoria, Facturada, Vigente, Ganaste/Perdiste) y la ficha completa de cada índice.
      </p>
      <div class="chips">
        <button type="button" class="btn-mini" data-abrir-ayuda="campos">Campos</button>
        <button type="button" class="btn-mini" data-abrir-ayuda="etiquetas">Etiquetas</button>
        <button type="button" class="btn-mini primario" data-abrir-ayuda="indices">Guía de índices</button>
      </div>
    </section>

    <h2 class="titulo-sec">Cartera y respaldo</h2>
    <section class="tarjeta">
      <h3 class="titulo-card">Exportar e importar cartera (.json)</h3>
      <p class="subtexto" style="font-size:13px">
        Guardá una copia de seguridad de tus <strong>${repo.contratos.length}</strong> contrato${repo.contratos.length === 1 ? "" : "s"}
        (con sus cuotas facturadas, estados y notas) para restaurarlos o pasarlos entre dispositivos.
      </p>
      <div class="grid-dos">
        <button type="button" class="btn-primario" data-accion="exportar-cartera">Exportar cartera (.json)</button>
        <button type="button" class="btn-secundario" data-accion="importar-cartera">Importar cartera (.json)</button>
      </div>
    </section>

    <h2 class="titulo-sec">Estado de los índices</h2>
    <section class="tarjeta">
      <div class="subtexto" style="font-weight:600">Última actualización de datos</div>
      <div class="cifra" style="font-size:19px;color:var(--violeta)">${escHtml(fechaLocal(cat.actualizado))} (hora de Argentina)</div>
      <p class="subtexto">
        Esta app web consulta automáticamente los índices publicados en sicheslabs.com y guarda el último archivo
        válido en tu dispositivo para funcionar incluso sin conexión.
      </p>
      ${estadoMsg}
      <button type="button" class="btn-primario" data-accion="actualizar-ahora" ${actualizando ? "disabled" : ""}>
        ${actualizando ? "Actualizando índices…" : "Actualizar ahora"}
      </button>
    </section>

    <section class="tarjeta">
      <h3 class="titulo-card">Último dato disponible por índice</h3>
      ${listaIndices}
    </section>

    <section class="tarjeta">
      <h3 class="titulo-card">Fuentes oficiales de los datos</h3>
      <p class="subtexto">Los índices se obtienen de organismos públicos y entidades oficiales de la República Argentina:</p>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.INDEC}" target="_blank" rel="noopener noreferrer">INDEC: IPC, ICC (Construcción) e IPIM (Mayorista) (indec.gob.ar)</a>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.DATOS_GOB}" target="_blank" rel="noopener noreferrer">datos.gob.ar: API de series de tiempo del IPC</a>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.BCRA}" target="_blank" rel="noopener noreferrer">BCRA: UVA, UVI, ICL, CER y Dólar Mayorista A3500 (bcra.gob.ar)</a>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.BNA}" target="_blank" rel="noopener noreferrer">Banco de la Nación Argentina (BNA): Dólar divisa y billete (bna.com.ar)</a>
      <hr class="divisor">
      <p style="margin:0;font-size:13px;font-weight:600">${escHtml(FUENTES_CONTRATOS.AVISO_INDEPENDIENTE)}</p>
    </section>

    <section class="tarjeta">
      <h3 class="titulo-card">Política de privacidad</h3>
      <p style="margin:0;font-size:13px;line-height:1.5">
        Contratos al Día no requiere cuenta, no tiene publicidad y no recopila ni envía datos personales ni tus contratos
        a servidores externos. Todo lo que cargues queda guardado únicamente en tu navegador (localStorage).
        La app solo se conecta a internet para descargar el archivo público de índices económicos y para contar la visita
        de forma anónima (GoatCounter, sin cookies).
      </p>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.POLITICA_PRIVACIDAD}" target="_blank" rel="noopener noreferrer">
        Ver Política de privacidad completa (sicheslabs.com)
      </a>
      <a class="enlace-oficial" href="${URL_MANUAL}" target="_blank" rel="noopener noreferrer">
        Ver manual de usuario (PDF, 9 páginas)
      </a>
      <a class="enlace-oficial" href="https://sicheslabs.com/" target="_blank" rel="noopener noreferrer">
        Visitar Siches Labs (sicheslabs.com)
      </a>
    </section>

    <p class="subtexto">
      Versión Web / PWA 1.7.0 · Siches Labs · Tipografías Inter y Space Grotesk (licencia SIL Open Font License 1.1).
      En iPhone podés instalarla desde Safari tocando Compartir → «Agregar a inicio».
    </p>`;
}

// --- Modales ---

/** Niveles compuestos mes a mes para la vista previa del editor (solo en modo % mensual). */
function calcularPreviewNiveles(m) {
  const previewNiveles = new Map();
  if (m.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL) {
    const baseStr = m.empalmadoDesde && m.valoresEmpalmados?.[m.empalmadoDesde.hastaClave]
      ? m.valoresEmpalmados[m.empalmadoDesde.hastaClave]
      : (m.baseNivel || "100");
    const baseDec = parsearMontoEntrada(baseStr);
    if (baseDec && baseDec.isPositive()) {
      const ordenadas = [...m.filas]
        .filter((f) => /^\d{4}-\d{2}$/.test(f.clave))
        .sort((a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0));
      let prev = baseDec;
      for (const f of ordenadas) {
        const limpio = String(f.valor ?? "").replace(/%/g, "").replace(/\u2212/g, "-").trim();
        const neg = limpio.startsWith("-");
        const mag = parsearMontoEntrada(limpio.replace(/^[+-]/, ""));
        const pct = mag ? (neg ? mag.neg() : mag) : null;
        if (!pct || pct.cmp(Decimal.parse("-100")) <= 0) break;
        prev = prev.mul(Decimal.ONE.add(pct.div(Decimal.HUNDRED, 10))).setScale(10);
        previewNiveles.set(f.clave, formatoNumero(prev, 2));
      }
    }
  }
  return previewNiveles;
}

function renderModal() {
  if (!estado.modal) {
    document.title = TITULO_APP;
    $modalRoot.innerHTML = "";
    return;
  }

  const m = estado.modal;
  if (m.tipo !== "informe") {
    document.title = TITULO_APP;
  }

  if (m.tipo === "ayuda") {
    let cuerpoAyuda = "";
    if (m.tab === "campos") {
      cuerpoAyuda = GUIA_CAMPOS.map((item) => `
        <article id="ayuda-${escHtml(item.id)}" class="tarjeta ${m.temaId === item.id ? "ayuda-card-destacada" : ""}">
          <h3 class="titulo-card" style="font-size:16px">${escHtml(item.titulo)}</h3>
          <p style="margin:0;font-size:13.5px;font-weight:600">${escHtml(item.resumen)}</p>
          <p class="ayuda-bloque subtexto" style="color:var(--texto)">${escHtml(item.detalle)}</p>
        </article>`).join("");
    } else if (m.tab === "etiquetas") {
      cuerpoAyuda = GUIA_ETIQUETAS.map((et) => `
        <article id="ayuda-${escHtml(et.id)}" class="tarjeta ${m.temaId === et.id ? "ayuda-card-destacada" : ""}">
          <div class="fila-entre">
            <span class="badge ${escHtml(et.clase)}">${escHtml(et.etiqueta)}</span>
            <span class="subtexto" style="font-weight:600">${escHtml(et.categoria)}</span>
          </div>
          <p class="ayuda-bloque">${escHtml(et.significado)}</p>
        </article>`).join("");
    } else {
      cuerpoAyuda = GUIA_INDICES.map((ind) => `
        <article id="ayuda-${escHtml(ind.id)}" class="tarjeta ${m.temaId === ind.id ? "ayuda-card-destacada" : ""}">
          <h3 class="titulo-card" style="font-size:16px">${escHtml(ind.nombre)}</h3>
          <p class="subtexto" style="font-weight:600">${escHtml(ind.frecuencia)}</p>
          <div>
            <div class="ayuda-etiqueta">Qué indica</div>
            <p class="ayuda-bloque">${escHtml(ind.queIndica)}</p>
          </div>
          <div>
            <div class="ayuda-etiqueta">Cómo se construye</div>
            <p class="ayuda-bloque">${escHtml(ind.comoSeConstruye)}</p>
          </div>
          <div>
            <div class="ayuda-etiqueta">Dónde tiene mayor uso</div>
            <p class="ayuda-bloque">${escHtml(ind.mayorUso)}</p>
          </div>
          ${ind.id === "indices-propios" ? `
            <div style="margin-top:8px">
              ${repo.indicesPropios.length > 0 ? `
                <div class="ayuda-etiqueta">Tus índices cargados (${repo.indicesPropios.length} / ${MAX_INDICES_PROPIOS})</div>
                <ul class="subtexto" style="margin:4px 0 8px;padding-left:18px;font-size:12.5px;color:var(--texto)">
                  ${repo.indicesPropios.map((p) => `<li><strong>${escHtml(p.nombreCorto || p.id)}</strong>${p.descripcion ? ` · ${escHtml(p.descripcion)}` : ""} <span class="subtexto">(${p.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL ? "% mensual compuesto" : "Nivel acumulado"})</span></li>`).join("")}
                </ul>
              ` : `<p class="subtexto" style="margin:4px 0 8px;font-size:12.5px">Todavía no cargaste índices propios.</p>`}
              <button type="button" class="aviso-btn" style="padding:0;font-size:12.5px;color:var(--violeta);text-decoration:underline" data-abrir-ayuda="campos:indices-propios">Ver guía paso a paso</button>
            </div>
          ` : ""}
        </article>`).join("");
    }

    $modalRoot.innerHTML = `
      <div class="informe-overlay" role="dialog" aria-modal="true" aria-label="Ayuda y guía de índices">
        <div class="informe-header">
          <strong style="font-family:var(--font-display);font-size:19px">Guía y ayuda</strong>
          <button type="button" class="aviso-btn" style="color:var(--ambar);font-size:14px" data-cerrar-modal="1">Cerrar</button>
        </div>
        <div class="informe-body">
          <div class="informe-hoja">
            <div class="segmentado" role="tablist">
              <button type="button" role="tab" class="${m.tab === "campos" ? "activo" : ""}" data-ayuda-tab="campos">Campos</button>
              <button type="button" role="tab" class="${m.tab === "etiquetas" ? "activo" : ""}" data-ayuda-tab="etiquetas">Etiquetas</button>
              <button type="button" role="tab" class="${m.tab === "indices" ? "activo" : ""}" data-ayuda-tab="indices">Índices</button>
            </div>
            <a class="enlace-oficial" href="${URL_MANUAL}" target="_blank" rel="noopener noreferrer">Ver manual de usuario completo (PDF, 9 páginas)</a>
            ${cuerpoAyuda}
            <button type="button" class="btn-secundario" data-cerrar-modal="1">Entendido, cerrar ayuda</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "descartarForm") {
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">¿Descartar cambios?</h3>
          <p class="subtexto" style="font-size:14px">Modificaste campos del contrato sin guardar. Si salís ahora, vas a perder esos cambios.</p>
          <div class="grid-dos">
            <button type="button" class="btn-secundario" data-cerrar-modal="1">Seguir editando</button>
            <button type="button" class="btn-peligro" data-accion="confirmar-descartar">Descartar</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "confirmarRecorteCuotas") {
    const esPers = m.contratoPendiente.modoCronograma === ModoCronograma.PERSONALIZADO;
    const textoDetalle = esPers
      ? `Al guardar el cronograma con <strong>${m.contratoPendiente.cantidadCuotas} hitos</strong>, se van a descartar los registros ya cargados en los hitos eliminados (${m.cuotasAfectadas.map((id) => escHtml(String(id))).join(", ")}). Los demás hitos conservan sus montos y notas.`
      : `Al bajar la cantidad a <strong>${m.contratoPendiente.cantidadCuotas} cuotas</strong>, se van a descartar los registros ya cargados en ${m.cuotasAfectadas.map((n) => `la cuota #${escHtml(String(n))}`).join(", ")}. Las demás cuotas conservan sus montos y notas.`;
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Confirmar cambio de cuotas</h3>
          <p class="subtexto" style="font-size:14px">${textoDetalle}</p>
          <div class="grid-dos">
            <button type="button" class="btn-secundario" data-cerrar-modal="1">Volver</button>
            <button type="button" class="btn-primario" data-accion="confirmar-recorte">Guardar igual</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "previewImportarCronograma") {
    const existentes = (estado.borrador?.cuotasPersonalizadas || []).length;
    const resumen = calcularResumenHitosBorrador(m.hitos);
    const conEstado = m.hitos.filter((h) => h.estadoInicial).length;
    const muestra = m.hitos.slice(0, 5).map((h) => `
      <div class="fila-entre" style="font-size:12px;gap:6px;padding:4px 0;border-bottom:1px solid var(--borde)">
        <div style="min-width:0;flex:1">
          <strong>${escHtml(h.codigo || h.id)}</strong>${h.etiqueta ? ` · ${escHtml(h.etiqueta)}` : ""}
          <div class="subtexto" style="font-size:11px">${escHtml(fechaCorta(h.fecha))}${h.fechaBaseline && h.fechaBaseline !== h.fecha ? ` (bl ${escHtml(fechaCorta(h.fechaBaseline))})` : ""}${h.estadoInicial ? ` · ${escHtml(h.estadoInicial)}` : ""}</div>
        </div>
        <div class="cifra" style="font-size:12px;color:var(--violeta)">${h.montoBase ? escHtml(formatoPesos(Decimal.parse(h.montoBase))) : "Sin monto"}</div>
      </div>`).join("");

    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true" style="max-height:88dvh;overflow-y:auto">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Vista previa · ${escHtml(m.origenEtiqueta)}</h3>
          <div class="resumen-importacion">
            <div><strong>${m.hitos.length}</strong> hito${m.hitos.length === 1 ? "" : "s"} listo${m.hitos.length === 1 ? "" : "s"} para importar</div>
            <div>Total base detectado: <strong>${escHtml(formatoPesos(resumen.totalBase))}</strong></div>
            ${resumen.sinMonto > 0 ? `<div class="subtexto" style="color:var(--texto)">${resumen.sinMonto} hito${resumen.sinMonto === 1 ? "" : "s"} sin monto base (podés completarlos en la lista antes de guardar).</div>` : ""}
            ${conEstado > 0 ? `<div class="subtexto">Se precargará el estado en ${conEstado} hito${conEstado === 1 ? "" : "s"}.</div>` : ""}
          </div>
          ${m.fechaBaseSugerida ? `
            <label class="switch-fila" style="font-size:13px">
              <span>Usar fecha base sugerida (<strong>${escHtml(fechaCorta(m.fechaBaseSugerida))}</strong>)</span>
              <input id="chk-usar-fecha-base-imp" type="checkbox" ${m.aplicarFechaBase ? "checked" : ""}>
            </label>` : ""}
          ${(m.advertencias || []).length > 0 ? `
            <div class="aviso-discreto aviso-alerta">
              <span>${m.advertencias.map((a) => escHtml(a)).join(" · ")}</span>
            </div>` : ""}
          <div>
            <div class="subtexto" style="font-weight:600;margin-bottom:4px">Primeros hitos (${Math.min(5, m.hitos.length)} de ${m.hitos.length})</div>
            ${muestra}
          </div>
          ${existentes > 0 ? `<p class="subtexto" style="font-size:12.5px">Ya tenés <strong>${existentes}</strong> hito${existentes === 1 ? "" : "s"} en el formulario. Elegí si querés reemplazarlos o agregar los nuevos.</p>` : ""}
          <div style="display:flex;flex-direction:column;gap:8px">
            <button type="button" class="btn-primario" data-accion="aplicar-import-reemplazar">
              ${existentes > 0 ? `Reemplazar hitos actuales (${m.hitos.length})` : `Aplicar ${m.hitos.length} hitos`}
            </button>
            ${existentes > 0 ? `<button type="button" class="btn-secundario" data-accion="aplicar-import-agregar">Agregar a los existentes (+${m.hitos.length})</button>` : ""}
            <button type="button" class="btn-mini" style="align-self:center" data-cerrar-modal="1">Cancelar</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "editorPropio") {
    const oficiales = Object.values(repo.catalogoOficial?.indices || {});
    const esPct = m.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL;
    const empOrigenNombre = m.empalmadoDesde
      ? (repo.catalogoOficial?.indices?.[m.empalmadoDesde.indiceId]?.nombre || m.empalmadoDesde.indiceId)
      : "";
    const cantEmpalmados = Object.keys(m.valoresEmpalmados || {}).length;

    // Vista previa en vivo de niveles compilados para modo PCT_MENSUAL
    const previewNiveles = calcularPreviewNiveles(m);

    const filasHtml = m.filas.map((f, idx) => `
      <div class="grilla-propio-fila" data-propio-fila="${idx}">
        <input type="month" data-propio-clave="${idx}" value="${escHtml(f.clave)}" aria-label="Mes AAAA-MM fila ${idx + 1}">
        <input type="text" inputmode="decimal" data-propio-valor="${idx}" placeholder="${esPct ? "Ej. 2,5" : "Ej. 105,4"}" value="${escHtml(f.valor)}" aria-label="${esPct ? "Porcentaje mensual" : "Nivel"} fila ${idx + 1}">
        <span class="grilla-propio-nivel">${esPct ? (previewNiveles.get(f.clave) ? `→ ${escHtml(previewNiveles.get(f.clave))}` : "—") : ""}</span>
        <button type="button" class="btn-mini peligro" data-propio-quitar-fila="${idx}" aria-label="Quitar mes">×</button>
      </div>`).join("");

    $modalRoot.innerHTML = `
      <div class="informe-overlay" role="dialog" aria-modal="true" aria-label="Editor de índice propio">
        <div class="informe-header">
          <strong style="font-family:var(--font-display);font-size:19px">${m.editandoId ? "Editar índice propio" : "Nuevo índice propio"}</strong>
          <button type="button" class="aviso-btn" style="color:var(--ambar);font-size:14px" data-cerrar-modal="1">Cerrar</button>
        </div>
        <div class="informe-body">
          <div class="informe-hoja">
            <details class="tarjeta" style="padding:10px 14px">
              <summary style="cursor:pointer;font-weight:600;font-size:13.5px;color:var(--violeta)">¿Cómo cargar un índice propio? Ver guía paso a paso</summary>
              <ol class="subtexto" style="margin:8px 0 0;padding-left:18px;line-height:1.5;font-size:12.5px">
                <li><strong>Nombre y descripción:</strong> elegí un nombre corto (ej. <em>INF-PROY</em>) y una descripción opcional.</li>
                <li><strong>Modo de carga:</strong> usá <em>% mensual compuesto</em> para proyectar variaciones mensuales (la app acumula el nivel) o <em>Nivel acumulado</em> si ya tenés la serie.</li>
                <li><strong>Empalme opcional:</strong> copiá los últimos meses de un índice oficial para seguir proyectando sin saltos.</li>
                <li><strong>Carga rápida:</strong> sumá meses de a uno, autocompletá un valor repetido o usá <em>Desde % anual → Calcular % mensual</em>.</li>
                <li><strong>Pegar desde Excel/CSV:</strong> pegá dos columnas (<code>AAAA-MM</code> y valor) para cargar varios meses juntos.</li>
                <li><strong>Guardá y usalo:</strong> al guardar queda disponible en tus contratos y se incluye en el respaldo <code>.json</code>.</li>
              </ol>
            </details>
            <section class="tarjeta">
              <div class="grid-dos">
                <div class="campo">
                  <label for="p-nombre-corto">Nombre corto (máx. 20)</label>
                  <input id="p-nombre-corto" type="text" maxlength="20" placeholder="Ej. INF-PROY, SAL-27" value="${escHtml(m.nombreCorto)}">
                </div>
                <div class="campo">
                  <label for="p-descripcion">Descripción (opcional)</label>
                  <input id="p-descripcion" type="text" maxlength="160" placeholder="Ej. Proyección REM 2027" value="${escHtml(m.descripcion)}">
                </div>
              </div>

              <div>
                <p class="subtexto" style="font-weight:600;margin-bottom:6px">Modo de carga</p>
                <div class="segmentado" role="tablist">
                  <button type="button" role="tab" class="${!esPct ? "activo" : ""}" data-propio-modo="${ModoCargaIndicePropio.NIVEL}">Nivel acumulado</button>
                  <button type="button" role="tab" class="${esPct ? "activo" : ""}" data-propio-modo="${ModoCargaIndicePropio.PCT_MENSUAL}">% mensual compuesto</button>
                </div>
              </div>

              ${esPct && !m.empalmadoDesde ? `
                <div class="campo">
                  <label for="p-base-nivel">Nivel base inicial (antes del 1.er mes cargado)</label>
                  <input id="p-base-nivel" type="text" inputmode="decimal" placeholder="100" value="${escHtml(m.baseNivel)}">
                </div>` : ""}
            </section>

            <section class="tarjeta">
              <div class="fila-entre">
                <h3 class="titulo-card">Empalmar desde índice oficial (opcional)</h3>
                ${m.empalmadoDesde ? `<button type="button" class="btn-mini peligro" data-propio-quitar-empalme="1">Quitar empalme</button>` : ""}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
                <select id="p-empalme-origen" class="select-compacto" style="flex:1;min-width:170px">
                  ${oficiales.map((s) => `<option value="${escHtml(s.id)}" ${m.empalmeOrigenId === s.id ? "selected" : ""}>${escHtml(s.nombre)} (${s.frecuencia.toLowerCase()})</option>`).join("")}
                </select>
                <input id="p-empalme-meses" type="number" min="1" max="60" value="${escHtml(m.empalmeMeses)}" style="width:78px;min-height:36px;padding:6px 8px;border:1px solid var(--borde);border-radius:10px" aria-label="Cantidad de meses a empalmar">
                <button type="button" class="btn-mini primario" data-propio-empalmar="1">Aplicar empalme</button>
              </div>
              ${m.empalmadoDesde ? `
                <div class="aviso-discreto aviso-alerta">
                  <span>Empalmado desde <strong>${escHtml(empOrigenNombre)}</strong> hasta <strong>${escHtml(formatoClaveIndice(m.empalmadoDesde.hastaClave))}</strong> (${cantEmpalmados} mes(es) base · nivel de cierre ${escHtml(m.baseNivel)}).</span>
                </div>` : ""}
              ${m.avisoEmpalme ? `<p class="subtexto" style="color:var(--violeta);font-weight:600">${escHtml(m.avisoEmpalme)}</p>` : ""}
            </section>

            <section class="tarjeta">
              <div class="fila-entre">
                <h3 class="titulo-card">Valores mensuales (${esPct ? "% mensual" : "Nivel"})</h3>
                <span class="badge ${m.filas.length > MAX_MESES_INDICE_PROPIO ? "badge-perdio" : "badge-vigente"}">${m.filas.length} / ${MAX_MESES_INDICE_PROPIO} meses</span>
              </div>

              <div style="display:flex;flex-direction:column;gap:6px">
                ${filasHtml}
              </div>

              <button type="button" class="btn-secundario" data-propio-agregar-mes="1">+ Agregar mes</button>

              <hr class="divisor">
              <div style="display:flex;flex-direction:column;gap:6px">
                <div class="subtexto" style="font-weight:600">Autocompletar valor repetido</div>
                ${esPct ? `
                  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                    <span class="subtexto" style="font-size:12px">Desde % anual:</span>
                    <input id="p-auto-anual" type="text" inputmode="decimal" value="${escHtml(m.autoAnual || "")}" placeholder="Ej. 35" style="width:76px;min-height:36px;padding:6px 8px;border:1px solid var(--borde);border-radius:10px" aria-label="Inflación anual estimada en porcentaje">
                    <button type="button" class="btn-mini" data-propio-calc-anual="1">Calcular % mensual</button>
                  </div>` : ""}
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                  <input id="p-auto-val" type="text" inputmode="decimal" value="${escHtml(m.autoValor)}" placeholder="${esPct ? "2,5" : "100"}" style="width:92px;min-height:36px;padding:6px 8px;border:1px solid var(--borde);border-radius:10px" aria-label="Valor a repetir">
                  <span class="subtexto">durante</span>
                  <input id="p-auto-cant" type="number" min="1" max="60" value="${escHtml(m.autoCantidad)}" style="width:72px;min-height:36px;padding:6px 8px;border:1px solid var(--borde);border-radius:10px" aria-label="Meses a autocompletar">
                  <span class="subtexto">meses</span>
                  <button type="button" class="btn-mini" data-propio-autocompletar="1">Autocompletar</button>
                </div>
              </div>

              <hr class="divisor">
              <div style="display:flex;flex-direction:column;gap:6px">
                <div class="subtexto" style="font-weight:600">Pegar desde Excel / CSV</div>
                <p class="subtexto" style="font-size:11.5px">Pegá dos columnas (<code>AAAA-MM&lt;tab&gt;valor</code>) o una columna de valores consecutivos desde el mes siguiente al último cargado.</p>
                <textarea id="p-texto-pegado" class="textarea-pegado" placeholder="2026-12\t2,5&#10;2027-01\t2,2">${escHtml(m.textoPegado)}</textarea>
                <button type="button" class="btn-mini" style="align-self:flex-start" data-propio-pegar="1">Cargar datos pegados</button>
              </div>
            </section>

            ${m.error ? `<div class="aviso-discreto aviso-error"><span>${escHtml(m.error)}</span></div>` : ""}

            <div class="grid-dos">
              <button type="button" class="btn-secundario" data-cerrar-modal="1">Cancelar</button>
              <button type="button" class="btn-primario" data-propio-guardar="1">Guardar índice propio</button>
            </div>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "borrarPropio") {
    const ind = repo.indicesPropios.find((p) => p.id === m.indiceId);
    if (!ind) {
      estado.modal = null;
      $modalRoot.innerHTML = "";
      return;
    }
    const check = verificarBorradoIndicePropio(ind.id, repo.contratos);
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">${check.puedeBorrar ? "Eliminar índice propio" : "No se puede eliminar"}</h3>
          <p class="subtexto" style="font-size:14px">
            ${check.puedeBorrar
              ? `¿Querés eliminar «${escHtml(ind.nombreCorto)}»?${check.mensaje ? ` ${escHtml(check.mensaje)}` : ""}`
              : escHtml(check.mensaje)}
          </p>
          <div class="${check.puedeBorrar ? "grid-dos" : ""}">
            <button type="button" class="btn-secundario" data-cerrar-modal="1">${check.puedeBorrar ? "Cancelar" : "Entendido"}</button>
            ${check.puedeBorrar ? `<button type="button" class="btn-peligro" data-accion="confirmar-borrar-propio">Eliminar</button>` : ""}
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "importar") {
    const an = m.analisis;
    const nProp = (an.indicesPropiosImportados || []).length;
    const nPropNuevos = (an.indicesPropiosNuevos || []).length;
    const nPropExist = (an.indicesPropiosExistentes || []).length;
    const hayNuevos = an.nuevos.length > 0 || nPropNuevos > 0;
    const hayExist = an.existentes.length > 0 || nPropExist > 0;
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Importar cartera</h3>
          <p class="subtexto" style="font-size:14px">
            Se validaron <strong>${an.importados.length}</strong> contrato${an.importados.length === 1 ? "" : "s"}
            (${an.nuevos.length} nuevo${an.nuevos.length === 1 ? "" : "s"}, ${an.existentes.length} existente${an.existentes.length === 1 ? "" : "s"})${nProp > 0 ? ` y <strong>${nProp}</strong> índice${nProp === 1 ? "" : "s"} propio${nProp === 1 ? "" : "s"}` : ""}.
          </p>
          ${hayExist ? `<p class="subtexto" style="font-size:12.5px">Elegí si querés sumar solo los nuevos o actualizar también los existentes (nunca duplica).</p>` : ""}
          <div style="display:flex;flex-direction:column;gap:8px">
            ${hayNuevos ? `<button type="button" class="btn-primario" data-accion="importar-solo-nuevos">Agregar solo los nuevos</button>` : ""}
            ${hayExist ? `<button type="button" class="btn-secundario" data-accion="importar-actualizar">Actualizar existentes y agregar nuevos</button>` : ""}
            <button type="button" class="btn-mini" style="align-self:center" data-cerrar-modal="1">Cancelar</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "borrar") {
    const contrato = repo.contratos.find((c) => c.id === m.contratoId);
    if (!contrato) {
      estado.modal = null;
      $modalRoot.innerHTML = "";
      return;
    }
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Eliminar contrato</h3>
          <p class="subtexto" style="font-size:14px">¿Querés borrar «${escHtml(contrato.nombre)}»? Esta acción no se puede deshacer.</p>
          <div class="grid-dos">
            <button type="button" class="btn-secundario" data-cerrar-modal="1">Cancelar</button>
            <button type="button" class="btn-peligro" data-accion="confirmar-borrar">Eliminar</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal(contrato);
    return;
  }

  const contrato = repo.contratos.find((c) => c.id === estado.contratoId);
  if (!contrato) {
    estado.modal = null;
    $modalRoot.innerHTML = "";
    return;
  }

  if (m.tipo === "cuota") {
    const res = liquidarContrato(repo.catalogo, contrato, hoyArgentina());
    const cuota = res.ok
      ? res.cronograma.cuotas.find((x) => (m.cuotaId != null ? String(x.id) === String(m.cuotaId) : x.numero === m.numero))
      : null;
    if (!cuota) {
      estado.modal = null;
      $modalRoot.innerHTML = "";
      return;
    }
    const esPers = contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
    const tituloCuota = cuota.codigo
      ? `${cuota.codigo} · ${fechaCorta(cuota.fecha)}`
      : `${esPers ? `Hito ${cuota.numero}` : `Cuota ${cuota.numero}`} · ${fechaCorta(cuota.fecha)}`;
    const actualJson = JSON.stringify({ estadoSel: m.estadoSel, montoTxt: m.montoTxt, notaTxt: m.notaTxt });
    const sucio = actualJson !== m.inicialJson;
    const opcionesEstado = [
      [EstadoCuotaManual.PENDIENTE, "Pendiente"],
      [EstadoCuotaManual.FACTURADA, "Facturada"],
      [EstadoCuotaManual.PAGADA, "Pagada"],
    ];

    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="fila-entre">
            <h3 class="titulo-card" style="color:var(--texto);font-size:18px">${escHtml(tituloCuota)}</h3>
            ${sucio ? `<span class="badge badge-cambios">Sin guardar</span>` : ""}
          </div>
          ${cuota.etiqueta ? `<p style="margin:0;font-size:13px;font-weight:600">${escHtml(cuota.etiqueta)}</p>` : ""}
          <p class="subtexto" style="font-size:13px">
            Calculado por contrato: <strong>${escHtml(formatoPesos(cuota.montoActualizado))}</strong>.
          </p>
          <div>
            <div class="subtexto" style="font-weight:600;margin-bottom:6px">Estado de la cuota</div>
            <div class="chips">
              ${opcionesEstado.map(([id, etq]) => `
                <button type="button" class="chip ${m.estadoSel === id ? "activo" : ""}" data-cuota-estado="${id}">${etq}</button>`).join("")}
            </div>
          </div>
          <div class="campo ${m.error ? "error" : ""}">
            <label for="m-real-input">Monto real facturado ($) · opcional</label>
            <input id="m-real-input" type="text" inputmode="decimal" placeholder="Ej. ${escHtml(formatearMontoEnVivo(cuota.montoActualizado.toFixedString(2).replace(".", ",")))}" value="${escHtml(m.montoTxt)}">
            ${m.error ? `<p class="texto-error">${escHtml(m.error)}</p>` : ""}
          </div>
          <div class="campo">
            <label for="m-nota-input">Nota breve · opcional (nro. factura, fecha cobro)</label>
            <input id="m-nota-input" type="text" maxlength="160" placeholder="Ej. FC A 0001-00004521 · Cobrada 05/06" value="${escHtml(m.notaTxt)}">
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:8px 0;border-top:1px solid var(--borde)">
            <span class="subtexto" style="font-size:12px;font-weight:600;margin-right:auto">Agendar vencimiento:</span>
            <button type="button" class="btn-mini" data-accion="cuota-ics">Descargar .ics</button>
            <a class="btn-mini primario" href="${escHtml(urlGoogleCalendarCuota(res.cronograma, cuota))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Google Calendar</a>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
            ${(cuota.montoFacturadoReal || cuota.nota || cuota.estadoManual) ? `<button type="button" class="btn-peligro" data-accion="limpiar-cuota">Restablecer</button>` : ""}
            <button type="button" class="btn-secundario" style="width:auto" data-cerrar-modal="1">Cancelar</button>
            <button type="button" class="btn-primario" style="width:auto" data-accion="guardar-cuota">Guardar cuota</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal(contrato);
    return;
  }

  if (m.tipo === "informe") {
    const inf = armarInformeContrato(repo.catalogo, contrato, estado.indicesComp, hoyArgentina());
    if (!inf) {
      estado.modal = null;
      document.title = TITULO_APP;
      $modalRoot.innerHTML = "";
      return;
    }
    // El navegador toma `document.title` como nombre sugerido al imprimir / "Guardar como PDF"
    document.title = nombreArchivoInformePdf(inf.nombreContrato, hoyArgentina());

    const tieneReal = inf.cronograma.some((f) => f.montoFacturadoReal != null);
    const filasCrono = inf.cronograma.map((f) => `
      <tr>
        <td>
          <strong>${escHtml(f.codigo || `#${f.numero}`)}</strong>
          ${f.etiqueta ? `<div style="font-size:10.5px;color:var(--texto-sec);max-width:190px;white-space:normal">${escHtml(f.etiqueta)}</div>` : ""}
        </td>
        <td>
          ${escHtml(f.fecha)}
          ${f.desvioTexto ? `<div style="font-size:10px;color:var(--violeta);font-weight:600">${escHtml(f.desvioTexto)}</div>` : ""}
          ${f.mostrarFechaEstimada ? `<div><span class="badge badge-estimada" style="font-size:9px;padding:1px 5px">Fecha estimada</span></div>` : ""}
        </td>
        <td>${escHtml(f.indiceAplicado)}</td>
        <td class="num">${escHtml(f.factor)}</td>
        <td class="num"><strong>${escHtml(f.montoActualizado)}</strong></td>
        ${tieneReal ? `<td class="num">${escHtml(f.montoFacturadoReal || "—")}</td>` : ""}
        <td>${escHtml(f.estado)}${f.nota ? ` · ${escHtml(f.nota)}` : ""}</td>
      </tr>`).join("");

    const modoInf = inf.esPersonalizado
      ? (estado.modoGraficoComp === "acumulado" ? "acumulado" : "porcentaje")
      : "pesos";
    const tituloGraficoInf = modoInf === "porcentaje"
      ? "Evolución de índices (% vs. fecha base)"
      : modoInf === "acumulado"
        ? "Evolución del total acumulado ($)"
        : "Evolución cuota por cuota ($)";
    const svgComp = inf.comparativas.length > 0
      ? svgComparativaDesdeInforme(inf, modoInf)
      : "";

    const bloquesComp = inf.comparativas.map((c) => `
      <div class="tarjeta">
        <div class="fila-entre">
          <strong>vs ${escHtml(c.indiceNombre)}${c.esPropio ? ` <span class="badge badge-propio">Propio</span>` : ""}</strong>
          ${badgeResultadoHtml(c.resultado)}
        </div>
        <div class="subtexto" style="font-size:11.5px">${escHtml(c.leyendaRezago)}</div>
        <p style="margin:0;font-size:13px">${escHtml(c.frase)}</p>
        ${renderBarraDesvioHtml({
          diferenciaPesos: c.diferenciaPesos,
          diferenciaPct: c.diferenciaPct,
          resultado: c.resultado,
          escalaDesvioPct: c.escalaDesvioPct,
          anchoDesvioMitadPct: c.anchoDesvioMitadPct,
          nombrePactado: inf.indicePactadoNombre,
          totalPactado: c.totalPactado,
          nombreAlternativo: c.indiceNombre,
          totalAlternativo: c.totalAlternativo,
        })}
      </div>`).join("");

    $modalRoot.innerHTML = `
      <div class="informe-overlay" role="dialog" aria-modal="true" aria-label="Informe de contrato">
        <div class="informe-header no-print">
          <strong style="font-family:var(--font-display);font-size:19px">${escHtml(inf.titulo)}</strong>
          <div style="display:flex;gap:12px;align-items:center">
            <button type="button" class="aviso-btn" style="color:var(--ambar);font-size:14px" data-accion="imprimir-pdf">Guardar PDF</button>
            <button type="button" class="aviso-btn" style="color:var(--crema);font-size:14px" data-cerrar-modal="1">Cerrar</button>
          </div>
        </div>
        <div class="informe-body">
          <div class="informe-hoja">
            <div>
              <h2 class="titulo-sec" style="color:var(--violeta);font-size:23px">${escHtml(inf.nombreContrato)}</h2>
              <p class="subtexto" style="margin-top:4px">${escHtml(inf.meta)}</p>
              <p class="subtexto">${escHtml(inf.emitido)}</p>
            </div>

            <div class="informe-destacado">
              <div class="fila-entre" style="gap:6px;flex-wrap:wrap">
                <strong style="font-size:13.5px">${escHtml(inf.proximaCuota.titulo)}</strong>
                <div style="display:flex;gap:5px;align-items:center">
                  ${inf.proximaCuota.mostrarFechaEstimada ? `<span class="badge badge-estimada">Fecha estimada</span>` : ""}
                  ${inf.proximaCuota.esProvisoria ? `<span class="badge" style="background:var(--violeta);color:var(--crema)">PROVISORIA</span>` : ""}
                </div>
              </div>
              <div class="cifra" style="font-size:28px;color:var(--violeta)">${escHtml(inf.proximaCuota.monto)}</div>
              <div style="font-size:13px">${escHtml(inf.proximaCuota.detalle)}</div>
            </div>

            <div class="grid-dos">
              ${inf.tarjetas.map((t) => `
                <div class="tarjeta">
                  <div class="subtexto" style="font-size:11.5px">${escHtml(t.titulo)}</div>
                  <div class="cifra" style="font-size:18px;color:var(--violeta)">${escHtml(t.valor)}</div>
                  <div class="subtexto" style="font-size:11px">${escHtml(t.detalle)}</div>
                </div>`).join("")}
            </div>

            <section class="tarjeta">
              <h3 class="titulo-card">Cronograma de cuotas</h3>
              <div class="tabla-scroll">
                <table class="tabla">
                  <thead>
                    <tr>
                      <th>Cuota</th>
                      <th>Vence</th>
                      <th>Índice</th>
                      <th class="num">Factor</th>
                      <th class="num">Calculado</th>
                      ${tieneReal ? `<th class="num">Facturado real</th>` : ""}
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>${filasCrono}</tbody>
                </table>
              </div>
            </section>

            ${inf.comparativas.length > 0 ? `
              <section style="display:flex;flex-direction:column;gap:10px">
                <h3 class="titulo-card" style="font-size:18px">Comparativa contra índices alternativos</h3>
                <div class="tarjeta">
                  <div class="fila-entre" style="flex-wrap:wrap;gap:8px">
                    <strong style="font-size:13.5px;color:var(--violeta)">${escHtml(tituloGraficoInf)}</strong>
                    ${inf.esPersonalizado ? `
                      <div class="segmentado chico no-print" role="tablist" aria-label="Modo del gráfico en informe">
                        <button type="button" role="tab" class="${modoInf === "porcentaje" ? "activo" : ""}" data-modo-grafico-inf="porcentaje">Variación %</button>
                        <button type="button" role="tab" class="${modoInf === "acumulado" ? "activo" : ""}" data-modo-grafico-inf="acumulado">Acumulado $</button>
                      </div>` : ""}
                  </div>
                  <div class="leyenda">
                    <span class="leyenda-item"><span class="punto" style="background:var(--violeta)"></span>${escHtml(inf.indicePactadoNombre)} (pactado)</span>
                    ${inf.comparativas.map((c, idx) => `<span class="leyenda-item"><span class="punto" style="background:${colorIndiceComparativa(c.indiceId, idx)}"></span>${escHtml(c.indiceNombre)}</span>`).join("")}
                  </div>
                  <div class="grafico-caja">${svgComp}</div>
                  ${inf.esPersonalizado ? `<p class="grafico-nota-eje">Eje X: secuencia cronológica de hitos (espaciado uniforme, no proporcional a días).</p>` : ""}
                </div>
                ${bloquesComp}
              </section>` : ""}

            <section class="tarjeta">
              <h3 class="titulo-card">Metodología y fuentes</h3>
              <ul style="margin:0;padding-left:18px;font-size:12px;color:var(--texto-sec);display:flex;flex-direction:column;gap:5px">
                ${[...inf.notas, ...inf.fuentes].map((n) => `<li>${escHtml(n)}</li>`).join("")}
              </ul>
            </section>

            <button type="button" class="btn-primario no-print" data-accion="imprimir-pdf">
              Imprimir / Guardar como PDF
            </button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal(contrato);
  }
}

// --- Enlace de eventos ---

function enlazarEventosContenido() {
  // Búsqueda y filtros en lista
  const $busq = $contenido.querySelector("#input-busqueda");
  if ($busq) {
    $busq.addEventListener("input", (e) => {
      const pos = e.target.selectionStart;
      estado.busqueda = e.target.value;
      render();
      const nuevo = $contenido.querySelector("#input-busqueda");
      if (nuevo) {
        nuevo.focus();
        nuevo.setSelectionRange(pos, pos);
      }
    });
  }

  $contenido.querySelectorAll("[data-filtro-estado]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.filtroEstado = btn.dataset.filtroEstado;
      render();
    });
  });

  $contenido.querySelectorAll("[data-abrir-detalle]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-card-accion]")) return;
      abrirDetalle(el.dataset.abrirDetalle);
    });
  });

  $contenido.querySelectorAll("[data-card-accion]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const accion = btn.dataset.cardAccion;
      if (accion === "abrir") abrirDetalle(id);
      else if (accion === "editar") {
        const c = repo.contratos.find((x) => x.id === id);
        if (c) abrirFormulario(c);
      } else if (accion === "duplicar") ejecutarDuplicar(id);
      else if (accion === "archivar") ejecutarArchivarToggle(id);
      else if (accion === "borrar") {
        estado.modal = { tipo: "borrar", contratoId: id };
        renderModal();
      }
    });
  });

  $contenido.querySelectorAll("[data-accion='nuevo-contrato']").forEach((btn) => {
    btn.addEventListener("click", () => abrirFormulario(null));
  });
  $contenido.querySelector("[data-accion='cargar-ejemplo']")?.addEventListener("click", () => {
    const ej = contratoEjemplo();
    repo.guardarContrato(ej);
    mostrarToast("Contrato de ejemplo cargado");
    abrirDetalle(ej.id);
  });
  $contenido.querySelectorAll("[data-accion='exportar-cartera']").forEach((btn) => {
    btn.addEventListener("click", () => ejecutarExportarCartera());
  });
  $contenido.querySelectorAll("[data-accion='importar-cartera']").forEach((btn) => {
    btn.addEventListener("click", () => iniciarImportarCartera());
  });
  $contenido.querySelector("[data-accion='reintentar-red']")?.addEventListener("click", () => repo.actualizarRemoto());
  $contenido.querySelector("[data-accion='actualizar-ahora']")?.addEventListener("click", () => repo.actualizarRemoto());

  // Acciones de pantalla Índices propios y acceso rápido desde formulario
  $contenido.querySelectorAll("[data-accion='nuevo-propio'], [data-accion='nuevo-propio-inline']").forEach((btn) => {
    btn.addEventListener("click", () => abrirEditorIndicePropio(null));
  });
  $contenido.querySelectorAll("[data-editar-propio]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ind = repo.indicesPropios.find((p) => p.id === btn.dataset.editarPropio);
      if (ind) abrirEditorIndicePropio(ind);
    });
  });
  $contenido.querySelectorAll("[data-borrar-propio]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.modal = { tipo: "borrarPropio", indiceId: btn.dataset.borrarPropio };
      renderModal();
    });
  });

  $contenido.querySelectorAll("[data-abrir-ayuda]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const [tab, tema] = String(btn.dataset.abrirAyuda || "campos").split(":");
      abrirAyuda(tab || "campos", tema || null);
    });
  });

  // Eventos del formulario
  const form = $contenido.querySelector("#form-contrato");
  if (form) {
    const syncText = (sel, key) => {
      form.querySelector(sel)?.addEventListener("input", (e) => {
        estado.borrador[key] = e.target.value;
        renderTopbar();
      });
    };
    syncText("#f-nombre", "nombre");
    enlazarCampoMonto(form.querySelector("#f-monto"), (val) => {
      estado.borrador.montoTotal = val;
      renderTopbar();
    });
    syncText("#f-cuotas", "cantidadCuotas");
    syncText("#f-meses-rez", "mesesRezago");
    syncText("#f-dias-rez", "diasRezago");

    form.querySelector("#f-fecha-base")?.addEventListener("change", (e) => {
      estado.borrador.fechaBase = e.target.value;
      if (estado.borrador.modoCronograma !== ModoCronograma.PERSONALIZADO && estado.borrador.fechaPrimeraCuota < e.target.value) {
        estado.borrador.fechaPrimeraCuota = e.target.value;
      }
      render();
    });
    form.querySelector("#f-fecha-primera")?.addEventListener("change", (e) => {
      estado.borrador.fechaPrimeraCuota = e.target.value;
      renderTopbar();
    });
    form.querySelector("#f-dias-habiles")?.addEventListener("change", (e) => {
      estado.borrador.diasHabiles = e.target.checked;
      renderTopbar();
    });
    form.querySelector("#f-usar-baseline")?.addEventListener("change", (e) => {
      estado.borrador.usarFechaBaseline = e.target.checked;
      renderTopbar();
    });

    form.querySelectorAll("[data-form-crono]").forEach((btn) => {
      btn.addEventListener("click", () => {
        estado.borrador.modoCronograma = btn.dataset.formCrono;
        estado.mostrarErrores = false;
        render();
      });
    });

    form.querySelector("[data-accion='importar-gantt']")?.addEventListener("click", () => {
      $inputImportarGantt.value = "";
      $inputImportarGantt.click();
    });
    form.querySelector("[data-accion='importar-planilla']")?.addEventListener("click", () => {
      $inputImportarPlanilla.value = "";
      $inputImportarPlanilla.click();
    });
    form.querySelector("[data-accion='descargar-plantilla']")?.addEventListener("click", () => {
      const csv = generarPlantillaCsv();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "plantilla-cronograma-cobros.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      mostrarToast("Plantilla CSV descargada");
    });

    form.querySelector("[data-accion='agregar-hito']")?.addEventListener("click", () => {
      const lista = estado.borrador.cuotasPersonalizadas || [];
      const ultimaFecha = lista.length > 0 ? lista[lista.length - 1].fecha : (estado.borrador.fechaBase || hoyArgentina());
      const nuevoId = `hito-${(crypto.randomUUID ? crypto.randomUUID() : String(Date.now())).slice(0, 8)}`;
      lista.push({
        id: nuevoId,
        codigo: "",
        etiqueta: "",
        fecha: ultimaFecha,
        fechaBaseline: "",
        montoBase: "",
        esEstimada: false,
        pctAvanceOrigen: null,
      });
      estado.borrador.cuotasPersonalizadas = lista;
      render();
    });

    form.querySelectorAll("[data-borrar-hito]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.borrarHito, 10);
        if (Number.isInteger(idx) && idx >= 0) {
          estado.borrador.cuotasPersonalizadas.splice(idx, 1);
          render();
        }
      });
    });

    form.querySelectorAll("[data-hito-campo]").forEach((inp) => {
      const evento = inp.type === "date" ? "change" : "input";
      inp.addEventListener(evento, (e) => {
        const idx = parseInt(inp.dataset.hitoIdx, 10);
        const campo = inp.dataset.hitoCampo;
        if (estado.borrador.cuotasPersonalizadas[idx]) {
          estado.borrador.cuotasPersonalizadas[idx][campo] = e.target.value;
          renderTopbar();
        }
      });
    });

    form.querySelectorAll("[data-hito-est]").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        const idx = parseInt(chk.dataset.hitoEst, 10);
        if (estado.borrador.cuotasPersonalizadas[idx]) {
          estado.borrador.cuotasPersonalizadas[idx].esEstimada = e.target.checked;
          renderTopbar();
        }
      });
    });

    form.querySelectorAll("[data-hito-monto]").forEach((inp) => {
      const idx = parseInt(inp.dataset.hitoMonto, 10);
      enlazarCampoMonto(inp, (val) => {
        if (estado.borrador.cuotasPersonalizadas[idx]) {
          estado.borrador.cuotasPersonalizadas[idx].montoBase = val;
          const $tot = form.querySelector("#resumen-total-base");
          if ($tot) {
            const res = calcularResumenHitosBorrador(estado.borrador.cuotasPersonalizadas);
            $tot.textContent = formatoPesos(res.totalBase);
          }
          renderTopbar();
        }
      });
    });

    form.querySelectorAll("[data-form-per]").forEach((btn) => {
      btn.addEventListener("click", () => {
        estado.borrador.periodicidad = btn.dataset.formPer;
        render();
      });
    });
    form.querySelectorAll("[data-form-indice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nuevo = btn.dataset.formIndice;
        estado.borrador.indiceId = nuevo;
        estado.borrador.indicesComparacion = (estado.borrador.indicesComparacion || []).filter((id) => id !== nuevo);
        if (repo.catalogo?.indices?.[nuevo]?.esPropio) {
          estado.borrador.modoRezago = ModoRezago.ULTIMO_PUBLICADO;
        }
        render();
      });
    });
    form.querySelectorAll("[data-form-modo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        estado.borrador.modoRezago = btn.dataset.formModo;
        render();
      });
    });
    form.querySelectorAll("[data-form-meses]").forEach((btn) => {
      btn.addEventListener("click", () => {
        estado.borrador.mesesRezago = btn.dataset.formMeses;
        render();
      });
    });
    form.querySelectorAll("[data-form-comp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.formComp;
        const lista = new Set(estado.borrador.indicesComparacion || []);
        if (lista.has(id)) lista.delete(id);
        else lista.add(id);
        estado.borrador.indicesComparacion = [...lista];
        render();
      });
    });
    form.querySelector("[data-accion='cancelar-form']")?.addEventListener("click", () => {
      solicitarSalirDeFormulario(estado.editandoId ? "detalle" : "lista");
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const res = validarBorradorContrato(estado.borrador, repo.catalogo);
      if (!res.valido) {
        estado.mostrarErrores = true;
        render();
        return;
      }
      if (estado.editandoId) {
        const afectadas = res.contrato.modoCronograma === ModoCronograma.PERSONALIZADO
          ? cuotasConRegistrosAfectados(estado.borrador, res.contrato.cuotasPersonalizadas)
          : cuotasConRegistrosAfectados(estado.borrador, res.contrato.cantidadCuotas);
        if (afectadas.length > 0) {
          estado.modal = { tipo: "confirmarRecorteCuotas", cuotasAfectadas: afectadas, contratoPendiente: res.contrato };
          renderModal();
          return;
        }
      }
      repo.guardarContrato(res.contrato);
      mostrarToast(estado.editandoId ? "Cambios guardados correctamente" : "Contrato creado y guardado");
      abrirDetalle(res.contrato.id);
    });
  }

  // Eventos del detalle
  $contenido.querySelector("[data-accion='editar-actual']")?.addEventListener("click", () => {
    const c = repo.contratos.find((x) => x.id === estado.contratoId);
    if (c) abrirFormulario(c);
  });
  $contenido.querySelectorAll("[data-subtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.subTab = btn.dataset.subtab;
      render();
    });
  });
  $contenido.querySelectorAll("[data-editar-cuota]").forEach((el) => {
    el.addEventListener("click", () => {
      const cuotaId = String(el.dataset.editarCuota || "");
      const contrato = repo.contratos.find((x) => x.id === estado.contratoId);
      if (!contrato) return;
      const res = liquidarContrato(repo.catalogo, contrato, hoyArgentina());
      const cuota = res.ok ? res.cronograma.cuotas.find((x) => String(x.id) === cuotaId) : null;
      if (!cuota) return;
      const estActual = cuota.estadoManual || (estadoDeCuota(cuota, hoyArgentina()).id === "PAGADA"
        ? EstadoCuotaManual.PAGADA
        : EstadoCuotaManual.PENDIENTE);
      const montoTxt = cuota.montoFacturadoReal
        ? formatearMontoEnVivo(cuota.montoFacturadoReal.stripTrailingZeros().toPlainString().replace(".", ","))
        : "";
      const notaTxt = cuota.nota || "";
      estado.modal = {
        tipo: "cuota",
        cuotaId: String(cuota.id),
        numero: cuota.numero,
        estadoSel: estActual,
        montoTxt,
        notaTxt,
        inicialJson: JSON.stringify({ estadoSel: estActual, montoTxt, notaTxt }),
        error: null,
      };
      renderModal();
    });
  });
  $contenido.querySelectorAll("[data-toggle-comp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.toggleComp;
      const lista = [...estado.indicesComp];
      const idx = lista.indexOf(id);
      if (idx >= 0) {
        if (lista.length > 1) lista.splice(idx, 1);
      } else {
        lista.push(id);
      }
      estado.indicesComp = lista;
      if (!lista.includes(estado.tablaIndiceId)) estado.tablaIndiceId = lista[0] || "";
      render();
    });
  });
  $contenido.querySelectorAll("[data-modo-grafico]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.modoGraficoComp = btn.dataset.modoGrafico;
      render();
    });
  });
  $contenido.querySelectorAll("[data-rezago-comp-alt]").forEach((sel) => {
    sel.addEventListener("click", (e) => e.stopPropagation());
    sel.addEventListener("change", (e) => {
      e.stopPropagation();
      const altId = sel.dataset.rezagoCompAlt;
      const nuevoRez = parsearSelectRezagoAlt(e.target.value);
      const contrato = repo.contratos.find((x) => x.id === estado.contratoId);
      if (!contrato || !nuevoRez) return;
      const mapaRez = { ...(contrato.rezagosComparacion || {}), [altId]: nuevoRez };
      repo.guardarContrato({ ...contrato, rezagosComparacion: mapaRez });
    });
  });
  $contenido.querySelectorAll("[data-sel-tabla]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-rezago-comp-alt]")) return;
      estado.tablaIndiceId = el.dataset.selTabla;
      render();
    });
  });
}

function enlazarEventosModal(contrato = null) {
  $modalRoot.querySelectorAll("[data-cerrar-modal]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target === el || el.tagName === "BUTTON") {
        estado.modal = null;
        renderModal();
      }
    });
  });

  $modalRoot.querySelectorAll("[data-ayuda-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.modal.tab = btn.dataset.ayudaTab;
      estado.modal.temaId = null;
      renderModal();
    });
  });

  $modalRoot.querySelectorAll("[data-abrir-ayuda]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const [tab, tema] = String(btn.dataset.abrirAyuda || "campos").split(":");
      abrirAyuda(tab || "campos", tema || null);
    });
  });

  $modalRoot.querySelector("[data-accion='confirmar-descartar']")?.addEventListener("click", () => {
    ejecutarDestinoSalida(estado.modal.destino);
  });

  $modalRoot.querySelector("[data-accion='confirmar-recorte']")?.addEventListener("click", () => {
    const c = estado.modal.contratoPendiente;
    repo.guardarContrato(c);
    mostrarToast("Cambios guardados correctamente");
    abrirDetalle(c.id);
  });

  $modalRoot.querySelector("[data-accion='importar-solo-nuevos']")?.addEventListener("click", () => {
    const an = estado.modal.analisis;
    const res = aplicarImportacionCartera(
      repo.contratos,
      an.importados,
      "solo_nuevos",
      repo.indicesPropios,
      an.indicesPropiosImportados || [],
    );
    repo.reemplazarCartera(res.contratos, res.indicesPropios);
    estado.modal = null;
    const extraP = res.indicesAgregados > 0 ? `, ${res.indicesAgregados} índice(s) propio(s)` : "";
    mostrarToast(`Importación lista: ${res.agregados} nuevo(s), ${res.omitidos} omitido(s)${extraP}.`);
    render();
  });

  $modalRoot.querySelector("[data-accion='importar-actualizar']")?.addEventListener("click", () => {
    const an = estado.modal.analisis;
    const res = aplicarImportacionCartera(
      repo.contratos,
      an.importados,
      "actualizar_existentes",
      repo.indicesPropios,
      an.indicesPropiosImportados || [],
    );
    repo.reemplazarCartera(res.contratos, res.indicesPropios);
    estado.modal = null;
    const extraP = (res.indicesAgregados + res.indicesActualizados) > 0
      ? `, ${res.indicesAgregados + res.indicesActualizados} índice(s) propio(s)`
      : "";
    mostrarToast(`Importación lista: ${res.agregados} nuevo(s), ${res.actualizados} actualizado(s)${extraP}.`);
    render();
  });

  $modalRoot.querySelector("[data-accion='confirmar-borrar-propio']")?.addEventListener("click", () => {
    const id = estado.modal?.indiceId;
    if (!id) return;
    const res = repo.eliminarIndicePropio(id);
    if (!res.ok) {
      mostrarToast(res.mensaje);
      renderModal();
      return;
    }
    estado.modal = null;
    mostrarToast("Índice propio eliminado");
    render();
  });

  // Eventos del editor de índice propio
  if (estado.modal?.tipo === "editorPropio") {
    const m = estado.modal;
    $modalRoot.querySelector("#p-nombre-corto")?.addEventListener("input", (e) => {
      m.nombreCorto = e.target.value;
      m.error = null;
    });
    $modalRoot.querySelector("#p-descripcion")?.addEventListener("input", (e) => {
      m.descripcion = e.target.value;
    });
    $modalRoot.querySelector("#p-base-nivel")?.addEventListener("input", (e) => {
      m.baseNivel = e.target.value;
      m.error = null;
    });
    $modalRoot.querySelector("#p-empalme-origen")?.addEventListener("change", (e) => {
      m.empalmeOrigenId = e.target.value;
    });
    $modalRoot.querySelector("#p-empalme-meses")?.addEventListener("input", (e) => {
      m.empalmeMeses = e.target.value;
    });
    $modalRoot.querySelector("#p-auto-anual")?.addEventListener("input", (e) => {
      m.autoAnual = e.target.value;
    });
    $modalRoot.querySelector("[data-propio-calc-anual]")?.addEventListener("click", () => {
      const limpio = String(m.autoAnual || "").replace(/%/g, "").replace(/\u2212/g, "-").trim();
      const neg = limpio.startsWith("-");
      const mag = parsearMontoEntrada(limpio.replace(/^[+-]/, ""));
      const anualNum = mag ? (neg ? -mag.toNumber() : mag.toNumber()) : NaN;
      if (!Number.isFinite(anualNum) || anualNum <= -100 || anualNum > 10000) {
        m.error = "Ingresá un % anual válido (ej. 35 o 30).";
        renderModal();
        return;
      }
      const mensualPct = (Math.pow(1 + anualNum / 100, 1 / 12) - 1) * 100;
      const formateado = mensualPct.toFixed(4).replace(".", ",");
      m.autoValor = formateado;
      m.error = null;
      mostrarToast(`${anualNum.toString().replace(".", ",")}% anual ≈ ${formateado}% mensual compuesto`);
      renderModal();
    });
    $modalRoot.querySelector("#p-auto-val")?.addEventListener("input", (e) => {
      m.autoValor = e.target.value;
    });
    $modalRoot.querySelector("#p-auto-cant")?.addEventListener("input", (e) => {
      m.autoCantidad = e.target.value;
    });
    $modalRoot.querySelector("#p-texto-pegado")?.addEventListener("input", (e) => {
      m.textoPegado = e.target.value;
    });

    $modalRoot.querySelectorAll("[data-propio-modo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        m.modoCarga = btn.dataset.propioModo;
        m.error = null;
        renderModal();
      });
    });

    $modalRoot.querySelector("[data-propio-empalmar]")?.addEventListener("click", () => {
      const serie = repo.catalogoOficial?.indices?.[m.empalmeOrigenId];
      const cant = parseInt(m.empalmeMeses, 10) || 12;
      const emp = empalmarDesdeIndice(serie, null, cant);
      if (!emp.ok) {
        m.error = emp.mensaje;
        renderModal();
        return;
      }
      m.empalmadoDesde = emp.empalmadoDesde;
      m.valoresEmpalmados = emp.valoresEmpalmados;
      m.baseNivel = String(emp.baseNivel).replace(".", ",");
      m.avisoEmpalme = emp.aviso;
      m.error = null;
      if (m.modoCarga === ModoCargaIndicePropio.NIVEL) {
        m.filas = Object.entries(emp.valoresEmpalmados)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([clave, valor]) => ({ clave, valor: String(valor).replace(".", ",") }));
      } else {
        const mesSig = siguienteMesYM(emp.empalmadoDesde.hastaClave);
        const proyectadas = m.filas.filter((f) => f.clave > emp.empalmadoDesde.hastaClave && String(f.valor).trim() !== "");
        m.filas = proyectadas.length > 0 ? proyectadas : [{ clave: mesSig, valor: "" }];
      }
      mostrarToast(`Empalmado desde ${serie.nombre} (${emp.cantidadCopiada} meses)`);
      renderModal();
    });

    $modalRoot.querySelector("[data-propio-quitar-empalme]")?.addEventListener("click", () => {
      m.empalmadoDesde = null;
      m.valoresEmpalmados = {};
      m.avisoEmpalme = null;
      m.baseNivel = "100";
      renderModal();
    });

    // Actualiza la vista previa sin redibujar: si se redibuja al salir del campo, se pierde el toque en «Guardar».
    const actualizarPreview = () => {
      const niveles = calcularPreviewNiveles(m);
      $modalRoot.querySelectorAll("[data-propio-fila]").forEach((fila) => {
        const f = m.filas[parseInt(fila.dataset.propioFila, 10)];
        const nivel = f && niveles.get(f.clave);
        fila.querySelector(".grilla-propio-nivel").textContent = nivel ? `→ ${nivel}` : "—";
      });
    };

    $modalRoot.querySelectorAll("[data-propio-clave]").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        const idx = parseInt(inp.dataset.propioClave, 10);
        if (m.filas[idx]) {
          m.filas[idx].clave = e.target.value;
          if (m.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL) actualizarPreview();
        }
      });
    });

    $modalRoot.querySelectorAll("[data-propio-valor]").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const idx = parseInt(inp.dataset.propioValor, 10);
        if (m.filas[idx]) {
          m.filas[idx].valor = e.target.value;
          m.error = null;
        }
      });
      inp.addEventListener("blur", () => {
        if (m.modoCarga === ModoCargaIndicePropio.PCT_MENSUAL) actualizarPreview();
      });
    });

    $modalRoot.querySelectorAll("[data-propio-quitar-fila]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.propioQuitarFila, 10);
        if (Number.isInteger(idx) && idx >= 0) {
          m.filas.splice(idx, 1);
          renderModal();
        }
      });
    });

    $modalRoot.querySelector("[data-propio-agregar-mes]")?.addEventListener("click", () => {
      if (m.filas.length >= MAX_MESES_INDICE_PROPIO) {
        m.error = `Máximo ${MAX_MESES_INDICE_PROPIO} meses por índice propio.`;
        renderModal();
        return;
      }
      const ultima = m.filas.length > 0
        ? m.filas[m.filas.length - 1].clave
        : (m.empalmadoDesde ? m.empalmadoDesde.hastaClave : hoyArgentina().slice(0, 7));
      const next = m.filas.length > 0 || m.empalmadoDesde ? siguienteMesYM(ultima) : ultima;
      m.filas.push({ clave: next, valor: "" });
      m.error = null;
      renderModal();
    });

    $modalRoot.querySelector("[data-propio-autocompletar]")?.addEventListener("click", () => {
      const filasConValor = m.filas.filter((f) => String(f.valor).trim() !== "");
      const refClave = filasConValor.length > 0
        ? siguienteMesYM(filasConValor[filasConValor.length - 1].clave)
        : (m.empalmadoDesde ? siguienteMesYM(m.empalmadoDesde.hastaClave) : (m.filas[0]?.clave || hoyArgentina().slice(0, 7)));
      const gen = generarAutocompletarMeses(refClave, m.autoCantidad, m.autoValor);
      if (!gen.ok) {
        m.error = gen.mensaje;
        renderModal();
        return;
      }
      const mapa = new Map(filasConValor.map((f) => [f.clave, f.valor]));
      for (const item of gen.entradas) mapa.set(item.clave, item.valor);
      m.filas = [...mapa.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([clave, valor]) => ({ clave, valor }));
      m.error = null;
      renderModal();
    });

    $modalRoot.querySelector("[data-propio-pegar]")?.addEventListener("click", () => {
      const filasConValor = m.filas.filter((f) => String(f.valor).trim() !== "");
      const mesInicio = filasConValor.length > 0
        ? siguienteMesYM(filasConValor[filasConValor.length - 1].clave)
        : (m.empalmadoDesde ? siguienteMesYM(m.empalmadoDesde.hastaClave) : (m.filas[0]?.clave || hoyArgentina().slice(0, 7)));
      const res = parsearPegadoMensual(m.textoPegado, mesInicio, m.modoCarga);
      if (!res.ok) {
        m.error = res.mensaje;
        renderModal();
        return;
      }
      const mapa = new Map(filasConValor.map((f) => [f.clave, f.valor]));
      for (const item of res.entradas) mapa.set(item.clave, String(item.valor).replace(".", ","));
      m.filas = [...mapa.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([clave, valor]) => ({ clave, valor }));
      m.textoPegado = "";
      m.error = null;
      mostrarToast(`${res.entradas.length} mes(es) cargados desde el portapapeles`);
      renderModal();
    });

    $modalRoot.querySelector("[data-propio-guardar]")?.addEventListener("click", () => {
      const valoresEntrada = {};
      for (const f of m.filas) {
        const k = String(f.clave || "").trim();
        if (!k && !String(f.valor || "").trim()) continue;
        if (Object.prototype.hasOwnProperty.call(valoresEntrada, k)) {
          m.error = `El mes ${k} está duplicado en la grilla.`;
          renderModal();
          return;
        }
        valoresEntrada[k] = f.valor;
      }
      const comp = compilarIndicePropio(
        {
          id: m.editandoId,
          nombreCorto: m.nombreCorto,
          descripcion: m.descripcion,
          modoCarga: m.modoCarga,
          baseNivel: m.baseNivel,
          empalmadoDesde: m.empalmadoDesde,
          valoresEmpalmados: m.valoresEmpalmados,
          valoresEntrada,
        },
        repo.catalogoOficial,
        repo.indicesPropios,
      );
      if (!comp.ok) {
        m.error = comp.mensaje;
        renderModal();
        return;
      }
      const guardado = repo.guardarIndicePropio(comp.indice);
      if (!guardado.ok) {
        m.error = guardado.mensaje;
        renderModal();
        return;
      }
      estado.modal = null;
      mostrarToast(m.editandoId ? `Índice «${comp.indice.nombreCorto}» actualizado` : `Índice propio «${comp.indice.nombreCorto}» creado`);
      render();
    });
  }

  $modalRoot.querySelector("[data-accion='confirmar-borrar']")?.addEventListener("click", () => {
    if (!contrato) return;
    const nombre = contrato.nombre;
    repo.eliminarContrato(contrato.id);
    mostrarToast(`Contrato «${nombre}» eliminado`);
    volverLista();
  });

  $modalRoot.querySelectorAll("[data-modo-grafico-inf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.modoGraficoComp = btn.dataset.modoGraficoInf;
      renderModal();
    });
  });

  $modalRoot.querySelectorAll("[data-accion='imprimir-pdf']").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (contrato) {
        document.title = nombreArchivoInformePdf(contrato.nombre, hoyArgentina());
      }
      window.print();
    });
  });

  // Modal de cuota
  $modalRoot.querySelectorAll("[data-cuota-estado]").forEach((btn) => {
    btn.addEventListener("click", () => {
      estado.modal.estadoSel = btn.dataset.cuotaEstado;
      renderModal();
    });
  });

  enlazarCampoMonto($modalRoot.querySelector("#m-real-input"), (val) => {
    estado.modal.montoTxt = val;
    estado.modal.error = null;
  });

  $modalRoot.querySelector("#m-nota-input")?.addEventListener("input", (e) => {
    estado.modal.notaTxt = e.target.value;
  });

  $modalRoot.querySelector("#chk-usar-fecha-base-imp")?.addEventListener("change", (e) => {
    if (estado.modal?.tipo === "previewImportarCronograma") {
      estado.modal.aplicarFechaBase = e.target.checked;
    }
  });

  const aplicarImportacionHitos = (modo) => {
    const m = estado.modal;
    if (!m || m.tipo !== "previewImportarCronograma" || !estado.borrador) return;

    const existentes = modo === "agregar" ? [...(estado.borrador.cuotasPersonalizadas || [])] : [];
    const idsUsados = new Set(existentes.map((h) => String(h.id)));
    const regs = structuredClone(estado.borrador.registrosCuotas || {});
    const nuevos = [];

    for (const h of m.hitos) {
      let idFinal = String(h.id);
      if (idsUsados.has(idFinal)) {
        let suf = 2;
        while (idsUsados.has(`${idFinal}-${suf}`)) suf += 1;
        idFinal = `${idFinal}-${suf}`;
      }
      idsUsados.add(idFinal);

      nuevos.push({
        id: idFinal,
        codigo: String(h.codigo ?? ""),
        etiqueta: String(h.etiqueta ?? ""),
        fecha: h.fecha,
        fechaBaseline: h.fechaBaseline || "",
        montoBase: h.montoBase ? formatearMontoEnVivo(String(h.montoBase).replace(".", ",")) : "",
        esEstimada: Boolean(h.esEstimada),
        pctAvanceOrigen: h.pctAvanceOrigen ?? null,
      });

      if (h.estadoInicial) {
        const prev = regs[idFinal] || {};
        regs[idFinal] = {
          estado: h.estadoInicial,
          montoReal: prev.montoReal ?? null,
          nota: prev.nota ?? "",
        };
      }
    }

    estado.borrador.cuotasPersonalizadas = [...existentes, ...nuevos];
    estado.borrador.registrosCuotas = regs;
    if (m.aplicarFechaBase && m.fechaBaseSugerida) {
      estado.borrador.fechaBase = m.fechaBaseSugerida;
    }
    if (!estado.borrador.nombre.trim() && m.tituloSugerido) {
      estado.borrador.nombre = m.tituloSugerido;
    }
    estado.mostrarErrores = false;
    estado.modal = null;
    mostrarToast(`${nuevos.length} hito${nuevos.length === 1 ? "" : "s"} ${modo === "agregar" ? "agregado(s)" : "importado(s)"}`);
    render();
  };

  $modalRoot.querySelector("[data-accion='aplicar-import-reemplazar']")?.addEventListener("click", () => {
    aplicarImportacionHitos("reemplazar");
  });
  $modalRoot.querySelector("[data-accion='aplicar-import-agregar']")?.addEventListener("click", () => {
    aplicarImportacionHitos("agregar");
  });

  $modalRoot.querySelector("[data-accion='limpiar-cuota']")?.addEventListener("click", () => {
    if (!contrato) return;
    const m = estado.modal;
    const esPers = contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
    const clave = esPers ? String(m.cuotaId) : m.numero;
    const montos = { ...(contrato.montosFacturados || {}) };
    const regs = structuredClone(contrato.registrosCuotas || {});
    delete montos[clave];
    delete montos[String(clave)];
    delete regs[clave];
    delete regs[String(clave)];
    repo.guardarContrato({ ...contrato, montosFacturados: montos, registrosCuotas: regs });
    estado.modal = null;
    mostrarToast(`${esPers ? `Hito #${m.numero}` : `Cuota #${m.numero}`} ${esPers ? "restablecido" : "restablecida"}`);
    render();
  });

  $modalRoot.querySelector("[data-accion='cuota-ics']")?.addEventListener("click", () => {
    if (!contrato) return;
    const m = estado.modal;
    const res = liquidarContrato(repo.catalogo, contrato, hoyArgentina());
    const cuota = res.ok
      ? res.cronograma.cuotas.find((x) => (m.cuotaId != null ? String(x.id) === String(m.cuotaId) : x.numero === m.numero))
      : null;
    if (!cuota) return;
    const ics = generarIcsCuota(res.cronograma, cuota, { diasAviso: 2 });
    descargarIcs(ics, nombreArchivoIcs(contrato.nombre, cuota.codigo || `c${cuota.numero}`));
    mostrarToast(`Evento .ics descargado para ${cuota.codigo || `cuota #${cuota.numero}`}.`);
  });

  $modalRoot.querySelector("[data-accion='guardar-cuota']")?.addEventListener("click", () => {
    if (!contrato) return;
    const m = estado.modal;
    const esPers = contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
    const clave = esPers ? String(m.cuotaId) : m.numero;
    const rawMonto = m.montoTxt.trim();
    let montoGuardar = null;
    if (rawMonto) {
      const parsed = parsearMontoEntrada(rawMonto);
      if (!parsed || parsed.isNegative()) {
        m.error = "Ingresá un monto válido mayor o igual a cero.";
        renderModal();
        return;
      }
      montoGuardar = parsed.toPlainString();
    }
    const montos = { ...(contrato.montosFacturados || {}) };
    const regs = structuredClone(contrato.registrosCuotas || {});
    if (montoGuardar != null) montos[clave] = montoGuardar;
    else {
      delete montos[clave];
      delete montos[String(clave)];
    }
    regs[clave] = {
      estado: m.estadoSel,
      montoReal: montoGuardar,
      nota: m.notaTxt.trim().slice(0, 160),
    };
    repo.guardarContrato({ ...contrato, montosFacturados: montos, registrosCuotas: regs });
    estado.modal = null;
    mostrarToast(`${esPers ? `Hito #${m.numero}` : `Cuota #${m.numero}`} ${esPers ? "guardado" : "guardada"}`);
    render();
  });
}

// Importación de archivo .json desde el selector del navegador
$inputImportar.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const texto = await file.text();
    const analisis = analizarImportacionCartera(texto, repo.contratos, repo.catalogoOficial, repo.indicesPropios);
    if (!analisis.ok) {
      mostrarToast(analisis.mensaje);
      return;
    }
    estado.modal = { tipo: "importar", analisis };
    renderModal();
  } catch {
    mostrarToast("No se pudo leer el archivo seleccionado.");
  }
});

// Importación de cronograma desde Gantt (JSON)
$inputImportarGantt?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const texto = await file.text();
    const res = extraerHitosGanttJson(texto);
    if (!res.ok) {
      mostrarToast(res.mensaje);
      return;
    }
    estado.modal = {
      tipo: "previewImportarCronograma",
      origenEtiqueta: `Gantt (${file.name})`,
      hitos: res.hitos,
      fechaBaseSugerida: res.fechaBaseSugerida,
      aplicarFechaBase: Boolean(res.fechaBaseSugerida),
      tituloSugerido: res.tituloSugerido,
      advertencias: [],
    };
    renderModal();
  } catch {
    mostrarToast("No se pudo leer el archivo JSON de Gantt.");
  }
});

// Importación de cronograma desde Excel (.xlsx) o CSV (.csv)
$inputImportarPlanilla?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const res = await importarArchivoExcelOCsv(file.name, await file.arrayBuffer());
    if (!res.ok) {
      mostrarToast(res.mensaje);
      return;
    }
    estado.modal = {
      tipo: "previewImportarCronograma",
      origenEtiqueta: `Planilla (${file.name})`,
      hitos: res.hitos,
      fechaBaseSugerida: null,
      aplicarFechaBase: false,
      tituloSugerido: "",
      advertencias: res.advertencias || [],
    };
    renderModal();
  } catch {
    mostrarToast("No se pudo leer el archivo de planilla seleccionado.");
  }
});

// Cerrar menú "Más (⋯)" al tocar fuera
document.addEventListener("click", () => {
  if (estado.menuMasAbierto) {
    estado.menuMasAbierto = false;
    renderTopbar();
  }
});

// Eventos globales de barra y navegación
$btnVolver.addEventListener("click", () => {
  if (estado.vista === "formulario") {
    solicitarSalirDeFormulario(estado.editandoId ? "detalle" : "lista");
  } else {
    volverLista();
  }
});

$logo?.addEventListener("click", () => {
  if (estado.vista === "formulario" && hayCambiosEnFormulario()) {
    solicitarSalirDeFormulario("lista");
    return;
  }
  estado.tab = "contratos";
  volverLista();
});

$fab.addEventListener("click", () => abrirFormulario(null));

$navItems.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    if (estado.vista === "formulario" && hayCambiosEnFormulario()) {
      solicitarSalirDeFormulario(target === "datos" || target === "propios" ? target : "lista");
      return;
    }
    estado.tab = target;
    estado.vista = "lista";
    estado.menuMasAbierto = false;
    estado.modal = null;
    render();
    window.scrollTo({ top: 0 });
  });
});

// Registro de Service Worker para PWA offline
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Arranque
repo.suscribir(render);
repo.inicializar()
  .then(() => {
    render();
    repo.actualizarSiCorresponde();
  })
  .catch((err) => {
    $contenido.innerHTML = `<div class="contenedor"><div class="aviso-discreto aviso-error"><span>${escHtml(err.message)}</span></div></div>`;
  });
