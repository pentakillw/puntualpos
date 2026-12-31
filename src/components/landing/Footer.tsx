import { Link } from 'react-router-dom';
import { Mail, Phone } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';

const columns = [
  {
    title: 'Producto',
    links: [
      { label: 'Punto de Venta', to: '/producto/punto-de-venta' },
      { label: 'Control de Inventario', to: '/producto/inventario' },
      { label: 'Facturación CFDI 4.0', to: '/producto/facturacion' },
      { label: 'Tienda en Línea', to: '/producto/tienda-en-linea' },
      { label: 'Recargas y Servicios', to: '/producto/recargas-y-servicios' },
      { label: 'Fabricación', to: '/producto/fabricacion' },
      { label: 'Gastronomía (Mesas y KDS)', to: '/producto/gastronomia' },
    ],
  },
  {
    title: 'Industrias',
    links: [
      { label: 'Moda y Calzado', to: '/industrias/moda' },
      { label: 'Farmacias', to: '/industrias/farmacias' },
      { label: 'Abarrotes y Minisúper', to: '/industrias/abarrotes' },
      { label: 'Refaccionarias', to: '/industrias/refaccionarias' },
      { label: 'Papelerías', to: '/industrias/papelerias' },
      { label: 'Cosméticos y Belleza', to: '/industrias/belleza' },
      { label: 'Ferreterías', to: '/industrias/ferreterias' },
      { label: 'Electrónica', to: '/industrias/electronica' },
      { label: 'Restaurantes y Cafés', to: '/industrias/restaurantes' },
    ],
  },
  {
    title: 'Empresa',
    links: [
      { label: 'Planes y Precios', to: '/precios' },
      { label: 'Programa de Socios', to: '/socios' },
      { label: 'Preguntas Frecuentes', to: '/#faq' },
      { label: 'Ingresar a mi cuenta', to: '/login' },
      { label: 'Crear cuenta gratis', to: '/registro' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="bg-white border-t border-zinc-200/80 pt-14 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-zinc-100">
          <div className="lg:col-span-4 space-y-4">
            <Link to="/">
              <BrandLogo size="md" />
            </Link>
            <p className="text-sm text-zinc-500 max-w-xs leading-relaxed">
              Sistema en la nube de punto de venta, inventario, gastronomía y facturación electrónica para negocios en México y LATAM.
            </p>
            <div className="space-y-2 text-sm text-zinc-600 pt-1">
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-emerald-600" />
                +52 55 8940 2100
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-emerald-600" />
                hola@puntualpos.com
              </p>
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-8">
            {columns.map((col) => (
              <div key={col.title}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-950 mb-4">
                  {col.title}
                </h3>
                <ul className="space-y-2.5">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        to={link.to}
                        className="text-sm text-zinc-500 hover:text-emerald-700 transition-colors"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
          <p>© {new Date().getFullYear()} PuntualPOS. Todos los derechos reservados.</p>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-zinc-700 transition-colors">
              Ingresar
            </Link>
            <Link to="/registro" className="hover:text-zinc-700 transition-colors">
              Probar gratis
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
