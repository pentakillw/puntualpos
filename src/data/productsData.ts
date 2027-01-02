export interface ProductFeature {
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
  metricLabel: string;
  metricValue: string;
}

export interface ProductFaq {
  q: string;
  a: string;
}

export interface ProductPageConfig {
  slug: string;
  badge: string;
  title: string;
  subtitle: string;
  highlights: string[];
  ctaLabel: string;
  visualKind:
    | 'pos'
    | 'inventario'
    | 'facturacion'
    | 'tienda'
    | 'recargas'
    | 'fabricacion'
    | 'gastronomia';
  summaryCards: { title: string; desc: string }[];
  features: ProductFeature[];
  testimonial: {
    quote: string;
    author: string;
    business: string;
  };
  faqs: ProductFaq[];
}

export const productsCatalog: Record<string, ProductPageConfig> = {
  'punto-de-venta': {
    slug: 'punto-de-venta',
    badge: 'Punto de Venta en la Nube',
    title: 'Cobra más rápido en mostrador y controla cada peso de tus cajas',
    subtitle:
      'Vende desde computadora, tablet o celular con soporte offline, cortes ciegos contra robo hormiga y facturación CFDI 4.0 desde la misma pantalla.',
    highlights: [
      'Funciona aunque se vaya el internet y sincroniza al reconectar',
      'Cortes de caja ciegos y permisos granulares por cajero',
      'Compatible con lectores de barras, básculas e impresoras térmicas',
    ],
    ctaLabel: 'Probar Punto de Venta gratis',
    visualKind: 'pos',
    summaryCards: [
      {
        title: 'Arranque en 5 minutos',
        desc: 'Sube tu catálogo desde Excel o escanea tus primeros productos sin instalaciones pesadas.',
      },
      {
        title: 'Control de robo hormiga',
        desc: 'Audita descuentos, cancelaciones y diferencias de efectivo por turno y empleado.',
      },
      {
        title: 'Todo en tiempo real',
        desc: 'Supervisa ventas, tickets y flujo de caja desde tu celular estés donde estés.',
      },
    ],
    features: [
      {
        eyebrow: 'Velocidad en caja',
        title: 'Atiende filas sin fricción desde cualquier dispositivo',
        description:
          'Una interfaz pensada para que un cajero nuevo domine la caja en diez minutos. Acepta efectivo, tarjeta, transferencias y pagos combinados.',
        bullets: [
          'Atajos de teclado y lectura instantánea de códigos de barras',
          'Tickets impresos en 58/80mm o enviados directo por WhatsApp',
          'Múltiples cajas simultáneas sincronizadas en la nube',
        ],
        metricLabel: 'Cobro promedio',
        metricValue: '1.8 seg',
      },
      {
        eyebrow: 'Flexibilidad comercial',
        title: 'Adapta precios, créditos y promociones a tu forma de vender',
        description:
          'Define tarifas de menudeo, mayoreo o cliente frecuente, maneja ventas a crédito con abonos y convierte cotizaciones en venta en un clic.',
        bullets: [
          'Listas de precios por volumen o segmento de cliente',
          'Control de saldos pendientes y recordatorios de cobro',
          'Promociones programadas 2x1 y descuentos controlados',
        ],
        metricLabel: 'Métodos de pago',
        metricValue: 'Mixtos',
      },
      {
        eyebrow: 'Auditoría de efectivo',
        title: 'Detecta diferencias antes de cerrar el día',
        description:
          'Restringe quién puede cancelar tickets o editar precios. Con el corte ciego, el cajero declara el efectivo contado y el sistema revela cualquier variación.',
        bullets: [
          'Bitácora completa de cancelaciones y devoluciones',
          'Registro de entradas y salidas de efectivo en caja',
          'Resumen automático del turno enviado al dueño',
        ],
        metricLabel: 'Precisión en corte',
        metricValue: '100%',
      },
    ],
    testimonial: {
      quote:
        'Antes tardábamos casi una hora cuadrando las tres cajas cada noche. Con los cortes ciegos de PuntualPOS cerramos en cinco minutos y sin faltantes.',
      author: 'Roberto Hernández',
      business: 'Ferretería Industrial del Norte · Monterrey',
    },
    faqs: [
      {
        q: '¿Qué pasa si se cae el internet en mi tienda?',
        a: 'La caja entra automáticamente en modo offline para que sigas cobrando e imprimiendo tickets. Al volver la señal, todo se sincroniza sin duplicados.',
      },
      {
        q: '¿Necesito comprar equipo especial?',
        a: 'No. PuntualPOS corre en Windows, Mac, iPad o Android y funciona con lectores USB/Bluetooth e impresoras térmicas estándar.',
      },
      {
        q: '¿Puedo controlar permisos para mis cajeros?',
        a: 'Sí. Puedes bloquear cancelaciones, descuentos manuales, consulta de costos o reportes globales según el rol de cada persona.',
      },
    ],
  },

  inventario: {
    slug: 'inventario',
    badge: 'Control de Inventario',
    title: 'Tu inventario exacto en cada sucursal, sin hojas de cálculo',
    subtitle:
      'Controla almacenes, variantes, lotes, caducidades y traspasos en tiempo real. Cada venta, compra o devolución actualiza tu stock al instante.',
    highlights: [
      'Visibilidad unificada de múltiples sucursales y almacenes',
      'Variantes (tallas, colores), kits, lotes y alertas de caducidad',
      'Órdenes de compra a proveedores con recálculo de costo promedio',
    ],
    ctaLabel: 'Ordenar mi inventario gratis',
    visualKind: 'inventario',
    summaryCards: [
      {
        title: 'Carga masiva en minutos',
        desc: 'Importa miles de SKUs, precios y existencias iniciales desde Excel con validación guiada.',
      },
      {
        title: 'Alertas de reposición',
        desc: 'Recibe avisos automáticos antes de que tus productos clave se queden sin existencia.',
      },
      {
        title: 'Traspasos auditados',
        desc: 'Envía mercancía entre tiendas con folio de salida y confirmación de recepción.',
      },
    ],
    features: [
      {
        eyebrow: 'Multi-sucursal',
        title: 'Controla cada entrada, salida y traspaso sin pérdidas',
        description:
          'Visualiza qué tienes en bodega y qué está en piso de venta. Realiza conteos cíclicos rápidos desde un celular sin cerrar tu tienda.',
        bullets: [
          'Kardex completo con historial de movimientos por producto',
          'Impresión de etiquetas de código de barras personalizada',
          'Ajustes de merma con motivo y usuario responsable',
        ],
        metricLabel: 'Exactitud de stock',
        metricValue: '99.4%',
      },
      {
        eyebrow: 'Catálogo flexible',
        title: 'Variantes, lotes, caducidades y paquetes en un solo lugar',
        description:
          'Ya sea que vendas ropa por talla/color, medicamentos por lote o combos promocionales, el catálogo se adapta a la estructura real de tu negocio.',
        bullets: [
          'Control FEFO para productos perecederos o farmacéuticos',
          'Kits y combos que descuentan cada componente al vender',
          'Múltiples listas de precios por sucursal o mayoreo',
        ],
        metricLabel: 'SKUs soportados',
        metricValue: 'Ilimitados',
      },
    ],
    testimonial: {
      quote:
        'Manejamos más de 6,000 códigos en dos sucursales. Ahora sabemos exactamente qué pedirle a cada proveedor sin sobre-invertir en mercancía lenta.',
      author: 'Patricia Méndez',
      business: 'Distribuidora Médica Sur · Querétaro',
    },
    faqs: [
      {
        q: '¿Puedo importar mi inventario actual desde Excel?',
        a: 'Sí. Descargas nuestra plantilla, subes tu archivo y en minutos queda cargado con precios, costos, categorías y stock por sucursal.',
      },
      {
        q: '¿Cómo funcionan los traspasos entre sucursales?',
        a: 'Generas una orden de traspaso desde la sucursal origen; el stock queda en tránsito hasta que la sucursal destino confirma la recepción.',
      },
    ],
  },

  facturacion: {
    slug: 'facturacion',
    badge: 'Facturación Electrónica CFDI 4.0',
    title: 'Factura ante el SAT en segundos y deja que tus clientes autofacturen',
    subtitle:
      'Timbra facturas individuales, globales y complementos de pago desde tu venta sin entrar al portal del SAT. Timbres incluidos mes a mes.',
    highlights: [
      'CFDI 4.0 actualizado con cálculo automático de IVA, IEPS y retenciones',
      'Portal de autofactura QR impreso en cada ticket de compra',
      'Facturas globales del día o mes y complementos REP sin errores',
    ],
    ctaLabel: 'Activar Facturación CFDI 4.0',
    visualKind: 'facturacion',
    summaryCards: [
      {
        title: 'Configuración inmediata',
        desc: 'Carga tus Sellos Digitales (CSD) una sola vez y empieza a timbrar al instante.',
      },
      {
        title: 'Timbres incluidos',
        desc: 'Sin comprar paquetes de folios de emergencia ni costos ocultos por cancelación.',
      },
      {
        title: 'Autofactura 24/7',
        desc: 'Tus clientes escanean el QR de su ticket y descargan XML + PDF por su cuenta.',
      },
    ],
    features: [
      {
        eyebrow: 'Mostrador y crédito',
        title: 'Timbra al contado o con complementos de pago (PPD / REP)',
        description:
          'Valida RFC, código postal y régimen fiscal antes de timbrar para evitar rechazos. Si vendes a crédito, emite complementos de pago conforme recibes abonos.',
        bullets: [
          'Envío automático de XML y PDF por correo o WhatsApp',
          'Cancelación directa con motivo SAT y notas de crédito',
          'Catálogo de clientes fiscales guardado para futuras ventas',
        ],
        metricLabel: 'Tiempo de timbrado',
        metricValue: '< 3 seg',
      },
      {
        eyebrow: 'Público en general',
        title: 'Facturas globales en un clic al cierre del periodo',
        description:
          'Selecciona tus ventas del día, semana o mes que no requirieron factura individual y genera la factura global respetando los nodos fiscales vigentes.',
        bullets: [
          'Desglose automático por forma de pago (efectivo, tarjeta, transferencia)',
          'Conciliación exacta entre tus cortes de caja y lo facturado',
          'Exportación mensual lista para tu despacho contable',
        ],
        metricLabel: 'Cumplimiento',
        metricValue: 'SAT 4.0',
      },
    ],
    testimonial: {
      quote:
        'El portal de autofactura con QR nos quitó de encima más de 40 facturas manuales a la semana. El equipo de caja ahora solo se enfoca en atender.',
      author: 'Valeria Salgado',
      business: 'Boutique Brisa · CDMX',
    },
    faqs: [
      {
        q: '¿Puedo usar PuntualPOS solo para facturar?',
        a: 'Sí. Contamos con un Plan Facturador dedicado y también puedes activarlo integrado dentro de cualquier plan de punto de venta.',
      },
      {
        q: '¿Qué necesito para empezar a timbrar?',
        a: 'Únicamente tu Certificado de Sello Digital (archivos .cer y .key) y contraseña del SAT vigentes.',
      },
    ],
  },

  'tienda-en-linea': {
    slug: 'tienda-en-linea',
    badge: 'Tienda en Línea Sincronizada',
    title: 'Tu catálogo en línea conectado al inventario real de tu tienda',
    subtitle:
      'Publica tus productos con tu propia marca en minutos. Recibe pedidos por WhatsApp o cobra con tarjeta sin vender jamás un producto agotado.',
    highlights: [
      'Stock unificado: cada venta física o web actualiza el inventario al instante',
      'Link directo para compartir en Instagram, WhatsApp y Google Maps',
      'Opción de Catálogo Mayorista con precios exclusivos por cliente',
    ],
    ctaLabel: 'Crear mi tienda en línea',
    visualKind: 'tienda',
    summaryCards: [
      {
        title: 'Lista sin programar',
        desc: 'Personaliza logotipo, colores, categorías y fotos desde tu mismo catálogo del POS.',
      },
      {
        title: 'Cero sobreventa',
        desc: 'Si se vende la última pieza en mostrador, desaparece automáticamente de la web.',
      },
      {
        title: 'Pedidos a WhatsApp o pago web',
        desc: 'Elige si deseas cerrar pedidos por conversación o cobrar en línea con tarjeta.',
      },
    ],
    features: [
      {
        eyebrow: 'Tu marca primero',
        title: 'Catálogo limpio, rápido y optimizado para celular',
        description:
          'Tus clientes filtran por categoría, talla o variante y arman su carrito en segundos desde el teléfono, ya sea para envío a domicilio o recolección en tienda.',
        bullets: [
          'Soporte de variantes con existencias reales por combinación',
          'Configuración de tarifas de envío o retiro en sucursal',
          'Pedidos registrados directamente en tu panel de ventas',
        ],
        metricLabel: 'Canal activo',
        metricValue: '24/7',
      },
      {
        eyebrow: 'Ventas B2B y Mayoreo',
        title: 'Catálogo Mayorista con precios diferenciados',
        description:
          'Comparte listas personalizadas a distribuidores o clientes frecuentes para que levanten pedidos grandes sin llamadas ni hojas de PDF desactualizadas.',
        bullets: [
          'Precios exclusivos por volumen o segmento de cliente',
          'Conversión automática de pedido a nota de venta o factura',
          'Seguimiento de surtido y estado de entrega',
        ],
        metricLabel: 'Pedidos extra',
        metricValue: '+32%',
      },
    ],
    testimonial: {
      quote:
        'Antes mandábamos fotos por WhatsApp y siempre nos pedían modelos agotados. Con la tienda sincronizada nuestros clientes ven exactamente lo disponible.',
      author: 'Rosa Martínez',
      business: 'Distribuidora Textil del Valle · CDMX',
    },
    faqs: [
      {
        q: '¿Se cobra comisión por cada venta en mi tienda en línea?',
        a: 'PuntualPOS no cobra comisión adicional por tus pedidos en línea. Solo aplican las tarifas estándar de tu pasarela de pago si cobras con tarjeta.',
      },
      {
        q: '¿Puedo controlar qué productos aparecen en línea?',
        a: 'Sí. En cada producto decides con un interruptor si se muestra en tu catálogo web o solo en punto de venta físico.',
      },
    ],
  },

  'recargas-y-servicios': {
    slug: 'recargas-y-servicios',
    badge: 'Recargas, Servicios y Gift Cards',
    title: 'Suma ingresos extra vendiendo recargas y pago de servicios desde caja',
    subtitle:
      'Ofrece tiempo aire de todas las compañías, cobro de luz, agua, internet y tarjetas de regalo digitales desde la misma pantalla donde cobras tus productos.',
    highlights: [
      'Comisiones competitivas: hasta 5.5% en recargas y $5+ por pago de servicio',
      'Cero equipos adicionales: todo integrado en tu punto de venta',
      'Aumenta el tráfico diario a tu tienda con servicios que tus vecinos ya pagan',
    ],
    ctaLabel: 'Activar Recargas y Servicios',
    visualKind: 'recargas',
    summaryCards: [
      {
        title: '1. Activa tu cuenta',
        desc: 'Habilita el módulo en minutos dentro de PuntualPOS sin trámites complejos.',
      },
      {
        title: '2. Abona tu saldo',
        desc: 'Transfiere a tu bolsa única con acreditación rápida para vender todas las marcas.',
      },
      {
        title: '3. Cobra y gana',
        desc: 'Emite recargas, servicios y gift cards en el mismo ticket y refleja tu comisión al instante.',
      },
    ],
    features: [
      {
        eyebrow: 'Tráfico y rentabilidad',
        title: 'Convierte cada pago de servicio en una oportunidad de venta',
        description:
          'Los clientes que entran a pagar luz, teléfono o comprar tiempo aire suelen llevar productos adicionales. Tu caja registra ambos conceptos en un solo flujo.',
        bullets: [
          'Telefonía: Telcel, AT&T, Movistar, Unefon, Bait, Virgin y más',
          'Servicios: CFE, Telmex, Izzi, Totalplay, Sky, agua y gas',
          'Gift Cards digitales: Netflix, Spotify, Amazon, PlayStation, Xbox',
        ],
        metricLabel: 'Comisión base',
        metricValue: 'Hasta 5.5%',
      },
    ],
    testimonial: {
      quote:
        'Las recargas y pagos de CFE nos trajeron vecinos nuevos todos los días. Solo con las comisiones pagamos nuestra suscripción y nos queda utilidad libre.',
      author: 'Hugo Martínez',
      business: 'Abarrotes La Esquina · Querétaro',
    },
    faqs: [
      {
        q: '¿Tengo que pagar una cuota extra por vender recargas?',
        a: 'No. El módulo viene disponible en los planes de PuntualPOS; solo cargas el saldo que vas a comercializar.',
      },
      {
        q: '¿Puedo cobrar una comisión adicional al cliente en pago de servicios?',
        a: 'Sí. Puedes configurar el cargo de servicio que mejor funcione en tu zona y el sistema lo suma automáticamente al total.',
      },
    ],
  },

  fabricacion: {
    slug: 'fabricacion',
    badge: 'Fabricación y Producción',
    title: 'Del insumo al producto terminado: controla fórmulas, órdenes y costos',
    subtitle:
      'Registra tus materias primas, arma recetas de fabricación y ejecuta órdenes de producción que descuentan insumos y calculan el costo real automáticamente.',
    highlights: [
      'Fórmulas exactas con ingredientes, empaques y mermas previstas',
      'Órdenes de fabricación con cálculo inmediato de capacidad disponible',
      'Stock actualizado: baja materias primas y sube producto terminado al cierre',
    ],
    ctaLabel: 'Probar Fabricación gratis',
    visualKind: 'fabricacion',
    summaryCards: [
      {
        title: 'Control de insumos',
        desc: 'Separa materias primas de productos de venta y vigila existencias antes de producir.',
      },
      {
        title: 'Órdenes trazables',
        desc: 'Sigue qué lotes están pendientes, en proceso o terminados en tiempo real.',
      },
      {
        title: 'Costo real exacto',
        desc: 'Conoce cuánto te cuesta fabricar cada unidad conforme cambian los precios de proveedor.',
      },
    ],
    features: [
      {
        eyebrow: 'Fórmulas y recetas',
        title: 'Define una vez y produce con consistencia',
        description:
          'Indica qué insumos y cantidades lleva cada producto que elaboras — ideal para panaderías, cosmética artesanal, talleres, carpintería o ensambles.',
        bullets: [
          'Soporte de unidades de medida (kg, g, litros, piezas, metros)',
          'Cálculo instantáneo de cuántas unidades puedes fabricar con tu stock actual',
          'Alertas de insumos faltantes antes de iniciar la producción',
        ],
        metricLabel: 'Descuento stock',
        metricValue: 'Automático',
      },
      {
        eyebrow: 'Producción conectada a venta',
        title: 'Vende tus productos terminados en mostrador, mayoreo y web',
        description:
          'Al finalizar una orden, las unidades terminadas aparecen listas para venderse y facturarse en CFDI 4.0 con su costo unitario actualizado.',
        bullets: [
          'Fabricación parcial o total según avance de taller',
          'Historial de costos por lote para proteger tu margen',
          'Integración directa con compras a proveedores y catálogo web',
        ],
        metricLabel: 'Visibilidad',
        metricValue: 'Punta a punta',
      },
    ],
    testimonial: {
      quote:
        'Antes descontábamos harina, mantequilla y cajas a mano cada semana. Hoy cerramos la orden de horneado y el inventario cuadra al gramo.',
      author: 'Sofía Castellanos',
      business: 'Pastelería Artesanal Alba · Puebla',
    },
    faqs: [
      {
        q: '¿Puedo tener sub-recetas o varias presentaciones del mismo producto?',
        a: 'Sí. Puedes crear fórmulas independientes por presentación o tamaño y el sistema calcula cada costo unitario por separado.',
      },
      {
        q: '¿Funciona con varias sucursales o taller central?',
        a: 'Sí. Puedes fabricar en tu bodega o taller central y generar traspasos hacia tus puntos de venta en un clic.',
      },
    ],
  },

  gastronomia: {
    slug: 'gastronomia',
    badge: 'PuntualPOS Gastronomía · Próximamente (Roadmap)',
    title: 'Salón, comandas, cocina KDS e insumos en un solo flujo sin papel',
    subtitle:
      'Diseñado para restaurantes, cafeterías, bares y comida rápida. Abre mesas, envía comandas con modificadores a cocina y descuenta ingredientes automáticamente.',
    highlights: [
      'Mapa de salón configurable por zonas (Salón, Terraza, Barra)',
      'Monitor de Cocina (KDS) con tiempos de preparación y áreas separadas',
      'Descuento automático de recetas e ingredientes + división de cuentas',
    ],
    ctaLabel: 'Probar Gastronomía 14 días',
    visualKind: 'gastronomia',
    summaryCards: [
      {
        title: 'Mesas y cuentas divididas',
        desc: 'Cambia, une o divide cuentas por persona o platillo sin filas en caja.',
      },
      {
        title: 'Comandas sin errores',
        desc: 'Modificadores obligatorios, términos de cocción y notas claras directo a cocina.',
      },
      {
        title: 'Costeo por platillo',
        desc: 'Cada venta descuenta insumos de almacén y muestra tu margen real por receta.',
      },
    ],
    features: [
      {
        eyebrow: 'Salón y meseros',
        title: 'Toma pedidos rápido y rota mesas sin demoras',
        description:
          'Los meseros capturan pedidos desde tablet o mostrador y el sistema enruta automáticamente bebidas a barra y platillos a cocina caliente o fría.',
        bullets: [
          'Control de tiempo de espera por mesa y alertas visuales',
          'Pre-cuentas con propina sugerida y cobro en mesa con terminal',
          'Autofactura QR en cada ticket para evitar cuellos de botella',
        ],
        metricLabel: 'Errores comanda',
        metricValue: '-85%',
      },
      {
        eyebrow: 'Cocina e inventario',
        title: 'Monitor KDS y recetas conectadas a tu almacén',
        description:
          'Elimina tickets perdidos o ilegibles. Al marcar cada platillo vendido, se descuentan los ingredientes exactos y recibes alertas antes de quedarte sin insumos.',
        bullets: [
          'Cronómetro de salida en pantalla de cocina por orden',
          'Aviso instantáneo cuando un pedido está listo para servir',
          'Control de mermas, cortesía y consumo de personal',
        ],
        metricLabel: 'Control insumos',
        metricValue: 'Al gramo',
      },
    ],
    testimonial: {
      quote:
        'En fines de semana nuestra cocina colapsaba con comandas de papel. Con el KDS de PuntualPOS bajamos los tiempos de salida y sabemos el costo real de cada plato.',
      author: 'Mateo Villalobos',
      business: 'Restaurante Casa Brasa · Querétaro',
    },
    faqs: [
      {
        q: '¿Sirve tanto para restaurantes con meseros como para cafeterías de mostrador?',
        a: 'Sí. Puedes activar el mapa de mesas para servicio en salón o usar el modo mostrador rápido con envío directo a barra y cocina.',
      },
      {
        q: '¿El Monitor de Cocina (KDS) requiere hardware especial?',
        a: 'No. Funciona en cualquier tablet o monitor con navegador web conectado a tu red local.',
      },
    ],
  },
};
