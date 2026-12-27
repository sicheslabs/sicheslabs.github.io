/* Informe de inflación · Siches Labs
   Arma en el navegador un informe de una página con el cálculo de la calculadora,
   para leerlo en pantalla, guardarlo como PDF o imprimirlo. No envía datos a ningún servidor.
   El texto sale de plantillas fijas: solo usa cifras calculadas con los índices del INDEC y del BCRA. */
(function () {
  "use strict";
  var C = window.sichesCalc;
  if (!C) return;
  var T = C.T; // textos: ver «Idiomas» en calculadora.js
  var $ = function (id) { return document.getElementById(id); };
  var NS = "http://www.w3.org/2000/svg";
  var capa = $("informe"), abierto = false, foco = null;
  var esc = function (t) {
    return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; });
  };
  var dd = function (n) { return (n < 10 ? "0" : "") + n; };
  var fechaAR = function (d) {
    if (C.ID.formato === "en-US") return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    return dd(d.getDate()) + "/" + dd(d.getMonth() + 1) + "/" + d.getFullYear();
  };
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
  function grafico(filas, iMax, iMin, W) {
    var R = 16, n = filas.length;
    // El margen izquierdo depende de la cifra más larga del eje («15.000%»), para que no se corte.
    var acs = filas.map(function (f) { return f.acum; });
    var ea = escala(Math.min(0, Math.min.apply(null, acs)), Math.max(0, Math.max.apply(null, acs)), 3);
    var eje = function (v) { return C.nf(v, ea.paso % 1 ? 1 : 0) + "%"; };
    var L = Math.max(52, Math.ceil(Math.max(eje(ea.tope).length, eje(ea.bot).length) * 7.4) + 10), aw = W - L - R;
    // En el celular el título va en dos renglones si no entra, y siempre deja lugar para la cifra final.
    var chico = W < 680, tit = T("Inflación acumulada desde el inicio del período, en %"), renglones = [tit];
    if (tit.length * 6 > W) { var medio = tit.lastIndexOf(" ", Math.floor(W / 6)); renglones = [tit.slice(0, medio), tit.slice(medio + 1)]; }
    var A0 = chico ? 24 + renglones.length * 14 : 22, AH = 150, B0 = A0 + AH + 44, BH = 64, H = B0 + BH + 26;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": T("Inflación acumulada y mensual del período") });
    var bw = aw / n, X = function (i) { return L + (i + 0.5) * bw; };
    // Acumulada
    var YA = function (v) { return A0 + (ea.tope - v) / (ea.tope - ea.bot) * AH; };
    renglones.forEach(function (t, k) { svg.appendChild(el("text", { x: 0, y: 10 + k * 14, "class": "g-tit" }, t)); });
    for (var v = ea.bot; v <= ea.tope + ea.paso / 2; v += ea.paso) {
      svg.appendChild(el("line", { x1: L, x2: W - R, y1: YA(v), y2: YA(v), "class": Math.abs(v) < 1e-9 ? "g-cero" : "g-guia" }));
      svg.appendChild(el("text", { x: L - 8, y: YA(v) + 4, "text-anchor": "end", "class": "g-eje" }, eje(v)));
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
    svg.appendChild(el("text", { x: 0, y: B0 - 22, "class": "g-tit" }, T("Inflación mensual, en %")));
    svg.appendChild(el("line", { x1: L, x2: W - R, y1: YB(0), y2: YB(0), "class": "g-cero" }));
    svg.appendChild(el("text", { x: L - 8, y: YB(eb.tope) + 4, "text-anchor": "end", "class": "g-eje" }, C.nf(eb.tope, eb.paso % 1 ? 1 : 0) + "%"));
    filas.forEach(function (f, i) {
      var y0 = YB(0), y1 = YB(f.mensual), dest = n >= 3 && (i === iMax || i === iMin);
      var r = el("rect", { x: (X(i) - bw * 0.36).toFixed(1), y: Math.min(y0, y1).toFixed(1), width: Math.max(1, bw * 0.72).toFixed(1),
        height: Math.max(1, Math.abs(y1 - y0)).toFixed(1), "class": dest ? "g-barra dest" : "g-barra" });
      r.appendChild(el("title", {}, f.largo + ": " + C.pct(f.mensual, 1)));
      svg.appendChild(r);
      if (dest) svg.appendChild(el("text", { x: Math.max(X(i), chico ? L + signo(f.mensual, 1).length * 3.4 : 0), y: Math.min(y0, y1) - 4, "text-anchor": "middle", "class": "g-dest" }, signo(f.mensual, 1)));
    });
    var cada = Math.max(1, Math.ceil(n / Math.min(8, Math.floor(aw / 58))));
    filas.forEach(function (f, i) {
      if (i % cada === 0 || i === n - 1) {
        if (i !== n - 1 && n - 1 - i < cada) return;
        // La última fecha no se pasa del borde derecho.
        svg.appendChild(el("text", { x: Math.min(X(i), W - f.corto.length * 3.7), y: H - 6, "text-anchor": "middle", "class": "g-eje" }, f.corto));
      }
    });
    return svg;
  }

  // ---------- Armado ----------
  function armar(V) {
    var e = C.estado, D = C.D;
    var i1 = C.idx(e.y1, e.m1), i2 = C.idx(e.y2, e.m2);
    if (!V || i1 < 1 || i2 < i1 || i2 > V.length - 1 || !(e.monto > 0) || (e.propioOn && !(e.propio > 0))) return false;
    var r = V[i2] / V[i1 - 1], acum = (r - 1) * 100, act = e.monto * r, n = i2 - i1 + 1;
    var prom = (Math.pow(r, 1 / n) - 1) * 100, poder = (1 - 1 / r) * 100;
    var ult = V.length - 1, hoy = new Date();
    var act_txt = D.actualizado ? fechaAR(new Date(D.actualizado)) : "";
    $("inf-fechas").textContent = act_txt
      ? T("Emitido el {hoy} · Datos del INDEC hasta {mes} (actualizados el {fecha})", { hoy: fechaAR(hoy), mes: C.nombre(ult), fecha: act_txt })
      : T("Emitido el {hoy} · Datos del INDEC hasta {mes}", { hoy: fechaAR(hoy), mes: C.nombre(ult) });

    var filas = [], iMax = 0, iMin = 0;
    for (var i = i1; i <= i2; i++) {
      filas.push({ largo: C.nombre(i), corto: C.corto(i), mensual: (V[i] / V[i - 1] - 1) * 100, acum: (V[i] / V[i1 - 1] - 1) * 100 });
      var k = filas.length - 1;
      if (filas[k].mensual > filas[iMax].mensual) iMax = k;
      if (filas[k].mensual < filas[iMin].mensual) iMin = k;
    }

    var h = "";
    h += '<p class="inf-meta">' + esc(T("Período: de principios de {desde} a fines de {hasta} · Rubro: {rubro} · Región: {region}",
      { desde: C.nombre(i1), hasta: C.nombre(i2), rubro: C.nomRubro(), region: C.nomRegion() })) + "</p>";

    var gano = e.propioOn, tarjetas, meses = n === 1 ? T("en un mes") : T("en {n} meses", { n: n }), fin = T("a fines de {mes}", { mes: C.nombre(i2) });
    if (!gano) {
      // Conclusión
      var x = { desde: C.nombre(i1), hasta: C.nombre(i2), x: C.pct(Math.abs(acum), 1),
        precios: e.rubro === "GEN" ? T("los precios") : T("los precios de {rubro}", { rubro: C.nomRubro().toLowerCase() }),
        region: e.region === "NAL" ? T("en el total del país") : T("en la región {region}", { region: C.nomRegion() }),
        ini: C.plata(e.monto, 2), fin: C.plata(act, 2), poder: C.pct(Math.abs(poder), 1) };
      h += '<div class="inf-conclusion"><p class="fuerte">' + esc(acum >= 0
          ? T("Entre principios de {desde} y fines de {hasta}, {precios} {region} subieron {x}.", x)
          : T("Entre principios de {desde} y fines de {hasta}, {precios} {region} bajaron {x}.", x)) + "</p><p>" +
        esc(T("Lo que costaba {ini} al principio cuesta {fin} al final.", x) + " " +
          (poder >= 0 ? T("Con el mismo monto en pesos se compra un {poder} menos.", x)
                      : T("Con el mismo monto en pesos se compra un {poder} más.", x))) + "</p></div>";
      tarjetas = [
        [T("Monto actualizado"), C.plata(act, 2), fin],
        [T("Inflación acumulada"), signo(acum, 1), meses],
        [T("Promedio mensual"), signo(prom, 1), T("suba pareja equivalente")],
        [T("Poder de compra"), (poder > 0 ? "−" : poder < 0 ? "+" : "") + C.pct(Math.abs(poder), 1), T("del mismo monto en pesos")]
      ];
    } else {
      var fp = C.frasePropio(e.monto, e.propio, r);
      h += '<div class="inf-conclusion"><p class="fuerte">' + esc(fp.titulo + ".") + "</p><p>" +
        esc((fp.larga || fp.sub) + " " + (fp.dif || fp.det)) + "</p></div>";
      tarjetas = [
        [T("Variación del valor"), e.propio > 0 ? (fp.nom >= 0 ? "+" : "−") + C.pct(Math.abs(fp.nom), 1) : "—", C.plata(e.monto, 0) + " → " + C.plata(e.propio, 0)],
        [T("Inflación del período"), signo(acum, 1), meses],
        [T("Poder de compra"), e.propio > 0 ? (fp.real >= 0 ? "+" : "−") + C.pct(Math.abs(fp.real), 1) : "—", T("descontada la inflación")],
        [T("Para que rinda igual"), C.plata(act, 0), fin]
      ];
    }

    // Indicadores
    h += '<div class="inf-tarjetas">' + tarjetas.map(function (t) {
      return '<div class="inf-tarjeta"><span>' + esc(t[0]) + "</span><b" + (t[1].length > 16 ? ' class="muy-largo"' : t[1].length > 12 ? ' class="largo"' : "") + ">" + esc(t[1]) + "</b><small>" + esc(t[2]) + "</small></div>";
    }).join("") + "</div>";

    // Valor propio
    if (gano && e.propio > 0) {
      var mx = Math.max(e.propio, act);
      h += '<section class="inf-sec"><h3>' + esc(T("Tu valor frente a la inflación")) + "</h3>" +
        '<div class="inf-barras' + (Math.max(C.plata(e.propio, 0).length, C.plata(act, 0).length) > 10 ? " largas" : "") + '">' +
        '<div class="inf-fila"><span>' + esc(T("Valor a fines del período")) + '</span><span class="tubo"><i class="gris" style="width:' + (e.propio / mx * 100).toFixed(1) + '%"></i></span><b>' + esc(C.plata(e.propio, 0)) + "</b></div>" +
        '<div class="inf-fila"><span>' + esc(T("Para que rinda igual")) + '</span><span class="tubo"><i style="width:' + (act / mx * 100).toFixed(1) + '%"></i></span><b>' + esc(C.plata(act, 0)) + "</b></div>" +
        "</div></section>";
    }

    // Evolución
    h += '<section class="inf-sec"><h3>' + esc(T("Evolución del período")) + "</h3>";
    if (n >= 2) {
      h += "<p>" + esc(T("La suba mensual fue de {min} en {mesMin} a {max} en {mesMax}; en promedio, {prom} por mes.", { min: signo(filas[iMin].mensual, 1),
        mesMin: filas[iMin].largo, max: signo(filas[iMax].mensual, 1), mesMax: filas[iMax].largo, prom: signo(prom, 1) })) + "</p>" +
        '<div class="inf-graf" id="inf-graf"></div>';
    } else {
      h += "<p>" + esc(T("El período es de un solo mes: en {mes} la variación fue de {x}.", { mes: C.nombre(i1), x: signo(acum, 1) })) + "</p>";
    }
    h += "</section>";

    // Dólar
    var fuenteUsd = "";
    if (e.dolar && !gano) {
      var U = C.usd(), j2 = Math.min(i2, U.length - 1), d0 = U[i1 - 1], d1 = U[j2], up = (d1 / d0 - 1) * 100;
      var parcial = j2 === U.length - 1 && C.usdParcial();
      var mxp = Math.max(Math.abs(acum), Math.abs(up), 1);
      var mino = e.tipo === "minorista";
      var frase = Math.abs(up - acum) <= 0.5
        ? (mino ? T("El dólar oficial minorista subió prácticamente lo mismo que los precios.") : T("El dólar oficial mayorista subió prácticamente lo mismo que los precios."))
        : up < acum
          ? (mino ? T("El dólar oficial minorista subió menos que los precios: medidas en dólares, las cosas se encarecieron.")
                  : T("El dólar oficial mayorista subió menos que los precios: medidas en dólares, las cosas se encarecieron."))
          : (mino ? T("El dólar oficial minorista subió más que los precios: medidas en dólares, las cosas se abarataron.")
                  : T("El dólar oficial mayorista subió más que los precios: medidas en dólares, las cosas se abarataron."));
      h += '<section class="inf-sec"><h3>' + esc(T("Comparación con el dólar oficial")) + '</h3><div class="inf-barras">' +
        '<div class="inf-fila"><span>' + esc(T("Precios")) + '</span><span class="tubo"><i style="width:' + Math.max(2, Math.abs(acum) / mxp * 100).toFixed(1) + '%"></i></span><b>' + esc(signo(acum, 1)) + "</b></div>" +
        '<div class="inf-fila"><span>' + esc(mino ? T("Dólar minorista") : T("Dólar mayorista")) + '</span><span class="tubo"><i class="verde" style="width:' + Math.max(2, Math.abs(up) / mxp * 100).toFixed(1) + '%"></i></span><b>' + esc(signo(up, 1)) + "</b></div>" +
        "</div><p>" + esc(frase) + '</p><p class="inf-chico">' +
        esc(T("Dólar promedio de {d0} en {m0} y de {d1} en {m1}{curso}. El monto inicial equivalía a US$ {u0} y el actualizado equivale a US$ {u1}.", {
          d0: C.plata(d0, 2), m0: C.nombre(i1 - 1), d1: C.plata(d1, 2), m1: C.nombre(j2),
          curso: parcial ? " " + T("(mes en curso, con los días publicados hasta hoy)") : "",
          u0: C.nf(e.monto / d0, 2), u1: C.nf(act / d1, 2) })) + "</p></section>";
      fuenteUsd = mino
        ? T("BCRA, tipo de cambio minorista, promedio vendedor de las entidades financieras (Comunicación B 9791), promedio mensual calculado por Siches Labs.")
        : T("BCRA, tipo de cambio de referencia, Comunicación A 3500 (mayorista), promedio mensual calculado por Siches Labs.");
    }

    // Método, fuentes y aclaraciones
    h += '<section class="inf-sec inf-metodo"><h3>' + esc(T("Método y fuentes")) + "</h3><ul>" +
      "<li>" + esc(T("Inflación acumulada = IPC de {hasta} ÷ IPC de {previo} − 1 = {v2} ÷ {v1} − 1 = {x}. Se usa el mes anterior al inicial porque el cálculo arranca a principios del primer mes.",
        { hasta: C.nombre(i2), previo: C.nombre(i1 - 1), v2: C.nf(V[i2], 2), v1: C.nf(V[i1 - 1], 2), x: C.pct(acum, 2) })) + "</li>" +
      "<li>" + esc(T("INDEC, Índice de precios al consumidor (IPC), base diciembre de 2016 = 100, {rubro}, {region}, vía la API de series de tiempo de datos.gob.ar.", {
        rubro: C.nomRubro().toLowerCase(), region: e.region === "NAL" ? T("total nacional") : T("región {region}", { region: C.nomRegion() }) }) + " indec.gob.ar") + "</li>" +
      (fuenteUsd ? "<li>" + esc(fuenteUsd + " bcra.gob.ar") + "</li>" : "") +
      "<li>" + esc(T("Es una medición con el IPC del INDEC. No es asesoramiento financiero, contable, impositivo ni legal, y no reemplaza el índice que fije un contrato o una norma. El IPC mide una canasta promedio de los hogares: la suba de cada persona depende de lo que consume. Las cifras pueden diferir en una décima de las publicadas por el INDEC por redondeo.")) + "</li>" +
      "<li>" + esc(T("Inflación acumulada es una herramienta independiente de Siches Labs. No es oficial y no representa al INDEC, al BCRA ni a ningún otro organismo público.")) + "</li>" +
      "<li>" + esc(T("Fuentes originales:")) + " https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31 · https://datos.gob.ar/series/ · https://www.bcra.gob.ar/estadisticas-indicadores/</li>" +
      "</ul>" +
      '<p class="inf-enlace">' + esc(T("Rehacer este cálculo:")) + ' <a href="' + esc(enlace()) + '">' + esc(enlace().replace(/^https?:\/\//, "")) + "</a></p></section>";

    $("inf-cuerpo").innerHTML = h.replace(/\$ /g, "$\u00a0");
    dibujo = n >= 2 ? function (ancho) { return grafico(filas, iMax, iMin, ancho); } : null;
    return true;
  }

  // En el celular el gráfico se arma al ancho real, para que los números no se achiquen con el dibujo.
  // Al imprimir o guardar el PDF va siempre el ancho de hoja (clase en-papel).
  var dibujo = null, anchoDibujo = 0;
  function dibujar() {
    var caja = $("inf-graf");
    if (!caja || !dibujo || caja.clientWidth === anchoDibujo) return;
    anchoDibujo = caja.clientWidth;
    var hoja = dibujo(680), chico = anchoDibujo > 0 && anchoDibujo < 680;
    caja.replaceChildren(hoja);
    if (!chico) return;
    hoja.setAttribute("class", "en-papel");
    var pantalla = dibujo(Math.max(260, anchoDibujo));
    pantalla.setAttribute("class", "en-pantalla");
    caja.appendChild(pantalla);
  }
  window.addEventListener("resize", function () { if (abierto && !matchMedia("print").matches) dibujar(); });

  window.addEventListener("afterprint", function () { if (abierto) dibujar(); });

  function enlace() { return location.origin + location.pathname + location.search; }

  // ---------- Abrir y cerrar ----------
  function abrir(desdeHistoria) {
    C.serieActual(function (V) {
      if (!armar(V)) return;
      if (capa.parentNode !== document.body) document.body.appendChild(capa);
      foco = document.activeElement;
      capa.classList.remove("oculto");
      anchoDibujo = 0;
      dibujar();
      document.body.classList.add("con-informe");
      capa.scrollTop = 0;
      abierto = true;
      if (!desdeHistoria && location.hash !== "#informe") history.pushState({ informe: 1 }, "", location.pathname + location.search + "#informe");
      document.title = T("Informe de inflación") + " · Siches Labs";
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
    var listo = function () { b.textContent = T("Enlace copiado"); setTimeout(function () { b.textContent = T("Copiar enlace"); }, 2500); };
    C.medir("calculadora-compartir", "Calculadora: copió o compartió el enlace", true);
    if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: T("Informe de inflación"), url: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(listo, function () {});
  });
  document.addEventListener("keydown", function (ev) { if (abierto && ev.key === "Escape") volver(); });
  window.addEventListener("popstate", function () {
    if (location.hash === "#informe") { if (!abierto) abrir(true); } else cerrar();
  });
  // Ctrl+P o el menú del navegador con el informe abierto imprimen solo el informe (lo resuelve la hoja de estilos).
  if (location.hash === "#informe") abrir(true);
})();
