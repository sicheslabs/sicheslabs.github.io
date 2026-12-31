/**
 * Generación de archivos iCalendar (.ics, RFC 5545) y enlaces rápidos de Google Calendar
 * para agendar vencimientos de contratos y hitos sin backend ni cuentas.
 */

import {
  ModoCronograma,
  estadoDeCuota,
  formatoDiferenciaPct,
  formatoNumero,
  formatoPesos,
  hoyArgentina,
} from "./contratos.js";

function escaparIcs(texto) {
  return String(texto ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

const encoderUtf8 = new TextEncoder();

function plegarLineaIcs(linea) {
  const maxOctetos = 75;
  if (encoderUtf8.encode(linea).length <= maxOctetos) return linea;
  const partes = [];
  let actual = "";
  let bytesActual = 0;
  let limite = maxOctetos;
  for (const ch of linea) {
    const chBytes = encoderUtf8.encode(ch).length;
    if (bytesActual + chBytes > limite && actual.length > 0) {
      partes.push(partes.length === 0 ? actual : ` ${actual}`);
      actual = ch;
      bytesActual = chBytes;
      limite = maxOctetos - 1;
    } else {
      actual += ch;
      bytesActual += chBytes;
    }
  }
  if (actual.length > 0) {
    partes.push(partes.length === 0 ? actual : ` ${actual}`);
  }
  return partes.join("\r\n");
}

function fechaIcs(isoDate) {
  return String(isoDate || "").replace(/-/g, "").slice(0, 8);
}

function sumarUnDiaIso(isoDate) {
  const [y, m, d] = String(isoDate).split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + 1);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function timestampUtcIcs(fecha = new Date()) {
  const yy = fecha.getUTCFullYear();
  const mm = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(fecha.getUTCDate()).padStart(2, "0");
  const hh = String(fecha.getUTCHours()).padStart(2, "0");
  const mi = String(fecha.getUTCMinutes()).padStart(2, "0");
  const ss = String(fecha.getUTCSeconds()).padStart(2, "0");
  return `${yy}${mm}${dd}T${hh}${mi}${ss}Z`;
}

function slugArchivo(texto) {
  return String(texto || "contrato")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "contrato";
}

function armarTextoEvento(crono, cuota) {
  const esPers = crono.contrato.modoCronograma === ModoCronograma.PERSONALIZADO;
  const nombreContrato = crono.contrato.nombre || "Contrato";
  const refCuota = cuota.codigo
    ? cuota.codigo
    : (esPers ? `Hito ${cuota.numero}` : `Cuota ${cuota.numero}`);
  const summary = `Vencimiento: ${nombreContrato} — ${refCuota}`;

  const lineas = [
    `Contrato: ${nombreContrato}`,
    `Referencia: ${refCuota}${cuota.etiqueta ? ` (${cuota.etiqueta})` : ""}`,
    `Monto calculado: ${formatoPesos(cuota.montoActualizado)}`,
    `Índice: ${crono.indice.nombre} (×${formatoNumero(cuota.coeficiente, 4)} · ${formatoDiferenciaPct(cuota.variacionAcumulada)})`,
  ];
  if (cuota.esProvisoria) {
    lineas.push("Estado del índice: PROVISORIA (calculada con el último dato oficial disponible).");
  }
  if (cuota.esEstimada) {
    lineas.push("Fecha marcada como estimada/tentativa.");
  }
  if (cuota.nota) {
    lineas.push(`Nota: ${cuota.nota}`);
  }
  lineas.push("Generado con Contratos al Día — Siches Labs");

  return { summary, description: lineas.join("\n") };
}

function armarVevent(crono, cuota, { dtstamp, diasAviso = 2 } = {}) {
  const { summary, description } = armarTextoEvento(crono, cuota);
  const dtStart = fechaIcs(cuota.fecha);
  const dtEnd = fechaIcs(sumarUnDiaIso(cuota.fecha));
  const uidBase = `${slugArchivo(crono.contrato.id)}-${slugArchivo(cuota.id)}`;
  const alarmaDias = Number.isInteger(diasAviso) && diasAviso > 0 ? diasAviso : 0;

  const lineas = [
    "BEGIN:VEVENT",
    `UID:${uidBase}@contratos-al-dia.sicheslabs.com`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${escaparIcs(summary)}`,
    `DESCRIPTION:${escaparIcs(description)}`,
    "STATUS:CONFIRMED",
    "TRANSP:TRANSPARENT",
  ];
  if (alarmaDias > 0) {
    lineas.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escaparIcs(summary)}`,
      `TRIGGER:-P${alarmaDias}D`,
      "END:VALARM",
    );
  }
  lineas.push("END:VEVENT");
  return lineas.map(plegarLineaIcs).join("\r\n");
}

function envolverCalendario(nombreCal, eventos) {
  const cabecera = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Siches Labs//Contratos al Dia//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escaparIcs(nombreCal)}`,
  ].map(plegarLineaIcs).join("\r\n");
  return `${cabecera}\r\n${eventos.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
}

export function generarIcsCuota(crono, cuota, { diasAviso = 2 } = {}) {
  const dtstamp = timestampUtcIcs();
  const nombreCal = `Contratos al Día — ${crono.contrato.nombre || "Contrato"}`;
  const evento = armarVevent(crono, cuota, { dtstamp, diasAviso });
  return envolverCalendario(nombreCal, [evento]);
}

export function generarIcsContrato(crono, { soloNoPagadas = true, diasAviso = 2, hoy = hoyArgentina() } = {}) {
  const dtstamp = timestampUtcIcs();
  const filtradas = (crono.cuotas || []).filter((c) => {
    if (!c.fecha) return false;
    if (!soloNoPagadas) return true;
    return estadoDeCuota(c, hoy).id !== "PAGADA";
  });
  if (filtradas.length === 0) {
    return { ok: false, cantidad: 0, ics: "", mensaje: "No hay cuotas pendientes o facturadas para agendar." };
  }
  const nombreCal = `Contratos al Día — ${crono.contrato.nombre || "Contrato"}`;
  const eventos = filtradas.map((c) => armarVevent(crono, c, { dtstamp, diasAviso }));
  return {
    ok: true,
    cantidad: filtradas.length,
    ics: envolverCalendario(nombreCal, eventos),
  };
}

export function urlGoogleCalendarCuota(crono, cuota) {
  const { summary, description } = armarTextoEvento(crono, cuota);
  const dtStart = fechaIcs(cuota.fecha);
  const dtEnd = fechaIcs(sumarUnDiaIso(cuota.fecha));
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: summary,
    dates: `${dtStart}/${dtEnd}`,
    details: description,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function nombreArchivoIcs(nombreContrato, sufijo = "") {
  const base = `vencimientos-${slugArchivo(nombreContrato)}`;
  return sufijo ? `${base}-${slugArchivo(sufijo)}.ics` : `${base}.ics`;
}

export function descargarIcs(contenido, nombreArchivo) {
  const blob = new Blob([contenido], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
