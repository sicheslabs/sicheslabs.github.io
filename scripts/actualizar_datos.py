#!/usr/bin/env python3
"""Actualiza datos/calculadora-inflacion.json con fuentes oficiales.

- Inflación: IPC nacional del INDEC, nivel general, base dic 2016 = 100,
  vía API de Series de Tiempo de datos.gob.ar (serie 148.3_INIVELNAL_DICI_M_26).
- Dólar: tipo de cambio de referencia del BCRA (Comunicación A 3500, mayorista),
  promedio mensual de valores diarios. Historia: datos.gob.ar (serie
  168.1_T_CAMBI500_D_0_0_17); meses recientes: API de Estadísticas Cambiarias del BCRA.

Solo usa la biblioteca estándar. Si algo no cierra, termina con error y no toca el archivo.
"""
import datetime as dt
import json
import os
import sys
import urllib.request

DESDE = "2016-12"
SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "datos", "calculadora-inflacion.json")
URL_IPC = "https://apis.datos.gob.ar/series/api/series/?ids=148.3_INIVELNAL_DICI_M_26&limit=1000&format=json"
URL_USD_HIST = ("https://apis.datos.gob.ar/series/api/series/?ids=168.1_T_CAMBI500_D_0_0_17"
                "&collapse=month&collapse_aggregation=avg&start_date=2016-12-01&limit=1000&format=json")
URL_BCRA = ("https://api.bcra.gob.ar/estadisticascambiarias/v1.0/Cotizaciones/USD"
            "?fechadesde={d}&fechahasta={h}&limit=1000&offset={o}")
CABECERAS = {"User-Agent": "actualizador-datos/1.0", "Accept": "application/json"}


def bajar(url):
    req = urllib.request.Request(url, headers=CABECERAS)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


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


def armar(ipc_vals, usd_vals, parcial, anterior, ahora):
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
    if anterior:
        for k in ("ipc", "dolar"):
            if len(datos[k]["valores"]) < len(anterior[k]["valores"]):
                raise SystemExit(f"{k}: la serie nueva es más corta que la publicada; no se actualiza")
        if all(datos[k] == anterior[k] for k in ("ipc", "dolar")):
            datos["actualizado"] = anterior["actualizado"]
    return datos


def main():
    hoy = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).date()
    ahora = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    anterior = None
    if os.path.exists(SALIDA):
        with open(SALIDA, encoding="utf-8") as f:
            anterior = json.load(f)
    ipc_vals = ipc(bajar(URL_IPC))
    usd_vals, parcial = dolar(bajar(URL_USD_HIST), bcra(hoy), hoy)
    datos = armar(ipc_vals, usd_vals, parcial, anterior, ahora)
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    with open(SALIDA, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"IPC: {len(ipc_vals)} meses; dólar: {len(usd_vals)} meses (último parcial: {parcial})")


if __name__ == "__main__":
    main()
