/**
 * Interfaz Web / PWA de Contratos al Día (Siches Labs) en español rioplatense.
 * Flujo CRUD completo: Lista con búsqueda/filtros/acciones rápidas, Detalle con barra fija y
 * edición por cuota (estado, monto real, nota), Formulario con protección de cambios y cuotas,
 * Informe imprimible/PDF, y Exportar/Importar cartera (.json).
 */

import {
  EstadoContrato,
  EstadoCuotaManual,
  FrecuenciaIndice,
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
  sonDatosDesactualizados,
  sumarMesesFecha,
  validarBorradorContrato,
} from "./contratos.js";
import { GUIA_CAMPOS, GUIA_ETIQUETAS, GUIA_INDICES } from "./ayuda.js";
import {
  FUENTES_CONTRATOS,
  PALETA_COMPARATIVA_HEX,
  armarInformeContrato,
  escHtml,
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

const $contenido = document.getElementById("contenido");
const $modalRoot = document.getElementById("modal-root");
const $toastRoot = document.getElementById("toast-root");
const $titulo = document.getElementById("topbar-titulo");
const $topbarAcciones = document.getElementById("topbar-acciones");
const $btnVolver = document.getElementById("btn-volver");
const $logo = document.getElementById("logo-destello");
const $fab = document.getElementById("fab-nuevo");
const $inputImportar = document.getElementById("input-importar-cartera");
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
  return {
    id: c.id,
    nombre: c.nombre || "",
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
  } else if (destino === "datos") {
    estado.tab = "datos";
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
  if (repo.contratos.length === 0) {
    mostrarToast("No hay contratos guardados para exportar.");
    return;
  }
  const contenido = exportarCarteraJson(repo.contratos);
  const blob = new Blob([contenido], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `contratos-al-dia-cartera-${hoyArgentina()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  mostrarToast(`Cartera exportada (${repo.contratos.length} contrato${repo.contratos.length === 1 ? "" : "s"}).`);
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
  if (estado.tab === "datos") {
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
        const perObj = Periodicidad[crono.contrato.periodicidad] || Periodicidad.MENSUAL;

        const bloqueInferior = prox && estC.id !== "FINALIZADO"
          ? `
            <div class="fila-bottom">
              <div>
                <div class="subtexto" style="font-size:11px;font-weight:600">Próxima cuota (#${prox.numero})</div>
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
                <p class="subtexto">${escHtml(crono.indice.nombre)} · ${escHtml(perObj.etiqueta)} · <strong>${pagas}/${c.cantidadCuotas}</strong> pagas</p>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                ${badgeEstadoContratoHtml(estC)}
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
      <div style="display:flex;gap:6px">
        <button type="button" class="btn-mini" data-accion="exportar-cartera">Exportar .json</button>
        <button type="button" class="btn-mini" data-accion="importar-cartera">Importar .json</button>
      </div>
    </div>
    <input id="input-busqueda" class="buscador" type="search" placeholder="Buscar contrato por nombre…" value="${escHtml(estado.busqueda)}">
    <div class="chips" role="group" aria-label="Filtrar contratos por estado">${filtros}</div>
    ${tarjetas}`;
}

// --- Pantalla 2: Formulario alta / edición ---

function renderFormulario() {
  const b = estado.borrador;
  const cat = repo.catalogo;
  const val = validarBorradorContrato(b, cat);
  const err = estado.mostrarErrores ? val.errores : {};
  const serie = cat.indices[b.indiceId];
  const esMensual = !serie || serie.frecuencia === FrecuenciaIndice.MENSUAL;
  const conCambios = hayCambiosEnFormulario();

  const cantNueva = parseInt(String(b.cantidadCuotas || ""), 10);
  const cuotasAfectadas = estado.editandoId && Number.isInteger(cantNueva) && cantNueva >= 1
    ? cuotasConRegistrosAfectados(b, cantNueva)
    : [];

  const chipsPeriodicidad = PERIODICIDADES_FORM.map((p) => `
    <button type="button" class="chip ${b.periodicidad === p.id ? "activo" : ""}" data-form-per="${p.id}">
      ${escHtml(p.etiqueta)}
    </button>`).join("");

  const chipsIndice = Object.values(cat.indices).map((s) => `
    <button type="button" class="chip ${b.indiceId === s.id ? "activo" : ""}" data-form-indice="${escHtml(s.id)}">
      ${escHtml(s.nombre)}
    </button>`).join("");

  const chipsComp = Object.values(cat.indices)
    .filter((s) => s.id !== b.indiceId)
    .map((s) => {
      const activo = (b.indicesComparacion || []).includes(s.id);
      return `
        <button type="button" class="chip ${activo ? "activo-alt" : ""}" data-form-comp="${escHtml(s.id)}">
          ${escHtml(s.nombre)}
        </button>`;
    }).join("");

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

  return `
    <form id="form-contrato" novalidate style="display:flex;flex-direction:column;gap:14px">
      ${conCambios ? `<div class="aviso-discreto aviso-alerta"><span>Tenés cambios sin guardar en este contrato.</span></div>` : ""}

      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Datos generales</h2>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="campos:monto" aria-label="Ayuda sobre monto y cuotas" title="¿Qué significa monto total y cuotas?">?</button>
        </div>
        <div class="campo ${err.nombre ? "error" : ""}">
          <label for="f-nombre">Nombre del contrato</label>
          <input id="f-nombre" type="text" placeholder="Ej. Alquiler oficina, Servicio mensual" value="${escHtml(b.nombre)}">
          ${err.nombre ? `<p class="texto-error">${escHtml(err.nombre)}</p>` : ""}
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
            <span>Atención: al bajar la cantidad de cuotas se descartarán los registros cargados en ${cuotasAfectadas.map((n) => `#${n}`).join(", ")}. Las demás cuotas conservan sus montos y notas.</span>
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
      </section>

      <section class="tarjeta">
        <div class="fila-entre">
          <h2 class="titulo-card">Índice pactado y rezago</h2>
          <button type="button" class="btn-ayuda-inline" data-abrir-ayuda="indices:${escHtml(b.indiceId)}" aria-label="Guía de índices" title="¿Qué indica cada índice y dónde se usa?">?</button>
        </div>
        <div class="chips">${chipsIndice}</div>
        ${serie ? `<p class="subtexto">Disponible desde ${escHtml(formatoClaveIndice(serie.primeraClave))} hasta ${escHtml(formatoClaveIndice(serie.ultimaClave))} (${serie.frecuencia.toLowerCase()}).</p>` : ""}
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
        <div class="chips">${chipsComp}</div>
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

  const heroCuerpo = prox && estC.id !== "FINALIZADO"
    ? `
      <div class="hero-sub" style="font-weight:600">Próxima cuota a facturar (Cuota ${prox.numero} de ${contrato.cantidadCuotas})</div>
      <div class="cifra hero-monto">${escHtml(formatoPesos(prox.montoActualizado))}</div>
      <div class="fila-entre" style="font-size:13px;font-weight:600">
        <span>Vence ${escHtml(fechaCorta(prox.fecha))}</span>
        <span style="color:var(--sobre-violeta)">Factor ×${escHtml(formatoNumero(prox.coeficiente, 4))} (${escHtml(formatoDiferenciaPct(prox.variacionAcumulada))})</span>
      </div>
      <p class="hero-nota">
        Índice usado: ${escHtml(formatoClaveIndice(prox.lecturaIndice.claveAplicada))} (base ${escHtml(formatoClaveIndice(crono.lecturaBase.claveAplicada))})${prox.esProvisoria ? " · Calculada con el último dato oficial disponible." : ""}
      </p>`
    : `
      <div class="hero-sub" style="color:var(--ambar);font-weight:700">${escHtml(estC.etiqueta)} (${pagas}/${contrato.cantidadCuotas} pagas)</div>
      <div class="cifra hero-monto" style="color:var(--crema)">${escHtml(formatoPesos(crono.totalActualizado))}</div>
      <p class="hero-nota">Total actualizado en ${contrato.cantidadCuotas} cuotas (${escHtml(formatoDiferenciaPct(crono.variacionTotal))} vs nominal).</p>`;

  const hero = `
    <section class="hero-violeta">
      <div class="fila-top">
        <div>
          <h2 class="hero-titulo">${escHtml(contrato.nombre || "Contrato")}</h2>
          <p class="hero-sub">${escHtml(crono.indice.nombre)} · ${escHtml(rezagoTxt)} · ${pagas}/${contrato.cantidadCuotas} pagas</p>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
          ${badgeEstadoContratoHtml(estC)}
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
  const filas = crono.cuotas.map((c) => {
    const est = estadoDeCuota(c, hoy);
    const esProx = crono.proximaCuota && crono.proximaCuota.numero === c.numero;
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
      <article class="tarjeta tarjeta-clickable ${esProx ? "tarjeta-activa" : ""}" data-editar-cuota="${c.numero}">
        <div class="fila-entre">
          <div>
            <strong style="font-family:var(--font-display);font-size:16px">Cuota ${c.numero}</strong>
            <span class="subtexto" style="margin-left:8px">${escHtml(fechaCorta(c.fecha))}</span>
          </div>
          ${badgeEstadoCuotaHtml(est)}
        </div>
        <div class="fila-bottom">
          <div>
            <div class="subtexto" style="font-size:11px">Monto calculado</div>
            <div class="cifra" style="font-size:19px;color:var(--violeta)">${escHtml(formatoPesos(c.montoActualizado))}</div>
          </div>
          <div class="col-der">
            <div class="cifra" style="font-size:12.5px">×${escHtml(formatoNumero(c.coeficiente, 4))} (${escHtml(formatoDiferenciaPct(c.variacionAcumulada))})</div>
            <div class="subtexto" style="font-size:11px">
              Índice: ${escHtml(formatoClaveIndice(c.lecturaIndice.claveAplicada))}${c.lecturaIndice.ajustadaPorDiaNoHabil ? " (hábil ant.)" : ""}
            </div>
          </div>
        </div>
        ${bloqueReal}
        ${bloqueNota}
      </article>`;
  }).join("");

  return `<p class="subtexto">Tocá una cuota para actualizar su estado (Pendiente / Facturada / Pagada), monto real o nota.</p>${filas}`;
}

function renderComparativa(contrato, crono, hoy) {
  const cat = repo.catalogo;
  const disponibles = Object.values(cat.indices).filter((s) => s.id !== contrato.indiceId);
  const efectivos = estado.indicesComp.filter((id) => disponibles.some((s) => s.id === id));
  const idsUsar = efectivos.length > 0 ? efectivos : disponibles.slice(0, 2).map((s) => s.id);

  const mapa = compararConIndices(cat, contrato, idsUsar, hoy);
  const comparativas = Object.values(mapa).filter((x) => x.ok).map((x) => x.comparativa);

  const chips = disponibles.map((s, idx) => {
    const activo = idsUsar.includes(s.id);
    const col = PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length];
    const estilo = activo ? `style="background:${col};border-color:${col};color:#FAF8F3"` : "";
    return `<button type="button" class="chip" ${estilo} data-toggle-comp="${escHtml(s.id)}">${escHtml(s.nombre)}</button>`;
  }).join("");

  if (comparativas.length === 0) {
    return `<section class="tarjeta"><h3 class="titulo-card">Índices alternativos</h3><div class="chips">${chips}</div></section>`;
  }

  const etiquetas = crono.cuotas.map((c) => `C${c.numero}`);
  const svg = svgCurvasComparativa(
    etiquetas,
    { nombre: crono.indice.nombre, valores: crono.cuotas.map((c) => c.montoActualizado.toNumber()) },
    comparativas.map((comp, idx) => ({
      nombre: comp.indiceAlternativoNombre,
      color: PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length],
      valores: comp.cronogramaAlternativo.cuotas.map((c) => c.montoActualizado.toNumber()),
    })),
  );

  const leyenda = [
    `<span class="leyenda-item"><span class="punto" style="background:var(--violeta)"></span>${escHtml(crono.indice.nombre)} (pactado)</span>`,
    ...comparativas.map((comp, idx) => {
      const col = PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length];
      return `<span class="leyenda-item"><span class="punto" style="background:${col}"></span>${escHtml(comp.indiceAlternativoNombre)}</span>`;
    }),
  ].join("");

  const tablaActiva = comparativas.find((c) => c.indiceAlternativoId === estado.tablaIndiceId) || comparativas[0];

  const tarjetasResumen = comparativas.map((comp, idx) => {
    const col = PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length];
    const sel = comp.indiceAlternativoId === tablaActiva.indiceAlternativoId;
    const clsMonto = comp.resultadoTotal === ResultadoRelativo.GANO
      ? "texto-gano"
      : comp.resultadoTotal === ResultadoRelativo.PERDIO
        ? "texto-perdio"
        : "";
    return `
      <article class="tarjeta tarjeta-clickable" style="${sel ? `border-color:${col};border-width:1.5px` : ""}" data-sel-tabla="${escHtml(comp.indiceAlternativoId)}">
        <div class="fila-entre">
          <div class="leyenda-item" style="font-family:var(--font-display);font-size:16px">
            <span class="punto" style="background:${col}"></span>vs ${escHtml(comp.indiceAlternativoNombre)}
          </div>
          ${badgeResultadoHtml(comp.resultadoTotal)}
        </div>
        <div class="fila-bottom">
          <div>
            <div class="subtexto" style="font-size:11px">Diferencia acumulada</div>
            <div class="cifra ${clsMonto}" style="font-size:17px">
              ${escHtml(formatoDiferenciaPesos(comp.diferenciaTotalPesos))} (${escHtml(formatoDiferenciaPct(comp.diferenciaTotalPorcentual))})
            </div>
          </div>
          <div class="col-der">
            <div class="subtexto" style="font-size:11px">Total alternativo</div>
            <div class="cifra" style="font-size:14px">${escHtml(formatoPesos(comp.totalAlternativo))}</div>
          </div>
        </div>
        <div class="subtexto" style="font-size:11px">${sel ? "Mostrando detalle por cuota abajo." : "Tocá para ver la tabla cuota por cuota."}</div>
      </article>`;
  }).join("");

  const filasTabla = tablaActiva.cuotas.map((c) => {
    const clsC = c.resultado === ResultadoRelativo.GANO ? "texto-gano" : c.resultado === ResultadoRelativo.PERDIO ? "texto-perdio" : "";
    const clsA = c.diferenciaAcumuladaPesos.isNegative() ? "texto-perdio" : "texto-gano";
    return `
      <tr>
        <td><strong>C${c.numero}</strong></td>
        <td class="num">${escHtml(formatoPesos(c.montoPactado))}</td>
        <td class="num">${escHtml(formatoPesos(c.montoAlternativo))}</td>
        <td class="num ${clsC}">${escHtml(formatoDiferenciaPesos(c.diferenciaPesos))} (${escHtml(formatoDiferenciaPct(c.diferenciaPorcentual))})</td>
        <td class="num ${clsA}">${escHtml(formatoDiferenciaPesos(c.diferenciaAcumuladaPesos))} (${escHtml(formatoDiferenciaPct(c.diferenciaAcumuladaPorcentual))})</td>
      </tr>`;
  }).join("");

  return `
    <section class="tarjeta">
      <h3 class="titulo-card">Índices alternativos</h3>
      <p class="subtexto">Compará tu contrato pactado (${escHtml(crono.indice.nombre)}) contra otros índices en paralelo.</p>
      <div class="chips">${chips}</div>
    </section>

    <section class="tarjeta">
      <h3 class="titulo-card">Evolución cuota por cuota ($)</h3>
      <div class="leyenda">${leyenda}</div>
      <div class="grafico-caja">${svg}</div>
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
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.INDEC}" target="_blank" rel="noopener noreferrer">INDEC: Índice de Precios al Consumidor (indec.gob.ar)</a>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.DATOS_GOB}" target="_blank" rel="noopener noreferrer">datos.gob.ar: API de series de tiempo del IPC</a>
      <a class="enlace-oficial" href="${FUENTES_CONTRATOS.BCRA}" target="_blank" rel="noopener noreferrer">BCRA: Estadísticas e indicadores — UVA e ICL (bcra.gob.ar)</a>
      ${cat.indices.bna_divisa_v || cat.indices.bna_billete_v ? `<a class="enlace-oficial" href="${FUENTES_CONTRATOS.BNA}" target="_blank" rel="noopener noreferrer">Banco de la Nación Argentina (BNA): Dólar divisa y billete (bna.com.ar)</a>` : ""}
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
    </section>

    <p class="subtexto">
      Versión Web / PWA 1.3.1 · Siches Labs · Tipografías Inter y Space Grotesk (licencia SIL Open Font License 1.1).
      En iPhone podés instalarla desde Safari tocando Compartir → «Agregar a inicio».
    </p>`;
}

// --- Modales ---

function renderModal() {
  if (!estado.modal) {
    $modalRoot.innerHTML = "";
    return;
  }

  const m = estado.modal;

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
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Confirmar cambio de cuotas</h3>
          <p class="subtexto" style="font-size:14px">
            Al bajar la cantidad a <strong>${m.contratoPendiente.cantidadCuotas} cuotas</strong>, se van a descartar los registros
            ya cargados en ${m.cuotasAfectadas.map((n) => `la cuota #${n}`).join(", ")}. Las demás cuotas conservan sus montos y notas.
          </p>
          <div class="grid-dos">
            <button type="button" class="btn-secundario" data-cerrar-modal="1">Volver</button>
            <button type="button" class="btn-primario" data-accion="confirmar-recorte">Guardar igual</button>
          </div>
        </div>
      </div>`;
    enlazarEventosModal();
    return;
  }

  if (m.tipo === "importar") {
    const an = m.analisis;
    $modalRoot.innerHTML = `
      <div class="modal-backdrop" data-cerrar-modal="1">
        <div class="modal-card" role="dialog" aria-modal="true">
          <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Importar cartera</h3>
          <p class="subtexto" style="font-size:14px">
            Se validaron <strong>${an.importados.length}</strong> contrato${an.importados.length === 1 ? "" : "s"}:
            <strong>${an.nuevos.length}</strong> nuevo${an.nuevos.length === 1 ? "" : "s"} y
            <strong>${an.existentes.length}</strong> que ya existe${an.existentes.length === 1 ? "" : "n"} en tu cartera.
          </p>
          ${an.existentes.length > 0 ? `<p class="subtexto" style="font-size:12.5px">Elegí si querés sumar solo los nuevos o actualizar también los existentes (nunca duplica).</p>` : ""}
          <div style="display:flex;flex-direction:column;gap:8px">
            ${an.nuevos.length > 0 ? `<button type="button" class="btn-primario" data-accion="importar-solo-nuevos">Agregar solo los nuevos (${an.nuevos.length})</button>` : ""}
            ${an.existentes.length > 0 ? `<button type="button" class="btn-secundario" data-accion="importar-actualizar">Actualizar existentes y agregar nuevos (${an.importados.length})</button>` : ""}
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
    const cuota = res.ok ? res.cronograma.cuotas.find((x) => x.numero === m.numero) : null;
    if (!cuota) {
      estado.modal = null;
      $modalRoot.innerHTML = "";
      return;
    }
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
            <h3 class="titulo-card" style="color:var(--texto);font-size:18px">Cuota ${cuota.numero} · ${escHtml(fechaCorta(cuota.fecha))}</h3>
            ${sucio ? `<span class="badge badge-cambios">Sin guardar</span>` : ""}
          </div>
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
      $modalRoot.innerHTML = "";
      return;
    }

    const tieneReal = inf.cronograma.some((f) => f.montoFacturadoReal != null);
    const filasCrono = inf.cronograma.map((f) => `
      <tr>
        <td>#${f.numero}</td>
        <td>${escHtml(f.fecha)}</td>
        <td>${escHtml(f.indiceAplicado)}</td>
        <td class="num">${escHtml(f.factor)}</td>
        <td class="num"><strong>${escHtml(f.montoActualizado)}</strong></td>
        ${tieneReal ? `<td class="num">${escHtml(f.montoFacturadoReal || "—")}</td>` : ""}
        <td>${escHtml(f.estado)}${f.nota ? ` · ${escHtml(f.nota)}` : ""}</td>
      </tr>`).join("");

    const svgComp = inf.comparativas.length > 0
      ? svgCurvasComparativa(
          inf.etiquetasCuotas,
          { nombre: inf.indicePactadoNombre, valores: inf.montosPactadosPorCuota },
          inf.comparativas.map((c, idx) => ({
            nombre: c.indiceNombre,
            color: PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length],
            valores: c.montosPorCuota,
          })),
        )
      : "";

    const bloquesComp = inf.comparativas.map((c) => `
      <div class="tarjeta">
        <div class="fila-entre">
          <strong>vs ${escHtml(c.indiceNombre)}</strong>
          ${badgeResultadoHtml(c.resultado)}
        </div>
        <p style="margin:0;font-size:13px">${escHtml(c.frase)}</p>
        <div>
          <div class="subtexto" style="margin-bottom:3px">${escHtml(inf.indicePactadoNombre)}</div>
          <div class="barra-track"><div class="barra-fill" style="width:${(c.fraccionPactado * 100).toFixed(1)}%"></div></div>
        </div>
        <div>
          <div class="subtexto" style="margin-bottom:3px">${escHtml(c.indiceNombre)} (${escHtml(c.totalAlternativo)})</div>
          <div class="barra-track alt"><div class="barra-fill alt" style="width:${(c.fraccionAlternativo * 100).toFixed(1)}%"></div></div>
        </div>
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
              <div class="fila-entre">
                <strong style="font-size:13.5px">${escHtml(inf.proximaCuota.titulo)}</strong>
                ${inf.proximaCuota.esProvisoria ? `<span class="badge" style="background:var(--violeta);color:var(--crema)">PROVISORIA</span>` : ""}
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
                  <div class="leyenda">
                    <span class="leyenda-item"><span class="punto" style="background:var(--violeta)"></span>${escHtml(inf.indicePactadoNombre)} (pactado)</span>
                    ${inf.comparativas.map((c, idx) => `<span class="leyenda-item"><span class="punto" style="background:${PALETA_COMPARATIVA_HEX[idx % PALETA_COMPARATIVA_HEX.length]}"></span>${escHtml(c.indiceNombre)}</span>`).join("")}
                  </div>
                  <div class="grafico-caja">${svgComp}</div>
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

  $contenido.querySelector("[data-accion='nuevo-contrato']")?.addEventListener("click", () => abrirFormulario(null));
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
      if (estado.borrador.fechaPrimeraCuota < e.target.value) {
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
        const afectadas = cuotasConRegistrosAfectados(estado.borrador, res.contrato.cantidadCuotas);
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
      const num = parseInt(el.dataset.editarCuota, 10);
      const contrato = repo.contratos.find((x) => x.id === estado.contratoId);
      if (!contrato) return;
      const res = liquidarContrato(repo.catalogo, contrato, hoyArgentina());
      const cuota = res.ok ? res.cronograma.cuotas.find((x) => x.numero === num) : null;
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
        numero: num,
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
  $contenido.querySelectorAll("[data-sel-tabla]").forEach((el) => {
    el.addEventListener("click", () => {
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
    const res = aplicarImportacionCartera(repo.contratos, estado.modal.analisis.importados, "solo_nuevos");
    repo.reemplazarCartera(res.contratos);
    estado.modal = null;
    mostrarToast(`Importación lista: ${res.agregados} nuevo(s), ${res.omitidos} omitido(s).`);
    render();
  });

  $modalRoot.querySelector("[data-accion='importar-actualizar']")?.addEventListener("click", () => {
    const res = aplicarImportacionCartera(repo.contratos, estado.modal.analisis.importados, "actualizar_existentes");
    repo.reemplazarCartera(res.contratos);
    estado.modal = null;
    mostrarToast(`Importación lista: ${res.agregados} nuevo(s), ${res.actualizados} actualizado(s).`);
    render();
  });

  $modalRoot.querySelector("[data-accion='confirmar-borrar']")?.addEventListener("click", () => {
    if (!contrato) return;
    const nombre = contrato.nombre;
    repo.eliminarContrato(contrato.id);
    mostrarToast(`Contrato «${nombre}» eliminado`);
    volverLista();
  });

  $modalRoot.querySelectorAll("[data-accion='imprimir-pdf']").forEach((btn) => {
    btn.addEventListener("click", () => window.print());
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

  $modalRoot.querySelector("[data-accion='limpiar-cuota']")?.addEventListener("click", () => {
    if (!contrato) return;
    const num = estado.modal.numero;
    const montos = { ...(contrato.montosFacturados || {}) };
    const regs = structuredClone(contrato.registrosCuotas || {});
    delete montos[num];
    delete montos[String(num)];
    delete regs[num];
    delete regs[String(num)];
    repo.guardarContrato({ ...contrato, montosFacturados: montos, registrosCuotas: regs });
    estado.modal = null;
    mostrarToast(`Cuota #${num} restablecida`);
    render();
  });

  $modalRoot.querySelector("[data-accion='guardar-cuota']")?.addEventListener("click", () => {
    if (!contrato) return;
    const m = estado.modal;
    const num = m.numero;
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
    if (montoGuardar != null) montos[num] = montoGuardar;
    else {
      delete montos[num];
      delete montos[String(num)];
    }
    regs[num] = {
      estado: m.estadoSel,
      montoReal: montoGuardar,
      nota: m.notaTxt.trim().slice(0, 160),
    };
    repo.guardarContrato({ ...contrato, montosFacturados: montos, registrosCuotas: regs });
    estado.modal = null;
    mostrarToast(`Cuota #${num} guardada`);
    render();
  });
}

// Importación de archivo .json desde el selector del navegador
$inputImportar.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const texto = await file.text();
    const analisis = analizarImportacionCartera(texto, repo.contratos, repo.catalogo);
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

$fab.addEventListener("click", () => abrirFormulario(null));

$navItems.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    if (estado.vista === "formulario" && hayCambiosEnFormulario()) {
      solicitarSalirDeFormulario(target === "datos" ? "datos" : "lista");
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
