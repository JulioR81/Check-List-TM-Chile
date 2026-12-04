-- =====================================================================
-- Check List de Apertura · Trattoria Mambrino — Esquema Supabase
-- (ya aplicado en el proyecto checklist-apertura-tm; se guarda como referencia)
-- =====================================================================

-- ============ CATÁLOGOS ============
create table public.bloques (
  id smallint generated always as identity primary key,
  nombre text not null unique check (length(trim(nombre)) between 2 and 60),
  orden smallint not null default 0
);
create table public.estados (
  codigo text primary key check (codigo ~ '^[a-z_]+$'),
  nombre text not null unique,
  orden smallint not null,
  cuenta_en_avance boolean not null default true,
  es_final boolean not null default false
);
create table public.prioridades (
  codigo text primary key check (codigo ~ '^[a-z_]+$'),
  nombre text not null unique,
  orden smallint not null
);
create table public.locales (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (length(trim(codigo)) between 2 and 20),
  marca text not null check (length(trim(marca)) between 2 and 60),
  nombre text not null check (length(trim(nombre)) between 2 and 120),
  ciudad text, pais text,
  titulo_checklist text not null default 'Check List de Apertura',
  fecha_apertura date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.responsables (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 2 and 80),
  cargo text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index responsables_nombre_uk on public.responsables (lower(trim(nombre)));

create table public.areas (
  id uuid primary key default gen_random_uuid(),
  local_id uuid not null references public.locales(id) on delete cascade,
  bloque_id smallint references public.bloques(id) on delete set null,
  nombre text not null check (length(trim(nombre)) between 2 and 80),
  orden integer not null default 0,
  codigo_origen text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index areas_local_nombre_uk on public.areas (local_id, lower(trim(nombre)));
create index areas_local_orden_idx on public.areas (local_id, orden);

create table public.tareas (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id) on delete cascade,
  padre_id uuid references public.tareas(id) on delete cascade,
  texto text not null check (length(trim(texto)) between 1 and 500),
  responsable_id uuid references public.responsables(id) on delete set null,
  fecha_limite date,
  estado text not null default 'pendiente' references public.estados(codigo) on update cascade,
  prioridad text references public.prioridades(codigo) on update cascade on delete set null,
  nota text check (nota is null or length(nota) <= 4000),
  orden integer,
  codigo_origen text,
  completada_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text default (auth.jwt() ->> 'email'),
  updated_by text default (auth.jwt() ->> 'email'),
  constraint tareas_no_autopadre check (padre_id is null or padre_id <> id)
);
create index tareas_area_orden_idx on public.tareas (area_id, orden);
create index tareas_padre_idx on public.tareas (padre_id);
create index tareas_responsable_idx on public.tareas (responsable_id);
create index tareas_estado_idx on public.tareas (estado);
create index tareas_prioridad_idx on public.tareas (prioridad);
create index tareas_fecha_idx on public.tareas (fecha_limite) where fecha_limite is not null;

create table public.tarea_fotos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas(id) on delete cascade,
  storage_path text not null unique,
  nombre_archivo text,
  subida_por text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create index tarea_fotos_tarea_idx on public.tarea_fotos (tarea_id);

create table public.usuarios_autorizados (
  email text primary key check (email = lower(email) and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nombre text,
  rol text not null default 'editor' check (rol in ('admin','editor','lector')),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.historial (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text not null,
  accion text not null check (accion in ('INSERT','UPDATE','DELETE')),
  datos_antes jsonb,
  datos_despues jsonb,
  usuario_email text,
  fecha timestamptz not null default now()
);
create index historial_fecha_idx on public.historial (fecha desc);
create index historial_registro_idx on public.historial (tabla, registro_id);

-- ============ FUNCIONES DE ROL ============
create or replace function public.mi_rol() returns text language sql stable security definer set search_path = '' as $$
  select u.rol from public.usuarios_autorizados u where u.email = lower(auth.jwt() ->> 'email') and u.activo $$;
create or replace function public.puede_ver() returns boolean language sql stable set search_path = '' as $$ select public.mi_rol() is not null $$;
create or replace function public.puede_editar() returns boolean language sql stable set search_path = '' as $$ select coalesce(public.mi_rol() in ('admin','editor'), false) $$;
create or replace function public.es_admin() returns boolean language sql stable set search_path = '' as $$ select coalesce(public.mi_rol() = 'admin', false) $$;

-- ============ TRIGGERS DE NEGOCIO ============
-- tareas: 1 solo nivel de subtareas, subtarea hereda área del padre, orden automático,
-- fecha de completado automática, auditoría de quién modificó.
create or replace function public.tg_tareas_validar() returns trigger language plpgsql set search_path = '' as $$
declare p record;
begin
  if new.padre_id is not null then
    select id, area_id, padre_id into p from public.tareas where id = new.padre_id;
    if not found then raise exception 'La tarea principal no existe'; end if;
    if p.padre_id is not null then raise exception 'Solo se permite un nivel de subtareas (la tarea elegida ya es subtarea)'; end if;
    if tg_op = 'UPDATE' and exists (select 1 from public.tareas where padre_id = new.id) then
      raise exception 'Una tarea con subtareas no puede convertirse en subtarea'; end if;
    new.area_id := p.area_id;
  end if;
  if new.orden is null then select coalesce(max(orden),0) + 10 into new.orden from public.tareas where area_id = new.area_id; end if;
  if new.estado = 'ok' and (tg_op = 'INSERT' or old.estado is distinct from 'ok') then new.completada_en := now();
  elsif new.estado <> 'ok' then new.completada_en := null; end if;
  new.texto := trim(new.texto);
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end $$;
-- al mover una tarea de área, sus subtareas la acompañan
create or replace function public.tg_tareas_mover_hijas() returns trigger language plpgsql set search_path = '' as $$
begin if new.area_id is distinct from old.area_id then update public.tareas set area_id = new.area_id where padre_id = new.id; end if; return null; end $$;
create or replace function public.tg_updated_at() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create or replace function public.tg_email_lower() returns trigger language plpgsql set search_path = '' as $$ begin new.email := lower(trim(new.email)); new.updated_at := now(); return new; end $$;
create or replace function public.tg_proteger_ultimo_admin() returns trigger language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'DELETE' and old.rol = 'admin' and old.activo)
     or (tg_op = 'UPDATE' and old.rol = 'admin' and old.activo and (new.rol <> 'admin' or not new.activo)) then
    if (select count(*) from public.usuarios_autorizados where rol = 'admin' and activo and email <> old.email) = 0 then
      raise exception 'Debe quedar al menos un administrador activo'; end if;
  end if;
  return coalesce(new, old);
end $$;
-- historial genérico de todos los cambios
create or replace function public.tg_historial() returns trigger language plpgsql security definer set search_path = '' as $$
declare rid text;
begin
  rid := coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id', to_jsonb(new) ->> 'email', to_jsonb(old) ->> 'email');
  insert into public.historial (tabla, registro_id, accion, datos_antes, datos_despues, usuario_email)
  values (tg_table_name, rid, tg_op, case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end, auth.jwt() ->> 'email');
  return null;
end $$;

create trigger tareas_validar before insert or update on public.tareas for each row execute function public.tg_tareas_validar();
create trigger tareas_mover_hijas after update of area_id on public.tareas for each row execute function public.tg_tareas_mover_hijas();
create trigger locales_upd before update on public.locales for each row execute function public.tg_updated_at();
create trigger areas_upd before update on public.areas for each row execute function public.tg_updated_at();
create trigger responsables_upd before update on public.responsables for each row execute function public.tg_updated_at();
create trigger usuarios_email before insert or update on public.usuarios_autorizados for each row execute function public.tg_email_lower();
create trigger usuarios_ultimo_admin before update or delete on public.usuarios_autorizados for each row execute function public.tg_proteger_ultimo_admin();
create trigger hist_tareas after insert or update or delete on public.tareas for each row execute function public.tg_historial();
create trigger hist_areas after insert or update or delete on public.areas for each row execute function public.tg_historial();
create trigger hist_locales after insert or update or delete on public.locales for each row execute function public.tg_historial();
create trigger hist_responsables after insert or update or delete on public.responsables for each row execute function public.tg_historial();
create trigger hist_fotos after insert or update or delete on public.tarea_fotos for each row execute function public.tg_historial();
create trigger hist_usuarios after insert or update or delete on public.usuarios_autorizados for each row execute function public.tg_historial();

-- ============ VISTAS (para reportes / Excel / Power BI) ============
create view public.v_avance_area with (security_invoker = true) as
select a.id as area_id, a.local_id, a.nombre as area, b.nombre as bloque, a.orden,
  count(t.id) as total,
  count(t.id) filter (where t.estado = 'ok') as completadas,
  count(t.id) filter (where t.estado = 'proceso') as en_proceso,
  count(t.id) filter (where t.estado = 'pendiente') as pendientes,
  count(t.id) filter (where t.estado = 'na') as no_aplica,
  count(t.id) filter (where t.prioridad = 'alta' and t.estado not in ('ok','na')) as altas_abiertas,
  count(t.id) filter (where t.fecha_limite < current_date and t.estado not in ('ok','na')) as vencidas,
  case when count(t.id) filter (where t.estado <> 'na') = 0 then 0
       else round(100.0 * count(t.id) filter (where t.estado = 'ok') / count(t.id) filter (where t.estado <> 'na')) end as pct_avance
from public.areas a left join public.bloques b on b.id = a.bloque_id left join public.tareas t on t.area_id = a.id
group by a.id, b.nombre;

create view public.v_tareas_detalle with (security_invoker = true) as
select t.id, l.codigo as local, b.nombre as bloque, a.nombre as area, p.texto as tarea_principal,
  t.texto as tarea, pr.nombre as prioridad, r.nombre as responsable, t.fecha_limite,
  e.nombre as estado, t.nota, t.completada_en, t.updated_at, t.updated_by,
  (select count(*) from public.tarea_fotos f where f.tarea_id = t.id) as fotos
from public.tareas t
join public.areas a on a.id = t.area_id join public.locales l on l.id = a.local_id
left join public.bloques b on b.id = a.bloque_id left join public.tareas p on p.id = t.padre_id
left join public.responsables r on r.id = t.responsable_id left join public.prioridades pr on pr.codigo = t.prioridad
join public.estados e on e.codigo = t.estado;

-- ============ SEGURIDAD (RLS) ============
alter table public.bloques enable row level security;
alter table public.estados enable row level security;
alter table public.prioridades enable row level security;
alter table public.locales enable row level security;
alter table public.responsables enable row level security;
alter table public.areas enable row level security;
alter table public.tareas enable row level security;
alter table public.tarea_fotos enable row level security;
alter table public.usuarios_autorizados enable row level security;
alter table public.historial enable row level security;

create policy "ver catálogos" on public.bloques for select to authenticated using (public.puede_ver());
create policy "admin bloques" on public.bloques for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "ver estados" on public.estados for select to authenticated using (public.puede_ver());
create policy "ver prioridades" on public.prioridades for select to authenticated using (public.puede_ver());
create policy "ver locales" on public.locales for select to authenticated using (public.puede_ver());
create policy "editar locales" on public.locales for update to authenticated using (public.puede_editar()) with check (public.puede_editar());
create policy "crear locales" on public.locales for insert to authenticated with check (public.es_admin());
create policy "borrar locales" on public.locales for delete to authenticated using (public.es_admin());
create policy "ver responsables" on public.responsables for select to authenticated using (public.puede_ver());
create policy "crear responsables" on public.responsables for insert to authenticated with check (public.puede_editar());
create policy "editar responsables" on public.responsables for update to authenticated using (public.puede_editar()) with check (public.puede_editar());
create policy "borrar responsables" on public.responsables for delete to authenticated using (public.es_admin());
create policy "ver areas" on public.areas for select to authenticated using (public.puede_ver());
create policy "crear areas" on public.areas for insert to authenticated with check (public.puede_editar());
create policy "editar areas" on public.areas for update to authenticated using (public.puede_editar()) with check (public.puede_editar());
create policy "borrar areas" on public.areas for delete to authenticated using (public.es_admin());
create policy "ver tareas" on public.tareas for select to authenticated using (public.puede_ver());
create policy "crear tareas" on public.tareas for insert to authenticated with check (public.puede_editar());
create policy "editar tareas" on public.tareas for update to authenticated using (public.puede_editar()) with check (public.puede_editar());
create policy "borrar tareas" on public.tareas for delete to authenticated using (public.puede_editar());
create policy "ver fotos" on public.tarea_fotos for select to authenticated using (public.puede_ver());
create policy "crear fotos" on public.tarea_fotos for insert to authenticated with check (public.puede_editar());
create policy "borrar fotos" on public.tarea_fotos for delete to authenticated using (public.puede_editar());
create policy "ver usuarios" on public.usuarios_autorizados for select to authenticated using (public.es_admin() or email = lower(auth.jwt() ->> 'email'));
create policy "admin usuarios" on public.usuarios_autorizados for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "ver historial" on public.historial for select to authenticated using (public.puede_ver());

revoke execute on function public.tg_historial() from public, anon, authenticated;
revoke execute on function public.mi_rol(), public.puede_ver(), public.puede_editar(), public.es_admin() from public, anon;
grant execute on function public.mi_rol(), public.puede_ver(), public.puede_editar(), public.es_admin() to authenticated;
revoke all on all tables in schema public from anon;

-- ============ STORAGE: fotos de evidencia (privado, máx 5 MB) ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-tareas', 'fotos-tareas', false, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy "ver fotos storage" on storage.objects for select to authenticated using (bucket_id = 'fotos-tareas' and public.puede_ver());
create policy "subir fotos storage" on storage.objects for insert to authenticated with check (bucket_id = 'fotos-tareas' and public.puede_editar());
create policy "borrar fotos storage" on storage.objects for delete to authenticated using (bucket_id = 'fotos-tareas' and public.puede_editar());

-- ============ TIEMPO REAL ============
alter publication supabase_realtime add table public.tareas, public.areas, public.locales, public.responsables, public.tarea_fotos;
