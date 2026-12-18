/* Informe de inflación · Siches Labs
   Arma en el navegador un informe de una página con el cálculo de la calculadora,
   para leerlo en pantalla, guardarlo como PDF o imprimirlo. No envía datos a ningún servidor.
   El texto sale de plantillas fijas: solo usa cifras calculadas con los índices del INDEC y del BCRA. */
(function () {
  "use strict";
  var C = window.sichesCalc;
  if (!C) return;
  var $ = function (id) { return document.getElementById(id); };
  var NS = "http://www.w3.org/2000/svg";
  var capa = $("informe"), abierto = false, foco = null;
  var esc = function (t) {
    return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; });
  };
  var dd = function (n) { return (n < 10 ? "0" : "") + n; };
  var fechaAR = function (d) { return dd(d.getDate()) + "/" + dd(d.getMonth() + 1) + "/" + d.getFullYear(); };
  var signo = function (x, d) { return (x < 0 ? "−" : "") + C.pct(Math.abs(x), d); };

  // ---------- Gráfico: acumulada (línea) y mensual (barras) ----------
  function escala(mn, mx, partes) {
    var rango = mx - mn || 1, crudo = rango / partes, pot = Math.pow(10, Math.floor(Math.log10(crudo)));
    var paso = [1, 2, 2.5, 5, 10].map(function (k) { return k * pot; }).filter(function (k) { return k >= crudo; })[0];
    return { paso: paso, bot: Math.floor(mn / paso) * paso, tope: Math.max(Math.ceil(mx / paso) * paso, Math.floor(mn / paso) * paso + paso) };
  }
  function el(tag, at, txt) {
    var n = document.createElementNS(NS, tag);
    for (var k in at) n.setAttribute(k, at[k]);
    if (txt != null) n.textContent = txt;
    return n;
  }
  function grafico(filas, iMax, iMin) {
    var W = 680, L = 52, R = 16, n = filas.length, aw = W - L - R;
    var A0 = 22, AH = 150, B0 = A0 + AH + 44, BH = 64, H = B0 + BH + 26;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Inflación acumulada y mensual del período" });
    var bw = aw / n, X = function (i) { return L + (i + 0.5) * bw; };
    // Acumulada
    var acs = filas.map(function (f) { return f.acum; });
    var ea = escala(Math.min(0, Math.min.apply(null, acs)), Math.max(0, Math.max.apply(null, acs)), 3);
    var YA = function (v) { return A0 + (ea.tope - v) / (ea.tope - ea.bot) * AH; };
    svg.appendChild(el("text", { x: 0, y: 10, "class": "g-tit" }, "Inflación acumulada desde el inicio del período, en %"));
    for (var v = ea.bot; v <= ea.tope + ea.paso / 2; v += ea.paso) {
      svg.appendChild(el("line", { x1: L, x2: W - R, y1: YA(v), y2: YA(v), "class": Math.abs(v) < 1e-9 ? "g-cero" : "g-guia" }));
      svg.appendChild(el("text", { x: L - 8, y: YA(v) + 4, "text-anchor": "end", "class": "g-eje" }, C.nf(v, ea.paso % 1 ? 1 : 0) + "%"));
    }
    svg.appendChild(el("path", { d: C.curva(filas.map(function (f, i) { return [X(i), YA(f.acum)]; })), "class": "g-linea" }));
    if (n <= 36) filas.forEach(function (f, i) { svg.appendChild(el("circle", { cx: X(i).toFixed(1), cy: YA(f.acum).toFixed(1), r: 2.6, "class": "g-punto" })); });
    var u = filas[n - 1];
    svg.appendChild(el("circle", { cx: X(n - 1).toFixed(1), cy: YA(u.acum).toFixed(1), r: 5, "class": "g-punto" }));
    svg.appendChild(el("text", { x: X(n - 1) - 8, y: YA(u.acum) - 10, "text-anchor": "end", "class": "g-valor" }, C.pct(u.acum, 1)));
    // Mensual
    var ms = filas.map(function (f) { return f.mensual; });
    var eb = escala(Math.min(0, Math.min.apply(null, ms)), Math.max(0, Math.max.apply(null, ms)), 2);
    var YB = function (v) { return B0 + (eb.tope - v) / (eb.tope - eb.bot) * BH; };
    svg.appendChild(el("text", { x: 0, y: B0 - 22, "class": "g-tit" }, "Inflación mensual, en %"));
    svg.appendChild(el("line", { x1: L, x2: W - R, y1: YB(0), y2: YB(0), "class": "g-cero" }));
    svg.appendChild(el("text", { x: L - 8, y: YB(eb.tope) + 4, "text-anchor": "end", "class": "g-eje" }, C.nf(eb.tope, eb.paso % 1 ? 1 : 0) + "%"));
    filas.forEach(function (f, i) {
      var y0 = YB(0), y1 = YB(f.mensual), dest = n >= 3 && (i === iMax || i === iMin);
      var r = el("rect", { x: (X(i) - bw * 0.36).toFixed(1), y: Math.min(y0, y1).toFixed(1), width: Math.max(1, bw * 0.72).toFixed(1),
        height: Math.max(1, Math.abs(y1 - y0)).toFixed(1), "class": dest ? "g-barra dest" : "g-barra" });
      r.appendChild(el("title", {}, f.largo + ": " + C.pct(f.mensual, 1)));
      svg.appendChild(r);
      if (dest) svg.appendChild(el("text", { x: X(i), y: Math.min(y0, y1) - 4, "text-anchor": "middle", "class": "g-dest" }, signo(f.mensual, 1)));
    });
    var cada = Math.max(1, Math.ceil(n / 8));
    filas.forEach(function (f, i) {
      if (i % cada === 0 || i === n - 1) {
        if (i !== n - 1 && n - 1 - i < cada * 0.6) return;
        svg.appendChild(el("text", { x: X(i), y: H - 6, "text-anchor": "middle", "class": "g-eje" }, f.corto));
      }
    });
    return svg;
  }

  // ---------- Armado ----------
  function armar(V) {
    var e = C.estado, D = C.D;
    var i1 = C.idx(e.y1, e.m1), i2 = C.idx(e.y2, e.m2);
    if (!V || i1 < 1 || i2 < i1 || i2 > V.length - 1 || !(e.monto > 0)) return false;
    var r = V[i2] / V[i1 - 1], acum = (r - 1) * 100, act = e.monto * r, n = i2 - i1 + 1;
    var prom = (Math.pow(r, 1 / n) - 1) * 100, poder = (1 - 1 / r) * 100;
    var periodo = "de principios de " + C.nombre(i1) + " a fines de " + C.nombre(i2);
    var ult = V.length - 1, hoy = new Date();
    var act_txt = D.actualizado ? fechaAR(new Date(D.actualizado)) : "";
    $("inf-fechas").textContent = "Emitido el " + fechaAR(hoy) + " · Datos del INDEC hasta " + C.nombre(ult) +
      (act_txt ? " (actualizados el " + act_txt + ")" : "");

    var filas = [], iMax = 0, iMin = 0;
    for (var i = i1; i <= i2; i++) {
      filas.push({ largo: C.nombre(i), corto: C.corto(i), mensual: (V[i] / V[i - 1] - 1) * 100, acum: (V[i] / V[i1 - 1] - 1) * 100 });
      var k = filas.length - 1;
      if (filas[k].mensual > filas[iMax].mensual) iMax = k;
      if (filas[k].mensual < filas[iMin].mensual) iMin = k;
    }

    var h = "";
    h += '<p class="inf-meta">' + esc("Período: " + periodo + " · Rubro: " + C.nomRubro() + " · Región: " + C.nomRegion()) + "</p>";

    var suben = acum >= 0 ? "subieron " + C.pct(acum, 1) : "bajaron " + C.pct(-acum, 1);
    var rubroTxt = e.rubro === "GEN" ? "los precios" : "los precios de " + C.nomRubro().toLowerCase();
    var regionTxt = e.region === "NAL" ? "en el total del país" : "en la región " + C.nomRegion();
    var gano = e.propioOn, tarjetas;
    if (!gano) {
      // Conclusión
      h += '<div class="inf-conclusion"><p class="fuerte">' + esc("Entre principios de " + C.nombre(i1) + " y fines de " + C.nombre(i2) + ", " +
        rubroTxt + " " + regionTxt + " " + suben + ".") + "</p><p>" +
        esc("Lo que costaba $ " + C.nf(e.monto, 2) + " al principio cuesta $ " + C.nf(act, 2) + " al final. " +
          (poder >= 0 ? "Con el mismo monto en pesos se compra un " + C.pct(poder, 1) + " menos."
                      : "Con el mismo monto en pesos se compra un " + C.pct(-poder, 1) + " más.")) + "</p></div>";
      tarjetas = [
        ["Monto actualizado", "$ " + C.nf(act, 2), "a fines de " + C.nombre(i2)],
        ["Inflación acumulada", signo(acum, 1), n === 1 ? "en un mes" : "en " + n + " meses"],
        ["Promedio mensual", signo(prom, 1), "suba pareja equivalente"],
        ["Poder de compra", (poder > 0 ? "−" : poder < 0 ? "+" : "") + C.pct(Math.abs(poder), 1), "del mismo monto en pesos"]
      ];
    } else {
      var fp = C.frasePropio(e.monto, e.propio, r);
      h += '<div class="inf-conclusion"><p class="fuerte">' + esc(fp.titulo + ".") + "</p><p>" +
        esc((fp.larga || fp.sub) + " " + fp.det.replace(/^Poder de compra: [^ ]+ /, "")) + "</p></div>";
      tarjetas = [
        ["Variación del valor", e.propio > 0 ? (fp.nom >= 0 ? "+" : "−") + C.pct(Math.abs(fp.nom), 1) : "—", "$ " + C.nf(e.monto, 0) + " → $ " + C.nf(e.propio, 0)],
        ["Inflación del período", signo(acum, 1), n === 1 ? "en un mes" : "en " + n + " meses"],
        ["Poder de compra", e.propio > 0 ? (fp.real >= 0 ? "+" : "−") + C.pct(Math.abs(fp.real), 1) : "—", "descontada la inflación"],
        ["Para que rinda igual", "$ " + C.nf(act, 0), "a fines de " + C.nombre(i2)]
      ];
    }

    // Indicadores
    h += '<div class="inf-tarjetas">' + tarjetas.map(function (t) {
      return '<div class="inf-tarjeta"><span>' + esc(t[0]) + "</span><b>" + esc(t[1]) + "</b><small>" + esc(t[2]) + "</small></div>";
    }).join("") + "</div>";

    // Valor propio
    if (gano && e.propio > 0) {
      var mx = Math.max(e.propio, act);
      h += '<section class="inf-sec"><h3>Tu valor frente a la inflación</h3>' +
        '<div class="inf-barras">' +
        '<div class="inf-fila"><span>Valor a fines del período</span><span class="tubo"><i class="gris" style="width:' + (e.propio / mx * 100).toFixed(1) + '%"></i></span><b>$ ' + esc(C.nf(e.propio, 0)) + "</b></div>" +
        '<div class="inf-fila"><span>Para que rinda igual</span><span class="tubo"><i style="width:' + (act / mx * 100).toFixed(1) + '%"></i></span><b>$ ' + esc(C.nf(act, 0)) + "</b></div>" +
        "</div></section>";
    }

    // Evolución
    h += '<section class="inf-sec"><h3>Evolución del período</h3>';
    if (n >= 2) {
      h += "<p>" + esc("La suba mensual fue de " + signo(filas[iMin].mensual, 1) + " en " + filas[iMin].largo + " a " +
        signo(filas[iMax].mensual, 1) + " en " + filas[iMax].largo + "; en promedio, " + signo(prom, 1) + " por mes.") + "</p>" +
        '<div class="inf-graf" id="inf-graf"></div>';
    } else {
      h += "<p>" + esc("El período es de un solo mes: en " + C.nombre(i1) + " la variación fue de " + signo(acum, 1) + ".") + "</p>";
    }
    h += "</section>";

    // Dólar
    var fuenteUsd = "";
    if (e.dolar && !gano) {
      var U = C.usd(), j2 = Math.min(i2, U.length - 1), d0 = U[i1 - 1], d1 = U[j2], up = (d1 / d0 - 1) * 100;
      var parcial = j2 === U.length - 1 && C.usdParcial();
      var mxp = Math.max(Math.abs(acum), Math.abs(up), 1);
      var frase = Math.abs(up - acum) <= 0.5
        ? "El dólar oficial " + e.tipo + " subió prácticamente lo mismo que los precios."
        : up < acum ? "El dólar oficial " + e.tipo + " subió menos que los precios: medidas en dólares, las cosas se encarecieron."
                    : "El dólar oficial " + e.tipo + " subió más que los precios: medidas en dólares, las cosas se abarataron.";
      h += '<section class="inf-sec"><h3>Comparación con el dólar oficial</h3><div class="inf-barras">' +
        '<div class="inf-fila"><span>Precios</span><span class="tubo"><i style="width:' + Math.max(2, Math.abs(acum) / mxp * 100).toFixed(1) + '%"></i></span><b>' + esc(signo(acum, 1)) + "</b></div>" +
        '<div class="inf-fila"><span>Dólar ' + esc(e.tipo) + '</span><span class="tubo"><i class="verde" style="width:' + Math.max(2, Math.abs(up) / mxp * 100).toFixed(1) + '%"></i></span><b>' + esc(signo(up, 1)) + "</b></div>" +
        "</div><p>" + esc(frase) + '</p><p class="inf-chico">' + esc("Dólar promedio de $ " + C.nf(d0, 2) + " en " + C.nombre(i1 - 1) + " y de $ " + C.nf(d1, 2) + " en " + C.nombre(j2) +
          (parcial ? " (mes en curso, con los días publicados hasta hoy)" : "") + ". El monto inicial equivalía a US$ " + C.nf(e.monto / d0, 2) +
          " y el actualizado equivale a US$ " + C.nf(act / d1, 2) + ".") + "</p></section>";
      fuenteUsd = e.tipo === "minorista"
        ? "BCRA, tipo de cambio minorista, promedio vendedor de las entidades financieras (Comunicación B 9791), promedio mensual calculado por Siches Labs."
        : "BCRA, tipo de cambio de referencia, Comunicación A 3500 (mayorista), promedio mensual calculado por Siches Labs.";
    }

    // Método, fuentes y aclaraciones
    h += '<section class="inf-sec inf-metodo"><h3>Método y fuentes</h3><ul>' +
      "<li>" + esc("Inflación acumulada = IPC de " + C.nombre(i2) + " ÷ IPC de " + C.nombre(i1 - 1) + " − 1 = " +
        C.nf(V[i2], 2) + " ÷ " + C.nf(V[i1 - 1], 2) + " − 1 = " + C.pct(acum, 2) + ". Se usa el mes anterior al inicial porque el cálculo arranca a principios del primer mes.") + "</li>" +
      "<li>" + esc("INDEC, Índice de precios al consumidor (IPC), base diciembre de 2016 = 100, " + C.nomRubro().toLowerCase() + ", " +
        (e.region === "NAL" ? "total nacional" : "región " + C.nomRegion()) + ", vía la API de series de tiempo de datos.gob.ar. indec.gob.ar") + "</li>" +
      (fuenteUsd ? "<li>" + esc(fuenteUsd + " bcra.gob.ar") + "</li>" : "") +
      "<li>Es una medición con el IPC del INDEC. No es asesoramiento financiero, contable, impositivo ni legal, y no reemplaza el índice que fije un contrato o una norma. El IPC mide una canasta promedio de los hogares: la suba de cada persona depende de lo que consume. Las cifras pueden diferir en una décima de las publicadas por el INDEC por redondeo.</li>" +
      "<li>Inflación acumulada es una herramienta independiente de Siches Labs. No es oficial y no representa al INDEC, al BCRA ni a ningún otro organismo público.</li>" +
      "<li>Fuentes originales: https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31 · https://datos.gob.ar/series/ · https://www.bcra.gob.ar/estadisticas-indicadores/</li>" +
      "</ul>" +
      '<p class="inf-enlace">Rehacer este cálculo: <a href="' + esc(enlace()) + '">' + esc(enlace().replace(/^https?:\/\//, "")) + "</a></p></section>";

    $("inf-cuerpo").innerHTML = h.replace(/\$ /g, "$\u00a0");
    if (n >= 2) $("inf-graf").appendChild(grafico(filas, iMax, iMin));
    return true;
  }

  function enlace() { return location.origin + location.pathname + location.search; }

  // ---------- Abrir y cerrar ----------
  function abrir(desdeHistoria) {
    C.serieActual(function (V) {
      if (!armar(V)) return;
      if (capa.parentNode !== document.body) document.body.appendChild(capa);
      foco = document.activeElement;
      capa.classList.remove("oculto");
      document.body.classList.add("con-informe");
      capa.scrollTop = 0;
      abierto = true;
      if (!desdeHistoria && location.hash !== "#informe") history.pushState({ informe: 1 }, "", location.pathname + location.search + "#informe");
      document.title = "Informe de inflación · Siches Labs";
      $("inf-volver").focus();
      C.medir("calculadora-informe", "Calculadora: abrió el informe");
    });
  }
  var tituloOriginal = document.title;
  function cerrar() {
    if (!abierto) return;
    abierto = false;
    capa.classList.add("oculto");
    document.body.classList.remove("con-informe");
    document.title = tituloOriginal;
    if (foco && foco.focus) foco.focus();
  }
  function volver() {
    if (history.state && history.state.informe) history.back();
    else { cerrar(); history.replaceState(null, "", location.pathname + location.search); }
  }

  $("btn-informe").addEventListener("click", function () { abrir(false); });
  $("inf-volver").addEventListener("click", volver);
  $("inf-imprimir").addEventListener("click", function () {
    C.medir("calculadora-informe-imprimir", "Calculadora: guardó o imprimió el informe", true);
    window.print();
  });
  $("inf-compartir").addEventListener("click", function () {
    var b = this, url = enlace() + "#informe";
    var listo = function () { b.textContent = "Enlace copiado"; setTimeout(function () { b.textContent = "Copiar enlace"; }, 2500); };
    C.medir("calculadora-compartir", "Calculadora: copió o compartió el enlace", true);
    if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: "Informe de inflación", url: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(listo, function () {});
  });
  document.addEventListener("keydown", function (ev) { if (abierto && ev.key === "Escape") volver(); });
  window.addEventListener("popstate", function () {
    if (location.hash === "#informe") { if (!abierto) abrir(true); } else cerrar();
  });
  // Ctrl+P o el menú del navegador con el informe abierto imprimen solo el informe (lo resuelve la hoja de estilos).
  if (location.hash === "#informe") abrir(true);
})();
