/**
 * Repositorio Web de Contratos al Día:
 * - Contratos guardados en localStorage.
 * - Carga de índices desde https://sicheslabs.com/datos/indices-contratos.json con validación previa
 *   y fallback automático al respaldo local ./datos/indices-contratos.json.
 * - Nunca silencia errores de actualización remota.
 */

import {
  leerCatalogoIndices,
  noRetrocedeCatalogo,
  validarCatalogoRemoto,
} from "./contratos.js";
import {
  construirCatalogoEfectivo,
  quitarIndicePropioDeComparaciones,
  validarLimiteIndicesPropios,
  verificarBorradoIndicePropio,
} from "./indices-propios.js";

export const URL_INDICES_REMOTO = "https://sicheslabs.com/datos/indices-contratos.json";
export const URL_INDICES_LOCAL = "./datos/indices-contratos.json";

const KEY_CONTRATOS = "sicheslabs_contratos_lista_v1";
const KEY_INDICES_PROPIOS = "sicheslabs_contratos_indices_propios_v1";
const KEY_INDICES_CACHE = "sicheslabs_contratos_indices_v1";
const KEY_ULTIMA_CONSULTA = "sicheslabs_contratos_ultima_consulta_v1";
const KEY_ULTIMO_ERROR = "sicheslabs_contratos_ultimo_error_v1";
const SEIS_HORAS_MS = 6 * 60 * 60 * 1000;

export const EstadoRed = Object.freeze({
  INACTIVO: "INACTIVO",
  ACTUALIZANDO: "ACTUALIZANDO",
  OK: "OK",
  ERROR: "ERROR",
});

export class RepositorioWeb {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.respaldo = null;
    this.catalogoOficial = null;
    this.catalogo = null;
    this.contratos = this.cargarContratosLocales();
    this.indicesPropios = this.cargarIndicesPropiosLocales();
    const ultimoOk = Number(this._getItem(KEY_ULTIMA_CONSULTA) || "0");
    const ultimoError = this._getItem(KEY_ULTIMO_ERROR);
    this.estadoActualizacion = {
      estado: ultimoError ? EstadoRed.ERROR : ultimoOk > 0 ? EstadoRed.OK : EstadoRed.INACTIVO,
      ultimoIntentoExitosoMs: ultimoOk,
      ultimoError: ultimoError || null,
    };
    this.listeners = new Set();
  }

  suscribir(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notificar() {
    for (const fn of this.listeners) fn();
  }

  _getItem(clave) {
    try {
      return this.storage?.getItem(clave) ?? null;
    } catch {
      return null;
    }
  }

  _setItem(clave, valor) {
    try {
      this.storage?.setItem(clave, valor);
    } catch {
      // Modo privado restringido o cuota llena
    }
  }

  _removeItem(clave) {
    try {
      this.storage?.removeItem(clave);
    } catch {
      // Ignorar
    }
  }

  cargarContratosLocales() {
    const raw = this._getItem(KEY_CONTRATOS);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  cargarIndicesPropiosLocales() {
    const raw = this._getItem(KEY_INDICES_PROPIOS);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  persistirContratos() {
    this._setItem(KEY_CONTRATOS, JSON.stringify(this.contratos));
  }

  persistirIndicesPropios() {
    this._setItem(KEY_INDICES_PROPIOS, JSON.stringify(this.indicesPropios));
  }

  reconstruirCatalogoEfectivo() {
    if (!this.catalogoOficial) return;
    this.catalogo = construirCatalogoEfectivo(this.catalogoOficial, this.indicesPropios);
  }

  guardarIndicePropio(indice) {
    const idx = this.indicesPropios.findIndex((p) => p.id === indice.id);
    if (idx < 0) {
      const check = validarLimiteIndicesPropios(this.indicesPropios, null);
      if (!check.ok) return { ok: false, mensaje: check.mensaje };
      this.indicesPropios = [...this.indicesPropios, indice];
    } else {
      this.indicesPropios = this.indicesPropios.map((p, i) => (i === idx ? indice : p));
    }
    this.persistirIndicesPropios();
    this.reconstruirCatalogoEfectivo();
    this.notificar();
    return { ok: true };
  }

  eliminarIndicePropio(indiceId) {
    const check = verificarBorradoIndicePropio(indiceId, this.contratos);
    if (!check.puedeBorrar) return { ok: false, mensaje: check.mensaje, check };
    if (check.contratosComparados.length > 0) {
      this.contratos = quitarIndicePropioDeComparaciones(indiceId, this.contratos);
      this.persistirContratos();
    }
    this.indicesPropios = this.indicesPropios.filter((p) => p.id !== indiceId);
    this.persistirIndicesPropios();
    this.reconstruirCatalogoEfectivo();
    this.notificar();
    return { ok: true, limpiados: check.contratosComparados.length };
  }

  guardarContrato(contrato) {
    const idx = this.contratos.findIndex((c) => c.id === contrato.id && contrato.id);
    if (idx >= 0) {
      this.contratos = this.contratos.map((c, i) => (i === idx ? contrato : c));
    } else {
      this.contratos = [...this.contratos, contrato];
    }
    this.persistirContratos();
    this.notificar();
  }

  eliminarContrato(id) {
    this.contratos = this.contratos.filter((c) => c.id !== id);
    this.persistirContratos();
    this.notificar();
  }

  reemplazarCartera(nuevaLista, nuevosIndicesPropios = null) {
    this.contratos = [...nuevaLista];
    this.persistirContratos();
    if (Array.isArray(nuevosIndicesPropios)) {
      this.indicesPropios = [...nuevosIndicesPropios];
      this.persistirIndicesPropios();
      this.reconstruirCatalogoEfectivo();
    }
    this.notificar();
  }

  /** Carga el respaldo embebido local y aplica caché válida en localStorage si existe. */
  async inicializar() {
    const resp = await fetch(URL_INDICES_LOCAL, { cache: "no-cache" });
    if (!resp.ok) throw new Error("No se pudo cargar el respaldo local de índices.");
    const textoLocal = await resp.text();
    const respaldo = leerCatalogoIndices(textoLocal);
    if (!respaldo) throw new Error("El respaldo local indices-contratos.json no es válido.");

    this.respaldo = respaldo;
    this.catalogoOficial = respaldo;

    const cacheTexto = this._getItem(KEY_INDICES_CACHE);
    if (cacheTexto) {
      const cacheValido = validarCatalogoRemoto(cacheTexto, respaldo);
      if (cacheValido) this.catalogoOficial = cacheValido;
    }
    this.reconstruirCatalogoEfectivo();
    this.notificar();
  }

  async actualizarSiCorresponde() {
    const ahora = Date.now();
    const ultima = Number(this._getItem(KEY_ULTIMA_CONSULTA) || "0");
    if (ahora - ultima > SEIS_HORAS_MS) {
      await this.actualizarRemoto();
    }
  }

  /** Descarga, valida y persiste el JSON remoto sin silenciar fallos. */
  async actualizarRemoto() {
    if (!this.respaldo) return false;
    this.estadoActualizacion = { ...this.estadoActualizacion, estado: EstadoRed.ACTUALIZANDO };
    this.notificar();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      let resp;
      try {
        resp = await fetch(URL_INDICES_REMOTO, {
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (!resp.ok) {
        const msg = resp.status === 404
          ? "Todavía no está publicado indices-contratos.json en sicheslabs.com. Se usan los datos locales de respaldo."
          : `No se pudieron actualizar los índices (HTTP ${resp.status}). Se usan los últimos datos disponibles.`;
        this._setItem(KEY_ULTIMO_ERROR, msg);
        this.estadoActualizacion = { ...this.estadoActualizacion, estado: EstadoRed.ERROR, ultimoError: msg };
        this.notificar();
        return false;
      }

      const texto = await resp.text();
      const pareceHtml = /^\s*</.test(texto);
      if (pareceHtml) {
        const msg = "Todavía no está publicado indices-contratos.json en sicheslabs.com. Se usan los datos locales de respaldo.";
        this._setItem(KEY_ULTIMO_ERROR, msg);
        this.estadoActualizacion = { ...this.estadoActualizacion, estado: EstadoRed.ERROR, ultimoError: msg };
        this.notificar();
        return false;
      }

      const nuevo = validarCatalogoRemoto(texto, this.respaldo);
      if (!nuevo) {
        const msg = "El archivo de índices recibido no pasó la validación. Se mantienen los datos vigentes.";
        this._setItem(KEY_ULTIMO_ERROR, msg);
        this.estadoActualizacion = { ...this.estadoActualizacion, estado: EstadoRed.ERROR, ultimoError: msg };
        this.notificar();
        return false;
      }

      if (noRetrocedeCatalogo(nuevo, this.catalogoOficial)) {
        this._setItem(KEY_INDICES_CACHE, texto);
        this.catalogoOficial = nuevo;
        this.reconstruirCatalogoEfectivo();
      }

      const ahora = Date.now();
      this._setItem(KEY_ULTIMA_CONSULTA, String(ahora));
      this._removeItem(KEY_ULTIMO_ERROR);
      this.estadoActualizacion = {
        estado: EstadoRed.OK,
        ultimoIntentoExitosoMs: ahora,
        ultimoError: null,
      };
      this.notificar();
      return true;
    } catch {
      const msg = "No se pudieron actualizar los índices. Revisá tu conexión e intentá de nuevo.";
      this._setItem(KEY_ULTIMO_ERROR, msg);
      this.estadoActualizacion = { ...this.estadoActualizacion, estado: EstadoRed.ERROR, ultimoError: msg };
      this.notificar();
      return false;
    }
  }
}
