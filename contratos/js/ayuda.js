/**
 * Contenidos de ayuda en español rioplatense:
 * 1) Guía completa de uso, modalidades, importación y conceptos del contrato (con ejemplos simples).
 * 2) Significado de cada etiqueta / badge que muestra la app.
 * 3) Qué indica cada índice oficial, cómo se construye y dónde tiene mayor uso en Argentina.
 */

export const GUIA_CAMPOS = [
  {
    id: "crear-periodico",
    titulo: "Cómo crear un contrato Periódico",
    resumen: "Usalo para alquileres, abonos, honorarios o cuotas fijas que vencen siempre con la misma frecuencia (mensual, bimestral, trimestral o semestral).",
    detalle:
      "Pasos:\n" +
      "1. Tocá «+ Nuevo contrato» (arriba en la lista o el botón amarillo «+»).\n" +
      "2. Escribí el nombre y dejá seleccionado el tipo «Periódico».\n" +
      "3. Cargá el Monto total pactado (por todo el contrato, no de una sola cuota) y la Cantidad de cuotas.\n" +
      "4. Elegí la Fecha base (firma o presupuesto original), la fecha de la Primera cuota y la Periodicidad.\n" +
      "5. Seleccioná el Índice pactado (oficial o propio) y la Regla de rezago.\n" +
      "6. Elegí al menos 2 índices alternativos para comparar y tocá «Guardar contrato».\n\n" +
      "Ejemplo simple:\n" +
      "• Nombre: Alquiler oficina\n" +
      "• Monto total: $ 1.200.000 · Cantidad de cuotas: 12 (cuota base nominal: $ 100.000)\n" +
      "• Fecha base: 01/04/2026 · Primera cuota: 01/05/2026 · Periodicidad: Mensual\n" +
      "• Índice pactado: IPC INDEC · Rezago: 1 mes atrás\n" +
      "• Comparar contra: ICL y Dólar BNA Divisa vendedor",
  },
  {
    id: "crear-personalizado",
    titulo: "Cómo crear un contrato Personalizado (por hitos)",
    resumen: "Usalo cuando los cobros tienen fechas y montos irregulares: obras, consultoría, entregables, Gantt o planillas.",
    detalle:
      "Pasos:\n" +
      "1. Tocá «+ Nuevo contrato», escribí el nombre y elegí «Personalizado» en Tipo de cronograma.\n" +
      "2. Definí la Fecha base del contrato (referencia inicial para todos los hitos).\n" +
      "3. Opcional: activá «Aplicar índice según fecha baseline cuando exista» si querés que el ajuste se calcule sobre la fecha original pactada aunque el hito se haya reprogramado.\n" +
      "4. Cargá los hitos de una de estas 3 formas:\n" +
      "   • A mano con «+ Agregar hito».\n" +
      "   • Importando un Excel / CSV («Importar Excel / CSV»).\n" +
      "   • Importando un cronograma Gantt en JSON («Importar Gantt (JSON)»).\n" +
      "5. Elegí índice pactado, rezago e índices alternativos para comparar, y guardá.\n\n" +
      "Ejemplo simple:\n" +
      "• Hito 1 (F100) · Anticipo · 15/01/2027 · $ 5.000.000\n" +
      "• Hito 2 (F110) · Entrega informe · 25/10/2027 · $ 3.200.000\n" +
      "• Hito 3 (F120) · Cierre final · 25/10/2027 · $ 1.800.000 (dos hitos el mismo día se mantienen separados por su ID)",
  },
  {
    id: "importar-excel",
    titulo: "Cómo importar un Excel (.xlsx) o CSV (.csv)",
    resumen: "Subí tu cronograma de hitos desde Excel o CSV con dos columnas obligatorias y hasta seis opcionales.",
    detalle:
      "Pasos:\n" +
      "1. Dentro de un contrato en modo «Personalizado», tocá «Importar Excel / CSV» (también podés bajar un modelo con «Descargar plantilla»).\n" +
      "2. La planilla debe tener encabezados en la primera fila. En archivos .xlsx se lee la primera hoja.\n" +
      "3. Revisá la vista previa (cantidad de hitos, total base detectado y advertencias) y elegí si reemplazás los hitos actuales o los agregás al final.\n\n" +
      "Columnas obligatorias:\n" +
      "• fecha: fecha de cobro. Acepta AAAA-MM-DD (2027-01-13), DD/MM/AAAA (13/01/2027) o fecha nativa de Excel.\n" +
      "• monto_base: importe nominal del hito (alias aceptados: monto, importe, valor_base). Acepta 2700000 o 2.700.000,00.\n\n" +
      "Columnas opcionales:\n" +
      "• id: identificador estable (ej. F100). Evita que se mezclen hitos con la misma fecha.\n" +
      "• codigo: código corto visible (ej. C01, F110).\n" +
      "• etiqueta: descripción breve del cobro (ej. Anticipo, Entrega final).\n" +
      "• fecha_baseline: fecha original pactada para medir desvío en días.\n" +
      "• estimada: sí/no (o true/false) para marcar fecha tentativa.\n" +
      "• estado: Pendiente, Facturada o Pagada.\n\n" +
      "Ejemplo CSV (separado por ; o , en UTF-8):\n" +
      "id;codigo;etiqueta;fecha;fecha_baseline;monto_base;estimada;estado\n" +
      "h1;C01;Anticipo;15/01/2027;15/01/2027;5000000;no;Pagada\n" +
      "h2;C02;Entrega parcial;20/03/2027;10/03/2027;3500000;no;Pendiente\n" +
      "h3;C03;Cierre obra;30/06/2027;;2500000;si;Pendiente",
  },
  {
    id: "importar-gantt",
    titulo: "Cómo importar un cronograma Gantt (JSON)",
    resumen: "Traé automáticamente los hitos de cobro desde el archivo .json de tu proyecto.",
    detalle:
      "Pasos:\n" +
      "1. Creá o editá un contrato en modo «Personalizado».\n" +
      "2. Tocá «Importar Gantt (JSON)» y seleccioná tu archivo .json.\n" +
      "3. Revisá la vista previa y confirmá si querés reemplazar los hitos existentes o sumarlos.\n\n" +
      "Qué detecta la app automáticamente:\n" +
      "• Filtra las tareas cuyo nombre empieza con «COBRO».\n" +
      "• Si existe la tarea GC100 / «INICIO DEL CONTRATO», te sugiere su fecha como Fecha base.\n" +
      "• Conserva el uid de cada tarea como ID único, bl.s como fecha baseline, est: true como «Fecha estimada» y pct: 100 como estado inicial.\n" +
      "• Los montos base que no estén en el Gantt los podés completar directamente en la lista antes de guardar.",
  },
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
      "• Último publicado (sin rezago): consulta el índice correspondiente a la misma fecha de la cuota. Si todavía no salió publicado, usa el último oficial disponible y marca la cuota como «Provisoria».\n" +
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
    id: "indices-propios",
    titulo: "Índices propios (proyecciones y salarios)",
    resumen: "Creá hasta 5 índices mensuales propios de hasta 60 meses para proyectar inflación, paritarias o costos propios.",
    detalle:
      "Paso a paso para crear y usar un índice propio:\n" +
      "1. Abrí la pestaña «Propios» (o tocá «+ Índice propio» desde el formulario del contrato) y pulsá «Crear mi primer índice propio» o «+ Crear índice propio».\n" +
      "2. Completá el nombre corto (ej.: INF-PROY) y la descripción.\n" +
      "3. Elegí el modo de carga: «% mensual compuesto» (cargás 2,5; 2,2; etc. y la app calcula el nivel acumulado) o «Nivel acumulado» (cargás el valor del índice directamente).\n" +
      "4. Empalme opcional: copiá los últimos meses de un índice oficial (si es diario, toma el cierre mensual) para seguir proyectando hacia adelante sin saltos.\n" +
      "5. Cargá los valores futuros: de a uno, autocompletando un valor repetido (o convirtiendo una tasa anual con «Desde % anual» → «Calcular % mensual»), o pegando columnas desde Excel/CSV (AAAA-MM y valor).\n" +
      "6. Guardá el índice y elegilo en tu contrato como índice pactado o para comparar. Los índices propios quedan en tu navegador, se incluyen en el respaldo .json y la app bloquea el borrado si un contrato los usa.\n\n" +
      "Ejemplo simple (proyección e inflación anual):\n" +
      "• Nombre corto: INF-PROY · Descripción: Proyección inflación 2027\n" +
      "• Modo: % mensual compuesto · Empalme: últimos 12 meses de IPC\n" +
      "• En «Desde % anual» poné 35 → «Calcular % mensual» carga 2,5324% (no 35÷12=2,92%, que compuesto daría 41,2%).\n" +
      "• Autocompletar: 12 meses futuros.\n\n" +
      "Ejemplo comercial (cotizar 1 año sin ajuste):\n" +
      "• Base $ 600.000 en 6 cobros bimestrales de $ 100.000 con 35% anual (cierre de bimestre: meses 2, 4, 6, 8, 10 y 12).\n" +
      "• Suma proyectada exacta: $ 717.402 (1.ª cuota $ 105.129 y última $ 135.000).\n" +
      "• Si el cliente pide 6 cuotas fijas iguales sin ajuste, promediar (1.ª + última) ÷ 2 × 6 da $ 720.387 (+0,42% vs. la suma exacta).",
  },
  {
    id: "comparativa-graficos",
    titulo: "Comparativa, gráficos y rezago independiente",
    resumen: "Evaluá en paralelo si tu índice pactado rindió mejor o peor que otros índices oficiales o propios.",
    detalle:
      "• En contratos Personalizados podés alternar el gráfico entre «Variación %» (muestra cuánto se movió cada índice desde la fecha base, ideal para evitar líneas encimadas) y «Acumulado $» (total acumulado a lo largo de los hitos).\n" +
      "• Debajo de cada alternativa ves una barra divergente centrada en 0% que te muestra rápido si ganaste (derecha) o perdiste (izquierda) en porcentaje y pesos.\n" +
      "• Rezago independiente: en cada tarjeta comparativa podés cambiar el rezago de ese índice alternativo sin tocar el contrato pactado.\n\n" +
      "Ejemplo simple:\n" +
      "Podés comparar tu contrato pactado en IPC (2 meses de rezago) contra un índice propio INF-PROY (sin rezago, 0 meses). En cada fecha de cobro, el IPC toma el dato de 2 meses antes y el propio toma el valor proyectado de ese mismo mes.",
  },
  {
    id: "operacion",
    titulo: "Estados por cuota, monto real y comparativa",
    resumen: "Controlá el seguimiento real de cobros y evaluá si el índice pactado te convino.",
    detalle:
      "• En el Cronograma podés marcar cada cuota como Pendiente, Facturada o Pagada, cargar el monto real facturado (viendo la diferencia contra lo calculado) y agregar una nota breve (ej. número de factura).\n" +
      "• En Comparativa la app recalcula tu mismo contrato en paralelo con índices alternativos y te muestra en pesos ($) y porcentaje (%) si ganaste o perdiste.",
  },
  {
    id: "calendario",
    titulo: "Agendar vencimientos en tu calendario (.ics / Google Calendar)",
    resumen: "Llevá las fechas de cobro de cualquier contrato a Apple Calendar, Google Calendar u Outlook sin crear cuentas.",
    detalle:
      "Tenés dos formas de agendar vencimientos:\n" +
      "• Todos los vencimientos pendientes de un contrato: abrí el contrato, tocá «⋯» (arriba a la derecha) y elegí «Exportar vencimientos (.ics)». Se descarga un archivo estándar con recordatorio 2 días antes; al abrirlo se importa en tu calendario y solo incluye cuotas/hitos que no estén en estado «Pagada».\n" +
      "• Un vencimiento puntual: tocá una cuota o hito en el Cronograma y elegí «Descargar .ics» o «Google Calendar» (se abre con el título, fecha, monto calculado, índice y nota precargados).\n" +
      "• Cada evento tiene un identificador estable: si volvés a exportar e importar el mismo contrato más adelante, se actualiza el evento en lugar de duplicarlo.",
  },
  {
    id: "respaldo",
    titulo: "Respaldo y privacidad (Exportar / Importar .json)",
    resumen: "Todos tus datos viven en tu navegador; exportá un .json para hacer copia de seguridad o pasarlos a otro dispositivo.",
    detalle:
      "• «Exportar .json» descarga un archivo con todos tus contratos (incluyendo estados, montos reales y notas) y tus índices propios.\n" +
      "• «Importar .json» te permite elegir entre «Agregar solo los nuevos» o «Actualizar existentes y agregar nuevos» sin duplicar contratos.\n" +
      "• No hay cuentas ni servidores externos que guarden tus contratos: todo se almacena localmente en localStorage.",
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
      "Indica que la fecha programada del hito es tentativa (marcada en el Gantt o en el Excel/CSV). Es independiente de PROVISORIA: un hito puede tener fecha estimada pero ya contar con índice definitivo, o al revés. Cuando marcás el hito como «Pagada», la etiqueta deja de mostrarse en las tarjetas e informes.",
  },
  {
    id: "desvio",
    etiqueta: "+21 d vs. baseline",
    clase: "badge-desvio",
    categoria: "Hito",
    significado:
      "Muestra cuántos días se adelantó (−) o atrasó (+) la fecha programada actual del hito respecto a su fecha baseline original.",
  },
  {
    id: "propio",
    etiqueta: "Propio",
    clase: "badge-propio",
    categoria: "Índice",
    significado:
      "Identifica un índice mensual creado por vos desde la pestaña «Propios» (por ejemplo, una proyección de inflación o paritaria) para distinguirlo de los índices oficiales.",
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
  {
    id: "indices-propios",
    nombre: "Índices propios (de usuario)",
    frecuencia: "Mensual · Cargados por vos en tu navegador",
    queIndica: "Series personalizadas de hasta 60 meses (máximo 5 índices) para proyectar inflación futura, paritarias, acuerdos internos o costos que no publica un organismo oficial.",
    comoSeConstruye: "Desde la pestaña «Propios» podés cargar valores en modo «% mensual compuesto» (la app acumula el nivel automáticamente, con conversor opcional desde % anual) o «Nivel acumulado», con opción de empalmar los últimos meses de un índice oficial o pegar columnas desde Excel/CSV (AAAA-MM y valor). Se guardan en tu navegador y se incluyen en el respaldo .json.",
    mayorUso: "Presupuestos a futuro, cotizaciones anuales sin ajuste, comparativas contra índices oficiales y contratos indexados por paritarias o tarifas propias.",
  },
];
