/**
 * Lector liviano y 100% offline de archivos Excel (.xlsx / OOXML) sin dependencias ni CDNs.
 * Funciona en navegadores modernos (Safari iOS 16.4+, Chrome, Firefox) y Node.js 18+ usando
 * DecompressionStream("deflate-raw") sobre el contenedor ZIP estándar.
 */

const textDecoder = new TextDecoder("utf-8");

function readUint16LE(bytes, off) {
  return bytes[off] | (bytes[off + 1] << 8);
}

function readUint32LE(bytes, off) {
  return (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0;
}

async function inflateRaw(compressedBytes) {
  if (typeof DecompressionStream === "function") {
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const res = new Response(ds.readable);
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }
  throw new Error("Este navegador no soporta DecompressionStream para leer archivos .xlsx. Probá exportar a .csv.");
}

/** Lee las entradas del Central Directory de un ZIP y devuelve un mapa nombre -> función extractora. */
function leerIndiceZip(bytes) {
  // Buscar firma End of Central Directory (0x06054b50) desde el final (máximo comentario 64 KB)
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readUint32LE(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error("El archivo no es un .xlsx válido (firma ZIP no encontrada).");
  }

  const totalEntradas = readUint16LE(bytes, eocd + 10);
  const cdOffset = readUint32LE(bytes, eocd + 16);
  const entradas = new Map();

  let ptr = cdOffset;
  for (let n = 0; n < totalEntradas && ptr + 46 <= bytes.length; n++) {
    if (readUint32LE(bytes, ptr) !== 0x02014b50) break;
    const metodo = readUint16LE(bytes, ptr + 10);
    const compSize = readUint32LE(bytes, ptr + 20);
    const nameLen = readUint16LE(bytes, ptr + 28);
    const extraLen = readUint16LE(bytes, ptr + 30);
    const commentLen = readUint16LE(bytes, ptr + 32);
    const localOffset = readUint32LE(bytes, ptr + 42);
    const nombre = textDecoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

    entradas.set(nombre, { metodo, compSize, localOffset });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entradas;
}

async function extraerTextoZip(bytes, entradas, ruta) {
  const info = entradas.get(ruta);
  if (!info) return null;
  const off = info.localOffset;
  if (readUint32LE(bytes, off) !== 0x04034b50) {
    throw new Error(`Entrada ZIP inválida para ${ruta}.`);
  }
  const nameLen = readUint16LE(bytes, off + 26);
  const extraLen = readUint16LE(bytes, off + 28);
  const dataStart = off + 30 + nameLen + extraLen;
  const slice = bytes.subarray(dataStart, dataStart + info.compSize);

  let raw;
  if (info.metodo === 0) {
    raw = slice;
  } else if (info.metodo === 8) {
    raw = await inflateRaw(slice);
  } else {
    throw new Error(`Método de compresión ZIP no soportado (${info.metodo}).`);
  }
  return textDecoder.decode(raw);
}

function decodificarXml(texto) {
  return String(texto ?? "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function colLetrasAIndice(letras) {
  let idx = 0;
  for (let i = 0; i < letras.length; i++) {
    idx = idx * 26 + (letras.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parsearSharedStrings(xml) {
  if (!xml) return [];
  const lista = [];
  const reSi = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const reT = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = reSi.exec(xml)) !== null) {
    let texto = "";
    let mt;
    reT.lastIndex = 0;
    while ((mt = reT.exec(m[1])) !== null) {
      texto += decodificarXml(mt[1]);
    }
    lista.push(texto);
  }
  return lista;
}

function resolverRutaPrimeraHoja(workbookXml, relsXml, entradas) {
  if (workbookXml && relsXml) {
    const mSheet = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbookXml);
    if (mSheet) {
      const rid = mSheet[1];
      const reRel = /<Relationship\b[^>]*>/g;
      let mr;
      while ((mr = reRel.exec(relsXml)) !== null) {
        const tag = mr[0];
        const mId = /\bId="([^"]+)"/.exec(tag);
        const mTarget = /\bTarget="([^"]+)"/.exec(tag);
        if (mId && mTarget && mId[1] === rid) {
          let target = mTarget[1].replace(/^\/+/, "");
          if (!target.startsWith("xl/")) target = `xl/${target}`;
          if (entradas.has(target)) return target;
        }
      }
    }
  }
  if (entradas.has("xl/worksheets/sheet1.xml")) return "xl/worksheets/sheet1.xml";
  for (const k of entradas.keys()) {
    if (k.startsWith("xl/worksheets/sheet") && k.endsWith(".xml")) return k;
  }
  return null;
}

function parsearHojaXml(sheetXml, sharedStrings) {
  const filas = [];
  const reRow = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  const reCell = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let mr;
  let filaSec = 0;

  while ((mr = reRow.exec(sheetXml)) !== null) {
    filaSec += 1;
    const rowAttrs = mr[1];
    const rowInner = mr[2];
    const mRowNum = /\br="(\d+)"/.exec(rowAttrs);
    const filaExcel = mRowNum ? parseInt(mRowNum[1], 10) : filaSec;

    const celdas = [];
    let colAuto = 0;
    let mc;
    reCell.lastIndex = 0;

    while ((mc = reCell.exec(rowInner)) !== null) {
      const attrs = mc[1];
      const inner = mc[2] || "";
      const mRef = /\br="([A-Z]+)\d+"/.exec(attrs);
      const colIdx = mRef ? colLetrasAIndice(mRef[1]) : colAuto;
      colAuto = colIdx + 1;

      const mTipo = /\bt="([^"]+)"/.exec(attrs);
      const tipo = mTipo ? mTipo[1] : "n";

      let valor = "";
      if (tipo === "inlineStr") {
        const reT = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let mt;
        while ((mt = reT.exec(inner)) !== null) {
          valor += decodificarXml(mt[1]);
        }
      } else {
        const mV = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        if (mV) {
          const bruto = decodificarXml(mV[1]);
          if (tipo === "s") {
            const sIdx = parseInt(bruto, 10);
            valor = Number.isInteger(sIdx) && sharedStrings[sIdx] != null ? sharedStrings[sIdx] : "";
          } else if (tipo === "b") {
            valor = bruto === "1" ? "TRUE" : "FALSE";
          } else {
            // En un número de Excel el punto siempre es decimal: «166.667» no es 166 mil.
            valor = /^\d{1,3}\.\d{3}$/.test(bruto) ? `${bruto}0` : bruto;
          }
        }
      }

      while (celdas.length <= colIdx) celdas.push("");
      celdas[colIdx] = valor;
    }

    filas.push({ fila: filaExcel, celdas });
  }
  return filas;
}

/**
 * Lee la primera hoja de un archivo `.xlsx` y devuelve `[{ fila, celdas: string[] }]`.
 * @param {ArrayBuffer | Uint8Array} input
 */
export async function leerPrimeraHojaXlsx(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const entradas = leerIndiceZip(bytes);
  const workbookXml = await extraerTextoZip(bytes, entradas, "xl/workbook.xml");
  const relsXml = await extraerTextoZip(bytes, entradas, "xl/_rels/workbook.xml.rels");
  const sharedXml = await extraerTextoZip(bytes, entradas, "xl/sharedStrings.xml");
  const rutaHoja = resolverRutaPrimeraHoja(workbookXml, relsXml, entradas);

  if (!rutaHoja) {
    throw new Error("No se encontró ninguna hoja en el archivo .xlsx.");
  }

  const sheetXml = await extraerTextoZip(bytes, entradas, rutaHoja);
  if (!sheetXml) {
    throw new Error("No se pudo leer la primera hoja del archivo .xlsx.");
  }

  const sharedStrings = parsearSharedStrings(sharedXml);
  return parsearHojaXml(sheetXml, sharedStrings);
}
