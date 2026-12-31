-- ============================================================================
-- PuntualPOS — Configuración de Supabase Storage Multi-Tenant (RLS Estricto)
-- Ejecutar en Supabase -> SQL Editor (idempotente).
--
-- Estructura de rutas obligatoria: {organization_id}/{carpeta}/{archivo}
-- Buckets:
--   1. public-assets     -> Logos de tienda y fotos de productos (lectura pública)
--   2. private-documents -> XML/PDF de compras, comprobantes de pago y CSD (privado)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'public-assets',
  'public-assets',
  true,
  5242880, -- 5 MB
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'private-documents',
  'private-documents',
  false,
  10485760, -- 10 MB
  array[
    'application/pdf',
    'application/xml',
    'text/xml',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/octet-stream',
    'application/x-x509-ca-cert'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Helper seguro para extraer el primer segmento UUID de la ruta de Storage
create or replace function public.storage_folder_org_id(object_name text)
returns uuid
language plpgsql
immutable
as $$
declare
  v_first text;
begin
  v_first := (storage.foldername(object_name))[1];
  if v_first ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_first::uuid;
  end if;
  return null;
end;
$$;

-- Políticas para bucket public-assets
drop policy if exists "public_assets_select_all" on storage.objects;
create policy "public_assets_select_all" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'public-assets');

drop policy if exists "public_assets_insert_org" on storage.objects;
create policy "public_assets_insert_org" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'public-assets'
    and public.is_org_member(public.storage_folder_org_id(name))
  );

drop policy if exists "public_assets_update_org" on storage.objects;
create policy "public_assets_update_org" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'public-assets'
    and public.is_org_member(public.storage_folder_org_id(name))
  );

drop policy if exists "public_assets_delete_org" on storage.objects;
create policy "public_assets_delete_org" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'public-assets'
    and public.is_org_member(public.storage_folder_org_id(name))
  );

-- Políticas para bucket private-documents (estrictamente privado por tenant)
drop policy if exists "private_docs_select_org" on storage.objects;
create policy "private_docs_select_org" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'private-documents'
    and public.is_org_member(public.storage_folder_org_id(name))
  );

drop policy if exists "private_docs_insert_org" on storage.objects;
create policy "private_docs_insert_org" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'private-documents'
    and public.is_org_member(public.storage_folder_org_id(name))
  );

drop policy if exists "private_docs_update_org" on storage.objects;
create policy "private_docs_update_org" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'private-documents'
    and public.is_org_member(public.storage_folder_org_id(name))
  );

drop policy if exists "private_docs_delete_org" on storage.objects;
create policy "private_docs_delete_org" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'private-documents'
    and public.is_org_member(public.storage_folder_org_id(name))
  );
