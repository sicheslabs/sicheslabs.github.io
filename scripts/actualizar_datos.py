#!/usr/bin/env python3
"""Actualiza datos/calculadora-inflacion.json con fuentes oficiales.

- Inflación: IPC nacional del INDEC, nivel general, base dic 2016 = 100,
  vía API de Series de Tiempo de datos.gob.ar (serie 148.3_INIVELNAL_DICI_M_26).
- Dólar: tipo de cambio de referencia del BCRA (Comunicación A 3500, mayorista),
  promedio mensual de valores diarios. Historia: datos.gob.ar (serie
  168.1_T_CAMBI500_D_0_0_17); meses recientes: API de Estadísticas Cambiarias del BCRA.
- Dólar minorista: tipo de cambio minorista del BCRA (promedio vendedor de las entidades,
  Comunicación B 9791), variable 4 de la API de Principales Variables v4.0, promedio mensual.

- Complemento: si el INDEC ya publicó un mes que datos.gob.ar todavía no tiene, se toma de la
  planilla oficial del INDEC (serie_ipc_divisiones.csv), siempre que los meses anteriores
  coincidan con los de datos.gob.ar. Si esa planilla falla, se sigue solo con datos.gob.ar.

Solo usa la biblioteca estándar. Si algo no cierra, termina con error y no toca el archivo.
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.request

DESDE = "2016-12"
SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "datos", "calculadora-inflacion.json")
URL_IPC = "https://apis.datos.gob.ar/series/api/series/?ids=148.3_INIVELNAL_DICI_M_26&limit=1000&format=json"
URL_USD_HIST = ("https://apis.datos.gob.ar/series/api/series/?ids=168.1_T_CAMBI500_D_0_0_17"
                "&collapse=month&collapse_aggregation=avg&start_date=2016-12-01&limit=1000&format=json")
URL_BCRA = ("https://api.bcra.gob.ar/estadisticascambiarias/v1.0/Cotizaciones/USD"
            "?fechadesde={d}&fechahasta={h}&limit=1000&offset={o}")
URL_MINORISTA = ("https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/4"
                 "?desde=2016-12-01&hasta={h}&limit=3000&offset={o}")
SALIDA_RUBROS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "datos", "ipc-rubros-regiones.json")
URL_SERIES = "https://apis.datos.gob.ar/series/api/series/?ids={ids}&limit=1000&format=json&start_date=2016-12-01"
REGIONES = [("NAL", "Nacional"), ("GBA", "GBA"), ("ANA", "Pampeana"), ("NEA", "Noreste"),
            ("NOA", "Noroeste"), ("UYO", "Cuyo"), ("NIA", "Patagonia")]
# Nivel general de cada región (IPC base dic 2016, INDEC).
GENERAL = {"NAL": "148.3_INIVELNAL_DICI_M_26", "GBA": "148.3_INIVELGBA_DICI_M_21",
           "ANA": "145.3_INGPAMANA_DICI_M_15", "NEA": "145.3_INGNEANEA_DICI_M_10",
           "NOA": "145.3_INGNOANOA_DICI_M_10", "UYO": "148.3_INIVELUYO_DICI_M_22",
           "NIA": "148.3_INIVELNIA_DICI_M_27"}
# Las 12 divisiones del IPC: (código de la serie, nombre, sufijo base). El sufijo de cada
# región es la base más un desplazamiento fijo (verificado contra la API el 11/12/2026).
RUBROS = [("ALIMEN", "Alimentos y bebidas no alcohólicas", 40), ("BEBIDA", "Bebidas alcohólicas y tabaco", 34),
          ("PRENDA", "Prendas de vestir y calzado", 30),
          ("VIVIEN", "Vivienda, agua, electricidad, gas y otros combustibles", 47),
          ("EQUIPA", "Equipamiento y mantenimiento del hogar", 41), ("SALUD", "Salud", 13),
          ("TRANSP", "Transporte", 18), ("COMUNI", "Comunicación", 22), ("RECREA", "Recreación y cultura", 26),
          ("EDUCAC", "Educación", 17), ("RESTAU", "Restaurantes y hoteles", 28),
          ("BIENES", "Bienes y servicios varios", 31)]
DESPLAZAMIENTO = {"NAL": 5, "ANA": 5, "NIA": 6, "UYO": 1, "GBA": 0, "NEA": 0, "NOA": 0}
URL_INDEC_CSV = "https://www.indec.gob.ar/ftp/cuadros/economia/serie_ipc_divisiones.csv"
REGIONES_INDEC = {"Nacional": "NAL", "GBA": "GBA", "Pampeana": "ANA", "Noreste": "NEA", "Noroeste": "NOA",
                  "Cuyo": "UYO", "Patagonia": "NIA"}
TOLERANCIA_INDEC = 1e-4  # diferencia relativa máxima por redondeo (datos.gob.ar trae algunos valores con 1 decimal)
CABECERAS = {"User-Agent": "actualizador-datos/1.0", "Accept": "application/json"}


def bajar(url, intentos=4, timeout=90):
    """Descarga y decodifica JSON. Reintenta con espera creciente ante timeouts y errores de red."""
    req = urllib.request.Request(url, headers=CABECERAS)
    for n in range(1, intentos + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if n == intentos:
                raise
            espera = 10 * 2 ** (n - 1)
            print(f"Intento {n} fallido para {url} ({e}). Reintento en {espera} s.", file=sys.stderr)
            time.sleep(espera)


def mes(fecha):  # "2024-05-01" -> "2024-05"
    return fecha[:7]


def siguiente(m):
    a, b = int(m[:4]), int(m[5:7])
    return f"{a + (b == 12)}-{1 if b == 12 else b + 1:02d}"


def serie_continua(pares, nombre):
    """pares: lista ordenada de (AAAA-MM, valor). Devuelve los valores desde DESDE, sin huecos."""
    if not pares or pares[0][0] != DESDE:
        raise SystemExit(f"{nombre}: la serie no empieza en {DESDE}")
    esperado, valores = DESDE, []
    for m, v in pares:
        if m != esperado:
            raise SystemExit(f"{nombre}: falta el mes {esperado} (vino {m})")
        if v is None or not float(v) > 0:
            raise SystemExit(f"{nombre}: valor inválido en {m}: {v}")
        valores.append(float(v))
        esperado = siguiente(m)
    return valores


def ipc(resp):
    return [round(v, 4) for v in serie_continua([(mes(f), v) for f, v in resp["data"]], "IPC")]


def dolar(hist, bcra_resultados, hoy):
    por_mes = {mes(f): v for f, v in hist["data"] if v is not None}
    diarios = {}
    for r in bcra_resultados:
        det = r.get("detalle") or []
        if det and det[0].get("tipoCotizacion"):
            diarios.setdefault(mes(r["fecha"]), {})[r["fecha"][:10]] = float(det[0]["tipoCotizacion"])
    for m, d in diarios.items():  # el BCRA manda sobre los meses que cubre
        por_mes[m] = sum(d.values()) / len(d)
    tope = hoy.strftime("%Y-%m")
    pares = sorted((m, v) for m, v in por_mes.items() if DESDE <= m <= tope)
    valores = serie_continua(pares, "Dólar")
    return [round(v, 2) for v in valores], pares[-1][0] == tope


def bcra(hoy):
    desde = (hoy - dt.timedelta(days=200)).isoformat()
    out, offset = [], 0
    while True:
        r = bajar(URL_BCRA.format(d=desde, h=hoy.isoformat(), o=offset))
        res = r.get("results") or []
        out += res
        total = ((r.get("metadata") or {}).get("resultset") or {}).get("count", len(out))
        offset += len(res)
        if not res or offset >= total:
            return out


def minorista(hoy):
    """Promedio mensual del dólar minorista (BCRA, variable 4). Devuelve (valores, último mes parcial)."""
    diarios, offset = {}, 0
    while True:
        r = bajar(URL_MINORISTA.format(h=hoy.isoformat(), o=offset))
        res = r.get("results") or []
        det = res[0].get("detalle") if res else []
        det = det or []
        for x in det:
            if x.get("valor") is not None:
                diarios.setdefault(mes(x["fecha"]), {})[x["fecha"][:10]] = float(x["valor"])
        total = ((r.get("metadata") or {}).get("resultset") or {}).get("count", 0)
        offset += len(det)
        if not det or offset >= total:
            break
    tope = hoy.strftime("%Y-%m")
    pares = sorted((m, sum(d.values()) / len(d)) for m, d in diarios.items() if DESDE <= m <= tope)
    valores = serie_continua(pares, "Dólar minorista")
    return [round(v, 2) for v in valores], pares[-1][0] == tope


def armar(ipc_vals, usd_vals, parcial, anterior, ahora, min_vals=None, min_parcial=False):
    datos = {
        "version": 1,
        "actualizado": ahora,
        "ipc": {"fuente": "INDEC, IPC nacional nivel general, base dic 2016 = 100 "
                          "(datos.gob.ar, serie 148.3_INIVELNAL_DICI_M_26)",
                "desde": DESDE, "valores": ipc_vals},
        "dolar": {"fuente": "BCRA, tipo de cambio de referencia Comunicación A 3500 (mayorista), "
                            "promedio mensual",
                  "desde": DESDE, "valores": usd_vals, "ultimo_mes_parcial": parcial},
    }
    if min_vals is not None:
        datos["dolar_minorista"] = {
            "fuente": "BCRA, tipo de cambio minorista, promedio vendedor de las entidades "
                      "(Comunicación B 9791), promedio mensual",
            "desde": DESDE, "valores": min_vals, "ultimo_mes_parcial": min_parcial}
    claves = [k for k in ("ipc", "dolar", "dolar_minorista") if k in datos]
    if anterior:
        for k in claves:
            if k in anterior and len(datos[k]["valores"]) < len(anterior[k]["valores"]):
                raise SystemExit(f"{k}: la serie nueva es más corta que la publicada; no se actualiza")
        if all(datos[k] == anterior.get(k) for k in claves):
            datos["actualizado"] = anterior["actualizado"]
    return datos


def ids_rubros():
    ids = {}
    for reg, _ in REGIONES:
        ids[(reg, "GEN")] = GENERAL[reg]
        for cod, _, base in RUBROS:
            ids[(reg, cod)] = f"146.3_I{cod}{reg}_DICI_M_{base + DESPLAZAMIENTO[reg]}"
    return ids


def rubros_regiones(bajar_fn=None):
    bajar_fn = bajar_fn or bajar
    ids = ids_rubros()
    claves = list(ids)
    series = {}
    for i in range(0, len(claves), 15):
        lote = claves[i:i + 15]
        resp = bajar_fn(URL_SERIES.format(ids=",".join(ids[k] for k in lote)))
        for j, k in enumerate(lote):
            pares = [(mes(fila[0]), fila[j + 1]) for fila in resp["data"]]
            series[k] = [round(v, 4) for v in serie_continua(pares, f"IPC {k[1]} {k[0]}")]
    largo = len(series[("NAL", "GEN")])
    for k, v in series.items():  # todas las series hasta el mismo mes que el nivel general nacional
        if len(v) < largo:
            raise SystemExit(f"IPC {k[1]} {k[0]}: tiene {len(v)} meses y el nacional {largo}")
        series[k] = v[:largo]
    return {
        "fuente": "INDEC, IPC base dic 2016 = 100, por región y división (datos.gob.ar, distribuciones 145.3, 145.9 y 146.3)",
        "desde": DESDE,
        "regiones": [{"id": r, "nombre": n} for r, n in REGIONES],
        "rubros": [{"id": "GEN", "nombre": "Nivel general"}] + [{"id": c, "nombre": n} for c, n, _ in RUBROS],
        "series": {r: {"GEN": series[(r, "GEN")], **{c: series[(r, c)] for c, _, _ in RUBROS}} for r, _ in REGIONES},
    }


def leer_indec(texto):
    """Lee la planilla del INDEC. Devuelve {(región, rubro): [valores desde DESDE]} o falla con SystemExit."""
    codigos = ["GEN"] + [c for c, _, _ in RUBROS]  # 0 = nivel general; 01 a 12 = divisiones COICOP, en orden
    pares = {}
    for linea in texto.splitlines()[1:]:
        c = linea.strip().split(";")
        if len(c) < 8 or c[2] != "Nivel general y divisiones COICOP":
            continue
        reg, n = REGIONES_INDEC.get(c[7].strip()), int(c[0])
        if reg is None or not 0 <= n < len(codigos):
            raise SystemExit(f"INDEC: fila inesperada: {linea[:80]}")
        periodo = f"{c[3][:4]}-{c[3][4:6]}"
        pares.setdefault((reg, codigos[n]), []).append((periodo, float(c[4].replace(",", "."))))
    series = {k: serie_continua(sorted(v), f"INDEC {k[1]} {k[0]}") for k, v in pares.items()}
    esperadas = {(r, c) for r, _ in REGIONES for c in codigos}
    if set(series) != esperadas:
        raise SystemExit("INDEC: la planilla no trae todas las regiones y rubros")
    if len({len(v) for v in series.values()}) != 1:
        raise SystemExit("INDEC: no todas las series llegan al mismo mes")
    return series


def bajar_indec():
    req = urllib.request.Request(URL_INDEC_CSV, headers={"User-Agent": CABECERAS["User-Agent"]})
    with urllib.request.urlopen(req, timeout=60) as r:
        return leer_indec(r.read().decode("cp1252"))


def completar_con_indec(rubros, indec):
    """Agrega a todas las series los meses que el INDEC ya publicó y datos.gob.ar todavía no.

    Solo si los meses en común coinciden (con TOLERANCIA_INDEC). Devuelve cuántos meses agregó."""
    largo = len(rubros["series"]["NAL"]["GEN"])
    extra = len(indec[("NAL", "GEN")]) - largo
    if extra <= 0:
        return 0
    for (r, c), v in indec.items():
        propia = rubros["series"][r][c]
        if len(propia) != largo:
            raise SystemExit(f"IPC {c} {r}: largo distinto al del nivel general")
        for i, x in enumerate(propia):
            if abs(x - v[i]) > TOLERANCIA_INDEC * max(abs(v[i]), 1):
                raise SystemExit(f"INDEC no coincide con datos.gob.ar en IPC {c} {r}, mes {i}: {v[i]} vs {x}")
    for (r, c), v in indec.items():
        rubros["series"][r][c] = rubros["series"][r][c] + [round(x, 4) for x in v[largo:]]
    return extra


def guardar(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


def leer(ruta):
    if os.path.exists(ruta):
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    return None


def armar_rubros(nuevo, anterior, ahora):
    datos = {"version": 1, "actualizado": ahora, **nuevo}
    if anterior:
        for r in anterior["series"]:
            for c in anterior["series"][r]:
                if len(nuevo["series"].get(r, {}).get(c, [])) < len(anterior["series"][r][c]):
                    raise SystemExit(f"IPC {c} {r}: la serie nueva es más corta que la publicada; no se actualiza")
        if all(anterior.get(k) == nuevo[k] for k in nuevo):
            datos["actualizado"] = anterior["actualizado"]
    return datos


def main():
    hoy = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).date()
    ahora = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    anterior = leer(SALIDA)
    ipc_vals = ipc(bajar(URL_IPC))
    nuevos_rubros = rubros_regiones()
    if nuevos_rubros["series"]["NAL"]["GEN"] != ipc_vals:
        raise SystemExit("El IPC nacional no coincide entre las dos consultas a datos.gob.ar")
    try:
        extra = completar_con_indec(nuevos_rubros, bajar_indec())
    except (SystemExit, OSError, ValueError) as err:  # la planilla del INDEC es un complemento: si falla, se sigue
        extra = 0
        print(f"Aviso: no se usó la planilla del INDEC ({err})")
    if extra:
        ipc_vals = nuevos_rubros["series"]["NAL"]["GEN"]
        print(f"INDEC: {extra} mes(es) nuevo(s) que datos.gob.ar todavía no publica")
    try:
        usd_vals, parcial = dolar(bajar(URL_USD_HIST), bcra(hoy), hoy)
        min_vals, min_parcial = minorista(hoy)
    except (SystemExit, OSError, ValueError) as err:  # si falla el dólar, el IPC nuevo se publica igual
        if not (anterior and "dolar" in anterior and "dolar_minorista" in anterior):
            raise
        usd_vals, parcial = anterior["dolar"]["valores"], anterior["dolar"]["ultimo_mes_parcial"]
        min_vals = anterior["dolar_minorista"]["valores"]
        min_parcial = anterior["dolar_minorista"]["ultimo_mes_parcial"]
        print(f"::warning::No se actualizó el dólar y queda el dato anterior ({err})")
        if os.environ.get("GITHUB_OUTPUT"):  # la Action guarda el IPC y después termina con error, para avisar
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
                f.write("dolar_fallo=1\n")
    datos = armar(ipc_vals, usd_vals, parcial, anterior, ahora, min_vals, min_parcial)
    rubros = armar_rubros(nuevos_rubros, leer(SALIDA_RUBROS), ahora)
    guardar(SALIDA, datos)
    print(f"IPC: {len(ipc_vals)} meses; dólar: {len(usd_vals)} meses (último parcial: {parcial}); "
          f"minorista: {len(min_vals)} meses")
    guardar(SALIDA_RUBROS, rubros)
    print(f"Rubros y regiones: {sum(len(v) for v in rubros['series'].values())} series")


if __name__ == "__main__":
    main()
