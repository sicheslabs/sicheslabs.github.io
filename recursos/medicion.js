/* Medición de visitas sin cookies · Siches Labs
   Cuenta páginas vistas y eventos de uso con GoatCounter (goatcounter.com).
   No usa cookies ni almacenamiento en el navegador y no envía montos, fechas ni datos personales.
   El generador del sitio inserta este archivo dentro de cada página y reemplaza __CONTADOR__. */
(function () {
  "use strict";
  var FIN = "https://__CONTADOR__.goatcounter.com/count";
  // Solo mide en el sitio publicado y no en navegadores automatizados.
  var activo = /(^|\.)sicheslabs\.com$/.test(location.hostname) && !navigator.webdriver;
  // Para no contar las visitas propias: abrir sicheslabs.com/#no-contar una vez en cada navegador
  // (y otra vez para volver a contar). Es la única marca que se guarda, y solo en ese navegador.
  try {
    if (location.hash === "#no-contar" || location.hash === "#toggle-goatcounter") {
      if (localStorage.getItem("no-contar")) localStorage.removeItem("no-contar");
      else localStorage.setItem("no-contar", "1");
      history.replaceState(null, "", location.pathname + location.search);
    }
    if (localStorage.getItem("no-contar")) activo = false;
  } catch (e) { /* almacenamiento bloqueado */ }

  function enviar(d) {
    if (!activo) return;
    d.s = screen.width;
    d.rnd = Math.random().toString(36).slice(2, 7);
    var q = [];
    for (var k in d) if (d[k]) q.push(k + "=" + encodeURIComponent(d[k]));
    var url = FIN + "?" + q.join("&");
    try { if (navigator.sendBeacon && navigator.sendBeacon(url)) return; } catch (e) { /* sigue con la imagen */ }
    new Image().src = url;
  }

  // Ruta sin parámetros (la calculadora guarda el monto en la dirección y no se envía).
  var canon = document.querySelector('link[rel="canonical"]');
  var ruta = canon ? new URL(canon.href).pathname : location.pathname;
  // Solo se conservan los parámetros de campaña, para saber de dónde llega la gente.
  var orig = new URLSearchParams(location.search), camp = new URLSearchParams();
  ["utm_source", "utm_medium", "utm_campaign", "ref"].forEach(function (k) { if (orig.get(k)) camp.set(k, orig.get(k)); });

  var vista = function () { enviar({ p: ruta, t: document.title, r: document.referrer, q: camp.toString() ? "?" + camp : "" }); };
  if (document.visibilityState === "visible" || !("visibilityState" in document)) vista();
  else document.addEventListener("visibilitychange", function f() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", f);
    vista();
  });

  // Eventos: nombre corto (sin barra inicial) y título legible en el panel.
  window.sichesMedir = function (nombre, titulo) { enviar({ p: nombre, t: titulo, e: "true" }); };
})();
