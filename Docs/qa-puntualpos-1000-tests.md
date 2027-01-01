# Catálogo Maestro de 1,000 Pruebas QA — PuntualPOS (`PP-0001` – `PP-1000`)

## Arquitectura de Sesión Única (`storageState`)
1. **Setup único (`tests/e2e/qa1000/auth.setup.ts`)**: inicia sesión **1 sola vez** en `/login` y guarda cookies + `localStorage` (JWT de Supabase) en `.auth/primary-session.json` (y opcionalmente `.auth/tenant-normal.json` para pruebas de bloqueo a no-admins). Ambos archivos están excluidos en `.gitignore`.
2. **Manifiesto maestro (`tests/qa-1000-manifest.json`)**: generado por `pnpm qa:manifest` (`scripts/generate-qa-1000-manifest.mjs`) con exactamente **1,000 casos** (`PP-0001` a `PP-1000`).
3. **Runner continuo (`tests/e2e/qa1000/qa-1000.spec.ts`)**: reutiliza la sesión única sin volver a iniciar sesión, captura `console.error`, `pageerror` y respuestas HTTP `>= 400`, nunca aborta el lote completo ante un fallo puntual y genera automáticamente:
   - `reports/qa-results.json`
   - `reports/qa-results.csv`
   - `reports/qa-summary.md`
4. **Aislamiento de datos**: todo registro creado durante la corrida utiliza prefijo `QA_PP_` y se bloquea automáticamente contra producción (`puntualpos.com`) salvo que se defina `E2E_ALLOW_MUTATIONS=1`.

---

## Bloques del Catálogo (10 bloques × 100 casos)

| Bloque | Rango | Módulo | Enfoque Principal |
|---|---|---|---|
| **1** | `PP-0001` – `PP-0100` | Sesión única, navegación, multi-tenant y seguridad | Persistencia `storageState`, rutas/subrutas, aislamiento RLS/IDOR, roles/permisos, Super-Admin (`wezzertop@gmail.com`), consola y latencia |
| **2** | `PP-0101` – `PP-0200` | Punto de Venta (POS) — carrito, cobros y caja | Búsqueda SKU/barcode/nombre, cantidades `+/-`, descuentos `%`, IVA/IEPS, 6 métodos de pago, cambio exacto, Point Smart 2 / Clip, apertura/cortes de caja |
| **3** | `PP-0201` – `PP-0300` | Ventas, tickets, devoluciones e historial | Historial, filtros, edición de venta, devoluciones/notas de crédito, consistencia contable Venta ↔ Caja ↔ Kardex, CFDI 4.0 |
| **4** | `PP-0301` – `PP-0400` | Pedidos y sincronización multi-portal | Pedidos POS/Online, cotizaciones convertibles, propagación a Pedidos/Ventas/Portal Cliente/Almacén, cambios de estado, idempotencia |
| **5** | `PP-0401` – `PP-0500` | Productos, variantes, precios y etiquetas | CRUD de productos/servicios, validación de duplicados, listas de precios, etiquetas, medios/imágenes |
| **6** | `PP-0501` – `PP-0600` | Inventario, kardex y transferencias | Descuento de stock por venta, compras, ajustes/conteos, traspasos entre sucursales, stock negativo, kardex |
| **7** | `PP-0601` – `PP-0700` | Clientes y Portales de Cliente | CRUD clientes, RFC/CFDI, crédito/cobranza, monedero, vinculación y aislamiento del Portal de Clientes |
| **8** | `PP-0701` – `PP-0800` | Proveedores, compras y cuentas por pagar | CRUD proveedores, compras/gastos, importar XML, pagos a proveedores y reportes |
| **9** | `PP-0801` – `PP-0900` | Tienda en Línea y pedidos online | Catálogo público `/tienda`, categorías/filtros, carrito, cálculo de totales, pedidos online, cancelación y responsive |
| **10** | `PP-0901` – `PP-1000` | Configuraciones, reportes, CRM Super-Admin y resiliencia | 22 pantallas de Preferencias, reportes financieros sin `NaN`, Super-Admin & CRM (`wezzertop@gmail.com`), resiliencia y reporte consolidado |

---

## Ejecución Rápida (PowerShell)

```powershell
$env:PLAYWRIGHT_BASE_URL = "https://staging.puntualpos.com"
$env:E2E_EMAIL = "wezzertop@gmail.com"
$env:E2E_PASSWORD = Read-Host "Contraseña" -AsSecureString | ForEach-Object { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($_)) }

# Correr los 1,000 casos en sesión única (headless rápido)
pnpm test:e2e:1000:headless

# O ver Chrome en vivo (puedes filtrar por bloques con QA_BLOCKS="1,2,4")
$env:QA_BLOCKS = "1,2,4"
pnpm test:e2e:1000
```
