// Conteo de visitas sin cookies (GoatCounter). Envía solo la página, un título fijo, el sitio de
// procedencia y el ancho de pantalla. Nunca datos de los contratos.
// Para no contar las visitas propias, abrir la página con #no-contar (y otra vez para volver a contar).
(function () {
  "use strict";
  var activo = /(^|\.)sicheslabs\.com$/.test(location.hostname) && !navigator.webdriver;
  try {
    if (location.hash === "#no-contar") {
      if (localStorage.getItem("no-contar")) localStorage.removeItem("no-contar");
      else localStorage.setItem("no-contar", "1");
      history.replaceState(null, "", location.pathname + location.search);
    }
    if (localStorage.getItem("no-contar")) activo = false;
  } catch (e) { /* almacenamiento bloqueado */ }
  if (!activo) return;
  function contar() {
    var d = { p: "/contratos/", t: "Contratos al Día", r: document.referrer, s: screen.width,
      rnd: Math.random().toString(36).slice(2, 7) };
    var q = Object.keys(d).filter(function (k) { return d[k]; })
      .map(function (k) { return k + "=" + encodeURIComponent(d[k]); });
    try { navigator.sendBeacon("https://sicheslabs.goatcounter.com/count?" + q.join("&")); } catch (e) { /* sin conteo */ }
  }
  if (document.visibilityState === "visible") contar();
  else document.addEventListener("visibilitychange", function f() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", f);
    contar();
  });
})();
