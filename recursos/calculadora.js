/* Calculadora de inflación acumulada · Siches Labs
   Datos: IPC del INDEC (base dic 2016 = 100) y tipo de cambio del BCRA.
   Inflación acumulada = IPC(mes final) / IPC(mes anterior al inicial) − 1. */
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("datos-calc").textContent);
  var MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var MES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  var NS = "http://www.w3.org/2000/svg";
  var $ = function (id) { return document.getElementById(id); };

  // Índice 0 = diciembre de 2016 (primer dato de todas las series).
  var BASE = 2016 * 12 + 11;
  var idx = function (y, m) { return y * 12 + (m - 1) - BASE; };
  var anio = function (i) { return Math.floor((i + BASE) / 12); };
  var mes = function (i) { return ((i + BASE) % 12) + 1; };
  var nombre = function (i) { return MES[mes(i) - 1] + " de " + anio(i); };
  var corto = function (i) { return MES_C[mes(i) - 1] + " " + String(anio(i)).slice(2); };

  var nf = function (x, d) {
    var s = Math.abs(x).toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
    return (x < 0 && s.replace(/[0,.]/g, "") !== "" ? "−" : "") + s;
  };
  var pct = function (x, d) { return nf(x, d) + "%"; };

  var series = { "NAL|GEN": D.ipc };
  var estado = {
    monto: 100000, m1: 1, y1: anio(D.ipc.valores.length - 1), m2: mes(D.ipc.valores.length - 1), y2: anio(D.ipc.valores.length - 1),
    region: "NAL", rubro: "GEN", dolar: false, tipo: "mayorista", vista: "anual", grafico: "lineas",
    propioOn: false, propio: 0, concepto: "sueldo"
  };
  // propioOn = modo «¿Le ganó a la inflación?»: monto = valor al inicio, propio = valor al final.
  var CONCEPTOS = { sueldo: "tu sueldo", alquiler: "tu alquiler", jubilacion: "tu jubilación", precio: "el precio", cuota: "la cuota", valor: "el valor" };
  var mayus = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };

  // Estado inicial desde la dirección (permite compartir un cálculo).
  (function () {
    var q = new URLSearchParams(location.search);
    var ym = function (s) { var m = /^(\d{4})-(\d{2})$/.exec(s || ""); return m ? [+m[1], +m[2]] : null; };
    var a = ym(q.get("desde")), b = ym(q.get("hasta"));
    if (a && a[1] >= 1 && a[1] <= 12) { estado.y1 = a[0]; estado.m1 = a[1]; }
    if (b && b[1] >= 1 && b[1] <= 12) { estado.y2 = b[0]; estado.m2 = b[1]; }
    var mo = parseInt(q.get("monto"), 10); if (mo > 0) estado.monto = mo;
    if (q.get("region") && D.regiones.some(function (r) { return r.id === q.get("region"); })) estado.region = q.get("region");
    if (q.get("rubro") && D.rubros.some(function (r) { return r.id === q.get("rubro"); })) estado.rubro = q.get("rubro");
    if (q.get("dolar") === "minorista" || q.get("dolar") === "mayorista") { estado.dolar = true; estado.tipo = q.get("dolar"); }
    var va = parseInt(q.get("valor"), 10);
    if (va > 0) estado.propio = va;
    if (q.get("modo") === "gano" || va > 0) estado.propioOn = true;
    if (CONCEPTOS[q.get("concepto")]) estado.concepto = q.get("concepto");
  })();

  // ---------- Medición de uso (anónima: no envía montos ni fechas) ----------
  // Un "cálculo" se cuenta cuando la persona cambia algo y deja el resultado quieto 2,5 s;
  // región, rubro y dólar se cuentan una vez por visita para cada opción elegida.
  var enviados = {}, usoPropio = false, ultimaFirma = "", espera = null, calculos = 0;
  var medir = function (nombre, titulo, repetir) {
    if (!window.sichesMedir || (!repetir && enviados[nombre])) return;
    enviados[nombre] = 1;
    window.sichesMedir(nombre, titulo);
  };
  function medirCalculo() {
    if (!usoPropio) return;
    clearTimeout(espera);
    espera = setTimeout(function () {
      var firma = [estado.y1, estado.m1, estado.y2, estado.m2, estado.region, estado.rubro, estado.dolar && estado.tipo, estado.monto].join("|");
      if (firma === ultimaFirma || calculos >= 30) return;
      ultimaFirma = firma;
      calculos++;
      medir("calculadora-calculo", "Calculadora: cálculo realizado", true);
      medir("calculadora-region-" + estado.region, "Calculadora: región " + nomRegion());
      medir("calculadora-rubro-" + estado.rubro, "Calculadora: rubro " + nomRubro());
      if (estado.dolar) medir("calculadora-dolar-" + estado.tipo, "Calculadora: comparó con el dólar " + estado.tipo);
      if (estado.propioOn && estado.propio > 0) medir("calculadora-valor-propio", "Calculadora: comparó un valor propio con la inflación");
    }, 2500);
  }
  var usar = function () { usoPropio = true; calcular(); };
  if (/[?&]desde=/.test(location.search)) medir("calculadora-enlace-abierto", "Calculadora: abrieron un enlace compartido");

  function guardarUrl() {
    var p = new URLSearchParams();
    var dd = function (y, m) { return y + "-" + (m < 10 ? "0" : "") + m; };
    p.set("monto", String(estado.monto));
    p.set("desde", dd(estado.y1, estado.m1));
    p.set("hasta", dd(estado.y2, estado.m2));
    if (estado.region !== "NAL") p.set("region", estado.region);
    if (estado.rubro !== "GEN") p.set("rubro", estado.rubro);
    if (estado.dolar) p.set("dolar", estado.tipo);
    if (estado.propioOn) {
      p.set("modo", "gano"); p.set("concepto", estado.concepto);
      if (estado.propio > 0) p.set("valor", String(estado.propio));
      p.delete("dolar");
    }
    history.replaceState(null, "", location.pathname + "?" + p.toString() + location.hash);
  }

  var cargando = null;
  function serieActual(cb) {
    var k = estado.region + "|" + estado.rubro;
    if (series[k]) return cb(series[k].valores);
    if (!cargando) {
      cargando = fetch("/datos/ipc-rubros-regiones.json").then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }).then(function (j) {
        Object.keys(j.series).forEach(function (reg) {
          Object.keys(j.series[reg]).forEach(function (rub) {
            if (!(reg === "NAL" && rub === "GEN")) series[reg + "|" + rub] = { valores: j.series[reg][rub] };
          });
        });
      });
    }
    cargando.then(function () {
      var s = series[estado.region + "|" + estado.rubro];
      cb(s ? s.valores : null);
    }).catch(function () {
      cargando = null;
      cb(null);
    });
  }

  var nomRegion = function () { return D.regiones.filter(function (r) { return r.id === estado.region; })[0].nombre; };
  var nomRubro = function () { return D.rubros.filter(function (r) { return r.id === estado.rubro; })[0].nombre; };
  var usd = function () { return (estado.tipo === "minorista" ? D.dolar_minorista : D.dolar).valores; };
  var nomDolar = function () { return estado.tipo === "minorista" ? "Dólar oficial minorista" : "Dólar oficial mayorista"; };

  // ---------- Cálculo principal ----------
  function calcular() {
    serieActual(function (V) {
      var i1 = idx(estado.y1, estado.m1), i2 = idx(estado.y2, estado.m2);
      var err = "";
      if (!V) err = "No se pudieron cargar los datos de esa región o rubro. Revisá la conexión y probá de nuevo.";
      else if (i2 > V.length - 1) err = "El último dato del INDEC es de " + nombre(V.length - 1) + ". Elegí un mes final hasta esa fecha.";
      else if (i1 < 1) err = "Los datos empiezan en enero de 2017.";
      else if (i2 < i1) err = "El mes final tiene que ser igual o posterior al inicial.";
      else if (!(estado.monto > 0)) err = "Ingresá un monto mayor que cero.";
      $("calc-error").textContent = err;
      $("calc-error").classList.toggle("oculto", !err);
      $("calc-ok").classList.toggle("oculto", !!err);
      guardarUrl();
      if (err) { $("evo-graf").innerHTML = ""; $("evo-tabla").innerHTML = ""; return; }
      medirCalculo();

      var r = V[i2] / V[i1 - 1], p = (r - 1) * 100, nec = estado.monto * r;
      $("res-monto").textContent = "$ " + nf(nec, 2);
      $("res-pct").textContent = pct(p, 2);
      $("res-periodo").textContent = "De principios de " + nombre(i1) + " a fines de " + nombre(i2) +
        " · " + nomRubro() + " · " + nomRegion() + " · IPC del INDEC";

      // Comparación con el dólar
      $("dolar-caja").classList.toggle("oculto", !estado.dolar);
      $("btn-dolar").setAttribute("aria-pressed", String(estado.dolar));
      $("evo-dolar").setAttribute("aria-pressed", String(estado.dolar));
      document.querySelectorAll(".solo-dolar").forEach(function (e) { e.classList.toggle("oculto", !estado.dolar); });
      document.querySelectorAll("[data-tipo]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tipo === estado.tipo)); });
      if (estado.dolar) {
        var U = usd(), j2 = Math.min(i2, U.length - 1);
        var d0 = U[i1 - 1], d1 = U[j2], up = (d1 / d0 - 1) * 100;
        var mx = Math.max(Math.abs(p), Math.abs(up), 1);
        $("bar-ipc").style.width = Math.max(2, Math.abs(p) / mx * 100).toFixed(1) + "%";
        $("bar-usd").style.width = Math.max(2, Math.abs(up) / mx * 100).toFixed(1) + "%";
        $("pct-ipc").textContent = pct(p, 2);
        $("pct-usd").textContent = pct(up, 2);
        $("nom-usd").textContent = estado.tipo === "minorista" ? "Dólar minorista" : "Dólar mayorista";
        $("usd-frase").textContent = up < p
          ? "El dólar oficial subió menos que los precios: medidas en dólares, las cosas se encarecieron."
          : "El dólar oficial subió más que los precios: medidas en dólares, las cosas se abarataron.";
        var parcial = j2 === U.length - 1 && (estado.tipo === "minorista" ? D.dolar_minorista : D.dolar).ultimo_mes_parcial;
        $("usd-det").textContent = "Dólar promedio: $ " + nf(d0, 2) + " en " + nombre(i1 - 1) + " y $ " + nf(d1, 2) + " en " + nombre(j2) +
          (parcial ? " (mes en curso)" : "") + ". Tu monto equivalía a US$ " + nf(estado.monto / d0, 2) +
          "; el monto actualizado equivale a US$ " + nf(nec / d1, 2) + ".";
      }
      // Modo «¿Le ganó a la inflación?»
      var g = estado.propioOn;
      document.querySelectorAll(".solo-gano").forEach(function (e) { e.classList.toggle("oculto", !g); });
      document.querySelectorAll(".solo-monto").forEach(function (e) { e.classList.toggle("oculto", g); });
      document.querySelectorAll("[data-modo]").forEach(function (b) { b.setAttribute("aria-pressed", String((b.dataset.modo === "gano") === g)); });
      if (g) $("dolar-caja").classList.add("oculto");
      var c = CONCEPTOS[estado.concepto];
      $("monto-rotulo").textContent = g ? mayus(c) + " era" : "Para comprar algo que costaba";
      if (g) {
        var fp = frasePropio(estado.monto, estado.propio, r);
        $("gano-res").className = "gano solo-gano" + (fp.estado === "gano" ? " gano-si" : fp.estado === "perdio" ? " gano-no" : "");
        $("gano-sub").textContent = fp.sub.replace(/\$ /g, "$\u00a0");
        $("gano-titulo").textContent = fp.titulo.replace(/\$ /g, "$\u00a0");
        $("gano-det").textContent = fp.det.replace(/\$ /g, "$\u00a0");
        $("gano-periodo").textContent = "De principios de " + nombre(i1) + " a fines de " + nombre(i2) + " · " + nomRubro() + " · " + nomRegion() + " · IPC del INDEC";
      }
      evolucion(V, i1, i2);
    });
  }

  // Compara un valor propio (inicial = monto, final = propio) con la inflación del período (r = IPC final / IPC inicial).
  function frasePropio(ini, fin, r) {
    var c = CONCEPTOS[estado.concepto], C = mayus(c), p = (r - 1) * 100, nec = ini * r;
    var precios = "los precios " + (p >= 0 ? "subieron " + pct(p, 1) : "bajaron " + pct(-p, 1));
    if (!(fin > 0)) return { estado: "vacio", titulo: "Escribí cuánto es " + c + " ahora",
      sub: "En el período " + precios + ".", det: "Para no perder frente a la inflación tendría que ser $ " + nf(nec, 2) + ".", larga: "" };
    var nom = (fin / ini - 1) * 100, real = (fin / ini / r - 1) * 100;
    var sube = nom >= 0 ? "subió " + pct(nom, 1) : "bajó " + pct(-nom, 1);
    var sub = C + " " + sube + "; " + precios + ".";
    var base = C + " pasó de $ " + nf(ini, 2) + " a $ " + nf(fin, 2) + " (" + (nom >= 0 ? "+" : "−") + pct(Math.abs(nom), 1) + ") y " + precios + ".";
    var ingreso = estado.concepto === "sueldo" || estado.concepto === "jubilacion";
    var dif = fin - nec, detDif = ingreso
      ? "Para que rinda lo mismo que al principio tendría que ser $ " + nf(nec, 2) + ": " + (dif >= 0 ? "es $ " + nf(dif, 2) + " más." : "le faltan $ " + nf(-dif, 2) + ".")
      : "Si hubiera subido igual que la inflación sería $ " + nf(nec, 2) + " ($ " + nf(Math.abs(dif), 2) + (dif >= 0 ? " menos que ahora)." : " más que ahora).");
    // Sueldo y jubilación: «rinde X% más / menos» (poder de compra). Pagos y precios: «por encima / por debajo», sin juzgar si es bueno o malo.
    var en = " que en " + nombre(idx(estado.y1, estado.m1));
    var poderTxt = "Poder de compra: " + (real >= 0 ? "+" : "−") + pct(Math.abs(real), 1) + ". ";
    if (ingreso) detDif = poderTxt + detDif;
    if (Math.abs(real) <= 0.5) return { estado: "igual", real: real, nom: nom, nec: nec, sub: sub, det: detDif,
      titulo: ingreso ? C + " rinde lo mismo" + en : "Subió lo mismo que la inflación",
      larga: base + " Subió prácticamente lo mismo que los precios." };
    if (real > 0) return { estado: ingreso ? "gano" : "neutro", real: real, nom: nom, nec: nec, sub: sub, det: detDif,
      titulo: ingreso ? C + " rinde " + pct(real, 1) + " más" + en : "Quedó " + pct(real, 1) + " por encima de la inflación",
      larga: base + (ingreso ? " Rinde " + pct(real, 1) + " más que al principio del período." : " Quedó por encima de la inflación por " + pct(real, 1) + " en términos reales.") };
    return { estado: ingreso ? "perdio" : "neutro", real: real, nom: nom, nec: nec, sub: sub, det: detDif,
      titulo: ingreso ? C + " rinde " + pct(-real, 1) + " menos" + en : "Quedó " + pct(-real, 1) + " por debajo de la inflación",
      larga: base + (ingreso ? " Rinde " + pct(-real, 1) + " menos que al principio del período." : " Quedó por debajo de la inflación por " + pct(-real, 1) + " en términos reales.") };
  }

  // ---------- Evolución ----------
  function evolucion(V, i1, i2) {
    var U = usd(), filas = [], ult = V.length - 1, titulo, sub;
    if (estado.vista === "anual") {
      for (var y = 2017; y <= anio(ult); y++) {
        var e = Math.min(idx(y, 12), ult), b = idx(y - 1, 12);
        var parcial = e < idx(y, 12);
        filas.push({
          et: String(y) + (parcial ? "*" : ""), largo: parcial ? y + " (enero a " + MES[mes(e) - 1] + ")" : String(y),
          ipc: (V[e] / V[b] - 1) * 100, usd: (U[Math.min(e, U.length - 1)] / U[b] - 1) * 100
        });
      }
      titulo = "Inflación anual " + 2017 + "-" + anio(ult);
      sub = "Diciembre contra diciembre, en %. " + (mes(ult) < 12 ? "* " + anio(ult) + ": de enero a " + MES[mes(ult) - 1] + ". " : "") + nomRubro() + " · " + nomRegion() + ".";
    } else {
      for (var i = i1; i <= i2; i++) {
        var j = Math.min(i, U.length - 1);
        filas.push({ et: corto(i), largo: nombre(i), ipc: (V[i] / V[i - 1] - 1) * 100, usd: (U[j] / U[j - 1] - 1) * 100 });
      }
      titulo = "Inflación mes a mes de tu período";
      sub = "Variación de cada mes respecto del anterior, en %, de " + nombre(i1) + " a " + nombre(i2) + ". " + nomRubro() + " · " + nomRegion() + ".";
    }
    $("evo-titulo").textContent = titulo;
    $("evo-sub").textContent = sub;
    $("ley-usd-txt").textContent = nomDolar();
    dibujar(filas);
    tabla(filas);
  }

  function el(tag, at, txt) {
    var n = document.createElementNS(NS, tag);
    for (var k in at) n.setAttribute(k, at[k]);
    if (txt != null) n.textContent = txt;
    return n;
  }

  // Curva suave que pasa por cada punto real (interpolación cúbica monótona, como
  // d3.curveMonotoneX): entre dos meses o años no inventa subidas ni bajadas que no existen.
  function curva(pts) {
    var n = pts.length, f = function (v) { return v.toFixed(1); };
    if (!n) return "";
    var d = "M" + f(pts[0][0]) + " " + f(pts[0][1]);
    if (n === 1) return d;
    if (n === 2) return d + " L" + f(pts[1][0]) + " " + f(pts[1][1]);
    var h = [], s = [], m = [], i;
    for (i = 0; i < n - 1; i++) { h[i] = pts[i + 1][0] - pts[i][0]; s[i] = (pts[i + 1][1] - pts[i][1]) / h[i]; }
    for (i = 1; i < n - 1; i++) {
      var p = (s[i - 1] * h[i] + s[i] * h[i - 1]) / (h[i - 1] + h[i]);
      m[i] = (s[i - 1] * s[i] <= 0) ? 0 : (s[i - 1] > 0 ? 1 : -1) * Math.min(Math.abs(s[i - 1]), Math.abs(s[i]), 0.5 * Math.abs(p));
    }
    m[0] = h[0] ? (3 * s[0] - m[1]) / 2 : 0;
    m[n - 1] = (3 * s[n - 2] - m[n - 2]) / 2;
    if (m[0] * s[0] <= 0) m[0] = 0; else if (Math.abs(m[0]) > 3 * Math.abs(s[0])) m[0] = 3 * s[0];
    if (m[n - 1] * s[n - 2] <= 0) m[n - 1] = 0; else if (Math.abs(m[n - 1]) > 3 * Math.abs(s[n - 2])) m[n - 1] = 3 * s[n - 2];
    for (i = 0; i < n - 1; i++) {
      var dx = h[i] / 3;
      d += " C" + f(pts[i][0] + dx) + " " + f(pts[i][1] + m[i] * dx) + " " + f(pts[i + 1][0] - dx) + " " + f(pts[i + 1][1] - m[i + 1] * dx) + " " + f(pts[i + 1][0]) + " " + f(pts[i + 1][1]);
    }
    return d;
  }

  function dibujar(filas) {
    var cont = $("evo-graf");
    cont.innerHTML = "";
    var W = 640, H = 340, L = 58, R = 24, T = 14, B = 34;
    var vals = [];
    filas.forEach(function (f) { vals.push(f.ipc); if (estado.dolar) vals.push(f.usd); });
    var mx = Math.max.apply(null, vals.concat([0])), mn = Math.min.apply(null, vals.concat([0]));
    var rango = mx - mn || 1, crudo = rango / 5, pot = Math.pow(10, Math.floor(Math.log10(crudo)));
    var paso = [1, 2, 2.5, 5, 10].map(function (k) { return k * pot; }).filter(function (k) { return k >= crudo; })[0];
    var top = Math.ceil(mx / paso) * paso, bot = Math.floor(mn / paso) * paso;
    if (top === bot) top = bot + paso;
    var n = filas.length, aw = W - L - R, ah = H - T - B;
    var X = function (i) { return L + (n === 1 ? aw / 2 : (estado.grafico === "barras" ? (i + 0.5) * aw / n : i * aw / (n - 1))); };
    var Y = function (v) { return T + (top - v) / (top - bot) * ah; };
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-labelledby": "evo-titulo" });
    for (var v = bot; v <= top + paso / 2; v += paso) {
      svg.appendChild(el("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: Math.abs(v) < 1e-9 ? "#B9B0D9" : "#ECE9F2", "stroke-width": 1 }));
      svg.appendChild(el("text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, nf(v, paso % 1 ? 1 : 0) + "%"));
    }
    var cada = Math.max(1, Math.ceil(n / 10));
    filas.forEach(function (f, i) {
      if ((i % cada === 0 && n - 1 - i >= cada / 2) || i === n - 1) svg.appendChild(el("text", { x: X(i), y: H - 8, "text-anchor": "middle" }, f.et));
    });
    var claves = estado.dolar ? [["ipc", "#4B3F72"], ["usd", "#2A9D8F"]] : [["ipc", "#4B3F72"]];
    if (estado.grafico === "barras") {
      var grupo = aw / n * 0.72, bw = grupo / claves.length;
      claves.forEach(function (c, k) {
        filas.forEach(function (f, i) {
          var x = X(i) - grupo / 2 + k * bw, y0 = Y(0), y1 = Y(f[c[0]]);
          var r = el("rect", { x: x.toFixed(1), y: Math.min(y0, y1).toFixed(1), width: Math.max(1, bw - (n > 40 ? 0 : 1)).toFixed(1), height: Math.max(1, Math.abs(y1 - y0)).toFixed(1), rx: n > 40 ? 0 : 2, fill: c[1] });
          r.appendChild(el("title", {}, f.largo + ": " + pct(f[c[0]], 1)));
          svg.appendChild(r);
        });
      });
    } else {
      claves.forEach(function (c) {
        var d = curva(filas.map(function (f, i) { return [X(i), Y(f[c[0]])]; }));
        svg.appendChild(el("path", { d: d, fill: "none", stroke: c[1], "stroke-width": c[0] === "ipc" ? 3 : 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        if (n <= 40) filas.forEach(function (f, i) {
          var p = el("circle", { cx: X(i).toFixed(1), cy: Y(f[c[0]]).toFixed(1), r: i === n - 1 ? 6 : 4, fill: c[1], stroke: "#fff", "stroke-width": 1.5 });
          p.appendChild(el("title", {}, f.largo + ": " + pct(f[c[0]], 1)));
          svg.appendChild(p);
        });
      });
    }
    cont.appendChild(svg);
  }

  function tabla(filas) {
    var h = "<table><caption class=\"sr\">" + $("evo-titulo").textContent + "</caption><thead><tr><th scope=\"col\">" +
      (estado.vista === "anual" ? "Año" : "Mes") + "</th><th scope=\"col\">Inflación</th>" +
      (estado.dolar ? "<th scope=\"col\">" + nomDolar() + "</th>" : "") + "</tr></thead><tbody>";
    filas.forEach(function (f) {
      h += "<tr><th scope=\"row\">" + f.largo + "</th><td class=\"ipc\">" + pct(f.ipc, 1) + "</td>" +
        (estado.dolar ? "<td class=\"usd\">" + pct(f.usd, 1) + "</td>" : "") + "</tr>";
    });
    $("evo-tabla").innerHTML = h + "</tbody></table>";
  }

  // ---------- Controles ----------
  var monto = $("monto");
  var fmtMonto = function () {
    var t = estado.monto ? nf(estado.monto, 0) : "";
    if (monto.value !== t) monto.value = t;
  };
  monto.addEventListener("input", function () {
    var d = monto.value.replace(/\D/g, "").slice(0, 13);
    estado.monto = d ? +d : 0;
    fmtMonto();
    usar();
  });
  [["m1", "m1"], ["y1", "y1"], ["m2", "m2"], ["y2", "y2"]].forEach(function (p) {
    var s = $(p[0]);
    s.value = String(estado[p[1]]);
    s.addEventListener("change", function () { estado[p[1]] = +s.value; usar(); });
  });
  [["region", "region"], ["rubro", "rubro"]].forEach(function (p) {
    var s = $(p[0]);
    s.value = estado[p[1]];
    s.addEventListener("change", function () { estado[p[1]] = s.value; usar(); });
  });
  var alternarDolar = function () { estado.dolar = !estado.dolar; usar(); };
  $("btn-dolar").addEventListener("click", alternarDolar);
  $("evo-dolar").addEventListener("click", alternarDolar);
  document.querySelectorAll("[data-tipo]").forEach(function (b) {
    b.addEventListener("click", function () { estado.tipo = b.dataset.tipo; usar(); });
  });
  document.querySelectorAll("[data-vista]").forEach(function (b) {
    b.addEventListener("click", function () {
      estado.vista = b.dataset.vista;
      medir("calculadora-vista-" + estado.vista, "Calculadora: vista " + (estado.vista === "anual" ? "anual" : "mes a mes"));
      document.querySelectorAll("[data-vista]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      usar();
    });
  });
  document.querySelectorAll("[data-grafico]").forEach(function (b) {
    b.addEventListener("click", function () {
      estado.grafico = b.dataset.grafico;
      medir("calculadora-grafico-" + estado.grafico, "Calculadora: gráfico de " + estado.grafico);
      document.querySelectorAll("[data-grafico]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      usar();
    });
  });
  $("btn-compartir").addEventListener("click", function () {
    var url = location.href, b = this;
    medir("calculadora-compartir", "Calculadora: copió o compartió el enlace", true);
    var listo = function () { b.textContent = "Enlace copiado"; setTimeout(function () { b.textContent = "Copiar enlace"; }, 2500); };
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      navigator.share({ title: document.title, url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(listo, function () {});
    }
  });
  var propio = $("propio");
  var fmtPropio = function () { propio.value = estado.propio ? nf(estado.propio, 0) : ""; };
  propio.addEventListener("input", function () {
    var d = propio.value.replace(/\D/g, "").slice(0, 13);
    estado.propio = d ? +d : 0;
    fmtPropio();
    usar();
  });
  $("concepto").value = estado.concepto;
  $("concepto").addEventListener("change", function () { estado.concepto = this.value; usar(); });
  document.querySelectorAll("[data-modo]").forEach(function (b) {
    b.addEventListener("click", function () {
      estado.propioOn = b.dataset.modo === "gano";
      if (estado.propioOn) medir("calculadora-modo-gano", "Calculadora: modo ¿le ganó a la inflación?");
      usar();
    });
  });

  // Cerrar el teclado del celular: el numérico del iPhone no trae Intro y tapa el resultado.
  // Se cierra con «Listo» (que además lleva al resultado), con Intro, al tocar afuera o al deslizar.
  var campoActivo = function () { var a = document.activeElement; return a === monto || a === propio ? a : null; };
  var verResultado = function () {
    var r = !$("calc-error").classList.contains("oculto") ? $("calc-error") : estado.propioOn ? $("gano-res") : $("res-monto").parentNode;
    r.scrollIntoView({ block: "nearest" });
  };
  var terminar = function () {
    if (document.activeElement) document.activeElement.blur();
    setTimeout(verResultado, 350); // espera a que el teclado termine de bajar
  };
  [monto, propio].forEach(function (c) {
    c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); terminar(); } });
    c.parentNode.querySelector(".listo").addEventListener("click", terminar);
  });
  var toqueY = null;
  document.addEventListener("touchstart", function (ev) { toqueY = ev.touches[0].clientY; }, { passive: true });
  document.addEventListener("touchmove", function (ev) {
    var c = campoActivo();
    if (c && toqueY !== null && Math.abs(ev.touches[0].clientY - toqueY) > 24) c.blur();
  }, { passive: true });
  document.addEventListener("touchend", function (ev) {
    var c = campoActivo();
    if (!c || c.parentNode.contains(ev.target)) return;
    // Con demora, para que el botón o la lista que se tocó reciba el toque antes de que se mueva la pantalla.
    setTimeout(function () { if (document.activeElement === c) c.blur(); }, 300);
  }, { passive: true });

  // Lo que necesita el informe (recursos/informe.js).
  window.sichesCalc = {
    D: D, estado: estado, serieActual: serieActual, idx: idx, anio: anio, mes: mes, nombre: nombre, corto: corto,
    nf: nf, pct: pct, curva: curva, MES: MES, usd: usd, nomRegion: nomRegion, nomRubro: nomRubro, frasePropio: frasePropio, medir: medir,
    usdParcial: function () { return (estado.tipo === "minorista" ? D.dolar_minorista : D.dolar).ultimo_mes_parcial; }
  };

  fmtMonto();
  fmtPropio();
  calcular();
})();
