-- Ejecutar en SQL Editor de un proyecto dedicado a la demostración.
create table if not exists public.otc_google_connections (
  namespace text primary key check (namespace ~ '^[0-9a-f]{64}$'),
  revision uuid not null,
  ciphertext text not null
);
alter table public.otc_google_connections enable row level security;
revoke all on table public.otc_google_connections from public, anon, authenticated;
grant select, insert, update on table public.otc_google_connections to service_role;
-- No se crean políticas de acceso para el navegador.
