export interface IndustryPillar {
  tag: string;
  title: string;
  bullets: string[];
}

export interface IndustryConfig {
  slug: string;
  name: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  heroBullets: string[];
  pillars: IndustryPillar[];
  comparisonRows: string[];
  testimonials: {
    quote: string;
    author: string;
    location: string;
  }[];
  faqs: { q: string; a: string }[];
}

export const industriesCatalog: Record<string, IndustryConfig> = {
  moda: {
    slug: 'moda',
    name: 'Tiendas de Ropa y Moda',
    eyebrow: 'Solución para Moda y Calzado',
    title: 'Ordena talla, color y temporada en tienda física y catálogo en línea',
    subtitle:
      'Controla cambios, devoluciones, apartados y monedero electrónico mientras tu catálogo web sincroniza existencias en vivo para Instagram y WhatsApp.',
    heroBullets: [
      'Matriz rápida de talla, color y temporada por prenda',
      'Apartados con seguimiento por cliente y monedero electrónico',
      'Catálogo sincronizado para vender directo por Instagram y WhatsApp',
    ],
    pillars: [
      {
        tag: 'Mostrador',
        title: 'Vende, aparta y cambia tallas sin descuadrar tu inventario',
        bullets: [
          'Registra cambios de talla o devoluciones manteniendo el stock exacto',
          'Aparta prendas con anticipo y seguimiento de fecha límite por vendedora',
          'Premia compras frecuentes con saldo a favor en monedero electrónico',
        ],
      },
      {
        tag: 'Inventario',
        title: 'Control total por talla, color, colección y sucursal',
        bullets: [
          'Consulta qué tallas quedan disponibles en otras tiendas al instante',
          'Crea promociones de cierre de temporada con descuento automático',
          'Conoce el margen real y rotación de cada prenda y categoría',
        ],
      },
      {
        tag: 'Omnicanal + CFDI',
        title: 'Catálogo web conectado a WhatsApp y facturación en segundos',
        bullets: [
          'Comparte tu catálogo donde cada prenda muestra solo tallas disponibles',
          'Emite facturas CFDI 4.0 o facturas globales mensuales sin salir de caja',
          'Detecta qué tallas y colores se agotan primero para resurtir mejor',
        ],
      },
    ],
    comparisonRows: [
      'Variantes de talla, color y temporada por prenda',
      'Catálogo en línea sincronizado con Instagram y WhatsApp',
      'Apartados con seguimiento por cliente y vendedora',
      'Monedero electrónico para fidelizar compras repetidas',
      'Cambios y devoluciones sin perder control de inventario',
      'Facturación CFDI 4.0 y autofactura por QR incluidos',
    ],
    testimonials: [
      {
        quote:
          'Manejamos más de 900 referencias con tallas S a XL. Antes nos pedían prendas por Instagram que ya se habían vendido en tienda; ahora el catálogo siempre cuadra.',
        author: 'Mauricio Trejo',
        location: 'Tienda de ropa · Puebla',
      },
      {
        quote:
          'Tengo tres boutiques en CDMX y puedo revisar qué tallas rotan más en cada sucursal y hacer traspasos en dos minutos.',
        author: 'Andrea Vega',
        location: '3 tiendas de moda · CDMX',
      },
    ],
    faqs: [
      {
        q: '¿Puedo manejar variantes de talla, color y temporada en cada prenda?',
        a: 'Sí. Creas un producto base y generas automáticamente todas sus combinaciones con stock y código de barras propio.',
      },
      {
        q: '¿Cómo funcionan los cambios de talla sin cancelar toda la venta?',
        a: 'Registras el cambio directamente sobre el ticket original: reingresa la talla devuelta y descuenta la nueva, cobrando solo la diferencia si existe.',
      },
    ],
  },

  farmacias: {
    slug: 'farmacias',
    name: 'Farmacias',
    eyebrow: 'Solución para Farmacias y Salud',
    title: 'Controla lotes, caducidades y recetas médicas con precisión en caja',
    subtitle:
      'Agiliza la atención en mostrador, recibe alertas automáticas antes de vencimientos y genera reportes de medicamentos controlados listos para auditoría.',
    heroBullets: [
      'Rastreo automático de lotes y alertas tempranas de caducidad',
      'Registro de recetas médicas y reporte de antibióticos para COFEPRIS',
      'Facturación CFDI 4.0 con régimen sectorial y cierre por turno',
    ],
    pillars: [
      {
        tag: 'Mostrador rápido',
        title: 'Atiende filas ágilmente y registra recetas en la misma venta',
        bullets: [
          'Búsqueda instantánea por principio activo, marca o código de barras',
          'Captura de cédula profesional y folio de receta para antibióticos',
          'Cierre de turno por cajero y control de inventario de alto valor',
        ],
      },
      {
        tag: 'Lotes y Caducidades',
        title: 'Cero pérdidas por medicamento caducado',
        bullets: [
          'Control de múltiples lotes y fechas de vencimiento por producto',
          'Alertas preventivas a 30, 60 y 90 días para rotar o devolver a proveedor',
          'Manejo de precios al público, convenios y descuentos por temporada',
        ],
      },
      {
        tag: 'Auditoría y CFDI',
        title: 'Reportes claros y facturación directa para pacientes',
        bullets: [
          'Reporte estructurado de entradas y salidas de antibióticos',
          'Emisión de CFDI 4.0 desde caja o mediante QR de autofactura',
          'Catálogo de consulta para pedidos de medicamentos OTC por WhatsApp',
        ],
      },
    ],
    comparisonRows: [
      'Control estricto de lotes y alertas de caducidad',
      'Registro de recetas y validación de medicamentos controlados',
      'Reporte de antibióticos listo para auditorías COFEPRIS',
      'Búsqueda por sustancia activa, laboratorio o código',
      'Multi-sucursal con existencias sincronizadas en tiempo real',
      'Facturación CFDI 4.0 y operación offline incluidas',
    ],
    testimonials: [
      {
        quote:
          'El reporte mensual de antibióticos nos tomaba dos días enteros en Excel. Con PuntualPOS lo descargamos en segundos y las alertas de caducidad nos ahorraron miles de pesos.',
        author: 'Ernesto Vázquez',
        location: 'Farmacia Comunitaria · Mérida',
      },
      {
        quote:
          'Operamos dos farmacias en Guadalajara y puedo ver qué lotes están próximos a vencer en cada una desde mi celular.',
        author: 'Jorge Méndez',
        location: '2 Farmacias · Guadalajara',
      },
    ],
    faqs: [
      {
        q: '¿El sistema avisa antes de que caduque un lote?',
        a: 'Sí. Al recibir compras registras lote y caducidad, y el panel te alerta con anticipación qué lotes priorizar en venta.',
      },
      {
        q: '¿Puedo buscar medicamentos por sustancia activa?',
        a: 'Sí. Puedes buscar por nombre comercial, sustancia activa, laboratorio o código de barras para atender más rápido.',
      },
    ],
  },

  abarrotes: {
    slug: 'abarrotes',
    name: 'Abarrotes y Minisúper',
    eyebrow: 'Solución para Abarrotes y Minisúper',
    title: 'Cobra en alta rotación, controla fiado, caducidades y recargas',
    subtitle:
      'Un punto de venta ágil que soporta báscula, venta a granel, recargas telefónicas y pago de servicios en el mismo ticket sin frenar la fila.',
    heroBullets: [
      'Cobro rápido con lector de barras, báscula y venta a granel',
      'Recargas Telcel/AT&T y pago de CFE, agua e internet en caja',
      'Control de fiado con límite de crédito y alertas de caducidad',
    ],
    pillars: [
      {
        tag: 'Alta rotación',
        title: 'Atiende horas pico sin trabas ni errores de cambio',
        bullets: [
          'Escaneo continuo y teclas rápidas para productos sin código',
          'Suma recargas y pagos de servicios en el mismo ticket de compra',
          'Modo sin internet para nunca detener la caja ante fallas de red',
        ],
      },
      {
        tag: 'Inventario y Fiado',
        title: 'Controla caducidades, mayoreo y cuentas de clientes',
        bullets: [
          'Precios diferenciados por pieza, paquete o medio mayoreo',
          'Registro de fiado con límite por cliente y abonos parciales',
          'Alertas de productos próximos a vencer y stock mínimo',
        ],
      },
      {
        tag: 'Cierre y Facturas',
        title: 'Cortes exactos y factura global mensual sin estrés',
        bullets: [
          'Detecta qué productos dejan más margen y cuáles se estancan',
          'Genera facturas globales del mes ante el SAT en un clic',
          'Catálogo en línea para recibir pedidos del barrio por WhatsApp',
        ],
      },
    ],
    comparisonRows: [
      'Recargas telefónicas y pago de servicios integrados en caja',
      'Venta a granel, paquetes y múltiples precios (menudeo/mayoreo)',
      'Control de fiado con límite de crédito y estado de cuenta',
      'Alertas de caducidad y stock mínimo por producto',
      'Facturas globales mensuales sin pagar timbres extra',
      'Operación offline garantizada en horas pico',
    ],
    testimonials: [
      {
        quote:
          'Llevábamos años con libreta y en una semana ya cobrábamos con lector y vendíamos recargas. Ahora sé exactamente cuánto gano al día.',
        author: 'Hugo Martínez',
        location: 'Tienda de abarrotes · Querétaro',
      },
      {
        quote:
          'Administro 4 tiendas en Puebla y desde mi teléfono reviso cortes de caja, recargas y pedidos a proveedores.',
        author: 'Andrés Camacho',
        location: '4 tiendas de abarrotes · Puebla',
      },
    ],
    faqs: [
      {
        q: '¿Sirve para vender productos a granel como jamón, queso o semillas?',
        a: 'Sí. Puedes vender por kilo o fracción e integrar báscula compatible directamente en tu caja.',
      },
      {
        q: '¿Cómo controlo el fiado de mis clientes?',
        a: 'Asignas un límite de crédito a cada cliente, registras sus compras a crédito y llevas el historial de abonos con saldo actualizado.',
      },
    ],
  },

  refaccionarias: {
    slug: 'refaccionarias',
    name: 'Refaccionarias',
    eyebrow: 'Solución para Refaccionarias y Autopartes',
    title: 'Encuentra entre miles de piezas por modelo, marca o código al instante',
    subtitle:
      'Sincroniza filtros, balatas y aceites entre sucursales, cotiza en segundos a talleres mecánicos y controla cuentas de crédito sin perder una sola pieza.',
    heroBullets: [
      'Búsqueda veloz por marca, modelo, año, número de parte o equivalencia',
      'Cotizaciones rápidas y crédito controlado para talleres mecánicos',
      'Inventario multi-sucursal y facturación CFDI 4.0 al instante',
    ],
    pillars: [
      {
        tag: 'Mostrador técnico',
        title: 'Atiende mecánicos y dueños de autos sin filas',
        bullets: [
          'Encuentra piezas y equivalencias entre marcas en segundos',
          'Arma cotizaciones desde mostrador y conviértelas en venta en un clic',
          'Factura a talleres y particulares con timbrado inmediato',
        ],
      },
      {
        tag: 'Almacén y Sucursales',
        title: 'Controla miles de números de parte sin desabasto',
        bullets: [
          'Consulta existencias en otras sucursales antes de perder una venta',
          'Registra compras a distribuidores y controla márgenes por línea',
          'Detecta qué filtros, aceites o refacciones rotan más cada mes',
        ],
      },
      {
        tag: 'Talleres y Crédito',
        title: 'Precios especiales y crédito ordenado para talleres frecuentes',
        bullets: [
          'Listas de precios diferenciadas para mostrador, taller y flotilla',
          'Estados de cuenta claros con abonos y complementos de pago',
          'Catálogo web para que los talleres consulten disponibilidad por WhatsApp',
        ],
      },
    ],
    comparisonRows: [
      'Búsqueda avanzada por modelo, marca, año o código OEM',
      'Equivalencias entre marcas para no perder ventas',
      'Cotizaciones rápidas convertibles a venta en 1 clic',
      'Crédito y tarifas preferenciales para talleres mecánicos',
      'Multi-sucursal con traspasos y stock en tiempo real',
      'CFDI 4.0, complementos REP y operación offline',
    ],
    testimonials: [
      {
        quote:
          'Manejamos más de 14,000 códigos de autopartes. Ahora cualquier vendedor encuentra el filtro o balata por modelo y cotiza a talleres en menos de un minuto.',
        author: 'Mauricio Ortega',
        location: 'Refaccionaria de barrio · CDMX',
      },
      {
        quote:
          'Con tres refaccionarias en Monterrey, revisar stock en las otras tiendas y facturar a crédito nos ahorra horas cada semana.',
        author: 'Carlos Mendoza',
        location: '3 refaccionarias · Monterrey',
      },
    ],
    faqs: [
      {
        q: '¿Soporta catálogos grandes de más de 10,000 piezas?',
        a: 'Sí. El buscador indexado de PuntualPOS responde en milisegundos incluso con decenas de miles de números de parte.',
      },
      {
        q: '¿Puedo dar precios distintos a talleres mecánicos?',
        a: 'Sí. Configuras listas de precios por tipo de cliente y al seleccionar el taller se aplican sus tarifas automáticamente.',
      },
    ],
  },

  papelerias: {
    slug: 'papelerias',
    name: 'Papelerías',
    eyebrow: 'Solución para Papelerías y Oficina',
    title: 'Ordena miles de artículos y cobra sin colapsar en temporada escolar',
    subtitle:
      'Combina artículos de papelería, servicios de copiado e impresión y cotizaciones a escuelas o empresas desde un solo sistema en la nube.',
    heroBullets: [
      'Cobro veloz en regreso a clases sin filas ni errores',
      'Cotizaciones y crédito para escuelas, oficinas y empresas',
      'Catálogo en línea para recibir listas escolares por WhatsApp',
    ],
    pillars: [
      {
        tag: 'Temporada alta',
        title: 'Cobra listas escolares completas en segundos',
        bullets: [
          'Suma productos físicos y servicios de copias o engargolado en el mismo ticket',
          'Precios diferenciados para menudeo, escuelas y empresas',
          'Anticipa el resurtido antes de regreso a clases con historial de ventas',
        ],
      },
      {
        tag: 'Catálogo amplio',
        title: 'Miles de productos organizados por categoría y código',
        bullets: [
          'Búsqueda rápida por nombre, marca o código de barras',
          'Carga inicial desde Excel para subir tu catálogo sin capturas eternas',
          'Control exacto de stock en paquetes y venta por pieza individual',
        ],
      },
      {
        tag: 'Escuelas y Empresas',
        title: 'Cotiza, surte y factura CFDI 4.0 sin fricción',
        bullets: [
          'Emite cotizaciones formales en PDF o WhatsApp y conviértelas en venta',
          'Lleva cuentas por cobrar de oficinas y colegios con fecha de vencimiento',
          'Catálogo web para recibir pedidos anticipados de listas de útiles',
        ],
      },
    ],
    comparisonRows: [
      'Catálogo ágil para miles de SKUs y venta por pieza o caja',
      'Servicios de copiado, impresión y engargolado en el mismo ticket',
      'Cotizaciones y crédito para escuelas y empresas',
      'Catálogo digital para recibir listas escolares por WhatsApp',
      'Reportes por temporada para planear compras anticipadas',
      'Facturación CFDI 4.0 inmediata desde mostrador',
    ],
    testimonials: [
      {
        quote:
          'Cada agosto era un caos con las listas escolares. Con PuntualPOS preparamos cotizaciones por WhatsApp y cobramos al doble de velocidad.',
        author: 'Ernesto Padilla',
        location: 'Papelería · CDMX',
      },
      {
        quote:
          'Atendemos a más de 25 escuelas y oficinas. Controlar sus créditos y facturar al instante nos cambió la operación.',
        author: 'Verónica Aguirre',
        location: 'Papelería al mayoreo · Toluca',
      },
    ],
    faqs: [
      {
        q: '¿Puedo cobrar copias, impresiones y papelería en el mismo ticket?',
        a: 'Sí. Creas los servicios de copiado/impresión sin control de stock y los agregas junto con cualquier artículo físico en la misma venta.',
      },
      {
        q: '¿Cómo ayuda PuntualPOS en regreso a clases?',
        a: 'Guarda tu historial de demanda por temporada para resurtir a tiempo y acelera el cobro con lector de barras y listas rápidas.',
      },
    ],
  },

  belleza: {
    slug: 'belleza',
    name: 'Cosméticos y Belleza',
    eyebrow: 'Solución para Cosméticos y Belleza',
    title: 'Controla tonos, tamaños, caducidades y ventas por Instagram',
    subtitle:
      'Gestiona maquillaje, skincare y productos profesionales con variantes por tono, alertas de caducidad, precios para salones y catálogo web sincronizado.',
    heroBullets: [
      'Variantes por tono, tamaño y presentación con foto por producto',
      'Alertas de lote y caducidad para skincare y cosméticos',
      'Catálogo web listo para Instagram, TikTok y pedidos por WhatsApp',
    ],
    pillars: [
      {
        tag: 'Variantes y Lotes',
        title: 'Cada labial, base o perfume ordenado por tono y caducidad',
        bullets: [
          'Registra tonos, mililitros y lotes sin duplicar fichas de producto',
          'Alertas preventivas antes de que un cosmético venza en anaquel',
          'Precios diferenciados para público general, maquillistas y salones',
        ],
      },
      {
        tag: 'Venta social',
        title: 'Catálogo sincronizado con Instagram, TikTok y WhatsApp',
        bullets: [
          'Comparte un link con fotos de alta calidad y tonos disponibles en vivo',
          'Recibe pedidos con tono y cantidad exactos directo a WhatsApp',
          'Arma kits y promociones 2x1 con descuento automático de stock',
        ],
      },
      {
        tag: 'Facturación y Margen',
        title: 'Factura a salones y descubre qué marcas te dejan más utilidad',
        bullets: [
          'CFDI 4.0 inmediato para clientas y estéticas sin costo por timbre',
          'Reportes de rotación por marca, línea y vendedora',
          'Monedero electrónico para premiar recompras frecuentes',
        ],
      },
    ],
    comparisonRows: [
      'Control de variantes por tono, aroma y tamaño con fotografía',
      'Seguimiento de lotes y fechas de caducidad por producto',
      'Tarifas diferenciadas para menudeo, maquillistas y salones',
      'Catálogo web conectado a Instagram, TikTok y WhatsApp',
      'Kits de regalo y promociones 2x1 con stock sincronizado',
      'Facturación CFDI 4.0 y reportes de margen por marca',
    ],
    testimonials: [
      {
        quote:
          'Antes perdíamos ventas en Instagram porque no sabíamos qué tonos quedaban en tienda. Ahora el catálogo siempre muestra lo que hay en stock real.',
        author: 'Daniela Ríos',
        location: 'Tienda de cosméticos · Guadalajara',
      },
      {
        quote:
          'Vendemos a público y a salones de belleza. Tener precios separados y alertas de caducidad en skincare nos dio control total.',
        author: 'Fernanda Soto',
        location: 'Distribuidora de belleza · CDMX',
      },
    ],
    faqs: [
      {
        q: '¿Puedo manejar distintos tonos dentro de un mismo labial o base?',
        a: 'Sí. Configuras los tonos y tamaños como variantes para controlar el inventario y precio de cada uno en segundos.',
      },
      {
        q: '¿Sirve para vender tanto a clientas como a estéticas por mayoreo?',
        a: 'Sí. Puedes definir listas de precios especiales para profesionales de belleza y aplicarlas al instante en caja o catálogo mayorista.',
      },
    ],
  },

  ferreterias: {
    slug: 'ferreterias',
    name: 'Ferreterías',
    eyebrow: 'Solución para Ferreterías y Materiales',
    title: 'Controla miles de artículos, venta fraccionada y cotizaciones de obra',
    subtitle:
      'Vende tornillería por pieza o kilo, cotiza presupuestos a contratistas y mantén tu almacén exacto en una o varias sucursales.',
    heroBullets: [
      'Venta por unidad, metro, kilo o caja con conversión de inventario',
      'Cotizaciones rápidas para contratistas y obras convertibles a venta',
      'Control de crédito, traspasos entre bodegas y CFDI 4.0',
    ],
    pillars: [
      {
        tag: 'Mostrador ágil',
        title: 'Encuentra cualquier medida o material en segundos',
        bullets: [
          'Búsqueda instantánea por medida, marca o código interno',
          'Listas de precios para mostrador, maestros de obra y constructores',
          'Impresión de tickets o envío de cotizaciones en PDF por WhatsApp',
        ],
      },
      {
        tag: 'Almacén y Compras',
        title: 'Controla bodega, piso de venta y resurtido a proveedores',
        bullets: [
          'Traspasos controlados entre almacén central y sucursales',
          'Actualización automática de costos al registrar facturas de compra',
          'Alertas de stock mínimo en productos de alta rotación',
        ],
      },
    ],
    comparisonRows: [
      'Venta fraccionada por metro, kilo, pieza o caja cerrada',
      'Cotizaciones formales de obra convertibles a venta en 1 clic',
      'Crédito y tarifas preferenciales para contratistas',
      'Control multi-bodega y traspasos auditados',
      'Facturación CFDI 4.0 y complementos de pago incluidos',
      'Operación offline para no detener el mostrador',
    ],
    testimonials: [
      {
        quote:
          'Cotizar material para obra nos quitaba media mañana. Hoy armamos el presupuesto en PuntualPOS y al aprobarse se convierte en venta y factura en un clic.',
        author: 'Carlos Mendoza',
        location: 'Ferretería El Progreso · Guadalajara',
      },
    ],
    faqs: [
      {
        q: '¿Puedo vender cable por metro o tornillos por kilo?',
        a: 'Sí. PuntualPOS permite decimales y presentaciones múltiples para descontar exactamente la fracción vendida.',
      },
    ],
  },

  electronica: {
    slug: 'electronica',
    name: 'Electrónica y Accesorios',
    eyebrow: 'Solución para Electrónica y Tecnología',
    title: 'Controla números de serie, garantías y ventas omnicanal sin errores',
    subtitle:
      'Administra equipos, accesorios, variantes y garantías con respaldo en la nube, facturación inmediata y tienda en línea sincronizada.',
    heroBullets: [
      'Registro de número de serie o IMEI en cada venta para garantías',
      'Variantes por capacidad, color y modelo con control de costo real',
      'Tienda web sincronizada + cobro con terminal integrada',
    ],
    pillars: [
      {
        tag: 'Trazabilidad',
        title: 'Control de series, garantías y accesorios de alto valor',
        bullets: [
          'Asocia número de serie al ticket y consulta garantías en segundos',
          'Permisos restringidos para proteger inventario de alto costo',
          'Kits promocionales (equipo + funda + cargador) con descuento automático',
        ],
      },
      {
        tag: 'Omnicanal',
        title: 'Vende en sucursal y en línea con el mismo stock',
        bullets: [
          'Catálogo web actualizado al instante para evitar sobreventa',
          'Facturación CFDI 4.0 inmediata para empresas y clientes finales',
          'Cortes de caja ciegos y reportes de utilidad por categoría',
        ],
      },
    ],
    comparisonRows: [
      'Registro de número de serie / IMEI y consulta rápida de garantías',
      'Variantes por modelo, capacidad y color',
      'Combos y accesorios con descuento automático de stock',
      'Tienda en línea sincronizada en tiempo real',
      'Facturación CFDI 4.0 y autofactura QR',
      'Permisos granulares para mercancía de alto valor',
    ],
    testimonials: [
      {
        quote:
          'Tener el control exacto de accesorios y garantías por número de serie nos eliminó diferencias de inventario desde el primer mes.',
        author: 'Alejandro Pardo',
        location: 'Tienda de tecnología · Monterrey',
      },
    ],
    faqs: [
      {
        q: '¿Puedo registrar el número de serie o IMEI en la venta?',
        a: 'Sí. Puedes capturar el número de serie en la nota o ficha de venta para validar garantías fácilmente después.',
      },
    ],
  },

  restaurantes: {
    slug: 'restaurantes',
    name: 'Restaurantes y Cafés',
    eyebrow: 'Solución para Restaurantes, Cafeterías y Bares',
    title: 'Atiende mesas, envía comandas a cocina (KDS) y descuenta recetas al instante',
    subtitle:
      'Controla salón, barra y pedidos para llevar desde un punto de venta veloz con modificadores, división de cuentas, propinas y facturación CFDI 4.0 por QR.',
    heroBullets: [
      'Mapa de mesas, cuentas abiertas y división de cuenta en 1 clic',
      'Comandas instantáneas a cocina (KDS) y barra con modificadores',
      'Descuento automático de insumos por receta y control de mermas',
    ],
    pillars: [
      {
        tag: 'Salón y Barra',
        title: 'Cobra más rápido en horas pico sin perder una sola comanda',
        bullets: [
          'Abre múltiples mesas o cuentas simultáneas y transfiere platillos fácilmente',
          'Agrega modificadores (término, tipo de leche, extras) directo en el pedido',
          'Divide la cuenta por comensal o por monto y cobra con propina sugerida',
        ],
      },
      {
        tag: 'Cocina KDS y Recetas',
        title: 'Cocina sincronizada y costo real en cada platillo y bebida',
        bullets: [
          'Envía comandas separadas automáticamente a cocina caliente, fría y barra',
          'Descuenta café, leche, proteínas e insumos exactos con cada venta',
          'Controla mermas, cortes por turno y alertas de insumos críticos',
        ],
      },
      {
        tag: 'Pedidos y CFDI 4.0',
        title: 'Menú digital para llevar y autofactura QR en cada ticket',
        bullets: [
          'Recibe pedidos para recoger o domicilio por WhatsApp sin comisiones',
          'Tus comensales facturan su consumo escaneando el QR del ticket en segundos',
          'Opera sin internet durante el servicio y sincroniza al reconectar',
        ],
      },
    ],
    comparisonRows: [
      'Control de mesas, cuentas abiertas y división de cuenta por comensal',
      'Envío de comandas a Monitor de Cocina (KDS) e impresoras de barra',
      'Modificadores y extras personalizables por platillo o bebida',
      'Recetas con descuento automático de ingredientes y margen real',
      'Menú digital para pedidos para llevar por WhatsApp',
      'Autofactura CFDI 4.0 por QR y operación offline en horas pico',
    ],
    testimonials: [
      {
        quote:
          'Antes en desayuno dominical se nos perdían comandas entre barra y cocina. Ahora cada café y platillo llega en segundos al KDS y sabemos nuestro margen exacto.',
        author: 'Sofía Castellanos',
        location: 'Cafetería & Bistró · Guadalajara',
      },
      {
        quote:
          'Dividir cuentas de mesas de 8 personas nos quitaba minutos valiosos. Con PuntualPOS lo hacemos en dos toques y el cliente factura con el QR de su ticket.',
        author: 'Rodrigo Salinas',
        location: 'Restaurante Casual · Monterrey',
      },
    ],
    faqs: [
      {
        q: '¿Sirve tanto para restaurantes con meseros como para cafeterías de mostrador?',
        a: 'Sí. Puedes operar en modo barra rápida para cafeterías o activar mapa de mesas y comandas KDS para restaurantes con servicio en salón.',
      },
      {
        q: '¿Cómo funciona el descuento de ingredientes por receta?',
        a: 'Defines los gramos o mililitros de cada insumo por platillo o bebida; al cobrar una venta, PuntualPOS descuenta automáticamente tu almacén de cocina.',
      },
    ],
  },
};
