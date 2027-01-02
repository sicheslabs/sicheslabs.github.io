#!/usr/bin/env python3
"""Genera las páginas de sicheslabs.com a partir de los datos publicados en datos/.

Se corre después de actualizar_datos.py (en la GitHub Action) para que las cifras que
ven las personas y los buscadores en el HTML estén siempre al día, sin depender de JavaScript.

Salidas: index.html, inflacion-acumulada/index.html, inflacion-mensual/index.html,
politica-de-privacidad.html, 404.html, sitemap.xml y las mismas cuatro páginas en en/ y pt-br/.
Solo usa la biblioteca estándar. El resultado es determinista: si los datos no cambian, los archivos tampoco.

Idiomas
  El español es el original. Todo texto visible va entero dentro de tr("…"), con los datos entre llaves, y su
  traducción en scripts/idiomas/<código>.json, donde la clave es el texto en español. Lo mismo vale para T("…")
  en recursos/calculadora.js e informe.js. Si se cambia o agrega un texto y falta traducirlo, el generador se
  detiene, no escribe nada y muestra la lista de lo que falta.
  Para sumar un idioma: copiar en.json y privacidad.en.html con el código nuevo y traducirlos; agregar el código a
  IDIOMAS y su carpeta al «git add» de .github/workflows/actualizar-datos.yml; crear las imágenes para compartir
  recursos/img/og-siches-labs-<código>.png y og-inflacion-acumulada-<código>.png (1200 × 630).
  La app de Android y Contratos al Día están solo en español, y la portada lo dice en los otros idiomas. Cronosimple se abre en el
  idioma de la página (/cronosimple/?idioma=en o pt-br). Si cambia
  la política de privacidad en español, las traducciones muestran un aviso hasta que se actualicen y se ponga en
  su primera línea la huella que informa el generador.
"""
import ast
import datetime as dt
import hashlib
import html
import json
import os
import re

RAIZ = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SITIO = "https://sicheslabs.com"
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
         "septiembre", "octubre", "noviembre", "diciembre"]
BASE = 2016 * 12 + 11  # índice 0 = diciembre de 2016
AR = dt.timezone(dt.timedelta(hours=-3))
CORREO = "sicheslabs@gmail.com"
# Código del sitio en GoatCounter (analítica sin cookies): https://<código>.goatcounter.com
CONTADOR = "sicheslabs"

# Versión de la calculadora (mayor.menor.parche). Es la MISMA que versionName de la app Android
# cuando las dos tienen las mismas funciones. Regla: mayor = funciones nuevas importantes (un modo,
# el informe); menor = mejora visible chica; parche = corrección sin cambio de funciones. Actualizar
# los datos NO cambia la versión: la fecha de los datos se muestra aparte. Al subir la versión,
# agregar una línea arriba en HISTORIAL_CALC (lo más nuevo primero).
VERSION_CALC = "2.3.0"
HISTORIAL_CALC = [
    ("2.3.0", "02/01/2027", "Si queda abierta y se publica una versión nueva, la calculadora avisa y ofrece actualizarla. Los cálculos no cambian."),
    ("2.2.1", "26/12/2026", "Los números de los gráficos se leen mejor en el celular, y el informe espera a que cargues el valor de ahora. Los cálculos no cambian."),
    ("2.2.0", "26/12/2026", "La calculadora y el informe también están en inglés y en portugués de Brasil. Los cálculos no cambian."),
    ("2.1.1", "23/12/2026", "Botón «Listo» en los montos para cerrar el teclado del celular y ver el resultado; también se cierra al tocar afuera o deslizar."),
    ("2.1.0", "23/12/2026", "En el celular, los datos y el resultado se ven juntos, sin deslizar; la explicación pasa debajo de la calculadora."),
    ("2.0.1", "22/12/2026", "Leyenda de derechos de autor y registro en la DNDA en la página y al pie del informe. "
     "Las funciones no cambian."),
    ("2.0.0", "15/12/2026", "Informe para ver en pantalla y guardar en PDF, comparación con un valor propio, "
     "dos modos («Actualizar un monto» y «¿Le ganó a la inflación?») y gráficos con curvas suaves."),
    ("1.0.0", "12/12/2026", "Primera versión: inflación acumulada por región y rubro del IPC, comparación "
     "con el dólar oficial y evolución anual y del período."),
]

# Fecha en que el INDEC publica el IPC de cada mes, según su calendario de difusión:
# https://www.indec.gob.ar/ftp/cuadros/publicaciones/calendario_1sem2027.pdf (actualizado al 06/11/2026).
# Sumar las fechas de cada semestre cuando el INDEC lo publique. Si falta un mes, la página
# no muestra una fecha: dice «a mediados de» y enlaza al calendario.
CALENDARIO_IPC = {
    (2026, 12): dt.date(2027, 1, 14),
    (2027, 1): dt.date(2027, 2, 12),
    (2027, 2): dt.date(2027, 3, 12),
    (2027, 3): dt.date(2027, 4, 15),
    (2027, 4): dt.date(2027, 5, 13),
    (2027, 5): dt.date(2027, 6, 11),
}

# Leyenda de derechos. Lleva la versión registrada en la DNDA (2.0.0), no la vigente: no usar VERSION_CALC acá.
LEYENDA_DNDA = ("Calculadora de inflación acumulada v2.0.0 — © 2026 Hernán Siches (Siches Labs™). Obra registrada en la DNDA "
                "(Legajo N° RL-2026-122794318-APN-DNDA#MJ · Certificado RE-2026-122794528-APN-DNDA#MJ).")


# Idiomas del sitio, en el orden del selector. El primero es el original y vive en la raíz.
IDIOMAS = ["es", "en", "pt-br"]


# ---------- utilidades ----------
def leer(ruta):
    with open(os.path.join(RAIZ, ruta), encoding="utf-8") as f:
        return f.read()


def con_version(ruta):
    """Ruta pública con ?v=<huella del archivo>: al cambiar el archivo cambia la dirección
    y el navegador descarga la versión nueva en lugar de usar la copia guardada."""
    with open(os.path.join(RAIZ, ruta.lstrip("/")), "rb") as f:
        return ruta + "?v=" + hashlib.sha256(f.read()).hexdigest()[:10]


def escribir(ruta, texto):
    destino = os.path.join(RAIZ, ruta)
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, "w", encoding="utf-8", newline="\n") as f:
        f.write(texto)


# ---------- idiomas ----------
ES = {"codigo": "es", "html": "es-AR", "hreflang": "es", "og": "es_AR", "corto": "ES", "nombre": "Español", "textos": {},
      "rutas": {"inicio": "/", "acumulada": "/inflacion-acumulada/", "mensual": "/inflacion-mensual/",
                "privacidad": "/politica-de-privacidad.html"}}
IDIOMA = ES  # idioma de la página que se está generando; lo cambia usar_idioma()
CATALOGOS = {"es": ES}


def cargar_idiomas():
    """Lee scripts/idiomas/<código>.json y revisa que las traducciones conserven los datos entre llaves."""
    # El archivo tiene un «git add» por paso: se miran todos
    guardadas = " ".join(re.findall(r"git add (.*)", leer(".github/workflows/actualizar-datos.yml"))).split()
    for c in IDIOMAS[1:]:
        cat = dict(json.loads(leer(f"scripts/idiomas/{c}.json")), codigo=c)
        for es, t in cat["textos"].items():
            if sorted(set(re.findall(r"{\w+}", es))) != sorted(set(re.findall(r"{\w+}", t))):
                raise SystemExit(f"{c}.json: no coinciden los datos entre llaves de «{es}»")
        carpeta = cat["rutas"]["inicio"].strip("/") + "/"
        if carpeta not in guardadas:
            raise SystemExit(f"Falta {carpeta} en el «git add» de actualizar-datos.yml: la página no se actualizaría sola")
        CATALOGOS[c] = cat


def usar_idioma(codigo):
    global IDIOMA
    IDIOMA = CATALOGOS[codigo]


def tr(texto, **datos):
    """Texto en el idioma de la página. La clave es el texto en español; los datos van entre llaves."""
    texto = IDIOMA["textos"].get(texto, texto)
    return re.sub(r"{(\w+)}", lambda m: str(datos.get(m.group(1), m.group(0))), texto)


def claves_js():
    """Textos marcados con T("…") en los scripts de la calculadora."""
    claves = []
    for archivo in ("recursos/calculadora.js", "recursos/informe.js"):
        claves += [json.loads('"' + c + '"') for c in re.findall(r'\bT\("((?:[^"\\]|\\.)*)"', leer(archivo))]
    return list(dict.fromkeys(claves))


def claves_py():
    """Textos marcados con tr("…") en este archivo. Se leen del código y no de lo que se generó hoy: así también
    se revisan los que aparecen solo algunos meses (por ejemplo, los de enero o los de una baja de precios)."""
    claves = [t for _, _, t in HISTORIAL_CALC]
    for n in ast.walk(ast.parse(leer("scripts/generar_sitio.py"))):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "tr":
            opciones_texto = [n.args[0].body, n.args[0].orelse] if isinstance(n.args[0], ast.IfExp) else [n.args[0]]
            claves += [x.value for x in opciones_texto if isinstance(x, ast.Constant)]
    return claves


def revisar_textos():
    """Se detiene si falta traducir algo. En la Action solo avisa y ese texto sale en español, para que un olvido
    no frene la actualización de los datos."""
    claves = list(dict.fromkeys(claves_py() + claves_js()))
    faltan = {c: {t: "" for t in claves if t not in CATALOGOS[c]["textos"]} for c in IDIOMAS[1:]}
    if any(faltan.values()):
        lista = json.dumps(faltan, ensure_ascii=False, indent=1)
        if not os.environ.get("GITHUB_ACTIONS"):
            raise SystemExit("Faltan traducir en scripts/idiomas/:\n" + lista)
        print("::warning::Hay textos sin traducir: correr scripts/generar_sitio.py en la computadora para ver la lista")
    for c in IDIOMAS[1:]:
        for t in CATALOGOS[c]["textos"]:
            if t not in claves:
                print(f"{c}.json: ya no se usa «{t}»")


def meses():
    return IDIOMA.get("meses", MESES)


def moneda():
    return IDIOMA.get("moneda", "$")


def ruta(clave):
    return IDIOMA["rutas"][clave]


def nombre_dato(d):
    """Nombre de una región o un rubro. Si el INDEC suma uno nuevo, queda en español hasta traducirlo."""
    if IDIOMA is not ES and d["id"] not in IDIOMA["nombres"]:
        print(f"::warning::Falta traducir «{d['nombre']}» ({d['id']}) en {IDIOMA['codigo']}.json")
    return IDIOMA.get("nombres", {}).get(d["id"], d["nombre"])


def etiquetas_idioma(clave):
    """hreflang: cada versión nombra a todas, incluida ella misma. Para el resto del mundo (x-default), el español."""
    if not clave:
        return ""
    filas = [(CATALOGOS[c]["hreflang"], CATALOGOS[c]["rutas"][clave]) for c in IDIOMAS] + [("x-default", ES["rutas"][clave])]
    return "".join(f'<link rel="alternate" hreflang="{h}" href="{SITIO}{r}">\n' for h, r in filas)


def selector_idioma(clave):
    if not clave:
        return ""
    items = "".join(
        f'<li><a href="{c["rutas"][clave]}" hreflang="{c["hreflang"]}" lang="{c["html"]}"'
        f'{" aria-current=\"true\"" if c is IDIOMA else ""}>{c["corto"]}<span class="sr"> · {e(c["nombre"])}</span></a></li>'
        for c in (CATALOGOS[x] for x in IDIOMAS))
    return f'<nav aria-label="{tr("Idioma")}"><ul class="idiomas">{items}</ul></nav>\n'


def idx(y, m):
    return y * 12 + (m - 1) - BASE


def anio(i):
    return (i + BASE) // 12


def mes(i):
    return (i + BASE) % 12 + 1


def nombre(i):
    return tr("{mes} de {anio}", mes=meses()[mes(i) - 1], anio=anio(i))


def num(x, d=1):
    """Número con el formato del idioma (1.234,5 o 1,234.5) y signo menos tipográfico."""
    s = f"{abs(x):,.{d}f}"
    if not IDIOMA.get("punto_decimal"):
        s = s.replace(",", "_").replace(".", ",").replace("_", ".")
    return ("−" if x < 0 and float(f"{abs(x):.{d}f}") != 0 else "") + s


def pct(x, d=1):
    return num(x, d) + "%"


def e(s):
    return html.escape(s, quote=True)


def fecha(d):
    if IDIOMA.get("fecha_larga"):
        return f"{meses()[d.month - 1]} {d.day}, {d.year}"
    return d.strftime("%d/%m/%Y")


def fecha_ar(iso):
    t = dt.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(AR)
    return t.date()


def js_medicion():
    """Script de medición sin cookies, sin comentarios, para insertar al final de cada página."""
    js = leer("recursos/medicion.js").replace("__CONTADOR__", CONTADOR)
    js = re.sub(r"/\*.*?\*/", "", js, flags=re.S)
    js = re.sub(r"\s*//[^\n\"]*\n", "\n", js)
    js = re.sub(r"\n\s*", "\n", js)
    return "<script>" + js.strip() + "</script>"


def css_min(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s*\n\s*", "", css)
    return css.strip()


SIMBOLO = ('<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><defs><radialGradient id="{id}">'
           '<stop offset="0" stop-color="#FFFFFF"/><stop offset=".45" stop-color="#FFC857"/>'
           '<stop offset="1" stop-color="#FFC857" stop-opacity="0"/></radialGradient></defs>'
           '<circle cx="32" cy="32" r="20" fill="url(#{id})"/><path d="M32 2Q32.61 30.52 44.02 19.98Q33.48 31.39 62 32'
           'Q33.48 32.61 44.02 44.02Q32.61 33.48 32 62Q31.39 33.48 19.98 44.02Q30.52 32.61 2 32Q30.52 31.39 19.98 19.98'
           'Q31.39 30.52 32 2Z" fill="#FFF4D6"/></svg>')


def pagina(*, direccion, titulo, descripcion, cuerpo, actual, jsonld=None, extra_head="", cabeza_inicio="", scripts="", clave="",
           indexable=True, og_imagen="/recursos/img/og-siches-labs.png", iconos="/", manifiesto="/site.webmanifest"):
    """clave: nombre de la página en "rutas" si está en todos los idiomas; vacío si es solo en español.
    iconos: carpeta con favicon.ico, favicon.svg y apple-touch-icon.png; la raíz tiene los generales de Siches Labs."""
    url = SITIO + direccion
    if IDIOMA is not ES:
        og_imagen = og_imagen.replace(".png", f"-{IDIOMA['codigo']}.png")
    css = css_min(leer("recursos/sitio.css")) + (css_min(leer("recursos/idiomas.css")) if clave else "")
    ld = ""
    if jsonld:
        ld = ('<script type="application/ld+json">' +
              json.dumps(jsonld, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") +
              "</script>")
    inicio = ruta("inicio")
    menu = [(inicio, tr("Inicio"), "op"), (ruta("acumulada"), tr("Inflación acumulada"), ""),
            (ruta("mensual"), tr("Inflación mensual"), "op ancho"), (inicio + "#apps", tr("Apps"), "op"),
            (inicio + "#contacto", tr("Contacto"), "op")]
    items = "".join(
        f'<li class="{c}"><a href="{h}"{" aria-current=\"page\"" if h == actual else ""}>{t}</a></li>'
        for h, t, c in menu)
    robots = "index,follow,max-snippet:-1,max-image-preview:large" if indexable else "noindex"
    canon = f'<link rel="canonical" href="{url}">' if indexable else ""
    otros_og = "".join(f'<meta property="og:locale:alternate" content="{CATALOGOS[c]["og"]}">\n'
                       for c in IDIOMAS if CATALOGOS[c] is not IDIOMA) if clave else ""
    return f"""<!DOCTYPE html>
<html lang="{IDIOMA["html"]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{cabeza_inicio}<title>{e(titulo)}</title>
<meta name="description" content="{e(descripcion)}">
<meta name="robots" content="{robots}">
{canon}
{etiquetas_idioma(clave)}<meta name="theme-color" content="#4B3F72">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Siches Labs">
<meta property="og:locale" content="{IDIOMA["og"]}">
{otros_og}<meta property="og:title" content="{e(titulo)}">
<meta property="og:description" content="{e(descripcion)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITIO}{og_imagen}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{iconos}favicon.ico" sizes="48x48">
<link rel="icon" href="{iconos}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="{iconos}apple-touch-icon.png">
<link rel="manifest" href="{manifiesto}">
<link rel="preload" href="/recursos/fuentes/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/recursos/fuentes/space-grotesk-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>{css}</style>
{extra_head}{ld}
</head>
<body>
<a class="saltar" href="#principal">{tr("Saltar al contenido")}</a>
<header class="barra">
<div class="cont">
<a class="marca" href="{inicio}">{SIMBOLO.format(id="dst-cab")}<span>Siches Labs<sup class="tm">™</sup></span></a>
<nav aria-label="{tr("Principal")}"><ul class="menu">{items}</ul></nav>
{selector_idioma(clave)}</div>
</header>
<main id="principal">
{cuerpo}
</main>
<footer class="pie">
<div class="cont">
<p class="legal">{tr("© {anio} Hernán Siches. Siches Labs{tm} es una marca en trámite de Hernán Siches (INPI Argentina · Actas N° 4847531 y 4847545). Todos los derechos reservados.", anio=dt.datetime.now(AR).year, tm='<sup class="tm">™</sup>')}</p>
<ul>
<li><a href="{ruta('acumulada')}">{tr("Calculadora de inflación acumulada")}</a></li>
<li><a href="{ruta('mensual')}">{tr("Inflación mensual")}</a></li>
<li><a href="{ruta('privacidad')}">{tr("Política de privacidad")}</a></li>
<li><a href="mailto:{CORREO}">{CORREO}</a></li>
</ul>
</div>
</footer>
{js_medicion()}
{scripts}
</body>
</html>
"""


# ---------- datos ----------
def cargar():
    calc = json.loads(leer("datos/calculadora-inflacion.json"))
    rr = json.loads(leer("datos/ipc-rubros-regiones.json"))
    return calc, rr


def estadisticas(v):
    u = len(v) - 1
    r = lambda a, b: (v[a] / v[b] - 1) * 100
    anual = []
    for y in range(2017, anio(u) + 1):
        fin = min(idx(y, 12), u)
        anual.append({"anio": y, "parcial": fin < idx(y, 12), "fin": fin, "pct": r(fin, idx(y - 1, 12)),
                      "desde": r(u, idx(y - 1, 12))})
    ultimos = []
    for i in range(u - 11, u + 1):
        ultimos.append({"i": i, "mensual": r(i, i - 1), "interanual": r(i, i - 12),
                        "acum": r(i, idx(anio(i) - 1, 12))})
    completo = [a for a in anual if not a["parcial"]][-1]
    return {"u": u, "anual": anual, "ultimos": ultimos, "mensual": r(u, u - 1), "interanual": r(u, u - 12),
            "anio_actual": r(u, idx(anio(u) - 1, 12)), "ultimo_completo": completo}


# ---------- calculadora ----------
ICONOS_INFLACION = "/recursos/iconos/inflacion-acumulada/"  # ícono propio (signo %), aprobado el 23/12/2026


def conceptos():
    return [("sueldo", tr("Mi sueldo")), ("alquiler", tr("Mi alquiler")), ("jubilacion", tr("Mi jubilación")),
            ("precio", tr("Un precio")), ("cuota", tr("Una cuota")), ("valor", tr("Otro valor"))]


def opciones(lista, sel):
    return "".join(f'<option value="{e(str(v))}"{" selected" if str(v) == str(sel) else ""}>{e(str(t))}</option>'
                   for v, t in lista)


def rotulo_anual(a):
    if not a["parcial"]:
        return a["anio"]
    if mes(a["fin"]) == 1:
        return tr("{anio} (solo enero)", anio=a["anio"])
    return tr("{anio} (enero a {mes})", anio=a["anio"], mes=meses()[mes(a["fin"]) - 1])


def pagina_inflacion(calc, rr):
    v = calc["ipc"]["valores"]
    s = estadisticas(v)
    u = s["u"]
    ya, ma = anio(u), mes(u)
    mes_ult = meses()[ma - 1]
    actualizado = fecha_ar(rr["actualizado"])
    ejemplo_monto = 100000
    r_def = v[u] / v[idx(ya - 1, 12)]
    comp = s["ultimo_completo"]
    meses_sel = [(i + 1, m.capitalize()) for i, m in enumerate(meses())]
    anios_sel = [(y, y) for y in range(2017, ya + 1)]
    regiones = [(r["id"], nombre_dato(r)) for r in rr["regiones"]]
    rubros = [(r["id"], nombre_dato(r)) for r in rr["rubros"]]
    datos_js = {
        "ipc": {"desde": calc["ipc"]["desde"], "valores": v},
        "dolar": {"valores": calc["dolar"]["valores"], "ultimo_mes_parcial": calc["dolar"].get("ultimo_mes_parcial", False)},
        "dolar_minorista": {"valores": calc["dolar_minorista"]["valores"],
                            "ultimo_mes_parcial": calc["dolar_minorista"].get("ultimo_mes_parcial", False)},
        "regiones": rr["regiones"], "rubros": rr["rubros"],
        "actualizado": rr["actualizado"],  # la fecha de los datos del INDEC, la misma que muestra la página
    }
    if IDIOMA is not ES:
        for lista in ("regiones", "rubros"):  # «es» es el nombre que va al panel de visitas
            datos_js[lista] = [dict(r, nombre=nombre_dato(r), es=r["nombre"]) for r in rr[lista]]
        datos_js["idioma"] = {"formato": IDIOMA["formato"], "moneda": moneda(), "meses": meses(),
                              "meses_cortos": [m[:3] for m in meses()], "textos": {c: tr(c) for c in claves_js()}}
    rango_anual = nombre(u) if ma == 1 else tr("enero a {mes} de {anio}", mes=mes_ult, anio=ya) if ma < 12 else str(ya)
    if ma == 1:
        frase_anio = tr("La inflación de enero de {anio} fue de {x}", anio=ya, x=pct(s["anio_actual"]))
    else:
        frase_anio = tr("La inflación acumulada de {periodo} fue de {x}", periodo=rango_anual, x=pct(s["anio_actual"]))

    baja = round(s["mensual"], 1) < 0
    frase_cifras = tr(
        "{frase}, según el Índice de Precios al Consumidor (IPC) nacional del INDEC. En {mes} los precios bajaron {x} respecto del mes anterior; en los últimos 12 meses, la variación fue de {y}." if baja else
        "{frase}, según el Índice de Precios al Consumidor (IPC) nacional del INDEC. En {mes} los precios subieron {x} respecto del mes anterior y {y} en los últimos 12 meses.",
        frase=frase_anio, mes=nombre(u), x=pct(abs(s["mensual"])), y=pct(s["interanual"]))
    filas_anual = "".join(
        f'<tr><th scope="row">{rotulo_anual(a)}</th>'
        f'<td class="ipc">{pct(a["pct"])}</td></tr>' for a in s["anual"])
    filas_desde = "".join(
        f'<tr><th scope="row">{tr("Desde enero de {anio}", anio=a["anio"])}</th><td class="ipc">{pct(a["desde"])}</td></tr>'
        for a in reversed(s["anual"]))
    filas_meses = "".join(
        f'<tr><th scope="row">{nombre(m["i"]).capitalize()}</th><td>{pct(m["mensual"])}</td>'
        f'<td>{pct(m["acum"])}</td><td>{pct(m["interanual"])}</td></tr>' for m in reversed(s["ultimos"]))

    # Ejemplo de cálculo con datos reales (año en curso)
    i_ini = idx(ya - 1, 12)
    ej = tr("Para calcular la inflación acumulada de {periodo}, se divide el índice de {mes} de {anio} ({v2}) por el de "
            "diciembre de {previo} ({v1}): {v2} ÷ {v1} = {r}. Se resta 1 y se multiplica por 100: {x}.",
            periodo=rango_anual, mes=mes_ult, anio=ya, previo=ya - 1, v2=num(v[u], 2), v1=num(v[i_ini], 2),
            r=num(r_def, 4), x=pct(s["anio_actual"], 2))

    titulo = tr("Calculadora de inflación acumulada en Argentina (INDEC) | Siches Labs")
    desc = tr("Calculá la inflación acumulada entre dos meses con el IPC oficial del INDEC, por región y rubro, "
              "y comparala con el dólar oficial. Datos hasta {mes}.", mes=nombre(u))

    faq = [
        (tr("¿Qué es la inflación acumulada?"),
         tr("Es cuánto subieron los precios en total entre dos momentos. Por ejemplo, la inflación acumulada de enero "
            "a junio mide cuánto más caro está, a fines de junio, lo que a principios de enero costaba 100 pesos. "
            "Se calcula con el Índice de Precios al Consumidor (IPC) del INDEC.")),
        (tr("¿Cómo se calcula la inflación acumulada?"),
         tr("Se divide el valor del IPC del último mes del período por el del mes anterior al primero, se resta 1 "
            "y se multiplica por 100.") + " " + ej),
        (tr("¿Por qué no se suman las inflaciones mensuales?"),
         tr("Porque cada aumento se aplica sobre precios que ya habían subido. Tres meses seguidos de 2% no dan 6%, "
            "sino 6,12%: 1,02 × 1,02 × 1,02 = 1,0612. Cuanto más alta es la inflación o más largo el período, mayor "
            "es la diferencia con la suma simple.")),
        (tr("¿Qué diferencia hay entre inflación mensual, interanual y acumulada?"),
         tr("La mensual compara un mes con el anterior. La interanual compara un mes con el mismo mes del año "
            "anterior (12 meses). La acumulada mide el aumento entre dos meses cualesquiera que elijas; la "
            "acumulada del año va desde enero hasta el último mes publicado.")),
        (tr("¿Cuál fue la inflación de {anio}?", anio=comp["anio"]),
         tr("Según el IPC del INDEC, la inflación de {anio} (diciembre de {anio} contra diciembre de {previo}) fue de {x}.",
            anio=comp["anio"], previo=comp["anio"] - 1, x=pct(comp["pct"]))),
        (tr("¿Cuánto es la inflación acumulada de {anio}?", anio=ya),
         tr("{frase}, según el IPC nacional del INDEC. La inflación de los últimos 12 meses (interanual a {mes}) fue de {x}.",
            frase=frase_anio, mes=nombre(u), x=pct(s["interanual"]))),
        (tr("¿De dónde salen los datos?"),
         tr("La inflación sale del Índice de Precios al Consumidor (IPC) del INDEC, base diciembre de 2016 = 100, "
            "por región y por rubro, publicado en la API de series de tiempo de datos.gob.ar y en las planillas del INDEC. El dólar sale del "
            "Banco Central (BCRA): el tipo de cambio de referencia mayorista (Comunicación A 3500) y el minorista "
            "promedio vendedor (Comunicación B 9791), promediados por mes.")),
        (tr("¿Cada cuánto se actualiza?"),
         tr("El sitio revisa las fuentes oficiales dos veces por día. La inflación cambia una vez por mes, cuando "
            "el INDEC publica el IPC (a mediados de cada mes); el dólar, cada día hábil.")),
        (tr("¿Por qué los datos empiezan en 2017?"),
         tr("Porque el IPC nacional del INDEC empieza en diciembre de 2016. Antes de esa fecha no hay una serie "
            "nacional oficial comparable.")),
        (tr("¿Sirve para actualizar un alquiler, un sueldo o una deuda?"),
         tr("Sirve como referencia de cuánto subieron los precios. Muchos contratos se ajustan por otros índices, "
            "como el Índice para Contratos de Locación (ICL) o el Coeficiente de Estabilización de Referencia (CER) "
            "del BCRA, así que revisá qué dice tu contrato antes de usar este resultado.")),
    ]
    # Cada número de la DNDA queda entero en un renglón
    leyenda_html = re.sub(r"R[LE]-2026-\S+?#MJ", r'<span class="nro">\g<0></span>', e(LEYENDA_DNDA))
    historial_html = "".join(f"<li><strong>{e(ver)}</strong> ({e(fecha(dt.datetime.strptime(f, '%d/%m/%Y')))}): {e(tr(t))}</li>" for ver, f, t in HISTORIAL_CALC)
    faq_html = "".join(f"<details><summary>{e(q)}</summary><p>{e(a)}</p></details>" for q, a in faq)

    url = SITIO + ruta("acumulada")
    jsonld = {"@context": "https://schema.org", "@graph": [
        {"@type": "WebPage", "@id": url + "#pagina", "url": url,
         "name": titulo, "description": desc, "inLanguage": IDIOMA["html"], "dateModified": actualizado.isoformat(),
         "isPartOf": {"@id": SITIO + "/#sitio"}, "breadcrumb": {"@id": url + "#migas"},
         "about": {"@type": "Thing", "name": tr("Inflación en Argentina")}},
        {"@type": "WebApplication", "name": tr("Calculadora de inflación acumulada"), "url": url,
         "applicationCategory": "FinanceApplication", "operatingSystem": tr("Cualquiera (navegador web)"),
         "inLanguage": IDIOMA["html"], "isAccessibleForFree": True, "softwareVersion": VERSION_CALC,
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "ARS"},
         "publisher": {"@id": SITIO + "/#organizacion"}},
        {"@type": "BreadcrumbList", "@id": url + "#migas", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": tr("Inicio"), "item": SITIO + ruta("inicio")},
            {"@type": "ListItem", "position": 2, "name": tr("Inflación acumulada"), "item": url}]},
        {"@type": "Dataset", "name": "IPC de Argentina por región y rubro, y dólar oficial mensual",
         "description": ("Índice de Precios al Consumidor del INDEC (base diciembre 2016 = 100) por región y "
                         "división, y tipo de cambio oficial mayorista y minorista del BCRA en promedio mensual, "
                         "desde diciembre de 2016. Se actualiza automáticamente desde las fuentes oficiales."),
         "url": url, "inLanguage": IDIOMA["html"], "isAccessibleForFree": True,
         "temporalCoverage": f"2016-12/{ya}-{ma:02d}", "spatialCoverage": {"@type": "Place", "name": "Argentina"},
         "creator": {"@type": "Organization", "@id": SITIO + "/#organizacion", "name": "Siches Labs", "url": SITIO + "/"},
         "isBasedOn": ["https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31", "https://www.bcra.gob.ar/"],
         "license": "https://creativecommons.org/licenses/by/4.0/",
         "distribution": [
             {"@type": "DataDownload", "encodingFormat": "application/json",
              "contentUrl": SITIO + "/datos/calculadora-inflacion.json"},
             {"@type": "DataDownload", "encodingFormat": "application/json",
              "contentUrl": SITIO + "/datos/ipc-rubros-regiones.json"}]},
        {"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]},
    ]}

    if IDIOMA is not ES:  # el conjunto de datos es uno solo: se describe en la página en español
        jsonld["@graph"] = [x for x in jsonld["@graph"] if x["@type"] != "Dataset"]

    nec_def = ejemplo_monto * r_def
    cuerpo = f"""<div class="cont cont-calc">
<nav class="migas" aria-label="{tr("Ruta")}"><ol><li><a href="{ruta('inicio')}">{tr("Inicio")}</a></li><li aria-current="page">{tr("Inflación acumulada")}</li></ol></nav>
<div class="cabecera-calc">
<h1>{tr("Calculadora de inflación acumulada")}</h1>
<p>{tr("Calculá cuánto subieron los precios en Argentina entre dos meses, con el IPC oficial del INDEC. Elegí región y rubro, y compará con el dólar oficial. Datos hasta <strong>{mes}</strong>.", mes=nombre(u))}</p>
<p class="aviso-corto">{tr('Independiente, no oficial · Datos: INDEC y BCRA · <a href="#t-fuentes">Fuentes</a>')}</p>
<p class="aviso-independiente">{tr('Calculadora independiente de Siches Labs: no es oficial y no representa al INDEC, al BCRA ni a ningún otro organismo público. Usa los datos públicos que esos organismos publican (<a href="#t-fuentes">fuentes y método</a>).')}</p>
</div>

<div class="segmentos modos" role="group" aria-label="{tr("Qué querés calcular")}"><button type="button" data-modo="monto" aria-pressed="true">{tr("Actualizar un monto")}</button><button type="button" data-modo="gano" aria-pressed="false">{tr("¿Le ganó a la inflación?")}</button></div>
<section class="calc" aria-label="{tr("Calculadora")}">
<form class="panel" onsubmit="return false" novalidate>
<div class="campo solo-gano oculto"><label for="concepto">{tr("¿Qué querés comparar?")}</label><select id="concepto">{opciones(conceptos(), "sueldo")}</select></div>
<div class="campo">
<label for="monto" id="monto-rotulo">{tr("Para comprar algo que costaba")}</label>
<div class="monto"><span aria-hidden="true">{moneda()}</span><input id="monto" name="monto" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" value="{num(ejemplo_monto, 0)}"><button type="button" class="listo">{tr("Listo")}</button></div>
</div>
<div class="campo"><span class="rotulo" id="r-desde">{tr("a principios de")}</span>
<div class="par">
<select id="m1" aria-label="{tr("Mes inicial")}">{opciones(meses_sel, 1)}</select>
<select id="y1" aria-label="{tr("Año inicial")}">{opciones(anios_sel, ya)}</select>
</div></div>
<div class="campo solo-gano oculto"><label for="propio" id="propio-rotulo">{tr("y es")}</label><div class="monto"><span aria-hidden="true">{moneda()}</span><input id="propio" name="propio" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" placeholder="{tr("Valor actual")}"><button type="button" class="listo">{tr("Listo")}</button></div></div>
<div class="campo"><span class="rotulo" id="r-hasta">{tr("a fines de")}</span>
<div class="par">
<select id="m2" aria-label="{tr("Mes final")}">{opciones(meses_sel, ma)}</select>
<select id="y2" aria-label="{tr("Año final")}">{opciones(anios_sel, ya)}</select>
</div></div>
<div class="par">
<div class="campo"><label for="region">{tr("Región")}</label><select id="region">{opciones(regiones, "NAL")}</select></div>
<div class="campo"><label for="rubro">{tr("Rubro")}</label><select id="rubro">{opciones(rubros, "GEN")}</select></div>
</div>
</form>

<div aria-live="polite">
<p id="calc-error" class="aviso oculto"></p>
<div id="calc-ok">
<div class="resultado solo-monto">
<span class="chico">{tr("necesitarías")}</span>
<output id="res-monto" class="grande" for="monto m1 y1 m2 y2 region rubro">{moneda()}&nbsp;{num(nec_def, 2)}</output>
<div class="linea"><span class="chico">{tr("Inflación acumulada")}</span><span id="res-pct" class="pct">{pct(s["anio_actual"], 2)}</span></div>
<p id="res-periodo" class="nota">{tr("De principios de enero de {anio} a fines de {mes} · Nivel general · Nacional · IPC del INDEC", anio=ya, mes=nombre(u))}</p>
</div>
<div id="gano-res" class="gano solo-gano oculto">
<p id="gano-sub" class="chico"></p>
<p id="gano-titulo" class="titulo-gano"></p>
<p id="gano-det" class="det"></p>
<p id="gano-periodo" class="nota"></p>
</div>
<button type="button" id="btn-dolar" class="interruptor solo-monto" aria-pressed="false">{tr('<span class="txt">Comparar con el dólar oficial</span><span class="pista" aria-hidden="true"></span>')}</button>
<div id="dolar-caja" class="dolar oculto">
<div class="segmentos" role="group" aria-label="{tr("Tipo de dólar")}"><button type="button" data-tipo="mayorista" aria-pressed="true">{tr("Mayorista")}</button><button type="button" data-tipo="minorista" aria-pressed="false">{tr("Minorista")}</button></div>
<div class="barras-comp">
<div class="fila-comp"><span>{tr("Precios")}</span><span class="tubo"><i id="bar-ipc" style="background:#4B3F72"></i></span><b id="pct-ipc" style="color:#4B3F72"></b></div>
<div class="fila-comp"><span id="nom-usd">{tr("Dólar mayorista")}</span><span class="tubo" style="background:#E3F1EE"><i id="bar-usd" style="background:#2A9D8F"></i></span><b id="pct-usd" style="color:#1F7A70"></b></div>
</div>
<p id="usd-frase" class="frase"></p>
<p id="usd-det" class="det"></p>
</div>
<div class="acciones-calc">
<button type="button" id="btn-informe" class="boton" aria-describedby="gano-titulo">{tr("Ver informe")}</button>
<button type="button" id="btn-compartir" class="boton sec" style="color:#4B3F72">{tr("Copiar enlace")}</button>
</div>
</div>
</div>
</section>
</div>

<section class="seccion" aria-labelledby="evo-titulo">
<div class="cont">
<div class="evo-cab"><div><h2 id="evo-titulo">{tr("Inflación anual 2017-{anio}", anio=ya)}</h2><p id="evo-sub">{tr("Diciembre contra diciembre, en %.")}</p></div>
<div class="segmentos" role="group" aria-label="{tr("Período del gráfico")}"><button type="button" data-vista="anual" aria-pressed="true">{tr("Anual")}</button><button type="button" data-vista="periodo" aria-pressed="false">{tr("Tu período")}</button></div>
</div>
<div class="controles">
<div class="segmentos" role="group" aria-label="{tr("Tipo de gráfico")}"><button type="button" data-grafico="lineas" aria-pressed="true">{tr("Líneas")}</button><button type="button" data-grafico="barras" aria-pressed="false">{tr("Barras")}</button></div>
<button type="button" id="evo-dolar" class="interruptor" aria-pressed="false">{tr('<span class="txt">Mostrar también el dólar</span><span class="pista" aria-hidden="true"></span>')}</button>
<div class="segmentos solo-dolar oculto" role="group" aria-label="{tr("Tipo de dólar del gráfico")}"><button type="button" data-tipo="mayorista" aria-pressed="true">{tr("Mayorista")}</button><button type="button" data-tipo="minorista" aria-pressed="false">{tr("Minorista")}</button></div>
</div>
<div class="leyenda"><span><i style="background:#4B3F72"></i>{tr("Inflación")}</span><span class="solo-dolar oculto"><i style="background:#2A9D8F"></i><span id="ley-usd-txt">{tr("Dólar oficial mayorista")}</span></span></div>
<div class="dos">
<div class="grafico"><div id="evo-graf"></div></div>
<div class="tabla-caja" id="evo-tabla" style="max-height:24rem"></div>
</div>
<p class="fuente">{tr("Fuente: INDEC, Índice de Precios al Consumidor (IPC), y BCRA, tipo de cambio oficial, vía datos.gob.ar y api.bcra.gob.ar.")}</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-cifras" style="background:#fff;border-top:1px solid #E2DEEA;border-bottom:1px solid #E2DEEA">
<div class="cont">
<h2 id="t-cifras">{tr("Inflación acumulada {anio}: los últimos datos del INDEC", anio=ya)}</h2>
<p style="margin-top:.75rem;max-width:46rem">{frase_cifras}</p>
<dl class="cifras">
<div class="cifra"><dt>{tr("Acumulada {periodo}", periodo=rango_anual)}</dt><dd>{pct(s["anio_actual"])}</dd></div>
<div class="cifra"><dt>{tr("Interanual a {mes}", mes=nombre(u))}</dt><dd>{pct(s["interanual"])}</dd></div>
<div class="cifra"><dt>{tr("Mensual de {mes}", mes=nombre(u))}</dt><dd>{pct(s["mensual"])}</dd></div>
<div class="cifra"><dt>{tr("Inflación de {anio}", anio=comp["anio"])}</dt><dd>{pct(comp["pct"])}</dd></div>
</dl>
<div class="dos" style="margin-top:2rem">
<div class="tabla-caja"><table><caption>{tr("Inflación anual en Argentina (diciembre contra diciembre)")}</caption><thead><tr><th scope="col">{tr("Año")}</th><th scope="col">{tr("Inflación")}</th></tr></thead><tbody>{filas_anual}</tbody></table></div>
<div class="tabla-caja"><table><caption>{tr("Inflación acumulada hasta {mes}", mes=nombre(u))}</caption><thead><tr><th scope="col">{tr("Período")}</th><th scope="col">{tr("Acumulada")}</th></tr></thead><tbody>{filas_desde}</tbody></table></div>
</div>
<div class="tabla-caja t-12" style="margin-top:1.25rem"><table><caption>{tr("Inflación mensual de los últimos 12 meses")}</caption><thead><tr><th scope="col">{tr("Mes")}</th><th scope="col">{tr("Mensual")}</th><th scope="col">{tr("Acumulada del año")}</th><th scope="col">{tr("Interanual")}</th></tr></thead><tbody>{filas_meses}</tbody></table></div>
<p class="fuente">{tr("Fuente: INDEC, IPC nacional nivel general, base diciembre de 2016 = 100 (serie 148.3_INIVELNAL_DICI_M_26 de datos.gob.ar). Cifras calculadas con el índice; pueden diferir en una décima de las publicadas por el INDEC por redondeo. Actualizado el {fecha}.", fecha=fecha(actualizado))}</p>
<p style="margin-top:1rem"><a href="{ruta('mensual')}">{tr("Ver la inflación de {mes} por rubro y región", mes=nombre(u))}</a></p>
</div>
</section>

<section class="seccion" aria-labelledby="t-como">
<div class="cont angosto prosa">
<h2 id="t-como">{tr("Cómo se calcula la inflación acumulada")}</h2>
<p>{tr("La inflación acumulada mide cuánto subieron los precios en total entre dos meses. Se calcula con el Índice de Precios al Consumidor (IPC), un número que el INDEC publica cada mes y que sigue el precio de una canasta de bienes y servicios que consumen los hogares.")}</p>
<p class="formula">{tr("Inflación acumulada (%) = (IPC del mes final ÷ IPC del mes anterior al inicial − 1) × 100")}</p>
<p>{tr("Se usa el mes anterior al inicial porque el cálculo arranca a <em>principios</em> del primer mes, cuando rigen los precios de fines del mes previo. {ejemplo}", ejemplo=e(ej))}</p>
<h3>{tr("Por qué no hay que sumar las inflaciones mensuales")}</h3>
<p>{tr("Cada aumento se aplica sobre precios que ya subieron. Tres meses de 2% no dan 6%, sino 6,12%. Por eso esta calculadora usa siempre el índice y no la suma de porcentajes.")}</p>
<h3>{tr("Inflación por región y por rubro")}</h3>
<p>{tr("El INDEC mide el IPC en seis regiones (GBA, Pampeana, Noreste, Noroeste, Cuyo y Patagonia) y en doce rubros o divisiones, como alimentos y bebidas, vivienda y servicios, transporte o salud. Elegí región y rubro en la calculadora para ver, por ejemplo, cuánto aumentaron los alimentos en la Patagonia.")}</p>
<h3>{tr("Comparar con el dólar")}</h3>
<p>{tr("La comparación muestra si el dólar oficial subió más o menos que los precios en el mismo período. Podés elegir el dólar mayorista (tipo de cambio de referencia del BCRA, Comunicación A 3500) o el minorista (promedio vendedor de los bancos que informa el BCRA, Comunicación B 9791). En los dos casos se usa el promedio del mes; no incluye cotizaciones paralelas ni financieras.")}</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-faq" style="padding-top:0">
<div class="cont angosto">
<h2 id="t-faq" style="margin-bottom:1.25rem">{tr("Preguntas frecuentes")}</h2>
{faq_html}
</div>
</section>

<section class="seccion" aria-labelledby="t-fuentes" style="padding-top:0">
<div class="cont angosto prosa">
<h2 id="t-fuentes">{tr("Fuentes y método")}</h2>
<ul>
<li>{tr('INDEC, <em>Índice de precios al consumidor (IPC)</em>, base diciembre de 2016 = 100, nivel general, regiones y divisiones: <a href="https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31" rel="noopener">indec.gob.ar</a>. Publicado en la API de series de tiempo del portal de datos abiertos del Estado nacional: <a href="https://datos.gob.ar/series/" rel="noopener">datos.gob.ar/series</a>.')}</li>
<li>{tr('BCRA, tipo de cambio de referencia Comunicación A 3500 (mayorista) y tipo de cambio minorista promedio vendedor (Comunicación B 9791), promedio mensual de valores diarios: <a href="https://www.bcra.gob.ar/estadisticas-indicadores/" rel="noopener">bcra.gob.ar, estadísticas e indicadores</a>.')}</li>
<li>{tr('Los datos se descargan automáticamente de las fuentes oficiales dos veces por día y se pueden bajar en formato JSON: <a href="/datos/calculadora-inflacion.json">IPC nacional y dólar</a> · <a href="/datos/ipc-rubros-regiones.json">IPC por región y rubro</a>.')}</li>
</ul>
<p>{tr("Los cálculos se hacen en tu navegador: los montos que escribís no se envían a ningún servidor. Esta calculadora es informativa y no reemplaza el asesoramiento profesional.")}</p>
<p>{tr("<strong>Inflación acumulada es una herramienta independiente de Siches Labs.</strong> No es oficial y no representa al INDEC, al BCRA ni a ningún otro organismo público; usa los datos públicos que esos organismos publican.")}</p>
<p class="version" id="version">{tr("Versión {version} · Datos del INDEC hasta {mes}, actualizados el {fecha}.", version=VERSION_CALC, mes=nombre(u), fecha=fecha(actualizado))}</p>
<details class="historial"><summary>{tr("Historial de versiones")}</summary><ul>{historial_html}</ul></details>
<p class="legal" lang="es-AR">{leyenda_html}</p>
</div>
</section>

<div id="informe" class="informe oculto" role="dialog" aria-modal="true" aria-labelledby="inf-titulo">
<div class="inf-barra">
<button type="button" id="inf-volver" class="boton sec">{tr("← Volver")}</button>
<button type="button" id="inf-imprimir" class="boton">{tr("Guardar PDF")}</button>
<button type="button" id="inf-compartir" class="boton sec">{tr("Copiar enlace")}</button>
</div>
<article class="hoja">
<header class="inf-cab">
<div class="inf-marca">{SIMBOLO.format(id="dst-inf")}<span>Siches Labs</span></div>
<h2 id="inf-titulo">{tr("Informe de inflación")}</h2>
<p id="inf-fechas"></p>
</header>
<div id="inf-cuerpo"></div>
<footer class="inf-pie">Siches Labs · sicheslabs.com · {tr("Calculadora versión {version}", version=VERSION_CALC)}<span class="inf-legal" lang="es-AR">{leyenda_html}</span></footer>
</article>
</div>
"""
    datos_txt = json.dumps(datos_js, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    scripts = (f'<script id="datos-calc" type="application/json">{datos_txt}</script>\n'
               f'<script src="{con_version("/recursos/aviso-version.js")}" defer></script>\n'
               f'<script src="{con_version("/recursos/calculadora.js")}" defer></script>\n'
               f'<script src="{con_version("/recursos/informe.js")}" defer></script>')
    return pagina(direccion=ruta("acumulada"), clave="acumulada", titulo=titulo, descripcion=desc, cuerpo=cuerpo,
                  actual=ruta("acumulada"), jsonld=jsonld, scripts=scripts,
                  # La dirección lleva el monto y las fechas: que no pasen como procedencia a otras páginas ni al conteo.
                  cabeza_inicio='<meta name="referrer" content="strict-origin">\n'
                                f'<meta name="version" content="{VERSION_CALC}">\n',  # la lee el aviso de versión nueva
                  og_imagen="/recursos/img/og-inflacion-acumulada.png",
                  iconos=ICONOS_INFLACION, manifiesto=ruta("acumulada") + "site.webmanifest"), actualizado, s


def manifiesto_inflacion():
    """Para que la calculadora agregada a la pantalla de inicio tenga su nombre y su ícono, en el idioma de la página."""
    iconos = [("icon-192.png", "192x192", "any"), ("icon-512.png", "512x512", "any"),
              ("icon-maskable-512.png", "512x512", "maskable")]
    return json.dumps({
        "name": tr("Inflación acumulada"), "short_name": tr("Inflación acumulada"),
        "start_url": ruta("acumulada"), "scope": ruta("acumulada"), "display": "standalone",
        "background_color": "#FAF8F3", "theme_color": "#4B3F72", "lang": IDIOMA["html"],
        "icons": [{"src": f"{ICONOS_INFLACION}icons/{a}", "sizes": t, "type": "image/png", "purpose": p}
                  for a, t, p in iconos],
    }, ensure_ascii=False, separators=(",", ":")) + "\n"


# ---------- inflación mensual ----------
CSS_MENSUAL = """
.dato{background:var(--violeta);color:var(--crema);border-radius:22px;padding:1.5rem;display:grid;grid-template-columns:auto 1fr;gap:.5rem 2rem;align-items:center}
.dato .rot{color:#DCD6EE;font-weight:500}
.dato .cifra-mes{font:700 clamp(3.25rem,11vw,5rem)/1 var(--texto);font-variant-numeric:tabular-nums;color:var(--ambar);margin-top:.25rem}
.dato .comp{font-size:1.1rem}
.dato .prox{color:#DCD6EE;font-size:.95rem;margin-top:.6rem}
.dato .prox strong{color:var(--crema)}
.dato a{color:var(--ambar)}
.barras-mes{list-style:none;margin:0;padding:1rem .75rem .75rem;display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:2px;background:#fff;border:1px solid var(--borde);border-radius:20px;font-variant-numeric:tabular-nums;text-align:center}
.barras-mes li{display:flex;flex-direction:column;font-size:.85rem;line-height:1.3;border-radius:8px;padding:.25rem 0}
.barras-mes li:hover{background:var(--suave)}
.barras-mes .zona{position:relative;height:190px;margin:1.3rem 0}
.barras-mes .zona i{position:absolute;left:50%;width:min(24px,72%);transform:translateX(-50%);background:#8F83BD;border-radius:4px 4px 0 0}
.barras-mes .zona i.baja{border-radius:0 0 4px 4px}
.barras-mes .zona b{position:absolute;left:0;right:0;font-weight:600;color:var(--tinta)}
.barras-mes .m{color:var(--piedra)}
.barras-mes .ult i{background:var(--violeta)}
.barras-mes .ult .m{color:var(--tinta);font-weight:700}
.t-rubros th[scope=row]{white-space:normal;font-weight:500;min-width:9.5rem}
.t-rubros td:nth-child(2){font-weight:700}
.t-rubros tr.gral th,.t-rubros tr.gral td{background:var(--suave);font-weight:700}
.tira{display:block;position:relative;height:6px;margin-top:.35rem}
.tira i{position:absolute;top:0;height:6px;min-width:2px;background:var(--violeta);border-radius:0 3px 3px 0}
.tira i.baja{background:var(--verde);border-radius:3px 0 0 3px}
.desliza{display:none;font-size:.85rem;color:var(--piedra);margin:-.5rem 0 .6rem}
.t-hist th,.t-hist td{padding:.5rem .6rem}
.t-hist tbody th,.t-hist thead th:first-child{position:sticky;left:0;background:#fff;z-index:1}
.t-hist td:last-child{font-weight:700;color:var(--violeta)}
.t-hist td.ultimo{background:var(--luz);font-weight:700}
@media (max-width:640px){
.dato{grid-template-columns:1fr;padding:1.25rem}
.barras-mes{padding:.5rem .25rem;gap:1px}
.barras-mes li{font-size:.7rem}
.barras-mes .zona{height:150px}
.t-rubros table{font-size:.82rem}
.t-rubros th,.t-rubros td{padding:.5rem .25rem}
.t-rubros th:first-child{padding-left:.7rem}
.t-rubros td:last-child,.t-rubros th:last-child{padding-right:.7rem}
.t-rubros thead th{font-size:.78rem}
.t-rubros th[scope=row]{min-width:0;width:44%}
.desliza{display:block}
}
@media (max-width:365px){
.t-rubros table{font-size:.74rem}
.t-rubros thead th{font-size:.68rem}
.t-rubros th,.t-rubros td{padding:.45rem .15rem}
.t-rubros th:first-child{padding-left:.5rem}
.t-rubros td:last-child,.t-rubros th:last-child{padding-right:.5rem}
}
"""


def movio(x, cuando):
    """Frase del mes: «subieron 1,5%», «bajaron 0,3%» o «no variaron», según la cifra redondeada a un decimal."""
    r = round(x, 1)
    if r == 0:
        return tr("En {mes} no variaron.", mes=cuando)
    return tr("En {mes} subieron {x}." if r > 0 else "En {mes} bajaron {x}.", mes=cuando, x=pct(abs(x)))


def enumerar(nombres):
    return nombres[0] if len(nombres) == 1 else tr("{lista} y {ultimo}", lista=", ".join(nombres[:-1]), ultimo=nombres[-1])


def frase_extremos(filas, plural):
    """Frase con la mayor y la menor variación. Si hay empate en la cifra que se muestra, van todos los nombres."""
    def grupo(valor):
        nombres = [tr("«{x}»", x=f["nombre"]) for f in filas if pct(f["mensual"]) == pct(valor)]
        return tr("la de {x}" if len(nombres) == 1 else "las de {x}", x=enumerar(nombres)), pct(valor)
    vals = [f["mensual"] for f in filas]
    (may, may_v), (men, men_v) = grupo(max(vals)), grupo(min(vals))
    if may_v == men_v:
        return tr("{todos} tuvieron la misma variación en el mes: {x}.", todos=plural, x=may_v)
    return tr("Mayor variación del mes: {may} ({x}). Menor: {men} ({y}).", may=may, x=may_v, men=men, y=men_v)


def pagina_mensual(rr, s, actualizado):
    """Último dato del IPC. Una sola dirección que se actualiza todos los meses: no crear una página por mes."""
    v = rr["series"]["NAL"]["GEN"]
    u = s["u"]
    assert len(v) - 1 == u, "El IPC nacional no llega al mismo mes en los dos archivos de datos"
    var = lambda x, a, b: (x[a] / x[b] - 1) * 100
    mensual, anterior = var(v, u, u - 1), var(v, u - 1, u - 2)
    actual, previo = nombre(u), nombre(u - 1)
    mes_u, mes_p = meses()[mes(u) - 1], meses()[mes(u - 1) - 1]
    dic = idx(anio(u) - 1, 12)
    rotulo_acum = (tr("Acumulada de {anio} (solo enero)", anio=anio(u)) if mes(u) == 1
                   else tr("Acumulada enero a {mes} de {anio}", mes=mes_u, anio=anio(u)))

    if pct(mensual) == pct(anterior):
        comparacion = tr("Igual que en {mes} ({x}).", mes=previo, x=pct(anterior))
    else:
        comparacion = tr("Más que en {mes}, cuando fue de {x}." if mensual > anterior else "Menos que en {mes}, cuando fue de {x}.",
                         mes=previo, x=pct(anterior))

    enlace_cal = '<a href="https://www.indec.gob.ar/indec/web/Calendario-Fecha-0" rel="noopener">' + tr("calendario del INDEC") + "</a>"
    prox = CALENDARIO_IPC.get((anio(u + 1), mes(u + 1)))
    if prox:
        prox_html = tr("Próximo dato: IPC de {mes}, <strong>el {fecha}</strong>, según el {calendario}.",
                       mes=nombre(u + 1), fecha=fecha(prox), calendario=enlace_cal)
    else:
        prox_html = tr("Próximo dato: IPC de {mes}, a mediados de {cuando}; la fecha exacta está en el {calendario}.",
                       mes=nombre(u + 1), cuando=nombre(u + 2), calendario=enlace_cal)
    if IDIOMA is ES and (anio(u + 2), mes(u + 2)) not in CALENDARIO_IPC:  # aviso visible en la Action, con tiempo para cargarlas
        print(f"::warning::Cargar en CALENDARIO_IPC las fechas del INDEC: falta el IPC de {nombre(u + 2 if prox else u + 1)}")

    def fila(nom, serie):
        return {"nombre": nom, "mensual": var(serie, u, u - 1), "anterior": var(serie, u - 1, u - 2),
                "acum": var(serie, u, dic), "interanual": var(serie, u, u - 12)}

    general = fila(nombre_dato({"id": "GEN", "nombre": "Nivel general"}), v)
    rubros = sorted((fila(nombre_dato(r), rr["series"]["NAL"][r["id"]]) for r in rr["rubros"] if r["id"] != "GEN"),
                    key=lambda f: -f["mensual"])
    regiones = sorted((fila(nombre_dato(r), rr["series"][r["id"]]["GEN"]) for r in rr["regiones"] if r["id"] != "NAL"),
                      key=lambda f: -f["mensual"])
    total = dict(general, nombre=tr("Total nacional"))

    def tabla(titulo, col, filas, destacada):
        todas = [f["mensual"] for f in filas + [destacada]]
        lo, hi = min(0, *todas), max(0, *todas)
        esc = 100 / ((hi - lo) or 1)
        cuerpo = ""
        for f in [destacada] + filas:
            x = f["mensual"]
            tira = (f'<span class="tira" aria-hidden="true"><i{" class=\"baja\"" if x < 0 else ""} '
                    f'style="left:{(min(x, 0) - lo) * esc:.1f}%;width:{abs(x) * esc:.1f}%"></i></span>')
            cuerpo += (f'<tr{" class=\"gral\"" if f is destacada else ""}><th scope="row">{e(f["nombre"])}{tira}</th>'
                       + "".join(f"<td>{pct(f[k])}</td>" for k in ("mensual", "anterior", "acum", "interanual")) + "</tr>")
        return (f'<div class="tabla-caja t-rubros"><table><caption>{titulo}</caption><thead><tr><th scope="col">{col}</th>'
                f'<th scope="col">{mes_u[:3].capitalize()}</th><th scope="col">{mes_p[:3].capitalize()}</th>'
                f'<th scope="col">{tr("En {anio}", anio=anio(u))}</th><th scope="col">{tr("12 meses")}</th></tr></thead><tbody>{cuerpo}</tbody></table></div>')

    # Barras: 13 meses, para comparar también con el mismo mes del año anterior
    ult = [(i, var(v, i, i - 1)) for i in range(u - 12, u + 1)]
    lo, hi = min(0, *(x for _, x in ult)), max(0, *(x for _, x in ult))
    esc = 100 / ((hi - lo) or 1)
    barras = ""
    for i, x in ult:
        base, alto = (min(x, 0) - lo) * esc, abs(x) * esc
        pos = f"bottom:calc({base + alto:.1f}% + 2px)" if x >= 0 else f"top:calc({100 - base:.1f}% + 2px)"
        barras += (f'<li{" class=\"ult\"" if i == u else ""} title="{nombre(i).capitalize()}: {pct(x)}"><span class="zona">'
                   f'<i{" class=\"baja\"" if x < 0 else ""} style="bottom:{base:.1f}%;height:{alto:.1f}%"></i>'
                   f'<b style="{pos}">{num(x)}</b></span>'
                   f'<span class="m">{meses()[mes(i) - 1][:3]}<br>{anio(i) % 100:02d}</span></li>')

    historia = ""
    for a in reversed(s["anual"]):
        celdas = ""
        for m in range(1, 13):
            i = idx(a["anio"], m)
            celdas += (f'<td{" class=\"ultimo\"" if i == u else ""}>{num(var(v, i, i - 1))}</td>' if i <= u else "<td>–</td>")
        historia += f'<tr><th scope="row">{a["anio"]}</th>{celdas}<td>{num(a["pct"])}</td></tr>'
    parcial = s["anual"][-1]["parcial"]
    nota_parcial = " " + tr("El total de {anio} es parcial: enero a {mes}.", anio=anio(u), mes=mes_u) if parcial and mes(u) > 1 else (
        " " + tr("El total de {anio} incluye solo enero.", anio=anio(u)) if parcial else "")

    titulo = tr("Inflación de {mes}: {x}, último dato del INDEC", mes=actual, x=pct(mensual))
    desc = tr("La inflación de {mes} fue de {x} mensual y {y} interanual, según el INDEC. "
              "Datos por rubro y región, serie desde 2017 y fecha del próximo informe.",
              mes=actual, x=pct(mensual), y=pct(s["interanual"]))
    url = SITIO + ruta("mensual")
    jsonld = {"@context": "https://schema.org", "@graph": [
        {"@type": "WebPage", "@id": url + "#pagina", "url": url, "name": titulo, "description": desc,
         "inLanguage": IDIOMA["html"], "dateModified": actualizado.isoformat(), "isPartOf": {"@id": SITIO + "/#sitio"},
         "breadcrumb": {"@id": url + "#migas"}, "about": {"@type": "Thing", "name": tr("Inflación en Argentina")}},
        {"@type": "BreadcrumbList", "@id": url + "#migas", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": tr("Inicio"), "item": SITIO + ruta("inicio")},
            {"@type": "ListItem", "position": 2, "name": tr("Inflación mensual"), "item": url}]}]}
    cuerpo = f"""<div class="cont">
<nav class="migas" aria-label="{tr("Ruta")}"><ol><li><a href="{ruta('inicio')}">{tr("Inicio")}</a></li><li aria-current="page">{tr("Inflación mensual")}</li></ol></nav>
<div class="cabecera-calc">
<h1>{tr("Inflación mensual en Argentina")}</h1>
<p>{tr("El último dato del Índice de Precios al Consumidor (IPC): {mes}. Datos actualizados el {fecha}.", mes=actual, fecha=fecha(actualizado))}</p>
</div>
<section class="dato" aria-label="{tr("Último dato")}">
<div><p class="rot">{tr("Inflación de {mes}", mes=actual)}</p><p class="cifra-mes">{pct(mensual)}</p></div>
<div><p class="comp">{comparacion}</p><p class="prox">{prox_html}</p></div>
</section>
<dl class="cifras">
<div class="cifra"><dt>{rotulo_acum}</dt><dd>{pct(general["acum"])}</dd></div>
<div class="cifra"><dt>{tr("Últimos 12 meses (interanual)")}</dt><dd>{pct(general["interanual"])}</dd></div>
</dl>
<div class="acciones"><a class="boton" href="{ruta('acumulada')}">{tr("Calcular la inflación entre dos fechas")}</a></div>
</div>

<section class="seccion" aria-labelledby="t-meses">
<div class="cont">
<h2 id="t-meses">{tr("Inflación mes a mes")}</h2>
<p style="margin-bottom:1rem">{tr("Variación de los precios respecto del mes anterior, en %, de {desde} a {mes}.", desde=nombre(u - 12), mes=actual)}</p>
<ul class="barras-mes">{barras}</ul>
<p class="fuente">{tr("Fuente: INDEC, IPC nacional, nivel general.")}</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-rubro" style="padding-top:0">
<div class="cont">
<h2 id="t-rubro">{tr("Inflación de {mes} por rubro", mes=actual)}</h2>
<p style="margin-bottom:1rem;max-width:46rem">{e(frase_extremos(rubros, tr("Todos los rubros")))}</p>
{tabla(tr("Variación de precios por rubro, total nacional"), tr("Rubro"), rubros, general)}
<p class="fuente">{tr("Las dos primeras columnas son la variación mensual de {mes} y de {mes_previo}. «En {anio}» es la variación acumulada desde diciembre de {previo}; «12 meses», la interanual. Fuente: INDEC, IPC por división.", mes=mes_u, mes_previo=mes_p, anio=anio(u), previo=anio(u) - 1)}</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-region" style="padding-top:0">
<div class="cont">
<h2 id="t-region">{tr("Inflación de {mes} por región", mes=actual)}</h2>
<p style="margin-bottom:1rem;max-width:46rem">{tr("{frase} GBA es el Gran Buenos Aires.", frase=e(frase_extremos(regiones, tr("Todas las regiones"))))}</p>
{tabla(tr("Variación de precios por región, nivel general"), tr("Región"), regiones, total)}
<p class="fuente">{tr('Fuente: INDEC, IPC por región. Para ver un rubro en una región, usá la <a href="{enlace}">calculadora</a>.', enlace=ruta('acumulada'))}</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-hist" style="padding-top:0">
<div class="cont">
<h2 id="t-hist">{tr("Inflación mensual desde 2017")}</h2>
<p class="desliza">{tr("Deslizá la tabla hacia la izquierda para ver todos los meses.")}</p>
<div class="tabla-caja t-hist" tabindex="0" role="region" aria-labelledby="t-hist"><table><caption>{tr("Variación mensual del IPC nacional, en %")}</caption><thead><tr><th scope="col">{tr("Año")}</th>{"".join(f'<th scope="col">{m[:3].capitalize()}</th>' for m in meses())}<th scope="col">{tr("Total")}</th></tr></thead><tbody>{historia}</tbody></table></div>
<p class="fuente">{tr("El total del año compara diciembre con diciembre del año anterior; no es la suma de los meses.{nota} Fuente: INDEC, IPC nacional, nivel general.", nota=nota_parcial)}</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-lectura" style="padding-top:0">
<div class="cont angosto prosa">
<h2 id="t-lectura">{tr("Cómo leer estas cifras")}</h2>
<ul>
<li>{tr("<strong>Mensual:</strong> compara los precios de un mes con los del mes anterior.")} {movio(mensual, actual)}</li>
<li>{tr("<strong>Acumulada del año:</strong> compara con diciembre del año anterior.")}</li>
<li>{tr("<strong>Interanual:</strong> compara con el mismo mes del año anterior.")}</li>
</ul>
<h2 id="t-fuentes">{tr("Fuentes y método")}</h2>
<p>{tr('INDEC, <em>Índice de precios al consumidor (IPC)</em>, base diciembre de 2016 = 100: <a href="https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31" rel="noopener">indec.gob.ar</a> y <a href="https://datos.gob.ar/series/" rel="noopener">datos.gob.ar/series</a>. Los porcentajes se calculan con el índice y pueden diferir en una décima de los que publica el INDEC, por redondeo. Datos actualizados el {fecha}; se pueden bajar en <a href="/datos/ipc-rubros-regiones.json">formato JSON</a>.', fecha=fecha(actualizado))}</p>
<p>{tr("Página independiente de Siches Labs: no es oficial y no representa al INDEC ni a ningún otro organismo público.")}</p>
</div>
</section>
"""
    return pagina(direccion=ruta("mensual"), clave="mensual", titulo=titulo, descripcion=desc, cuerpo=cuerpo,
                  actual=ruta("mensual"), jsonld=jsonld,
                  extra_head=f"<style>{css_min(CSS_MENSUAL)}</style>")


# ---------- portada ----------
def pagina_inicio(s):
    u = s["u"]
    titulo = tr("Siches Labs · Apps simples y útiles")
    desc = tr("Siches Labs crea aplicaciones simples y útiles para Android y la web. Probá gratis la calculadora "
              "de inflación acumulada con datos oficiales del INDEC.")
    # Lo que todavía está solo en español (la app de Android y Contratos al Día) se avisa en las otras versiones.
    # Cronosimple está en los tres idiomas: el enlace le pasa el de la página y él lo recuerda
    en_espanol = "" if IDIOMA is ES else " · " + IDIOMA["en_espanol"]
    crono = "/cronosimple/" if IDIOMA is ES else f"/cronosimple/?idioma={IDIOMA['codigo']}"
    aviso = "" if IDIOMA is ES else f'<p class="aviso-idioma">{IDIOMA["aviso_apps"]}</p>\n'
    jsonld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Organization", "@id": SITIO + "/#organizacion", "name": "Siches Labs", "url": SITIO + "/",
         "logo": SITIO + "/recursos/img/icono-512.png", "email": CORREO,
         "areaServed": {"@type": "Country", "name": "Argentina"}},
        {"@type": "WebSite", "@id": SITIO + "/#sitio", "url": SITIO + "/", "name": "Siches Labs",
         "inLanguage": "es-AR", "publisher": {"@id": SITIO + "/#organizacion"}}]}
    if IDIOMA is not ES:  # la organización y el sitio se describen una sola vez, en la portada en español
        jsonld = {"@context": "https://schema.org", "@type": "WebPage", "@id": SITIO + ruta("inicio") + "#pagina",
                  "url": SITIO + ruta("inicio"), "name": titulo, "description": desc, "inLanguage": IDIOMA["html"],
                  "isPartOf": {"@id": SITIO + "/#sitio"}, "about": {"@id": SITIO + "/#organizacion"}}
    cuerpo = f"""<section class="heroe">
<div class="cont">
<div>
<h1>{tr("Apps simples y útiles")}</h1>
<p>{tr("Siches Labs{tm} desarrolla herramientas digitales, aplicaciones web y soluciones de automatización con inteligencia artificial. Herramientas claras para resolver cosas de todos los días, con datos oficiales y sin vueltas.", tm='<sup class="tm">™</sup>')}</p>
<div class="acciones"><a class="boton" href="{ruta('acumulada')}">{tr("Calcular la inflación acumulada")}</a><a class="boton sec" href="#apps">{tr("Ver nuestras apps")}</a></div>
</div>
<div class="destello">{SIMBOLO.format(id="dst-heroe")}</div>
</div>
</section>

<section class="seccion" id="apps" aria-labelledby="t-apps">
<div class="cont">
<h2 id="t-apps">{tr("Nuestras apps")}</h2>
{aviso}<div class="tarjetas">
<article class="tarjeta">
<div class="etiquetas"><span class="etiqueta web">{tr("Disponible en la web")}</span><span class="etiqueta gratis">{tr("Gratis")}</span></div>
<h3>{tr("Calculadora de inflación acumulada")}</h3>
<p>{tr("Calculá cuánto subieron los precios entre dos meses con el IPC del INDEC, por región y rubro, y compará con el dólar oficial. Datos hasta {mes}.", mes=nombre(u))}</p>
<a class="boton" href="{ruta('acumulada')}">{tr("Usar la calculadora")}</a>
<p><a href="{ruta('mensual')}">{tr("Inflación de {mes}, por rubro y región", mes=nombre(u))}</a></p>
</article>
<article class="tarjeta">
<div class="etiquetas"><span class="etiqueta">{tr("Próximamente en Google Play")}{en_espanol}</span><span class="etiqueta gratis">{tr("Gratis")}</span></div>
<h3>{tr("Inflación acumulada para Android")}</h3>
<p>{tr("La misma calculadora en tu teléfono, con los datos guardados para usarla sin conexión y actualización automática.")}</p>
</article>
<article class="tarjeta">
<div class="etiquetas"><span class="etiqueta web">{tr("Disponible en la web")}</span><span class="etiqueta gratis">{tr("Gratis")}</span></div>
<h3>Cronosimple</h3>
<p>{tr("Armá cronogramas Gantt fáciles: tareas con vínculos, calendario laboral con feriados, ruta crítica e informes. Funciona en el navegador, sin instalar nada, en Windows, Mac, Linux y Chromebook. En el celular podés abrir, consultar y compartir tus cronogramas; para crearlos o editarlos, usá la computadora.")}</p>
<a class="boton" href="{crono}">{tr("Abrir Cronosimple")}</a>
</article>
<article class="tarjeta">
<div class="etiquetas"><span class="etiqueta web">{tr("Disponible en la web")}{en_espanol}</span><span class="etiqueta gratis">{tr("Gratis")}</span></div>
<h3 lang="es">Contratos al Día</h3>
<p>{tr("Actualizá contratos, alquileres y cuotas por IPC, UVA, ICL, CER, dólar y otros índices oficiales, y compará el resultado entre índices. Armá el cronograma de cobros a mano o importalo de Excel, y descargá el informe en PDF. Tus contratos se guardan solo en tu dispositivo.")}</p>
<a class="boton" href="/contratos/">{tr("Abrir Contratos al Día")}</a>
</article>
</div>
</div>
</section>

<section class="seccion" aria-labelledby="t-como" style="background:#fff;border-top:1px solid #E2DEEA;border-bottom:1px solid #E2DEEA">
<div class="cont">
<h2 id="t-como">{tr("Cómo trabajamos")}</h2>
<div class="tarjetas">
<div class="tarjeta"><h3>{tr("Datos oficiales")}</h3><p>{tr("Usamos fuentes públicas y documentadas, como el INDEC y el Banco Central, y decimos siempre de dónde sale cada número.")}</p></div>
<div class="tarjeta"><h3>{tr("Tu información es tuya")}</h3><p>{tr("Nuestras apps no piden cuentas ni recopilan datos personales. Los cálculos se hacen en tu dispositivo.")}</p></div>
<div class="tarjeta"><h3>{tr("Simples de usar")}</h3><p>{tr("Pantallas claras, pensadas para resolver una cosa bien y rápido, en el celular o en la computadora.")}</p></div>
</div>
</div>
</section>

<section class="seccion" id="contacto" aria-labelledby="t-contacto">
<div class="cont prosa">
<h2 id="t-contacto">{tr("Contacto")}</h2>
<p>{tr('Para consultas, sugerencias o soporte, escribinos a <a href="mailto:{correo}">{correo}</a>.', correo=CORREO)}</p>
</div>
</section>
"""
    return pagina(direccion=ruta("inicio"), clave="inicio", titulo=titulo, descripcion=desc, cuerpo=cuerpo,
                  actual=ruta("inicio"), jsonld=jsonld)


def pagina_privacidad():
    cuerpo = f"""<div class="cont angosto prosa" style="padding-top:2.5rem">
<h1>Política de privacidad</h1>
<p class="fecha">Última actualización: 02/01/2027</p>
<p>Esta política explica cómo tratan la información el sitio sicheslabs.com y las aplicaciones de Siches Labs, en la web y para Android. Si una aplicación necesita reglas distintas, tiene su propia sección más abajo.</p>
<h2>1. Información que recopilamos</h2>
<p>Nuestras aplicaciones no piden que crees una cuenta y no recopilan datos personales, como nombre, correo electrónico, ubicación, contactos, fotos o identificadores del dispositivo. Los datos que generás al usar una aplicación se guardan en tu dispositivo.</p>
<h2>2. Publicidad y análisis</h2>
<p>Nuestras aplicaciones no muestran publicidad. Las de Android no usan herramientas de análisis o seguimiento de terceros; en la web, el uso se mide sin identificarte, como explica el punto 3. Si eso cambia, vamos a actualizar esta política antes de publicar la nueva versión.</p>
<h2>3. Sitio web</h2>
<p>El sitio sicheslabs.com no usa cookies. La calculadora de inflación hace las cuentas en tu navegador. Para que puedas compartir o recargar un cálculo, el monto, las fechas y el valor propio que cargues quedan en la dirección de la página. Si recargás, cambiás de idioma o abrís un enlace compartido, GitHub Pages, que aloja el sitio, recibe esa dirección. No enviamos esos valores a GoatCounter.</p>
<p>Cronosimple, el editor de cronogramas, guarda una copia de tu cronograma solo en tu navegador, para que no pierdas el trabajo si cerrás la página, y guarda la app para que funcione sin conexión. Esa información no se envía a ningún servidor y podés borrarla desde la configuración de tu navegador. El conteo de visitas no incluye el nombre de tus archivos ni datos de tus cronogramas.</p>
<p>La versión de prueba de Cronosimple, publicada en siches.net.ar, cuenta visitas de la misma forma, también sin cookies.</p>
<p>Para saber cuántas personas visitan el sitio y cómo se usa la calculadora, usamos GoatCounter, un servicio de estadísticas que funciona sin cookies. Por cada página vista recibe la dirección de la página, el sitio desde el que llegaste, el navegador, el sistema operativo, el idioma, el ancho de la pantalla y el país aproximado, que deduce de la dirección IP. En la calculadora también cuenta, de forma anónima, qué opciones se usan: si se hizo un cálculo, qué región y rubro se eligieron, si se comparó con el dólar mayorista o minorista, si se comparó con un valor propio (sin el valor), si se abrió o imprimió el informe, si se compartió el enlace o se abrió uno compartido, qué vista y qué gráfico se eligieron y si se usó el modo «¿Le ganó a la inflación?». GoatCounter no guarda la dirección IP ni identificadores de tu dispositivo y solo conserva totales agregados, que no permiten identificarte. Sus servidores están en la Unión Europea y su tratamiento se rige por la <a href="https://www.goatcounter.com/help/privacy">política de privacidad de GoatCounter</a>. Si tu navegador bloquea estas estadísticas, el sitio funciona igual.</p>
<p>El sitio está alojado en GitHub Pages, que puede registrar datos técnicos de las visitas (como la dirección IP) por motivos de seguridad, según la <a href="https://docs.github.com/es/site-policy/privacy-policies/github-general-privacy-statement">declaración de privacidad de GitHub</a>.</p>
<h2>4. Datos que procesa Google Play</h2>
<p>Al descargar una aplicación desde Google Play, Google puede tratar datos según su propia política de privacidad, disponible en <a href="https://policies.google.com/privacy">policies.google.com/privacy</a>. Siches Labs no controla ese tratamiento.</p>
<h2>5. Menores de edad</h2>
<p>Nuestras aplicaciones no están dirigidas a menores de 13 años y no recopilan datos personales de ellos. En la web, las visitas se cuentan como explica el punto 3.</p>
<h2>6. Cambios en esta política</h2>
<p>Si modificamos esta política, vamos a publicar la nueva versión en esta página con la fecha de actualización.</p>
<h2>7. Contacto</h2>
<p>Si tenés preguntas sobre esta política, escribinos a <a href="mailto:{CORREO}">{CORREO}</a>. Usamos tu dirección y tu mensaje solo para responderte.</p>
<h2>8. Propiedad intelectual</h2>
<p>Siches Labs™ es una marca en trámite de Hernán Siches ante el INPI (Instituto Nacional de la Propiedad Industrial de Argentina), presentada el 17/12/2026: clase 9, acta N° 4847531, y clase 42, acta N° 4847545.</p>
<p>Las siguientes obras están registradas a nombre de su autor en la DNDA (Dirección Nacional del Derecho de Autor): Cronosimple v1.1.0 (legajo N° RL-2026-122788484-APN-DNDA#MJ, certificado RE-2026-122788651-APN-DNDA#MJ) y Calculadora de inflación acumulada v2.0.0 (legajo N° RL-2026-122794318-APN-DNDA#MJ, certificado RE-2026-122794528-APN-DNDA#MJ).</p>
<h2>9. Conservación, borrado y seguridad</h2>
<p>No tenemos copia de los datos que cargás en las aplicaciones: quedan en el almacenamiento de la aplicación o del navegador hasta que los borres. En Contratos al Día podés eliminar cada contrato desde la aplicación. Para eliminar todo, borrá los datos de la aplicación en los ajustes de Android, desinstalala o borrá los datos del sitio en tu navegador. Si usás la copia de seguridad de Google, administrala desde tu cuenta. Los archivos que hayas exportado o compartido tenés que borrarlos aparte.</p>
<p>Las descargas de datos usan una conexión cifrada (HTTPS).</p>
<h2 id="inflacion-acumulada">Aplicación «Inflación acumulada»</h2>
<p>Inflación acumulada descarga, una vez por día y al abrirse si pasaron más de seis horas, dos archivos públicos con los datos del INDEC y del BCRA desde sicheslabs.com, alojado en GitHub Pages. La descarga no envía datos tuyos. Como en toda conexión a internet, el servidor recibe la dirección IP del teléfono, y GitHub puede registrarla por seguridad según su propia política de privacidad.</p>
<h2 id="contratos-al-dia">Aplicación «Contratos al Día»</h2>
<p>Los contratos, cronogramas y ajustes que cargues se guardan solo en tu dispositivo: en la web, en tu navegador; en Android, en el teléfono. La app no los envía a ningún servidor, y los archivos de Excel que importes se leen en tu dispositivo. Si tu teléfono Android tiene activada la copia de seguridad de Google, esos datos pueden quedar incluidos en la copia de tu cuenta.</p>
<p>Los informes, las copias y los archivos salen del dispositivo solo si vos los exportás o compartís. En la web, si elegís «Google Calendar» para agendar un vencimiento, se abre Google Calendar con el nombre del contrato, la cuota, el monto, el índice y tu nota, y Google trata esos datos según su propia política.</p>
<p>Contratos al Día descarga un archivo público con los índices económicos desde sicheslabs.com, alojado en GitHub Pages. La descarga no envía datos tuyos. Como en toda conexión a internet, el servidor recibe la dirección IP, y GitHub puede registrarla por seguridad según su propia política de privacidad. La versión web también cuenta la visita con GoatCounter, sin datos de tus contratos.</p>
</div>
"""
    return pagina(direccion="/politica-de-privacidad.html", titulo="Política de privacidad · Siches Labs",
                  descripcion="Cómo tratan la información el sitio y las aplicaciones de Siches Labs.",
                  cuerpo=cuerpo, actual="/politica-de-privacidad.html", clave="privacidad")


def privacidad_traducida(original):
    """Traducción de cortesía. Su primera línea guarda la huella del texto en español que traduce."""
    texto_es = re.search(r'<main id="principal">(.*)</main>', original, re.S).group(1)
    huella = hashlib.sha256(texto_es.encode()).hexdigest()[:12]
    archivo = f"scripts/idiomas/privacidad.{IDIOMA['codigo']}.html"
    primera, texto = leer(archivo).split("\n", 1)
    aviso = ""
    if primera != f"<!-- traduce: {huella} -->":
        print(f"::warning::Cambió la política de privacidad en español: revisar {archivo} (huella {huella})")
        aviso = f'<p class="aviso">{IDIOMA["privacidad_vieja"]}</p>\n'
    texto = texto.replace("{correo}", f'<a href="mailto:{CORREO}">{CORREO}</a>')
    cuerpo = f'<div class="cont angosto prosa" style="padding-top:2.5rem">\n{aviso}{texto}</div>\n'
    return pagina(direccion=ruta("privacidad"), clave="privacidad", titulo=tr("Política de privacidad · Siches Labs"),
                  descripcion=tr("Cómo tratan la información el sitio y las aplicaciones de Siches Labs."),
                  cuerpo=cuerpo, actual=ruta("privacidad"))


def pagina_404():
    # GitHub Pages usa esta misma página para todo el sitio: también le habla a quien viene de /en/ o /pt-br/
    otros = "".join(f'<p lang="{c["html"]}">{c["no_encontrada"]} <a href="{c["rutas"]["inicio"]}">{c["ir_al_inicio"]}</a>.</p>\n'
                    for c in (CATALOGOS[x] for x in IDIOMAS[1:]))
    cuerpo = f"""<div class="cont angosto prosa" style="padding:4rem 1.25rem">
<h1>No encontramos esta página</h1>
<p>Puede que la dirección esté mal escrita o que la página se haya movido.</p>
<div class="acciones"><a class="boton" href="/inflacion-acumulada/">Ir a la calculadora de inflación</a><a class="boton sec" style="color:#4B3F72" href="/">Ir al inicio</a></div>
{otros}</div>
"""
    return pagina(direccion="/404.html", titulo="Página no encontrada · Siches Labs",
                  descripcion="La página que buscás no existe.", cuerpo=cuerpo, actual="", indexable=False)


def sitemap(fecha_datos):
    urls = [("/", fecha_datos), ("/inflacion-acumulada/", fecha_datos),
            ("/inflacion-mensual/", fecha_datos), ("/cronosimple/", dt.date(2026, 12, 26)),
            ("/contratos/", dt.date(2026, 12, 31)),
            ("/politica-de-privacidad.html", dt.date(2027, 1, 2))]
    for c in IDIOMAS[1:]:
        urls += [(CATALOGOS[c]["rutas"][k], fecha_datos) for k in ("inicio", "acumulada", "mensual")]
        urls.append((CATALOGOS[c]["rutas"]["privacidad"], dt.date(2027, 1, 2)))
    filas = "".join(f"<url><loc>{SITIO}{p}</loc><lastmod>{f.isoformat()}</lastmod></url>" for p, f in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{filas}</urlset>\n')


def main():
    cargar_idiomas()
    revisar_textos()
    calc, rr = cargar()
    paginas, privacidad = {}, pagina_privacidad()
    for c in IDIOMAS:
        usar_idioma(c)
        infl, actualizado, s = pagina_inflacion(calc, rr)
        paginas[ruta("acumulada")] = infl
        escribir(ruta("acumulada").lstrip("/") + "site.webmanifest", manifiesto_inflacion())
        paginas[ruta("mensual")] = pagina_mensual(rr, s, actualizado)
        paginas[ruta("inicio")] = pagina_inicio(s)
        paginas[ruta("privacidad")] = privacidad if IDIOMA is ES else privacidad_traducida(privacidad)
    usar_idioma("es")
    for direccion, texto in paginas.items():
        escribir(direccion.lstrip("/") + ("index.html" if direccion.endswith("/") else ""), texto)
    escribir("404.html", pagina_404())
    escribir("sitemap.xml", sitemap(actualizado))
    print(f"Sitio generado con datos hasta {nombre(s['u'])}")


if __name__ == "__main__":
    main()
