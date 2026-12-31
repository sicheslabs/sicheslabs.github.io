/**
 * Aritmética decimal exacta basada en BigInt (equivalente a java.math.BigDecimal con RoundingMode.HALF_UP).
 * Evita cualquier error de punto flotante binario (Number) en montos, coeficientes y variaciones.
 */

function pow10(n) {
  if (n <= 0) return 1n;
  return 10n ** BigInt(n);
}

function absBigInt(x) {
  return x < 0n ? -x : x;
}

/** División entera con redondeo HALF_UP (aleja de cero en exactamente .5). */
function divHalfUp(num, den) {
  if (den === 0n) throw new RangeError("División por cero en Decimal");
  const signo = (num < 0n) !== (den < 0n) ? -1n : 1n;
  const a = absBigInt(num);
  const b = absBigInt(den);
  const q = a / b;
  const r = a % b;
  const redondeado = r * 2n >= b ? q + 1n : q;
  return signo * redondeado;
}

export class Decimal {
  /**
   * @param {bigint} unscaled Valor entero escalado
   * @param {number} scale Cantidad de decimales (>= 0)
   */
  constructor(unscaled, scale = 0) {
    if (typeof unscaled !== "bigint") throw new TypeError("unscaled debe ser BigInt");
    if (!Number.isInteger(scale) || scale < 0) throw new RangeError("scale debe ser entero >= 0");
    this.unscaled = unscaled;
    this.scale = scale;
  }

  static ZERO = new Decimal(0n, 0);
  static ONE = new Decimal(1n, 0);
  static HUNDRED = new Decimal(100n, 0);

  static fromInt(n) {
    return new Decimal(BigInt(n), 0);
  }

  static parse(input) {
    if (input instanceof Decimal) return input;
    const raw = String(input).trim();
    const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
    if (!m) throw new Error(`Número decimal inválido: "${raw}"`);
    const signo = m[1] === "-" ? -1n : 1n;
    const ent = m[2];
    const frac = m[3] || "";
    const exp = m[4] ? parseInt(m[4], 10) : 0;

    let digits = BigInt(ent + frac);
    let scale = frac.length - exp;
    if (scale < 0) {
      digits *= pow10(-scale);
      scale = 0;
    }
    return new Decimal(signo * digits, scale);
  }

  sign() {
    if (this.unscaled > 0n) return 1;
    if (this.unscaled < 0n) return -1;
    return 0;
  }

  isZero() {
    return this.unscaled === 0n;
  }

  isPositive() {
    return this.unscaled > 0n;
  }

  isNegative() {
    return this.unscaled < 0n;
  }

  abs() {
    return this.unscaled < 0n ? new Decimal(-this.unscaled, this.scale) : this;
  }

  neg() {
    return new Decimal(-this.unscaled, this.scale);
  }

  /** Cambia la escala aplicando RoundingMode.HALF_UP si se reducen decimales. */
  setScale(newScale) {
    if (newScale === this.scale) return this;
    if (newScale > this.scale) {
      return new Decimal(this.unscaled * pow10(newScale - this.scale), newScale);
    }
    const factor = pow10(this.scale - newScale);
    return new Decimal(divHalfUp(this.unscaled, factor), newScale);
  }

  cmp(other) {
    const o = Decimal.parse(other);
    const maxScale = Math.max(this.scale, o.scale);
    const a = this.unscaled * pow10(maxScale - this.scale);
    const b = o.unscaled * pow10(maxScale - o.scale);
    if (a > b) return 1;
    if (a < b) return -1;
    return 0;
  }

  equalsValue(other) {
    return this.cmp(other) === 0;
  }

  add(other) {
    const o = Decimal.parse(other);
    const maxScale = Math.max(this.scale, o.scale);
    const a = this.unscaled * pow10(maxScale - this.scale);
    const b = o.unscaled * pow10(maxScale - o.scale);
    return new Decimal(a + b, maxScale);
  }

  sub(other) {
    const o = Decimal.parse(other);
    const maxScale = Math.max(this.scale, o.scale);
    const a = this.unscaled * pow10(maxScale - this.scale);
    const b = o.unscaled * pow10(maxScale - o.scale);
    return new Decimal(a - b, maxScale);
  }

  mul(other) {
    const o = Decimal.parse(other);
    return new Decimal(this.unscaled * o.unscaled, this.scale + o.scale);
  }

  /** Divide this / other con escala exacta [scale] usando RoundingMode.HALF_UP. */
  div(other, scale) {
    const o = Decimal.parse(other);
    if (o.isZero()) throw new RangeError("División por cero en Decimal");
    const shift = scale - this.scale + o.scale;
    let num = this.unscaled;
    let den = o.unscaled;
    if (shift >= 0) {
      num *= pow10(shift);
    } else {
      den *= pow10(-shift);
    }
    return new Decimal(divHalfUp(num, den), scale);
  }

  toFixedString(scale = this.scale) {
    const d = this.setScale(scale);
    const neg = d.unscaled < 0n;
    const absStr = absBigInt(d.unscaled).toString();
    if (scale === 0) return (neg ? "-" : "") + absStr;
    const padded = absStr.padStart(scale + 1, "0");
    const ent = padded.slice(0, padded.length - scale);
    const frac = padded.slice(padded.length - scale);
    return `${neg ? "-" : ""}${ent}.${frac}`;
  }

  toPlainString() {
    return this.toFixedString(this.scale);
  }

  stripTrailingZeros() {
    if (this.unscaled === 0n) return Decimal.ZERO;
    let u = this.unscaled;
    let s = this.scale;
    while (s > 0 && u % 10n === 0n) {
      u /= 10n;
      s -= 1;
    }
    return new Decimal(u, s);
  }

  /** Solo para coordenadas visuales de gráficos; nunca usar para liquidar montos finales. */
  toNumber() {
    return Number(this.toPlainString());
  }
}
