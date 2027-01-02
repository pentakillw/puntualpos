export interface PlanDefinition {
  id: 'inicial' | 'esencial' | 'avanzado' | 'pro';
  name: string;
  desc: string;
  monthly: number;
  annual: number;
  featured?: boolean;
  cta: string;
  features: string[];
}

export interface AddonDefinition {
  id: 'fabricacion' | 'mayorista_b2b' | 'conciliacion_bancaria' | 'marca_blanca';
  name: string;
  desc: string;
  monthly: number;
  annual: number;
}

/**
 * Fuente única de verdad de planes y complementos de PuntualPOS.
 * Consumida por Landing (`/`), Precios (`/precios`), Mi Suscripción y SuperAdmin.
 */
export const PUNTUAL_PLANS: PlanDefinition[] = [
  {
    id: 'inicial',
    name: 'Inicial',
    desc: 'Para emprendedores y tiendas de una caja que inician su control digital.',
    monthly: 399,
    annual: 299,
    featured: false,
    cta: 'Empezar gratis 14 días',
    features: [
      'Usuarios ilimitados en 1 caja',
      'Productos y ventas ilimitadas',
      'Punto de venta con modo offline',
      'Control de existencias y tickets térmicos',
      'Recargas y pago de servicios',
      '5 facturas CFDI 4.0 al mes',
    ],
  },
  {
    id: 'esencial',
    name: 'Esencial',
    desc: 'El estándar para comercios con catálogo en línea, créditos y compras.',
    monthly: 649,
    annual: 489,
    featured: false,
    cta: 'Probar Esencial 14 días',
    features: [
      'Todo lo de Inicial +',
      'Cortes de caja ciegos y compras XML',
      'Catálogo en línea sincronizado',
      'Ventas a crédito y múltiples listas de precios',
      '25 facturas CFDI 4.0 al mes',
      'Reportes de rentabilidad y utilidad neta',
    ],
  },
  {
    id: 'avanzado',
    name: 'Avanzado',
    desc: 'Ideal para negocios con varias sucursales, almacenes, promociones y lealtad.',
    monthly: 1090,
    annual: 790,
    featured: true,
    cta: 'Probar Avanzado 14 días',
    features: [
      'Todo lo de Esencial +',
      'Multi-sucursal, traspasos y almacenes',
      'Kits, apartados, promociones y monedero electrónico',
      '60 facturas CFDI 4.0 al mes',
      'Modo Gastronomía (Mesas + KDS · Próximamente)',
      'Soporte prioritario por WhatsApp',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    desc: 'Operación completa con facturación ilimitada y control financiero total.',
    monthly: 1690,
    annual: 1290,
    featured: false,
    cta: 'Probar Pro 14 días',
    features: [
      'Todo lo de Avanzado +',
      'Facturas CFDI 4.0 ilimitadas + autofactura QR',
      'Almacenes ilimitados y cuentas por pagar',
      'Comisiones por vendedor y crédito personalizado',
      'Abono múltiple a deudas y reportes ejecutivos',
      'Ejecutivo de incorporación dedicado',
    ],
  },
];

export const PUNTUAL_ADDONS: AddonDefinition[] = [
  {
    id: 'fabricacion',
    name: 'Módulo de Fabricación',
    desc: 'Fórmulas, órdenes de producción y descuento automático de materias primas.',
    monthly: 249,
    annual: 189,
  },
  {
    id: 'mayorista_b2b',
    name: 'Catálogo Mayorista B2B',
    desc: 'Listas de precios privadas y pedidos al mayoreo con experiencia dedicada.',
    monthly: 249,
    annual: 189,
  },
  {
    id: 'conciliacion_bancaria',
    name: 'Conciliación Bancaria',
    desc: 'Cruza tus movimientos bancarios contra ventas y cortes de caja automáticamente.',
    monthly: 149,
    annual: 109,
  },
  {
    id: 'marca_blanca',
    name: 'Marca Blanca',
    desc: 'Oculta el logotipo de PuntualPOS en tickets digitales, correos y tienda web.',
    monthly: 149,
    annual: 109,
  },
];

export function resolvePlanDisplayName(planKey?: string | null): string {
  const key = (planKey || '').toLowerCase();
  if (key === 'trial' || !key) return 'Prueba gratuita';
  if (key === 'inicial' || key === 'emprendedor') return 'Plan Inicial';
  if (key === 'esencial' || key === 'crecimiento') return 'Plan Esencial';
  if (key === 'avanzado') return 'Plan Avanzado';
  if (key === 'pro' || key === 'empresarial') return 'Plan Pro';
  if (key === 'personalizado') return 'Plan Personalizado';
  return `Plan ${planKey}`;
}
