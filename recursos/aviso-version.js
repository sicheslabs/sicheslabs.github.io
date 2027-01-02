/* Aviso de versión nueva. Es el mismo archivo en todas las apps web que no usan service worker para avisar.
   Lee la versión publicada al abrir, al volver a la app y cada 15 minutos; si es mayor que la que está
   abierta, muestra una barra con «Después» y «Actualizar». No guarda nada ni envía datos.
   Uso: avisoVersion({ actual, archivo, patron, textos, color, tinta, abajo, tranquila, accion, enlace })
   - archivo: de dónde se lee la versión publicada; patron: cómo se encuentra (primer grupo).
   - abajo: separación del borde inferior en píxeles, para no tapar una barra de secciones; puede ser una función.
   - tranquila(): false mientras no conviene interrumpir; la barra espera.
   - accion(): qué hace el botón, si no alcanza con recargar; enlace: true si solo abre otra página (app de Mac). */
(function () {
  'use strict';
  var MINIMO = 60e3, CADA = 15 * 60e3;
  function mayor(a, b) {
    var x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (var i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  window.avisoVersion = function (o) {
    if (!(o.enlace || /^https?:$/.test(location.protocol)) || !window.fetch) return;
    var barra = null, texto, despues, ya, nueva = '', pospuesta = '', ultima = 0;
    var tx = function (k) { var t = typeof o.textos === 'function' ? o.textos() : o.textos; return t[k]; };

    function leer() {
      return fetch(o.archivo, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.text(); });
    }
    function posterior(t) {
      var m = t.match(o.patron);
      return m && mayor(m[1], o.actual) ? m[1] : '';
    }
    function renovar() {
      var propios = [location.href.split('#')[0]];
      document.querySelectorAll('script[src],link[rel=stylesheet]').forEach(function (e) {
        var u = e.src || e.href;
        if (u.indexOf(location.origin + '/') === 0) propios.push(u);
      });
      return Promise.all(propios.map(function (u) {
        return fetch(u, { cache: 'reload' }).then(function (r) { if (!r.ok) throw 0; return r.text(); });
      }));
    }
    function crear() {
      barra = document.createElement('div');
      barra.id = 'aviso-version';
      barra.hidden = true;
      var botones = document.createElement('div');
      texto = document.createElement('span');
      despues = document.createElement('button');
      ya = document.createElement('button');
      texto.setAttribute('role', 'status');
      despues.type = ya.type = 'button';
      despues.className = 'despues';
      ya.className = 'ya';
      botones.append(despues, ya);
      barra.append(texto, botones);
      var estilo = document.createElement('style');
      estilo.textContent = '#aviso-version{position:fixed;z-index:2147483000;left:12px;right:12px;max-width:456px;margin:0 auto;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:0 8px;padding:8px 8px 8px 16px;border-radius:20px;background:' + o.color + ';color:' + o.tinta + ';font-weight:600;font-size:16px;line-height:1.35;box-shadow:0 4px 20px #0006}'
        + '#aviso-version[hidden]{display:none}#aviso-version span{flex:1 1 110px;padding:4px 0}#aviso-version div{display:flex;flex:none;gap:4px}'
        + '#aviso-version button{font:inherit;width:auto;min-height:48px;margin:0;padding:0 14px;border:0;border-radius:16px;background:transparent;color:inherit;cursor:pointer}'
        + '#aviso-version .ya{background:' + o.tinta + ';color:' + o.color + ';font-weight:700}'
        + '#aviso-version button:focus-visible{outline:3px solid currentColor;outline-offset:2px}'
        + '@media print{#aviso-version{display:none}}';
      document.head.append(estilo);
      document.body.append(barra);
      despues.onclick = function () { pospuesta = nueva; barra.hidden = true; };
      ya.onclick = function () {
        ya.disabled = true;
        // Se baja lo nuevo antes de recargar: sin conexión, la página quedaría en blanco, y el navegador
        // puede seguir usando por varios minutos los archivos de la versión anterior.
        (o.enlace ? Promise.resolve() : leer().then(function (t) { if (!posterior(t)) throw 0; return renovar(); })).then(function () { return (o.accion || function () { location.reload(); })(); })
          .catch(function () { texto.textContent = tx('falla'); })
          .then(function () { ya.disabled = false; if (o.enlace) despues.onclick(); });
      };
    }
    function mostrar() {
      if (!nueva || nueva === pospuesta) return;
      if (!barra) crear();
      var ver = !o.tranquila || o.tranquila();
      if (ver) barra.style.bottom = 'calc(' + ((typeof o.abajo === 'function' ? o.abajo() : o.abajo) || 12) + 'px + env(safe-area-inset-bottom,0px))';
      if (ver && barra.hidden) {
        barra.hidden = false;
        texto.textContent = '';
        setTimeout(function () { texto.textContent = tx('hay'); }, 50); // aparte, para que lo anuncie el lector de pantalla
        despues.textContent = tx('despues');
        ya.textContent = tx('actualizar');
      } else if (!ver) barra.hidden = true;
    }
    function buscar() {
      if (document.visibilityState === 'hidden' || Date.now() - ultima < MINIMO) return;
      ultima = Date.now();
      leer().then(function (t) {
        var v = posterior(t);
        if (v) { nueva = v; mostrar(); }
      }).catch(function () { ultima = 0; /* sin conexión: se prueba la próxima vez */ });
    }
    buscar();
    document.addEventListener('visibilitychange', buscar);
    window.addEventListener('pageshow', buscar);
    window.addEventListener('online', buscar);
    setInterval(buscar, CADA);
    // Al cambiar de pantalla se vuelve a ver si conviene mostrarla.
    ['click', 'keyup', 'focusin', 'popstate'].forEach(function (e) {
      window.addEventListener(e, function () { setTimeout(mostrar, 0); });
    });
  };
})();
