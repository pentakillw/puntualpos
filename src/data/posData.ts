export interface PosProduct {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  meta?: string;
  unit?: string;
  image?: string;
  price: number;
  stock: number;
  accent: string;
}

export interface PosCartItem {
  id: string;
  productId?: string;
  name: string;
  sku?: string;
  image?: string;
  unitPrice: number;
  quantity: number;
  isManual?: boolean;
}

export interface PosCustomer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  rfc?: string;
  creditLimit: number;
  balance: number;
}

export interface PosTicketTab {
  id: string;
  label: string;
  mode: 'venta' | 'pedido';
  items: PosCartItem[];
  customer: PosCustomer | null;
  seller: string;
  discountPercent: number;
  note: string;
}

export const initialPosProducts: PosProduct[] = [
  { id: 'p1', sku: 'MAY-390', barcode: '7501003336101', name: 'Mayonesa McCormick 390g', category: 'Abarrotes', price: 42.5, stock: 94, accent: 'bg-amber-500' },
  { id: 'p2', sku: 'NES-200', barcode: '7501058617705', name: 'Nescafé Clásico 200g', category: 'Bebidas', price: 108.9, stock: 93, accent: 'bg-zinc-900' },
  { id: 'p3', sku: 'PAN-680', barcode: '7501000111209', name: 'Pan Blanco Grande 680g', category: 'Abarrotes', price: 49.0, stock: 197, accent: 'bg-sky-600' },
  { id: 'p4', sku: 'ZUC-540', barcode: '7501008023624', name: 'Cereal Chocolate 540g', category: 'Snacks', price: 124.9, stock: 298, accent: 'bg-orange-600' },
  { id: 'p5', sku: 'LEC-100', barcode: '7501020512205', name: 'Leche Entera 1 Litro', category: 'Lácteos', price: 29.5, stock: 64, accent: 'bg-blue-600' },
  { id: 'p6', sku: 'ACE-900', barcode: '7501039121108', name: 'Aceite Vegetal Puro 900ml', category: 'Abarrotes', price: 46.0, stock: 52, accent: 'bg-yellow-600' },
  { id: 'p7', sku: 'AGU-150', barcode: '7501086801046', name: 'Agua Natural 1.5 L', category: 'Bebidas', price: 18.0, stock: 140, accent: 'bg-cyan-600' },
  { id: 'p8', sku: 'GAL-180', barcode: '7501000622101', name: 'Galletas Chispas Pack 180g', category: 'Snacks', price: 32.0, stock: 81, accent: 'bg-emerald-600' },
  { id: 'p9', sku: 'YOG-900', barcode: '7501032398606', name: 'Yogurt Griego Natural 900g', category: 'Lácteos', price: 74.0, stock: 28, accent: 'bg-teal-600' },
  { id: 'p10', sku: 'REF-250', barcode: '7501055303779', name: 'Refresco Cola 2.5 L', category: 'Bebidas', price: 38.0, stock: 75, accent: 'bg-rose-600' },
  { id: 'p11', sku: 'REC-100', barcode: '9900000001001', name: 'Recarga Tiempo Aire $100', category: 'Servicios', price: 100.0, stock: 999, accent: 'bg-emerald-700' },
  { id: 'p12', sku: 'CFE-SRV', barcode: '9900000002002', name: 'Pago de Servicio (Comisión)', category: 'Servicios', price: 15.0, stock: 999, accent: 'bg-zinc-800' },
];

export const initialPosCustomers: PosCustomer[] = [
  { id: 'c1', name: 'María Guadalupe Rojas', phone: '55 4120 8891', rfc: 'ROGM880412H12', creditLimit: 1500, balance: 124.9 },
  { id: 'c2', name: 'Taller Mecánico Hermanos Cruz', phone: '55 3910 2210', rfc: 'TMH190522A91', creditLimit: 8000, balance: 0 },
  { id: 'c3', name: 'Cafetería Monte Azul', phone: '55 7712 4093', rfc: 'CMA210815K40', creditLimit: 5000, balance: 450 },
  { id: 'c4', name: 'Javier Morales', phone: '55 6019 3340', creditLimit: 1000, balance: 0 },
];

export const posSellers = ['Daniel Duarte (Caja 1)', 'Sofía Ramírez', 'Carlos Méndez'];
