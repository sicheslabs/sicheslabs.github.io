/**
 * Contenidos de ayuda en español rioplatense:
 * 1) Qué significa cada campo y concepto del contrato.
 * 2) Qué indica cada índice, cómo se construye y dónde tiene mayor uso en Argentina.
 */

export const GUIA_CAMPOS = [
  {
    id: "monto",
    titulo: "Monto total y cantidad de cuotas",
    resumen: "El monto total es el valor nominal pactado al inicio por todo el contrato (no el de una sola cuota).",
    detalle:
      "La app divide el monto total por la cantidad de cuotas y actualiza cada cuota desde la fecha base con aritmética decimal exacta (sin errores de redondeo). " +
      "Por ejemplo, si pactás $ 1.200.000 en 12 cuotas, la cuota base nominal es $ 100.000 y cada mes se multiplica por el coeficiente del índice.",
  },
  {
    id: "fechas",
    titulo: "Fecha base y Primera cuota",
    resumen: "La fecha base fija el valor inicial del índice; la primera cuota fija cuándo empieza a facturarse.",
    detalle:
      "• Fecha base: suele ser la fecha de firma o del presupuesto original. Define el denominador de la fórmula (Índice de la cuota ÷ Índice de la fecha base).\n" +
      "• Primera cuota: es el vencimiento de la cuota #1. Puede ser el mismo día que la fecha base (si la cuota 1 no lleva ajuste) o posterior (por ejemplo, al mes siguiente). Las demás cuotas se calculan sumando la periodicidad.",
  },
  {
    id: "periodicidad",
    titulo: "Periodicidad de las cuotas",
    resumen: "Define cada cuánto se factura o vence cada cuota del cronograma.",
    detalle:
      "Podés elegir Mensual (cada 1 mes), Bimestral (cada 2 meses), Trimestral (cada 3 meses) o Semestral (cada 6 meses). " +
      "Si una cuota cae el día 31 de un mes que tiene 30 o 28 días, la app la ajusta automáticamente al último día válido de ese mes.",
  },
  {
    id: "rezago",
    titulo: "Regla de rezago",
    resumen: "Define cuántos meses o días hacia atrás se consulta el índice antes de la fecha de cada cuota.",
    detalle:
      "• Último publicado: consulta el índice correspondiente a la misma fecha de la cuota. Si todavía no salió publicado, usa el último oficial disponible y marca la cuota como «Provisoria».\n" +
      "• Meses atrás (índices mensuales como IPC): el INDEC publica el dato de cada mes a mediados del mes siguiente. Usar 1 o 2 meses de rezago permite facturar a principio de mes con datos ya definitivos.\n" +
      "• Días atrás / Solo días hábiles (índices diarios como Dólar BNA): «1 día hábil atrás» toma la cotización de cierre del día hábil anterior al vencimiento. Si una fecha cae sábado, domingo o feriado, la app retrocede al último día hábil publicado.",
  },
  {
    id: "provisoria",
    titulo: "Cuotas provisorias",
    resumen: "Señala cuotas futuras o recientes cuyo índice definitivo todavía no fue publicado.",
    detalle:
      "Para que puedas proyectar cuánto vas a facturar, la app estima esas cuotas usando el último valor oficial disponible y las marca con la etiqueta PROVISORIA. " +
      "Apenas el organismo oficial publica el dato definitivo y se actualizan los índices, la cuota pasa a ser definitiva automáticamente.",
  },
  {
    id: "personalizado",
    titulo: "Cronograma personalizado y fecha baseline",
    resumen: "Usalo cuando tus cobros son por hitos con fechas y montos irregulares (obra, proyectos, Gantt o Excel).",
    detalle:
      "Podés cargar cada hito a mano o importarlo desde un JSON de Gantt o una planilla Excel/CSV. " +
      "Cada hito conserva un ID estable (incluso si dos hitos caen el mismo día). " +
      "Si activás «Aplicar índice según fecha baseline cuando exista», el índice se toma sobre la fecha original pactada (baseline) en lugar de la fecha reprogramada, y la app te muestra el desvío en días.",
  },
  {
    id: "operacion",
    titulo: "Estados por cuota, monto real y comparativa",
    resumen: "Controlá el seguimiento real de cobros y evaluá si el índice pactado te convino.",
    detalle:
      "• En el Cronograma podés marcar cada cuota como Pendiente, Facturada o Pagada, cargar el monto real facturado (viendo la diferencia contra lo calculado) y agregar una nota breve (ej. número de factura).\n" +
      "• En Comparativa la app recalcula tu mismo contrato en paralelo con índices alternativos y te muestra en pesos ($) y porcentaje (%) si ganaste o perdiste.",
  },
];

export const GUIA_ETIQUETAS = [
  {
    id: "provisoria",
    etiqueta: "PROVISORIA",
    clase: "badge-provisoria",
    categoria: "Cuota",
    significado:
      "La cuota se calculó con el último dato oficial disponible porque el índice definitivo de esa fecha todavía no fue publicado (por ejemplo, un mes futuro de IPC o una cotización diaria futura). Apenas se publique el dato oficial y actualices los índices, deja de ser provisoria y se recalcula sola.",
  },
  {
    id: "fecha-estimada",
    etiqueta: "Fecha estimada",
    clase: "badge-estimada",
    categoria: "Hito",
    significado:
      "Indica que la fecha programada del hito es tentativa (marcada en el Gantt o en el Excel/CSV). Es independiente de PROVISORIA: un hito puede tener fecha estimada pero ya contar con índice definitivo, o al revés.",
  },
  {
    id: "pendiente",
    etiqueta: "Pendiente",
    clase: "badge-pendiente",
    categoria: "Cuota",
    significado:
      "Cuota programada que todavía no fue marcada como facturada ni pagada y ya cuenta con índice definitivo (o está dentro del calendario por vencer).",
  },
  {
    id: "facturada",
    etiqueta: "Facturada",
    clase: "badge-facturada",
    categoria: "Cuota",
    significado:
      "Cuota que marcaste manualmente como ya facturada/emitida, pero todavía pendiente de cobro.",
  },
  {
    id: "pagada",
    etiqueta: "Pagada",
    clase: "badge-pagada",
    categoria: "Cuota",
    significado:
      "Cuota ya cobrada o cumplida (porque la marcaste como Pagada, cargaste su monto real o ya pasó su fecha de vencimiento).",
  },
  {
    id: "vigente",
    etiqueta: "Vigente",
    clase: "badge-vigente",
    categoria: "Contrato",
    significado:
      "Contrato activo que todavía tiene cuotas pendientes o futuras por facturar.",
  },
  {
    id: "finalizado",
    etiqueta: "Finalizado",
    clase: "badge-finalizado",
    categoria: "Contrato",
    significado:
      "Todas las cuotas del contrato ya se pagaron o cumplieron su fecha de vencimiento.",
  },
  {
    id: "archivado",
    etiqueta: "Archivado",
    clase: "badge-archivado",
    categoria: "Contrato",
    significado:
      "Contrato guardado en tu historial fuera de los vigentes. Podés consultarlo, duplicarlo o reactivarlo cuando quieras sin perder datos.",
  },
  {
    id: "gano",
    etiqueta: "Ganaste",
    clase: "badge-gano",
    categoria: "Comparativa",
    significado:
      "El índice pactado en tu contrato arrojó un monto mayor que el índice alternativo comparado (diferencia positiva a favor de quien factura).",
  },
  {
    id: "perdio",
    etiqueta: "Perdiste",
    clase: "badge-perdio",
    categoria: "Comparativa",
    significado:
      "El índice pactado arrojó un monto menor que el índice alternativo comparado (habrías facturado más usando el otro índice).",
  },
  {
    id: "empato",
    etiqueta: "Empataste",
    clase: "badge-empato",
    categoria: "Comparativa",
    significado:
      "Tanto el índice pactado como el alternativo arrojaron exactamente el mismo monto.",
  },
  {
    id: "sin-guardar",
    etiqueta: "Sin guardar",
    clase: "badge-cambios",
    categoria: "Edición",
    significado:
      "Modificaste datos en el formulario o en una cuota y todavía no tocaste el botón para guardar los cambios.",
  },
];

export const GUIA_INDICES = [
  {
    id: "ipc",
    nombre: "IPC INDEC (Índice de Precios al Consumidor)",
    frecuencia: "Mensual · Publica INDEC (vía datos.gob.ar)",
    queIndica: "Mide la evolución promedio de los precios de los bienes y servicios que consumen los hogares en todo el país (inflación minorista).",
    comoSeConstruye: "Relevamiento mensual del INDEC sobre una canasta representativa nacional (base diciembre 2016 = 100). Se publica a mediados del mes siguiente.",
    mayorUso: "Alquileres habitacionales y comerciales, contratos de servicios profesionales, abonos mensuales, honorarios y acuerdos comerciales en pesos.",
  },
  {
    id: "icl",
    nombre: "ICL (Índice para Contratos de Locación)",
    frecuencia: "Diario · Publica BCRA",
    queIndica: "Referencia diaria pensada para equilibrar la evolución de los precios con la de los ingresos formales.",
    comoSeConstruye: "Calculado y publicado diariamente por el Banco Central ponderando en partes iguales (50% y 50%) la variación del IPC (INDEC) y de los salarios registrados (RIPTE).",
    mayorUso: "Contratos de alquiler de vivienda (Ley 27.551 y renovaciones que mantienen esta referencia) y locaciones de largo plazo.",
  },
  {
    id: "uva",
    nombre: "UVA (Unidad de Valor Adquisitivo)",
    frecuencia: "Diario · Publica BCRA",
    queIndica: "Unidad de cuenta diaria que actualiza un valor en pesos siguiendo el ritmo de la inflación.",
    comoSeConstruye: "Se actualiza todos los días calendario por el BCRA mediante el coeficiente CER (basado en el IPC del INDEC). En su origen (marzo 2016), 1.000 UVA equivalían a 1 m² de construcción.",
    mayorUso: "Préstamos hipotecarios y prendarios, plazos fijos UVA, cuotas de desarrollos inmobiliarios y financiamientos a mediano o largo plazo.",
  },
  {
    id: "bna_divisa_v",
    nombre: "Dólar BNA Divisa vendedor",
    frecuencia: "Diario (días hábiles) · Publica Banco Nación",
    queIndica: "Tipo de cambio oficial vendedor para transferencias bancarias, comercio exterior y operaciones entre empresas.",
    comoSeConstruye: "Cotización de cierre publicada cada día hábil por el Banco de la Nación Argentina en su pizarra de divisas (suele ser levemente menor al dólar billete).",
    mayorUso: "Contratos de servicios corporativos y B2B, tecnología/software, alquileres comerciales/logísticos, contratos de obra y provisión con insumos dolarizados.",
  },
  {
    id: "bna_billete_v",
    nombre: "Dólar BNA Billete vendedor",
    frecuencia: "Diario (días hábiles) · Publica Banco Nación",
    queIndica: "Tipo de cambio oficial vendedor al público minorista para operaciones de billetes físicos.",
    comoSeConstruye: "Cotización diaria publicada los días hábiles bancarios por el Banco de la Nación Argentina en su pizarra de billetes.",
    mayorUso: "Acuerdos entre particulares, alquileres temporarios, compraventa de bienes y cuotas pactadas «al dólar vendedor Banco Nación».",
  },
  {
    id: "a3500",
    nombre: "Dólar Mayorista A3500 (BCRA)",
    frecuencia: "Diario (días hábiles) · Publica BCRA",
    queIndica: "Tipo de cambio de referencia oficial del mercado mayorista de cambios (Comunicación «A» 3500).",
    comoSeConstruye: "Lo calcula el Banco Central cada día hábil a partir de las cotizaciones mayoristas que releva durante la rueda cambiaria.",
    mayorUso: "Contratos comerciales B2B, operaciones de comercio exterior, acuerdos corporativos, contratos «dollar-linked» y contratos de obra o energía vinculados al dólar oficial mayorista.",
  },
  {
    id: "uvi",
    nombre: "UVI (Unidad de Vivienda)",
    frecuencia: "Diario · Publica BCRA",
    queIndica: "Unidad de cuenta diaria que sigue el costo promedio de construir un metro cuadrado de vivienda.",
    comoSeConstruye: "Publicada diariamente por el BCRA a partir de la variación del Índice del Costo de la Construcción (ICC) del INDEC (Ley 27.271).",
    mayorUso: "Planes de ahorro y financiamiento de vivienda, boletos de compraventa de pozo, desarrollos inmobiliarios y contratos de obra.",
  },
  {
    id: "cer",
    nombre: "CER (Coeficiente de Estabilización de Referencia)",
    frecuencia: "Diario · Publica BCRA",
    queIndica: "Coeficiente diario que traslada de forma continua la variación mensual de la inflación minorista.",
    comoSeConstruye: "Elaborado y publicado diariamente por el BCRA a partir de la tasa de variación mensual del IPC del INDEC con rezago técnico.",
    mayorUso: "Bonos y deuda soberana/corporativa indexada, créditos comerciales, refinanciaciones de saldos y acuerdos financieros ajustables por inflación diaria.",
  },
  {
    id: "icc",
    nombre: "ICC INDEC (Costo de la Construcción)",
    frecuencia: "Mensual · Publica INDEC",
    queIndica: "Mide la variación mensual del costo de construcción privada de edificios residenciales (Nivel General en el Gran Buenos Aires).",
    comoSeConstruye: "Relevamiento mensual del INDEC que pondera tres capítulos: Materiales, Mano de obra y Gastos generales.",
    mayorUso: "Contratos de obra, arquitectura e ingeniería, reformas, cuotas de fideicomisos y desarrollos inmobiliarios en construcción.",
  },
  {
    id: "ipim",
    nombre: "IPIM INDEC (Precios Internos al por Mayor)",
    frecuencia: "Mensual · Publica INDEC",
    queIndica: "Mide la evolución promedio de los precios de productos nacionales e importados vendidos en el mercado interno a nivel mayorista (salida de fábrica o importador).",
    comoSeConstruye: "Relevamiento mensual del INDEC sobre productos agropecuarios, mineros, manufacturados y energía eléctrica (Sistema de Índices de Precios Mayoristas).",
    mayorUso: "Contratos industriales y de manufactura, provisión de insumos y materias primas, logística, energía y acuerdos B2B mayoristas.",
  },
];
