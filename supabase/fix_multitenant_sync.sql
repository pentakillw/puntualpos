-- ============================================================================
-- PuntualPOS — Parche de Aislamiento Multi-Tenant y Eliminación en Cascada
-- Ejecuta este script una sola vez en Supabase -> SQL Editor.
-- Es seguro (idempotente) y no borra tus datos existentes.
-- ============================================================================

-- 1. Aislamiento estricto multi-tenant en is_org_member():
--    Solo miembros activos de la organización pueden leer/escribir sus registros.
--    Esto garantiza que cada tenant (incluido wezzertop@gmail.com y usuarios nuevos)
--    opere únicamente sobre su propia organización.
create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.active = true
  );
$$;

-- 2. Corregir fuga de RLS en profiles:
--    Antes tenía "or is_super_admin = true" (evaluaba la fila destino y dejaba que
--    cualquier usuario leyera el perfil del administrador).
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.organization_members m1
      join public.organization_members m2
        on m1.organization_id = m2.organization_id
      where m1.user_id = (select auth.uid())
        and m1.active = true
        and m2.user_id = public.profiles.id
    )
  );

-- 3. Corregir fuga de RLS en organizations:
--    Antes "org_public_catalog_read" aplicaba también a "authenticated", permitiendo
--    que cualquier usuario autenticado leyera todas las organizaciones con catálogo activo.
drop policy if exists "org_public_catalog_read" on public.organizations;
create policy "org_public_catalog_read" on public.organizations
  for select to anon
  using ((catalog_config->>'enabled')::boolean = true);

-- 4. Permitir eliminar productos aunque tengan historial en traspasos, ajustes o fabricación
--    (preservando el nombre histórico del producto en los registros pasados con SET NULL).
alter table public.stock_transfer_items
  alter column product_id drop not null;
alter table public.stock_transfer_items
  drop constraint if exists stock_transfer_items_product_id_fkey;
alter table public.stock_transfer_items
  add constraint stock_transfer_items_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;

alter table public.stock_adjustment_items
  alter column product_id drop not null;
alter table public.stock_adjustment_items
  drop constraint if exists stock_adjustment_items_product_id_fkey;
alter table public.stock_adjustment_items
  add constraint stock_adjustment_items_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;

alter table public.manufacturing_orders
  alter column product_id drop not null;
alter table public.manufacturing_orders
  drop constraint if exists manufacturing_orders_product_id_fkey;
alter table public.manufacturing_orders
  add constraint manufacturing_orders_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;

alter table public.manufacturing_order_inputs
  alter column product_id drop not null;
alter table public.manufacturing_order_inputs
  drop constraint if exists manufacturing_order_inputs_product_id_fkey;
alter table public.manufacturing_order_inputs
  add constraint manufacturing_order_inputs_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;
