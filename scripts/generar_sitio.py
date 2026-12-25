#!/usr/bin/env python3
"""Genera las páginas de sicheslabs.com a partir de los datos publicados en datos/.

Se corre después de actualizar_datos.py (en la GitHub Action) para que las cifras que
ven las personas y los buscadores en el HTML estén siempre al día, sin depender de JavaScript.

Salidas: index.html, inflacion-acumulada/index.html, inflacion-mensual/index.html,
politica-de-privacidad.html, 404.html, sitemap.xml. Solo usa la biblioteca estándar. El resultado es determinista: si los datos no
cambian, los archivos tampoco.
"""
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
VERSION_CALC = "2.1.1"
HISTORIAL_CALC = [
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


def idx(y, m):
    return y * 12 + (m - 1) - BASE


def anio(i):
    return (i + BASE) // 12


def mes(i):
    return (i + BASE) % 12 + 1


def nombre(i):
    return f"{MESES[mes(i) - 1]} de {anio(i)}"


def num(x, d=1):
    """Número con formato argentino: 1.234,5 y signo menos tipográfico."""
    s = f"{abs(x):,.{d}f}".replace(",", "_").replace(".", ",").replace("_", ".")
    return ("−" if x < 0 and float(f"{abs(x):.{d}f}") != 0 else "") + s


def pct(x, d=1):
    return num(x, d) + "%"


def e(s):
    return html.escape(s, quote=True)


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


def pagina(*, ruta, titulo, descripcion, cuerpo, actual, jsonld=None, extra_head="", scripts="",
           indexable=True, og_imagen="/recursos/img/og-siches-labs.png"):
    url = SITIO + ruta
    css = css_min(leer("recursos/sitio.css"))
    ld = ""
    if jsonld:
        ld = ('<script type="application/ld+json">' +
              json.dumps(jsonld, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") +
              "</script>")
    menu = [("/", "Inicio", "op"), ("/inflacion-acumulada/", "Inflación acumulada", ""),
            ("/inflacion-mensual/", "Inflación mensual", "op ancho"), ("/#apps", "Apps", "op"), ("/#contacto", "Contacto", "op")]
    items = "".join(
        f'<li class="{c}"><a href="{h}"{" aria-current=\"page\"" if h == actual else ""}>{t}</a></li>'
        for h, t, c in menu)
    robots = "index,follow,max-snippet:-1,max-image-preview:large" if indexable else "noindex"
    canon = f'<link rel="canonical" href="{url}">' if indexable else ""
    return f"""<!DOCTYPE html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(titulo)}</title>
<meta name="description" content="{e(descripcion)}">
<meta name="robots" content="{robots}">
{canon}
<meta name="theme-color" content="#4B3F72">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Siches Labs">
<meta property="og:locale" content="es_AR">
<meta property="og:title" content="{e(titulo)}">
<meta property="og:description" content="{e(descripcion)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITIO}{og_imagen}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/recursos/fuentes/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/recursos/fuentes/space-grotesk-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>{css}</style>
{extra_head}{ld}
</head>
<body>
<a class="saltar" href="#principal">Saltar al contenido</a>
<header class="barra">
<div class="cont">
<a class="marca" href="/">{SIMBOLO.format(id="dst-cab")}<span>Siches Labs</span></a>
<nav aria-label="Principal"><ul class="menu">{items}</ul></nav>
</div>
</header>
<main id="principal">
{cuerpo}
</main>
<footer class="pie">
<div class="cont">
<p>© {dt.datetime.now(AR).year} Siches Labs · Hecho en Argentina</p>
<ul>
<li><a href="/inflacion-acumulada/">Calculadora de inflación acumulada</a></li>
<li><a href="/inflacion-mensual/">Inflación mensual</a></li>
<li><a href="/politica-de-privacidad.html">Política de privacidad</a></li>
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
CONCEPTOS = [("sueldo", "Mi sueldo"), ("alquiler", "Mi alquiler"), ("jubilacion", "Mi jubilación"),
             ("precio", "Un precio"), ("cuota", "Una cuota"), ("valor", "Otro valor")]


def opciones(lista, sel):
    return "".join(f'<option value="{e(str(v))}"{" selected" if str(v) == str(sel) else ""}>{e(str(t))}</option>'
                   for v, t in lista)


def pagina_inflacion(calc, rr):
    v = calc["ipc"]["valores"]
    s = estadisticas(v)
    u = s["u"]
    ya, ma = anio(u), mes(u)
    mes_ult = MESES[ma - 1]
    actualizado = fecha_ar(rr["actualizado"])
    ejemplo_monto = 100000
    r_def = v[u] / v[idx(ya - 1, 12)]
    comp = s["ultimo_completo"]
    meses_sel = [(i + 1, m.capitalize()) for i, m in enumerate(MESES)]
    anios_sel = [(y, y) for y in range(2017, ya + 1)]
    regiones = [(r["id"], "Nacional (total país)" if r["id"] == "NAL" else r["nombre"]) for r in rr["regiones"]]
    rubros = [(r["id"], r["nombre"]) for r in rr["rubros"]]
    datos_js = {
        "ipc": {"desde": calc["ipc"]["desde"], "valores": v},
        "dolar": {"valores": calc["dolar"]["valores"], "ultimo_mes_parcial": calc["dolar"].get("ultimo_mes_parcial", False)},
        "dolar_minorista": {"valores": calc["dolar_minorista"]["valores"],
                            "ultimo_mes_parcial": calc["dolar_minorista"].get("ultimo_mes_parcial", False)},
        "regiones": rr["regiones"], "rubros": rr["rubros"],
        "actualizado": calc["actualizado"],
    }
    rango_anual = f"enero a {mes_ult} de {ya}" if ma < 12 else str(ya)
    if ma == 1:
        frase_anio = f"La inflación de enero de {ya} fue de {pct(s['anio_actual'])}"
    else:
        frase_anio = f"La inflación acumulada de {rango_anual} fue de {pct(s['anio_actual'])}"

    filas_anual = "".join(
        f'<tr><th scope="row">{a["anio"]}{" (enero a " + MESES[mes(a["fin"]) - 1] + ")" if a["parcial"] else ""}</th>'
        f'<td class="ipc">{pct(a["pct"])}</td></tr>' for a in s["anual"])
    filas_desde = "".join(
        f'<tr><th scope="row">Desde enero de {a["anio"]}</th><td class="ipc">{pct(a["desde"])}</td></tr>'
        for a in reversed(s["anual"]))
    filas_meses = "".join(
        f'<tr><th scope="row">{nombre(m["i"]).capitalize()}</th><td>{pct(m["mensual"])}</td>'
        f'<td>{pct(m["acum"])}</td><td>{pct(m["interanual"])}</td></tr>' for m in reversed(s["ultimos"]))

    # Ejemplo de cálculo con datos reales (año en curso)
    i_ini = idx(ya - 1, 12)
    ej = (f"Para calcular la inflación acumulada de {rango_anual}, se divide el índice de {mes_ult} de {ya} "
          f"({num(v[u], 2)}) por el de diciembre de {ya - 1} ({num(v[i_ini], 2)}): "
          f"{num(v[u], 2)} ÷ {num(v[i_ini], 2)} = {num(r_def, 4)}. Se resta 1 y se multiplica por 100: "
          f"{pct(s['anio_actual'], 2)}.")

    titulo = "Calculadora de inflación acumulada en Argentina (INDEC) | Siches Labs"
    desc = (f"Calculá la inflación acumulada entre dos meses con el IPC oficial del INDEC, por región y rubro, "
            f"y comparala con el dólar oficial. Datos hasta {nombre(u)}.")

    faq = [
        ("¿Qué es la inflación acumulada?",
         "Es cuánto subieron los precios en total entre dos momentos. Por ejemplo, la inflación acumulada de enero "
         "a junio mide cuánto más caro está, a fines de junio, lo que a principios de enero costaba 100 pesos. "
         "Se calcula con el Índice de Precios al Consumidor (IPC) del INDEC."),
        ("¿Cómo se calcula la inflación acumulada?",
         "Se divide el valor del IPC del último mes del período por el del mes anterior al primero, se resta 1 "
         "y se multiplica por 100. " + ej),
        ("¿Por qué no se suman las inflaciones mensuales?",
         "Porque cada aumento se aplica sobre precios que ya habían subido. Tres meses seguidos de 2% no dan 6%, "
         "sino 6,12%: 1,02 × 1,02 × 1,02 = 1,0612. Cuanto más alta es la inflación o más largo el período, mayor "
         "es la diferencia con la suma simple."),
        ("¿Qué diferencia hay entre inflación mensual, interanual y acumulada?",
         "La mensual compara un mes con el anterior. La interanual compara un mes con el mismo mes del año "
         "anterior (12 meses). La acumulada mide el aumento entre dos meses cualesquiera que elijas; la "
         "acumulada del año va desde enero hasta el último mes publicado."),
        (f"¿Cuál fue la inflación de {comp['anio']}?",
         f"Según el IPC del INDEC, la inflación de {comp['anio']} (diciembre de {comp['anio']} contra diciembre "
         f"de {comp['anio'] - 1}) fue de {pct(comp['pct'])}."),
        (f"¿Cuánto es la inflación acumulada de {ya}?",
         f"{frase_anio}, según el IPC nacional del INDEC. La inflación de los últimos 12 meses "
         f"(interanual a {nombre(u)}) fue de {pct(s['interanual'])}."),
        ("¿De dónde salen los datos?",
         "La inflación sale del Índice de Precios al Consumidor (IPC) del INDEC, base diciembre de 2016 = 100, "
         "por región y por rubro, publicado en la API de series de tiempo de datos.gob.ar y en las planillas del INDEC. El dólar sale del "
         "Banco Central (BCRA): el tipo de cambio de referencia mayorista (Comunicación A 3500) y el minorista "
         "promedio vendedor (Comunicación B 9791), promediados por mes."),
        ("¿Cada cuánto se actualiza?",
         "El sitio revisa las fuentes oficiales dos veces por día. La inflación cambia una vez por mes, cuando "
         "el INDEC publica el IPC (a mediados de cada mes); el dólar, cada día hábil."),
        ("¿Por qué los datos empiezan en 2017?",
         "Porque el IPC nacional del INDEC empieza en diciembre de 2016. Antes de esa fecha no hay una serie "
         "nacional oficial comparable."),
        ("¿Sirve para actualizar un alquiler, un sueldo o una deuda?",
         "Sirve como referencia de cuánto subieron los precios. Muchos contratos se ajustan por otros índices, "
         "como el Índice para Contratos de Locación (ICL) o el Coeficiente de Estabilización de Referencia (CER) "
         "del BCRA, así que revisá qué dice tu contrato antes de usar este resultado."),
    ]
    # Cada número de la DNDA queda entero en un renglón
    leyenda_html = re.sub(r"R[LE]-2026-\S+?#MJ", r'<span class="nro">\g<0></span>', e(LEYENDA_DNDA))
    historial_html = "".join(f"<li><strong>{e(ver)}</strong> ({e(f)}): {e(t)}</li>" for ver, f, t in HISTORIAL_CALC)
    faq_html = "".join(f"<details><summary>{e(q)}</summary><p>{e(a)}</p></details>" for q, a in faq)

    jsonld = {"@context": "https://schema.org", "@graph": [
        {"@type": "WebPage", "@id": SITIO + "/inflacion-acumulada/#pagina", "url": SITIO + "/inflacion-acumulada/",
         "name": titulo, "description": desc, "inLanguage": "es-AR", "dateModified": actualizado.isoformat(),
         "isPartOf": {"@id": SITIO + "/#sitio"}, "breadcrumb": {"@id": SITIO + "/inflacion-acumulada/#migas"},
         "about": {"@type": "Thing", "name": "Inflación en Argentina"}},
        {"@type": "WebApplication", "name": "Calculadora de inflación acumulada", "url": SITIO + "/inflacion-acumulada/",
         "applicationCategory": "FinanceApplication", "operatingSystem": "Cualquiera (navegador web)",
         "inLanguage": "es-AR", "isAccessibleForFree": True, "softwareVersion": VERSION_CALC,
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "ARS"},
         "publisher": {"@id": SITIO + "/#organizacion"}},
        {"@type": "BreadcrumbList", "@id": SITIO + "/inflacion-acumulada/#migas", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Inicio", "item": SITIO + "/"},
            {"@type": "ListItem", "position": 2, "name": "Inflación acumulada", "item": SITIO + "/inflacion-acumulada/"}]},
        {"@type": "Dataset", "name": "IPC de Argentina por región y rubro, y dólar oficial mensual",
         "description": ("Índice de Precios al Consumidor del INDEC (base diciembre 2016 = 100) por región y "
                         "división, y tipo de cambio oficial mayorista y minorista del BCRA en promedio mensual, "
                         "desde diciembre de 2016. Se actualiza automáticamente desde las fuentes oficiales."),
         "url": SITIO + "/inflacion-acumulada/", "inLanguage": "es-AR", "isAccessibleForFree": True,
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

    nec_def = ejemplo_monto * r_def
    cuerpo = f"""<div class="cont cont-calc">
<nav class="migas" aria-label="Ruta"><ol><li><a href="/">Inicio</a></li><li aria-current="page">Inflación acumulada</li></ol></nav>
<div class="cabecera-calc">
<h1>Calculadora de inflación acumulada</h1>
<p>Calculá cuánto subieron los precios en Argentina entre dos meses, con el IPC oficial del INDEC. Elegí región y rubro, y compará con el dólar oficial. Datos hasta <strong>{nombre(u)}</strong>.</p>
<p class="aviso-corto">Independiente, no oficial · Datos: INDEC y BCRA · <a href="#t-fuentes">Fuentes</a></p>
<p class="aviso-independiente">Calculadora independiente de Siches Labs: no es oficial y no representa al INDEC, al BCRA ni a ningún otro organismo público. Usa los datos públicos que esos organismos publican (<a href="#t-fuentes">fuentes y método</a>).</p>
</div>

<div class="segmentos modos" role="group" aria-label="Qué querés calcular"><button type="button" data-modo="monto" aria-pressed="true">Actualizar un monto</button><button type="button" data-modo="gano" aria-pressed="false">¿Le ganó a la inflación?</button></div>
<section class="calc" aria-label="Calculadora">
<form class="panel" onsubmit="return false" novalidate>
<div class="campo solo-gano oculto"><label for="concepto">¿Qué querés comparar?</label><select id="concepto">{opciones(CONCEPTOS, "sueldo")}</select></div>
<div class="campo">
<label for="monto" id="monto-rotulo">Para comprar algo que costaba</label>
<div class="monto"><span aria-hidden="true">$</span><input id="monto" name="monto" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" value="{num(ejemplo_monto, 0)}"><button type="button" class="listo">Listo</button></div>
</div>
<div class="campo"><span class="rotulo" id="r-desde">a principios de</span>
<div class="par">
<select id="m1" aria-label="Mes inicial">{opciones(meses_sel, 1)}</select>
<select id="y1" aria-label="Año inicial">{opciones(anios_sel, ya)}</select>
</div></div>
<div class="campo solo-gano oculto"><label for="propio" id="propio-rotulo">y es</label><div class="monto"><span aria-hidden="true">$</span><input id="propio" name="propio" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" placeholder="Escribí el valor actual"><button type="button" class="listo">Listo</button></div></div>
<div class="campo"><span class="rotulo" id="r-hasta">a fines de</span>
<div class="par">
<select id="m2" aria-label="Mes final">{opciones(meses_sel, ma)}</select>
<select id="y2" aria-label="Año final">{opciones(anios_sel, ya)}</select>
</div></div>
<div class="par">
<div class="campo"><label for="region">Región</label><select id="region">{opciones(regiones, "NAL")}</select></div>
<div class="campo"><label for="rubro">Rubro</label><select id="rubro">{opciones(rubros, "GEN")}</select></div>
</div>
</form>

<div aria-live="polite">
<p id="calc-error" class="aviso oculto"></p>
<div id="calc-ok">
<div class="resultado solo-monto">
<span class="chico">necesitarías</span>
<output id="res-monto" class="grande" for="monto m1 y1 m2 y2 region rubro">$ {num(nec_def, 2)}</output>
<div class="linea"><span class="chico">Inflación acumulada</span><span id="res-pct" class="pct">{pct(s["anio_actual"], 2)}</span></div>
<p id="res-periodo" class="nota">De principios de enero de {ya} a fines de {nombre(u)} · Nivel general · Nacional · IPC del INDEC</p>
</div>
<div id="gano-res" class="gano solo-gano oculto">
<p id="gano-sub" class="chico"></p>
<p id="gano-titulo" class="titulo-gano"></p>
<p id="gano-det" class="det"></p>
<p id="gano-periodo" class="nota"></p>
</div>
<button type="button" id="btn-dolar" class="interruptor solo-monto" aria-pressed="false"><span class="txt">Comparar con el dólar oficial</span><span class="pista" aria-hidden="true"></span></button>
<div id="dolar-caja" class="dolar oculto">
<div class="segmentos" role="group" aria-label="Tipo de dólar"><button type="button" data-tipo="mayorista" aria-pressed="true">Mayorista</button><button type="button" data-tipo="minorista" aria-pressed="false">Minorista</button></div>
<div class="barras-comp">
<div class="fila-comp"><span>Precios</span><span class="tubo"><i id="bar-ipc" style="background:#4B3F72"></i></span><b id="pct-ipc" style="color:#4B3F72"></b></div>
<div class="fila-comp"><span id="nom-usd">Dólar mayorista</span><span class="tubo" style="background:#E3F1EE"><i id="bar-usd" style="background:#2A9D8F"></i></span><b id="pct-usd" style="color:#1F7A70"></b></div>
</div>
<p id="usd-frase" class="frase"></p>
<p id="usd-det" class="det"></p>
</div>
<div class="acciones-calc">
<button type="button" id="btn-informe" class="boton">Ver informe</button>
<button type="button" id="btn-compartir" class="boton sec" style="color:#4B3F72">Copiar enlace</button>
</div>
</div>
</div>
</section>
</div>

<section class="seccion" aria-labelledby="evo-titulo">
<div class="cont">
<div class="evo-cab"><div><h2 id="evo-titulo">Inflación anual 2017-{ya}</h2><p id="evo-sub">Diciembre contra diciembre, en %.</p></div>
<div class="segmentos" role="group" aria-label="Período del gráfico"><button type="button" data-vista="anual" aria-pressed="true">Anual</button><button type="button" data-vista="periodo" aria-pressed="false">Tu período</button></div>
</div>
<div class="controles">
<div class="segmentos" role="group" aria-label="Tipo de gráfico"><button type="button" data-grafico="lineas" aria-pressed="true">Líneas</button><button type="button" data-grafico="barras" aria-pressed="false">Barras</button></div>
<button type="button" id="evo-dolar" class="interruptor" aria-pressed="false"><span class="txt">Mostrar también el dólar</span><span class="pista" aria-hidden="true"></span></button>
<div class="segmentos solo-dolar oculto" role="group" aria-label="Tipo de dólar del gráfico"><button type="button" data-tipo="mayorista" aria-pressed="true">Mayorista</button><button type="button" data-tipo="minorista" aria-pressed="false">Minorista</button></div>
</div>
<div class="leyenda"><span><i style="background:#4B3F72"></i>Inflación</span><span class="solo-dolar oculto"><i style="background:#2A9D8F"></i><span id="ley-usd-txt">Dólar oficial mayorista</span></span></div>
<div class="dos">
<div class="grafico"><div id="evo-graf" style="aspect-ratio:640/340"></div></div>
<div class="tabla-caja" id="evo-tabla" style="max-height:24rem"></div>
</div>
<p class="fuente">Fuente: INDEC, Índice de Precios al Consumidor (IPC), y BCRA, tipo de cambio oficial, vía datos.gob.ar y api.bcra.gob.ar.</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-cifras" style="background:#fff;border-top:1px solid #E2DEEA;border-bottom:1px solid #E2DEEA">
<div class="cont">
<h2 id="t-cifras">Inflación acumulada {ya}: los últimos datos del INDEC</h2>
<p style="margin-top:.75rem;max-width:46rem">{frase_anio}, según el Índice de Precios al Consumidor (IPC) nacional del INDEC. En {nombre(u)} los precios subieron {pct(s["mensual"])} respecto del mes anterior y {pct(s["interanual"])} en los últimos 12 meses.</p>
<dl class="cifras">
<div class="cifra"><dt>Acumulada {rango_anual}</dt><dd>{pct(s["anio_actual"])}</dd></div>
<div class="cifra"><dt>Interanual a {nombre(u)}</dt><dd>{pct(s["interanual"])}</dd></div>
<div class="cifra"><dt>Mensual de {nombre(u)}</dt><dd>{pct(s["mensual"])}</dd></div>
<div class="cifra"><dt>Inflación de {comp["anio"]}</dt><dd>{pct(comp["pct"])}</dd></div>
</dl>
<div class="dos" style="margin-top:2rem">
<div class="tabla-caja"><table><caption>Inflación anual en Argentina (diciembre contra diciembre)</caption><thead><tr><th scope="col">Año</th><th scope="col">Inflación</th></tr></thead><tbody>{filas_anual}</tbody></table></div>
<div class="tabla-caja"><table><caption>Inflación acumulada hasta {nombre(u)}</caption><thead><tr><th scope="col">Período</th><th scope="col">Acumulada</th></tr></thead><tbody>{filas_desde}</tbody></table></div>
</div>
<div class="tabla-caja" style="margin-top:1.25rem"><table><caption>Inflación mensual de los últimos 12 meses</caption><thead><tr><th scope="col">Mes</th><th scope="col">Mensual</th><th scope="col">Acumulada del año</th><th scope="col">Interanual</th></tr></thead><tbody>{filas_meses}</tbody></table></div>
<p class="fuente">Fuente: INDEC, IPC nacional nivel general, base diciembre de 2016 = 100 (serie 148.3_INIVELNAL_DICI_M_26 de datos.gob.ar). Cifras calculadas con el índice; pueden diferir en una décima de las publicadas por el INDEC por redondeo. Actualizado el {actualizado.strftime("%d/%m/%Y")}.</p>
<p style="margin-top:1rem"><a href="/inflacion-mensual/">Ver la inflación de {nombre(u)} por rubro y región</a></p>
</div>
</section>

<section class="seccion" aria-labelledby="t-como">
<div class="cont angosto prosa">
<h2 id="t-como">Cómo se calcula la inflación acumulada</h2>
<p>La inflación acumulada mide cuánto subieron los precios en total entre dos meses. Se calcula con el Índice de Precios al Consumidor (IPC), un número que el INDEC publica cada mes y que sigue el precio de una canasta de bienes y servicios que consumen los hogares.</p>
<p class="formula">Inflación acumulada (%) = (IPC del mes final ÷ IPC del mes anterior al inicial − 1) × 100</p>
<p>Se usa el mes anterior al inicial porque el cálculo arranca a <em>principios</em> del primer mes, cuando rigen los precios de fines del mes previo. {e(ej)}</p>
<h3>Por qué no hay que sumar las inflaciones mensuales</h3>
<p>Cada aumento se aplica sobre precios que ya subieron. Tres meses de 2% no dan 6%, sino 6,12%. Por eso esta calculadora usa siempre el índice y no la suma de porcentajes.</p>
<h3>Inflación por región y por rubro</h3>
<p>El INDEC mide el IPC en seis regiones (GBA, Pampeana, Noreste, Noroeste, Cuyo y Patagonia) y en doce rubros o divisiones, como alimentos y bebidas, vivienda y servicios, transporte o salud. Elegí región y rubro en la calculadora para ver, por ejemplo, cuánto aumentaron los alimentos en la Patagonia.</p>
<h3>Comparar con el dólar</h3>
<p>La comparación muestra si el dólar oficial subió más o menos que los precios en el mismo período. Podés elegir el dólar mayorista (tipo de cambio de referencia del BCRA, Comunicación A 3500) o el minorista (promedio vendedor de los bancos que informa el BCRA, Comunicación B 9791). En los dos casos se usa el promedio del mes; no incluye cotizaciones paralelas ni financieras.</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-faq" style="padding-top:0">
<div class="cont angosto">
<h2 id="t-faq" style="margin-bottom:1.25rem">Preguntas frecuentes</h2>
{faq_html}
</div>
</section>

<section class="seccion" aria-labelledby="t-fuentes" style="padding-top:0">
<div class="cont angosto prosa">
<h2 id="t-fuentes">Fuentes y método</h2>
<ul>
<li>INDEC, <em>Índice de precios al consumidor (IPC)</em>, base diciembre de 2016 = 100, nivel general, regiones y divisiones: <a href="https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31" rel="noopener">indec.gob.ar</a>. Publicado en la API de series de tiempo del portal de datos abiertos del Estado nacional: <a href="https://datos.gob.ar/series/" rel="noopener">datos.gob.ar/series</a>.</li>
<li>BCRA, tipo de cambio de referencia Comunicación A 3500 (mayorista) y tipo de cambio minorista promedio vendedor (Comunicación B 9791), promedio mensual de valores diarios: <a href="https://www.bcra.gob.ar/estadisticas-indicadores/" rel="noopener">bcra.gob.ar, estadísticas e indicadores</a>.</li>
<li>Los datos se descargan automáticamente de las fuentes oficiales dos veces por día y se pueden bajar en formato JSON: <a href="/datos/calculadora-inflacion.json">IPC nacional y dólar</a> · <a href="/datos/ipc-rubros-regiones.json">IPC por región y rubro</a>.</li>
</ul>
<p>Los cálculos se hacen en tu navegador: los montos que escribís no se envían a ningún servidor. Esta calculadora es informativa y no reemplaza el asesoramiento profesional.</p>
<p><strong>Inflación acumulada es una herramienta independiente de Siches Labs.</strong> No es oficial y no representa al INDEC, al BCRA ni a ningún otro organismo público; usa los datos públicos que esos organismos publican.</p>
<p class="version" id="version">Versión {VERSION_CALC} · Datos del INDEC hasta {nombre(u)}, actualizados el {actualizado.strftime("%d/%m/%Y")}.</p>
<details class="historial"><summary>Historial de versiones</summary><ul>{historial_html}</ul></details>
<p class="legal">{leyenda_html}</p>
</div>
</section>

<div id="informe" class="informe oculto" role="dialog" aria-modal="true" aria-labelledby="inf-titulo">
<div class="inf-barra">
<button type="button" id="inf-volver" class="boton sec">← Volver</button>
<button type="button" id="inf-imprimir" class="boton">Guardar PDF</button>
<button type="button" id="inf-compartir" class="boton sec">Copiar enlace</button>
</div>
<article class="hoja">
<header class="inf-cab">
<div class="inf-marca">{SIMBOLO.format(id="dst-inf")}<span>Siches Labs</span></div>
<h2 id="inf-titulo">Informe de inflación</h2>
<p id="inf-fechas"></p>
</header>
<div id="inf-cuerpo"></div>
<footer class="inf-pie">Siches Labs · sicheslabs.com · Calculadora versión {VERSION_CALC}<span class="inf-legal">{leyenda_html}</span></footer>
</article>
</div>
"""
    datos_txt = json.dumps(datos_js, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    scripts = (f'<script id="datos-calc" type="application/json">{datos_txt}</script>\n'
               f'<script src="{con_version("/recursos/calculadora.js")}" defer></script>\n'
               f'<script src="{con_version("/recursos/informe.js")}" defer></script>')
    return pagina(ruta="/inflacion-acumulada/", titulo=titulo, descripcion=desc, cuerpo=cuerpo,
                  actual="/inflacion-acumulada/", jsonld=jsonld, scripts=scripts,
                  og_imagen="/recursos/img/og-inflacion-acumulada.png"), actualizado, s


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


def movio(x):
    """«subieron 1,5%», «bajaron 0,3%» o «no variaron», según la cifra redondeada a un decimal."""
    r = round(x, 1)
    if r == 0:
        return "no variaron"
    return ("subieron " if r > 0 else "bajaron ") + pct(abs(x))


def enumerar(nombres):
    return nombres[0] if len(nombres) == 1 else ", ".join(nombres[:-1]) + " y " + nombres[-1]


def frase_extremos(filas, plural):
    """Frase con la mayor y la menor variación. Si hay empate en la cifra que se muestra, van todos los nombres."""
    def grupo(valor):
        nombres = [f"«{f['nombre']}»" for f in filas if pct(f["mensual"]) == pct(valor)]
        return ("la de " if len(nombres) == 1 else "las de ") + enumerar(nombres), pct(valor)
    vals = [f["mensual"] for f in filas]
    (may, may_v), (men, men_v) = grupo(max(vals)), grupo(min(vals))
    if may_v == men_v:
        return f"{plural} tuvieron la misma variación en el mes: {may_v}."
    return f"Mayor variación del mes: {may} ({may_v}). Menor: {men} ({men_v})."


def pagina_mensual(rr, s, actualizado):
    """Último dato del IPC. Una sola dirección que se actualiza todos los meses: no crear una página por mes."""
    v = rr["series"]["NAL"]["GEN"]
    u = s["u"]
    assert len(v) - 1 == u, "El IPC nacional no llega al mismo mes en los dos archivos de datos"
    var = lambda x, a, b: (x[a] / x[b] - 1) * 100
    mensual, anterior = var(v, u, u - 1), var(v, u - 1, u - 2)
    actual, previo = nombre(u), nombre(u - 1)
    mes_u, mes_p = MESES[mes(u) - 1], MESES[mes(u - 1) - 1]
    dic = idx(anio(u) - 1, 12)
    rotulo_acum = f"Acumulada de {anio(u)} (solo enero)" if mes(u) == 1 else f"Acumulada enero a {mes_u} de {anio(u)}"

    if pct(mensual) == pct(anterior):
        comparacion = f"Igual que en {previo} ({pct(anterior)})."
    else:
        comparacion = f"{'Más' if mensual > anterior else 'Menos'} que en {previo}, cuando fue de {pct(anterior)}."

    enlace_cal = '<a href="https://www.indec.gob.ar/indec/web/Calendario-Fecha-0" rel="noopener">calendario del INDEC</a>'
    prox = CALENDARIO_IPC.get((anio(u + 1), mes(u + 1)))
    if prox:
        cuando = f"<strong>el {prox.strftime('%d/%m/%Y')}</strong>, según el {enlace_cal}"
    else:
        cuando = f"a mediados de {nombre(u + 2)}; la fecha exacta está en el {enlace_cal}"
    if (anio(u + 2), mes(u + 2)) not in CALENDARIO_IPC:  # aviso visible en la Action, con tiempo para cargarlas
        print(f"::warning::Cargar en CALENDARIO_IPC las fechas del INDEC: falta el IPC de {nombre(u + 2 if prox else u + 1)}")
    prox_html = f"Próximo dato: IPC de {nombre(u + 1)}, {cuando}."

    def fila(nom, serie):
        return {"nombre": nom, "mensual": var(serie, u, u - 1), "anterior": var(serie, u - 1, u - 2),
                "acum": var(serie, u, dic), "interanual": var(serie, u, u - 12)}

    general = fila("Nivel general", v)
    rubros = sorted((fila(r["nombre"], rr["series"]["NAL"][r["id"]]) for r in rr["rubros"] if r["id"] != "GEN"),
                    key=lambda f: -f["mensual"])
    regiones = sorted((fila(r["nombre"], rr["series"][r["id"]]["GEN"]) for r in rr["regiones"] if r["id"] != "NAL"),
                      key=lambda f: -f["mensual"])
    total = dict(general, nombre="Total nacional")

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
                f'<th scope="col">En {anio(u)}</th><th scope="col">12 meses</th></tr></thead><tbody>{cuerpo}</tbody></table></div>')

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
                   f'<span class="m">{MESES[mes(i) - 1][:3]}<br>{anio(i) % 100:02d}</span></li>')

    historia = ""
    for a in reversed(s["anual"]):
        celdas = ""
        for m in range(1, 13):
            i = idx(a["anio"], m)
            celdas += (f'<td{" class=\"ultimo\"" if i == u else ""}>{num(var(v, i, i - 1))}</td>' if i <= u else "<td>–</td>")
        historia += f'<tr><th scope="row">{a["anio"]}</th>{celdas}<td>{num(a["pct"])}</td></tr>'
    parcial = s["anual"][-1]["parcial"]
    nota_parcial = f" El total de {anio(u)} es parcial: enero a {mes_u}." if parcial and mes(u) > 1 else (
        f" El total de {anio(u)} incluye solo enero." if parcial else "")

    titulo = f"Inflación de {actual}: {pct(mensual)}, último dato del INDEC"
    desc = (f"La inflación de {actual} fue de {pct(mensual)} mensual y {pct(s['interanual'])} interanual, según el INDEC. "
            f"Datos por rubro y región, serie desde 2017 y fecha del próximo informe.")
    ruta = "/inflacion-mensual/"
    jsonld = {"@context": "https://schema.org", "@graph": [
        {"@type": "WebPage", "@id": SITIO + ruta + "#pagina", "url": SITIO + ruta, "name": titulo, "description": desc,
         "inLanguage": "es-AR", "dateModified": actualizado.isoformat(), "isPartOf": {"@id": SITIO + "/#sitio"},
         "breadcrumb": {"@id": SITIO + ruta + "#migas"}, "about": {"@type": "Thing", "name": "Inflación en Argentina"}},
        {"@type": "BreadcrumbList", "@id": SITIO + ruta + "#migas", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Inicio", "item": SITIO + "/"},
            {"@type": "ListItem", "position": 2, "name": "Inflación mensual", "item": SITIO + ruta}]}]}
    cuerpo = f"""<div class="cont">
<nav class="migas" aria-label="Ruta"><ol><li><a href="/">Inicio</a></li><li aria-current="page">Inflación mensual</li></ol></nav>
<div class="cabecera-calc">
<h1>Inflación mensual en Argentina</h1>
<p>El último dato del Índice de Precios al Consumidor (IPC): {actual}. Datos actualizados el {actualizado.strftime("%d/%m/%Y")}.</p>
</div>
<section class="dato" aria-label="Último dato">
<div><p class="rot">Inflación de {actual}</p><p class="cifra-mes">{pct(mensual)}</p></div>
<div><p class="comp">{comparacion}</p><p class="prox">{prox_html}</p></div>
</section>
<dl class="cifras">
<div class="cifra"><dt>{rotulo_acum}</dt><dd>{pct(general["acum"])}</dd></div>
<div class="cifra"><dt>Últimos 12 meses (interanual)</dt><dd>{pct(general["interanual"])}</dd></div>
</dl>
<div class="acciones"><a class="boton" href="/inflacion-acumulada/">Calcular la inflación entre dos fechas</a></div>
</div>

<section class="seccion" aria-labelledby="t-meses">
<div class="cont">
<h2 id="t-meses">Inflación mes a mes</h2>
<p style="margin-bottom:1rem">Variación de los precios respecto del mes anterior, en %, de {nombre(u - 12)} a {actual}.</p>
<ul class="barras-mes">{barras}</ul>
<p class="fuente">Fuente: INDEC, IPC nacional, nivel general.</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-rubro" style="padding-top:0">
<div class="cont">
<h2 id="t-rubro">Inflación de {actual} por rubro</h2>
<p style="margin-bottom:1rem;max-width:46rem">{e(frase_extremos(rubros, "Todos los rubros"))}</p>
{tabla("Variación de precios por rubro, total nacional", "Rubro", rubros, general)}
<p class="fuente">Las dos primeras columnas son la variación mensual de {mes_u} y de {mes_p}. «En {anio(u)}» es la variación acumulada desde diciembre de {anio(u) - 1}; «12 meses», la interanual. Fuente: INDEC, IPC por división.</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-region" style="padding-top:0">
<div class="cont">
<h2 id="t-region">Inflación de {actual} por región</h2>
<p style="margin-bottom:1rem;max-width:46rem">{e(frase_extremos(regiones, "Todas las regiones"))} GBA es el Gran Buenos Aires.</p>
{tabla("Variación de precios por región, nivel general", "Región", regiones, total)}
<p class="fuente">Fuente: INDEC, IPC por región. Para ver un rubro en una región, usá la <a href="/inflacion-acumulada/">calculadora</a>.</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-hist" style="padding-top:0">
<div class="cont">
<h2 id="t-hist">Inflación mensual desde 2017</h2>
<p class="desliza">Deslizá la tabla hacia la izquierda para ver todos los meses.</p>
<div class="tabla-caja t-hist" tabindex="0" role="region" aria-labelledby="t-hist"><table><caption>Variación mensual del IPC nacional, en %</caption><thead><tr><th scope="col">Año</th>{"".join(f'<th scope="col">{m[:3].capitalize()}</th>' for m in MESES)}<th scope="col">Total</th></tr></thead><tbody>{historia}</tbody></table></div>
<p class="fuente">El total del año compara diciembre con diciembre del año anterior; no es la suma de los meses.{nota_parcial} Fuente: INDEC, IPC nacional, nivel general.</p>
</div>
</section>

<section class="seccion" aria-labelledby="t-lectura" style="padding-top:0">
<div class="cont angosto prosa">
<h2 id="t-lectura">Cómo leer estas cifras</h2>
<ul>
<li><strong>Mensual:</strong> compara los precios de un mes con los del mes anterior. En {actual} {movio(mensual)}.</li>
<li><strong>Acumulada del año:</strong> compara con diciembre del año anterior.</li>
<li><strong>Interanual:</strong> compara con el mismo mes del año anterior.</li>
</ul>
<h2 id="t-fuentes">Fuentes y método</h2>
<p>INDEC, <em>Índice de precios al consumidor (IPC)</em>, base diciembre de 2016 = 100: <a href="https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-31" rel="noopener">indec.gob.ar</a> y <a href="https://datos.gob.ar/series/" rel="noopener">datos.gob.ar/series</a>. Los porcentajes se calculan con el índice y pueden diferir en una décima de los que publica el INDEC, por redondeo. Datos actualizados el {actualizado.strftime("%d/%m/%Y")}; se pueden bajar en <a href="/datos/ipc-rubros-regiones.json">formato JSON</a>.</p>
<p>Página independiente de Siches Labs: no es oficial y no representa al INDEC ni a ningún otro organismo público.</p>
</div>
</section>
"""
    return pagina(ruta=ruta, titulo=titulo, descripcion=desc, cuerpo=cuerpo, actual=ruta, jsonld=jsonld,
                  extra_head=f"<style>{css_min(CSS_MENSUAL)}</style>")


# ---------- portada ----------
def pagina_inicio(s):
    u = s["u"]
    titulo = "Siches Labs · Apps simples y útiles, hechas en Argentina"
    desc = ("Siches Labs crea aplicaciones simples y útiles para Android y la web. Probá gratis la calculadora "
            "de inflación acumulada con datos oficiales del INDEC.")
    jsonld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Organization", "@id": SITIO + "/#organizacion", "name": "Siches Labs", "url": SITIO + "/",
         "logo": SITIO + "/recursos/img/icono-512.png", "email": CORREO,
         "areaServed": {"@type": "Country", "name": "Argentina"}},
        {"@type": "WebSite", "@id": SITIO + "/#sitio", "url": SITIO + "/", "name": "Siches Labs",
         "inLanguage": "es-AR", "publisher": {"@id": SITIO + "/#organizacion"}}]}
    cuerpo = f"""<section class="heroe">
<div class="cont">
<div>
<h1>Apps simples y útiles, hechas en Argentina</h1>
<p>En Siches Labs creamos herramientas claras para resolver cosas de todos los días, con datos oficiales y sin vueltas. Gratis y sin registrarte.</p>
<div class="acciones"><a class="boton" href="/inflacion-acumulada/">Calcular la inflación acumulada</a><a class="boton sec" href="#apps">Ver nuestras apps</a></div>
</div>
<div class="destello">{SIMBOLO.format(id="dst-heroe")}</div>
</div>
</section>

<section class="seccion" id="apps" aria-labelledby="t-apps">
<div class="cont">
<h2 id="t-apps">Nuestras apps</h2>
<div class="tarjetas">
<article class="tarjeta">
<span class="etiqueta web">Disponible en la web</span>
<h3>Calculadora de inflación acumulada</h3>
<p>Calculá cuánto subieron los precios entre dos meses con el IPC del INDEC, por región y rubro, y compará con el dólar oficial. Datos hasta {nombre(u)}.</p>
<a class="boton" href="/inflacion-acumulada/">Usar la calculadora</a>
<p><a href="/inflacion-mensual/">Inflación de {nombre(u)}, por rubro y región</a></p>
</article>
<article class="tarjeta">
<span class="etiqueta">Próximamente en Google Play</span>
<h3>Inflación acumulada para Android</h3>
<p>La misma calculadora en tu teléfono, con los datos guardados para usarla sin conexión y actualización automática.</p>
</article>
<article class="tarjeta">
<span class="etiqueta web">Disponible en la web</span>
<h3>Cronosimple</h3>
<p>Armá cronogramas Gantt fáciles: tareas con vínculos, calendario laboral con feriados, ruta crítica e informes. Funciona en el navegador, sin instalar nada, en Windows, Mac, Linux y Chromebook. En el celular podés abrir, consultar y compartir tus cronogramas; para crearlos o editarlos, usá la computadora.</p>
<a class="boton" href="/cronosimple/">Abrir Cronosimple</a>
</article>
</div>
</div>
</section>

<section class="seccion" aria-labelledby="t-como" style="background:#fff;border-top:1px solid #E2DEEA;border-bottom:1px solid #E2DEEA">
<div class="cont">
<h2 id="t-como">Cómo trabajamos</h2>
<div class="tarjetas">
<div class="tarjeta"><h3>Datos oficiales</h3><p>Usamos fuentes públicas y documentadas, como el INDEC y el Banco Central, y decimos siempre de dónde sale cada número.</p></div>
<div class="tarjeta"><h3>Tu información es tuya</h3><p>Nuestras apps no piden cuentas ni recopilan datos personales. Los cálculos se hacen en tu dispositivo.</p></div>
<div class="tarjeta"><h3>Simples de usar</h3><p>Pantallas claras, pensadas para resolver una cosa bien y rápido, en el celular o en la computadora.</p></div>
</div>
</div>
</section>

<section class="seccion" id="contacto" aria-labelledby="t-contacto">
<div class="cont prosa">
<h2 id="t-contacto">Contacto</h2>
<p>Para consultas, sugerencias o soporte, escribinos a <a href="mailto:{CORREO}">{CORREO}</a>.</p>
</div>
</section>
"""
    return pagina(ruta="/", titulo=titulo, descripcion=desc, cuerpo=cuerpo, actual="/", jsonld=jsonld)


def pagina_privacidad():
    cuerpo = f"""<div class="cont angosto prosa" style="padding-top:2.5rem">
<h1>Política de privacidad</h1>
<p class="fecha">Última actualización: 22/12/2026</p>
<p>Esta política explica cómo tratan la información el sitio sicheslabs.com y las aplicaciones para Android publicadas por Siches Labs en Google Play. Si una aplicación necesita reglas distintas, tiene su propia sección más abajo.</p>
<h2>1. Información que recopilamos</h2>
<p>Nuestras aplicaciones no piden que crees una cuenta y no recopilan datos personales, como nombre, correo electrónico, ubicación, contactos, fotos o identificadores del dispositivo. Los datos que generás al usar una aplicación se guardan solo en tu teléfono.</p>
<h2>2. Publicidad y análisis</h2>
<p>Nuestras aplicaciones no muestran publicidad ni usan herramientas de análisis o seguimiento de terceros. Si eso cambia, vamos a actualizar esta política antes de publicar la nueva versión.</p>
<h2>3. Sitio web</h2>
<p>El sitio sicheslabs.com no usa cookies. La calculadora de inflación hace las cuentas en tu navegador: los montos y las fechas que elegís no se envían a ningún servidor.</p>
<p>Cronosimple, el editor de cronogramas, guarda una copia de tu cronograma solo en tu navegador, para que no pierdas el trabajo si cerrás la página, y guarda la app para que funcione sin conexión. Esa información no se envía a ningún servidor y podés borrarla desde la configuración de tu navegador. El conteo de visitas no incluye el nombre de tus archivos ni datos de tus cronogramas.</p>
<p>Las versiones de prueba de nuestras apps, publicadas en siches.net.ar, cuentan visitas de la misma forma, también sin cookies. En el juego Aura, la imagen de la cámara se procesa en tu dispositivo y no se envía.</p>
<p>Para saber cuántas personas visitan el sitio y cómo se usa la calculadora, usamos GoatCounter, un servicio de estadísticas que funciona sin cookies. Por cada página vista recibe la dirección de la página, el sitio desde el que llegaste, el navegador, el sistema operativo, el idioma, el ancho de la pantalla y el país aproximado, que deduce de la dirección IP. En la calculadora también cuenta, de forma anónima, qué opciones se usan: si se hizo un cálculo, qué región y rubro se eligieron, si se comparó con el dólar mayorista o minorista, si se comparó con un valor propio (sin el valor), si se abrió o imprimió el informe y si se compartió el enlace. GoatCounter no guarda la dirección IP ni identificadores de tu dispositivo y solo conserva totales agregados, que no permiten identificarte. Sus servidores están en la Unión Europea y su tratamiento se rige por la <a href="https://www.goatcounter.com/help/privacy">política de privacidad de GoatCounter</a>. Si tu navegador bloquea estas estadísticas, el sitio funciona igual.</p>
<p>El sitio está alojado en GitHub Pages, que puede registrar datos técnicos de las visitas (como la dirección IP) por motivos de seguridad, según la <a href="https://docs.github.com/es/site-policy/privacy-policies/github-general-privacy-statement">declaración de privacidad de GitHub</a>.</p>
<h2>4. Datos que procesa Google Play</h2>
<p>Al descargar una aplicación desde Google Play, Google puede tratar datos según su propia política de privacidad, disponible en <a href="https://policies.google.com/privacy">policies.google.com/privacy</a>. Siches Labs no controla ese tratamiento.</p>
<h2>5. Menores de edad</h2>
<p>Nuestras aplicaciones no están dirigidas especialmente a menores de 13 años y no recopilan datos de ninguna persona.</p>
<h2>6. Cambios en esta política</h2>
<p>Si modificamos esta política, vamos a publicar la nueva versión en esta página con la fecha de actualización.</p>
<h2>7. Contacto</h2>
<p>Si tenés preguntas sobre esta política, escribinos a <a href="mailto:{CORREO}">{CORREO}</a>.</p>
<h2 id="inflacion-acumulada">Aplicación «Inflación acumulada»</h2>
<p>Inflación acumulada descarga al abrirse y una vez por día un archivo público con los datos del INDEC y del BCRA desde sicheslabs.com, alojado en GitHub Pages. La descarga no envía datos tuyos. Como en toda conexión a internet, el servidor recibe la dirección IP del teléfono, y GitHub puede registrarla por seguridad según su propia política de privacidad.</p>
</div>
"""
    return pagina(ruta="/politica-de-privacidad.html", titulo="Política de privacidad · Siches Labs",
                  descripcion="Cómo tratan la información el sitio y las aplicaciones de Siches Labs.",
                  cuerpo=cuerpo, actual="/politica-de-privacidad.html")


def pagina_404():
    cuerpo = """<div class="cont angosto prosa" style="padding:4rem 1.25rem">
<h1>No encontramos esta página</h1>
<p>Puede que la dirección esté mal escrita o que la página se haya movido.</p>
<div class="acciones"><a class="boton" href="/inflacion-acumulada/">Ir a la calculadora de inflación</a><a class="boton sec" style="color:#4B3F72" href="/">Ir al inicio</a></div>
</div>
"""
    return pagina(ruta="/404.html", titulo="Página no encontrada · Siches Labs",
                  descripcion="La página que buscás no existe.", cuerpo=cuerpo, actual="", indexable=False)


def sitemap(fecha_datos):
    urls = [("/", fecha_datos), ("/inflacion-acumulada/", fecha_datos),
            ("/inflacion-mensual/", fecha_datos), ("/cronosimple/", dt.date(2026, 12, 23)),
            ("/politica-de-privacidad.html", dt.date(2026, 12, 22))]
    filas = "".join(f"<url><loc>{SITIO}{p}</loc><lastmod>{f.isoformat()}</lastmod></url>" for p, f in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{filas}</urlset>\n')


def main():
    calc, rr = cargar()
    infl, actualizado, s = pagina_inflacion(calc, rr)
    escribir("inflacion-acumulada/index.html", infl)
    escribir("inflacion-mensual/index.html", pagina_mensual(rr, s, actualizado))
    escribir("index.html", pagina_inicio(s))
    escribir("politica-de-privacidad.html", pagina_privacidad())
    escribir("404.html", pagina_404())
    escribir("sitemap.xml", sitemap(actualizado))
    print(f"Sitio generado con datos hasta {nombre(s['u'])}")


if __name__ == "__main__":
    main()
