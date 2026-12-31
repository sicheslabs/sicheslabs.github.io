#!/usr/bin/env python3
"""Suma a datos/indices-contratos.json los valores nuevos que manda n8n (Contratos al Día).

Recibe en la variable NOVEDADES un JSON {"serie": {"fecha": valor}}. Valida, une sin borrar historial y copia el
resultado a contratos/datos/, que es el respaldo que usa la app sin conexión.
"""
import datetime as dt
import json
import os
import re

RAIZ = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
ARCHIVO = os.path.join(RAIZ, "datos", "indices-contratos.json")
RESPALDO = os.path.join(RAIZ, "contratos", "datos", "indices-contratos.json")
BCRA, BNA = "Banco Central de la República Argentina (API v4.0)", "Banco de la Nación Argentina"
INDEC = "INDEC, serie publicada en indec.gob.ar"
SERIES = {
    "ipc": ("IPC INDEC", "MENSUAL", "INDEC vía datos.gob.ar (148.3_INIVELNAL_DICI_M_26)"),
    "bna_divisa_v": ("Dólar BNA Divisa vendedor", "DIARIO", BNA),
    "bna_billete_v": ("Dólar BNA Billete vendedor", "DIARIO", BNA),
    "uva": ("UVA (BCRA)", "DIARIO", BCRA),
    "icl": ("ICL (BCRA)", "DIARIO", BCRA),
    "uvi": ("UVI (BCRA)", "DIARIO", BCRA),
    "cer": ("CER (BCRA)", "DIARIO", BCRA),
    "a3500": ("Dólar Mayorista A3500 (BCRA)", "DIARIO", BCRA),
    "icc": ("ICC INDEC (Costo de la construcción)", "MENSUAL", INDEC),
    "ipim": ("IPIM INDEC (Precios mayoristas)", "MENSUAL", INDEC),
}
SALTO = 0.4  # variación máxima aceptada contra el último dato publicado


def sumar(actual, novedades, ahora):
    if not isinstance(novedades, dict) or not set(novedades) <= set(SERIES):
        raise SystemExit("Contratos: series desconocidas en las novedades")
    indices = {}
    for clave, (nombre, frecuencia, fuente) in SERIES.items():
        previos = actual["indices"].get(clave, {}).get("valores", {})
        nuevos = novedades.get(clave, {})
        for fecha, valor in nuevos.items():
            if not re.fullmatch(r"\d{4}-\d{2}" if frecuencia == "MENSUAL" else r"\d{4}-\d{2}-\d{2}", fecha):
                raise SystemExit(f"Contratos: fecha inválida en {clave}: {fecha}")
            dt.date.fromisoformat(fecha if len(fecha) == 10 else fecha + "-01")
            if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not 0 < valor < 1e9:
                raise SystemExit(f"Contratos: valor inválido en {clave} {fecha}: {valor}")
        union = dict(sorted({**previos, **nuevos}.items()))
        if not union:
            continue
        if previos and abs(union[max(union)] / previos[max(previos)] - 1) > SALTO:
            raise SystemExit(f"Contratos: salto de más de 40 % en {clave}")
        indices[clave] = {"nombre": nombre, "frecuencia": frecuencia, "fuente": fuente, "valores": union}
    if indices == actual["indices"]:
        return actual
    return {"version": 1, "actualizado": ahora, "indices": indices}


def main():
    with open(ARCHIVO, encoding="utf-8") as f:
        actual = json.load(f)
    ahora = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).isoformat(timespec="seconds")
    texto = json.dumps(sumar(actual, json.loads(os.environ["NOVEDADES"]), ahora), ensure_ascii=False,
                       separators=(",", ":")) + "\n"
    for ruta in (ARCHIVO, RESPALDO):
        if os.path.isdir(os.path.dirname(ruta)):
            with open(ruta, "w", encoding="utf-8") as f:
                f.write(texto)


if __name__ == "__main__":
    main()
