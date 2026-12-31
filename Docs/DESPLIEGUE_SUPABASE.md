# Guía de Despliegue y Producción — PuntualPOS (Supabase)

Sigue estos 4 pasos una sola vez para dejar **PuntualPOS** operando al 100% en producción con resiliencia ACID, Storage multi-tenant, invitación real de empleados y timbrado CFDI 4.0.

---

## Paso 1 — Ejecutar los scripts SQL en Supabase

Abre **Supabase Dashboard → SQL Editor** y ejecuta en este orden (todos son idempotentes y seguros):

1. `supabase/schema.sql` *(solo si es una base de datos nueva)*
2. `supabase/fix_multitenant_sync.sql`
3. `supabase/resilience_upgrade.sql` *(RPCs ACID, idempotencia, contadores atómicos, protección fiscal/cortes, índice único de código de barras y publicación Realtime completa)*
4. `supabase/storage_setup.sql` *(buckets `public-assets` y `private-documents` con RLS estricto por `organization_id`)*
5. `supabase/cash_shifts_upgrade.sql` *(turnos formales de caja `cash_register_sessions`, apertura/cierre atómico por cajero y regla de 1 turno abierto por caja)*
6. `supabase/scale_indexes_and_hardening.sql` *(37 índices multi-tenant y parciales para operar 30–40+ negocios en paralelo sin Full Table Scans)*

---

## Paso 2 — Desplegar las Supabase Edge Functions

Desde la raíz del proyecto (usa `pnpm dlx`, no necesitas instalar el CLI globalmente en Windows):

```powershell
pnpm dlx supabase login
pnpm dlx supabase link --project-ref TU_PROJECT_REF

# 1. Invitación real de empleados por correo y gestión de equipo
pnpm dlx supabase functions deploy invite-member

# 2. Timbrado y cancelación CFDI 4.0 vía PAC (Facturapi)
pnpm dlx supabase functions deploy stamp-cfdi
```

---

## Paso 3 — Configurar Secrets para Facturación CFDI 4.0 (PAC)

Sin esta llave, `stamp-cfdi` opera automáticamente en **modo Sandbox (`Factura de Prueba`)** para que puedas probar sin errores. Cuando quieras timbrar ante el SAT con **Facturapi**, configura tu llave secreta:

```powershell
# Para pruebas reales en Facturapi Sandbox:
pnpm dlx supabase secrets set FACTURAPI_SECRET_KEY=sk_test_XXXXXXXXXXXXXXXX

# Para producción legal ante el SAT:
pnpm dlx supabase secrets set FACTURAPI_SECRET_KEY=sk_live_XXXXXXXXXXXXXXXX
```

---

## Paso 4 — Variables de Entorno del Frontend (`.env.local` / Vercel / Netlify)

```env
VITE_SUPABASE_URL=https://TU_PROYECTO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

---

## Mantenimiento Opcional (Limpieza de Idempotencia)

Para mantener ligera la tabla `idempotency_keys`, puedes programar un cron mensual en Supabase (`pg_cron`):

```sql
select cron.schedule(
  'cleanup-idempotency-keys',
  '0 4 1 * *',
  $$ select public.rpc_cleanup_old_idempotency_keys(); $$
);
```
