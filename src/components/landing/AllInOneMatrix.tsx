import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Barcode,
  Boxes,
  CalendarClock,
  ChefHat,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Image,
  Layers,
  LayoutGrid,
  Lock,
  Monitor,
  Percent,
  QrCode,
  Receipt,
  Repeat,
  Shield,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Tag,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface Capability {
  icon: LucideIcon;
  title: string;
  desc: string;
}

const categories: { id: string; label: string; items: Capability[] }[] = [
  {
    id: 'inventario',
    label: 'Inventario',
    items: [
      { icon: Store, title: 'Almacenes y Sucursales', desc: 'Existencias independientes y visibilidad consolidada.' },
      { icon: Image, title: 'Catálogo con Fotos', desc: 'Identificación rápida de productos en pantalla táctil.' },
      { icon: Barcode, title: 'Etiquetas de Barras', desc: 'Generación e impresión masiva de códigos SKU.' },
      { icon: Boxes, title: 'Kits y Fabricación', desc: 'Ensambla productos y descuenta materias primas.' },
      { icon: Layers, title: 'Variantes', desc: 'Tallas, colores, sabores y presentaciones.' },
      { icon: ClipboardList, title: 'Apartados', desc: 'Reserva mercancía con anticipos y fechas límite.' },
      { icon: ArrowLeftRight, title: 'Traspasos', desc: 'Envío y recepción auditada entre sucursales.' },
      { icon: CalendarClock, title: 'Lotes y Caducidades', desc: 'Alertas preventivas para farmacias y alimentos.' },
    ],
  },
  {
    id: 'gastronomia',
    label: 'Gastronomía',
    items: [
      { icon: LayoutGrid, title: 'Mapa de Mesas', desc: 'Salón, terraza y barra con estado en tiempo real.' },
      { icon: Monitor, title: 'Monitor de Cocina (KDS)', desc: 'Comandas digitales con tiempos de preparación.' },
      { icon: ClipboardList, title: 'Comandas a Barra', desc: 'Enrutamiento automático por estación de trabajo.' },
      { icon: ChefHat, title: 'Recetas e Insumos', desc: 'Descuento exacto de gramajes por platillo vendido.' },
      { icon: SlidersHorizontal, title: 'Modificadores y Notas', desc: 'Extras, términos y aclaraciones para cocina.' },
      { icon: Receipt, title: 'Cuentas Divididas', desc: 'Separa por comensal o por consumo en segundos.' },
      { icon: Percent, title: 'Control de Propinas', desc: 'Reparto claro por turno y por mesero.' },
      { icon: CreditCard, title: 'Cobro en Mesa', desc: 'Envío directo del monto a terminal portátil.' },
    ],
  },
  {
    id: 'ventas',
    label: 'Ventas y Facturación',
    items: [
      { icon: ShoppingCart, title: 'Modo Sin Internet', desc: 'Opera continuamente y sincroniza al reconectar.' },
      { icon: FileText, title: 'CFDI 4.0 Ilimitado', desc: 'Timbrado directo ante el SAT sin paquetes extra.' },
      { icon: QrCode, title: 'Portal Autofactura', desc: 'El cliente escanea su ticket y descarga XML + PDF.' },
      { icon: FileSpreadsheet, title: 'Factura Global', desc: 'Cierre diario o mensual de ventas al público.' },
      { icon: CreditCard, title: 'Pagos Mixtos', desc: 'Efectivo, tarjeta y transferencia en un cobro.' },
      { icon: Tag, title: 'Listas de Precios', desc: 'Menudeo, mayoreo y tarifas por cliente.' },
      { icon: Repeat, title: 'Devoluciones y Notas', desc: 'Cancelaciones controladas con motivo y permiso.' },
      { icon: Wallet, title: 'Crédito a Clientes', desc: 'Estados de cuenta, abonos y límites de crédito.' },
    ],
  },
  {
    id: 'finanzas',
    label: 'Finanzas y Control',
    items: [
      { icon: TrendingUp, title: 'Utilidad Neta', desc: 'Margen real por sucursal, categoría y producto.' },
      { icon: Lock, title: 'Cortes Ciegos', desc: 'Cuadre de caja por turno sin alteraciones.' },
      { icon: Truck, title: 'Proveedores y Compras', desc: 'Órdenes de compra y cuentas por pagar.' },
      { icon: Wallet, title: 'Registro de Gastos', desc: 'Salidas de efectivo clasificadas desde caja.' },
      { icon: Users, title: 'Roles y Permisos', desc: 'Restringe descuentos, cancelaciones y reportes.' },
      { icon: UserCheck, title: 'Comisiones', desc: 'Cálculo automático por vendedor y meta.' },
      { icon: FileSpreadsheet, title: 'Exportación Contable', desc: 'Reportes en Excel listos para tu contador.' },
      { icon: Shield, title: 'Bitácora de Auditoría', desc: 'Registro histórico de cada movimiento crítico.' },
    ],
  },
];

export function AllInOneMatrix() {
  const [selected, setSelected] = useState(categories[0].id);
  const activeCat = categories.find((c) => c.id === selected) ?? categories[0];

  return (
    <section id="capacidades" className="py-20 sm:py-28 bg-zinc-950 text-white border-t border-zinc-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-400 mb-3">
              Arquitectura modular
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              Profundidad operativa sin cambiar de sistema
            </h2>
          </div>

          <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-zinc-900 border border-zinc-800 self-start">
            {categories.map((cat) => {
              const isActive = cat.id === selected;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelected(cat.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <motion.div
          key={activeCat.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-zinc-800 border border-zinc-800 rounded-2xl overflow-hidden"
        >
          {activeCat.items.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="bg-zinc-950 p-6 hover:bg-zinc-900/90 transition-colors"
              >
                <Icon className="h-5 w-5 text-emerald-400 mb-4" />
                <h3 className="font-display font-bold text-sm sm:text-base text-white">{cap.title}</h3>
                <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 leading-relaxed">{cap.desc}</p>
              </div>
            );
          })}
        </motion.div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-zinc-800/80">
          <p className="text-sm text-zinc-400">
            Todas las actualizaciones fiscales y mejoras del sistema se incluyen sin costo adicional.
          </p>
          <Link
            to="/registro"
            className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm transition-colors shrink-0"
          >
            Comenzar prueba de 14 días
          </Link>
        </div>
      </div>
    </section>
  );
}
