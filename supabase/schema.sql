-- Duplex · Órdenes de trabajo — esquema de base de datos para Supabase (PostgreSQL)
-- Pegar completo en Supabase > SQL Editor > New query > Run. Se puede ejecutar una sola vez sobre un proyecto vacío.

create extension if not exists pgcrypto;

-- ───────── Tipos ─────────
create type rol as enum ('oficina','tecnico','cliente');
create type estado_ot as enum ('Nueva','Cotizada','Aprobada','Agendada','En curso','En pausa','Terminada','Cerrada','Cancelada');
create type estado_cot as enum ('Borrador','Enviada','Aprobada','Rechazada');

-- ───────── Tablas ─────────
create table config (
  id int primary key default 1 check (id = 1),
  iva numeric(5,2) not null default 13,
  it numeric(5,2) not null default 3,
  dias_cierre int not null default 10,
  whatsapp text not null default '59163482680'
);
insert into config default values;

create table clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  nit text unique,
  contacto text,
  celular text,
  correo text,
  direccion text,
  creado_en timestamptz not null default now()
);

-- Un perfil por usuario de Supabase Auth. Los técnicos son perfiles con rol 'tecnico'.
-- No hay campos de pago a técnicos (decisión de Alan).
create table perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null default '',
  rol rol not null default 'cliente',
  cliente_id uuid references clientes(id),
  celular text,
  especialidad text,
  tipo text not null default 'Eventual',
  activo boolean not null default true
);

create sequence ot_numero start 1001;
create table ordenes (
  id uuid primary key default gen_random_uuid(),
  numero int not null unique default nextval('ot_numero'),
  cliente_id uuid not null references clientes(id),
  titulo text not null,
  tipo text not null,
  prioridad text not null default 'Media' check (prioridad in ('Alta','Media','Baja')),
  estado estado_ot not null default 'Nueva',
  tecnico_id uuid references perfiles(id),
  direccion text,
  descripcion text,
  cita_fecha date,
  cita_hora time,
  cita_confirmada boolean not null default false,
  cot_estado estado_cot not null default 'Borrador',
  cot_sin_impuestos boolean not null default false,
  informe text,
  terminada_en timestamptz,
  conformidad boolean not null default false,
  cerrada_auto boolean not null default false,
  plan_id uuid,
  creada_en timestamptz not null default now(),
  creada_por uuid references perfiles(id)
);
create index on ordenes (cliente_id);
create index on ordenes (tecnico_id);
create index on ordenes (estado);

create table cotizacion_items (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references ordenes(id) on delete cascade,
  posicion int not null default 0,
  descripcion text not null default '',
  cantidad numeric(12,2) not null default 1 check (cantidad >= 0),
  precio numeric(12,2) not null default 0 check (precio >= 0)
);
create index on cotizacion_items (orden_id);

create table materiales (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  nombre text not null,
  unidad text not null default 'pza',
  stock numeric(12,2) not null default 0,
  minimo numeric(12,2) not null default 0
);

create table orden_materiales (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references ordenes(id) on delete cascade,
  material_id uuid not null references materiales(id),
  cantidad numeric(12,2) not null check (cantidad > 0),
  compra_directa boolean not null default false,  -- comprado para este trabajo: no sale del almacén
  creado_en timestamptz not null default now(),
  creado_por uuid references perfiles(id)
);
create index on orden_materiales (orden_id);

create table fotos (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references ordenes(id) on delete cascade,
  ruta text not null,           -- ruta en el bucket 'fotos': <orden_id>/<archivo>
  subido_por uuid references perfiles(id),
  creado_en timestamptz not null default now()
);
create index on fotos (orden_id);

create table bitacora (
  id bigint generated always as identity primary key,
  orden_id uuid not null references ordenes(id) on delete cascade,
  autor uuid references perfiles(id),
  autor_nombre text not null,
  texto text not null,
  creado_en timestamptz not null default now()
);
create index on bitacora (orden_id, creado_en);

create table planes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id),
  tarea text not null,
  frecuencia_meses int not null check (frecuencia_meses between 1 and 24),
  proxima date not null,
  hora time not null default '09:00',
  tecnico_id uuid references perfiles(id),
  precio numeric(12,2) not null default 0,
  direccion text,
  automatico boolean not null default false   -- Alan crea las OT de mantenimiento a mano
);
alter table ordenes add constraint ordenes_plan_fk foreign key (plan_id) references planes(id) on delete set null;

-- ───────── Funciones de apoyo ─────────
create or replace function mi_rol() returns rol language sql stable security definer set search_path = public as
$$ select rol from perfiles where id = auth.uid() $$;
create or replace function mi_cliente() returns uuid language sql stable security definer set search_path = public as
$$ select cliente_id from perfiles where id = auth.uid() $$;
create or replace function es_oficina() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select rol = 'oficina' and activo from perfiles where id = auth.uid()), false) $$;
create or replace function mi_nombre() returns text language sql stable security definer set search_path = public as
$$ select coalesce((select case when p.rol = 'cliente' then coalesce(c.nombre, p.nombre) when p.rol = 'oficina' then 'Oficina' else p.nombre end
   from perfiles p left join clientes c on c.id = p.cliente_id where p.id = auth.uid()), 'Sistema') $$;
-- ¿Puede el usuario actual ver esta orden?
create or replace function puede_ver(o uuid) returns boolean language sql stable security definer set search_path = public as
$$ select es_oficina() or exists (select 1 from ordenes where id = o and (tecnico_id = auth.uid() or cliente_id = mi_cliente())) $$;

create or replace function anotar(o uuid, t text) returns void language sql security definer set search_path = public as
$$ insert into bitacora (orden_id, autor, autor_nombre, texto) values (o, auth.uid(), mi_nombre(), t) $$;

-- Perfil automático al registrarse un usuario (rol cliente por defecto; la oficina lo cambia)
create or replace function nuevo_usuario() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre) values (new.id, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger al_crear_usuario after insert on auth.users for each row execute function nuevo_usuario();

-- Registrar en la bitácora cada cambio de estado
create or replace function log_estado() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado is distinct from old.estado then
    insert into bitacora (orden_id, autor, autor_nombre, texto)
    values (new.id, auth.uid(), mi_nombre(), format('Estado: %s → %s', old.estado, new.estado));
  end if;
  if new.estado = 'Terminada' and old.estado <> 'Terminada' then new.terminada_en := now(); end if;
  return new;
end $$;
create trigger ordenes_log_estado before update on ordenes for each row execute function log_estado();

-- Mantener el stock al registrar o quitar materiales (solo lo que sale del almacén)
create or replace function mover_stock() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and not new.compra_directa then
    update materiales set stock = stock - new.cantidad where id = new.material_id;
  elsif tg_op = 'DELETE' then
    -- devolver: lo de almacén vuelve; el sobrante de una compra directa también entra al almacén
    update materiales set stock = stock + old.cantidad where id = old.material_id;
  end if;
  return coalesce(new, old);
end $$;
create trigger orden_materiales_stock after insert or delete on orden_materiales for each row execute function mover_stock();

-- ───────── Acciones (RPC) de técnico y cliente ─────────
-- Técnico y cliente no editan la tabla de órdenes directamente: usan estas funciones, que validan cada paso.
create or replace function ot_iniciar(o uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update ordenes set estado = 'En curso' where id = o and (tecnico_id = auth.uid() or es_oficina()) and estado in ('Aprobada','Agendada','En pausa');
  if not found then raise exception 'No se puede iniciar esta orden'; end if;
end $$;

create or replace function ot_pausar(o uuid, motivo text) returns void language plpgsql security definer set search_path = public as $$
begin
  update ordenes set estado = 'En pausa' where id = o and (tecnico_id = auth.uid() or es_oficina()) and estado = 'En curso';
  if not found then raise exception 'No se puede pausar esta orden'; end if;
  if coalesce(motivo, '') <> '' then perform anotar(o, 'Motivo de pausa: ' || motivo); end if;
end $$;

create or replace function ot_terminar(o uuid, texto_informe text) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(texto_informe), '') = '' then raise exception 'El informe es obligatorio'; end if;
  update ordenes set estado = 'Terminada', informe = texto_informe
   where id = o and (tecnico_id = auth.uid() or es_oficina()) and estado in ('En curso','En pausa');
  if not found then raise exception 'No se puede terminar esta orden'; end if;
  perform anotar(o, 'Informe cargado · espera aprobación del cliente');
end $$;

create or replace function ot_responder_cotizacion(o uuid, aprobar boolean) returns void language plpgsql security definer set search_path = public as $$
declare r ordenes;
begin
  select * into r from ordenes where id = o and (cliente_id = mi_cliente() or es_oficina()) and cot_estado = 'Enviada';
  if not found then raise exception 'No hay una cotización pendiente'; end if;
  update ordenes set cot_estado = case when aprobar then 'Aprobada'::estado_cot else 'Rechazada'::estado_cot end,
    estado = case when aprobar and r.estado in ('Nueva','Cotizada')
                  then case when r.tecnico_id is not null and r.cita_confirmada then 'Agendada'::estado_ot else 'Aprobada'::estado_ot end
                  else r.estado end
   where id = o;
  perform anotar(o, case when aprobar then 'Cotización aprobada' else 'Cotización rechazada' end);
end $$;

create or replace function ot_proponer_cita(o uuid, f date, h time) returns void language plpgsql security definer set search_path = public as $$
begin
  update ordenes set cita_fecha = f, cita_hora = h, cita_confirmada = es_oficina()
   where id = o and (cliente_id = mi_cliente() or es_oficina()) and estado not in ('Cerrada','Cancelada','Terminada');
  if not found then raise exception 'No se puede cambiar la cita'; end if;
  perform anotar(o, format('Propone horario: %s %s', to_char(f, 'DD/MM/YYYY'), to_char(h, 'HH24:MI')));
end $$;

create or replace function ot_conformidad(o uuid, conforme boolean, comentario text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(comentario, '') <> '' then perform anotar(o, comentario); end if;
  if conforme then
    update ordenes set conformidad = true, estado = 'Cerrada' where id = o and cliente_id = mi_cliente() and estado = 'Terminada';
  else
    update ordenes set estado = 'En pausa', terminada_en = null where id = o and cliente_id = mi_cliente() and estado = 'Terminada';
  end if;
  if not found then raise exception 'La orden no espera tu aprobación'; end if;
  perform anotar(o, case when conforme then 'Conformidad del cliente' else 'El cliente indica que quedó algo pendiente' end);
end $$;

-- Material usado en una orden (técnico asignado u oficina)
create or replace function ot_registrar_material(o uuid, m uuid, cant numeric, compra boolean) returns void language plpgsql security definer set search_path = public as $$
declare s numeric; n text; u text;
begin
  if not (es_oficina() or exists (select 1 from ordenes where id = o and tecnico_id = auth.uid() and estado not in ('Cerrada','Cancelada'))) then
    raise exception 'Sin permiso sobre esta orden'; end if;
  select stock, nombre, unidad into s, n, u from materiales where id = m for update;
  if not compra and s < cant then raise exception 'En almacén quedan % %', s, u; end if;
  insert into orden_materiales (orden_id, material_id, cantidad, compra_directa, creado_por) values (o, m, cant, compra, auth.uid());
  perform anotar(o, format('Material: %s %s %s%s', cant, u, n, case when compra then ' (compra para este trabajo)' else '' end));
end $$;

-- Crear la OT de un plan de mantenimiento (oficina) y avanzar la próxima fecha
create or replace function plan_generar(p uuid) returns int language plpgsql security definer set search_path = public as $$
declare pl planes; nueva uuid; num int;
begin
  if not es_oficina() and auth.uid() is not null then raise exception 'Solo la oficina'; end if;
  select * into pl from planes where id = p for update;
  insert into ordenes (cliente_id, titulo, tipo, estado, tecnico_id, direccion, descripcion, cita_fecha, cita_hora, cita_confirmada, cot_estado, plan_id, creada_por)
  values (pl.cliente_id, pl.tarea, 'Mantenimiento preventivo', case when pl.tecnico_id is null then 'Aprobada'::estado_ot else 'Agendada'::estado_ot end,
          pl.tecnico_id, coalesce(pl.direccion, (select direccion from clientes where id = pl.cliente_id)),
          format('Visita de mantenimiento programada (cada %s mes(es)).', pl.frecuencia_meses), pl.proxima, pl.hora, true, 'Aprobada', pl.id, auth.uid())
  returning id, numero into nueva, num;
  insert into cotizacion_items (orden_id, descripcion, cantidad, precio) values (nueva, 'Mantenimiento según contrato', 1, pl.precio);
  insert into bitacora (orden_id, autor, autor_nombre, texto) values (nueva, auth.uid(), mi_nombre(), 'Orden generada desde plan de mantenimiento');
  update planes set proxima = (proxima + make_interval(months => frecuencia_meses))::date where id = p;
  return num;
end $$;

-- Tareas diarias: cierre automático a los N días sin respuesta y planes marcados como automáticos
create or replace function tareas_diarias() returns void language plpgsql security definer set search_path = public as $$
declare d int; p record; o record;
begin
  select dias_cierre into d from config;
  for o in select id from ordenes where estado = 'Terminada' and terminada_en < now() - make_interval(days => d) loop
    update ordenes set estado = 'Cerrada', cerrada_auto = true where id = o.id;
    insert into bitacora (orden_id, autor_nombre, texto) values (o.id, 'Sistema', format('Cerrada automáticamente: %s días sin respuesta del cliente', d));
  end loop;
  for p in select id from planes where automatico and proxima <= current_date + 7 loop
    perform plan_generar(p.id);
  end loop;
end $$;

-- ───────── Seguridad por filas (RLS) ─────────
alter table config enable row level security;
alter table clientes enable row level security;
alter table perfiles enable row level security;
alter table ordenes enable row level security;
alter table cotizacion_items enable row level security;
alter table materiales enable row level security;
alter table orden_materiales enable row level security;
alter table fotos enable row level security;
alter table bitacora enable row level security;
alter table planes enable row level security;

-- Oficina: acceso total
create policy oficina_todo on config for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on clientes for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on perfiles for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on ordenes for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on cotizacion_items for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on materiales for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on orden_materiales for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on fotos for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on bitacora for all to authenticated using (es_oficina()) with check (es_oficina());
create policy oficina_todo on planes for all to authenticated using (es_oficina()) with check (es_oficina());

-- Lectura para técnicos y clientes
create policy leer_config on config for select to authenticated using (true);
create policy leer_mi_perfil on perfiles for select to authenticated using (id = auth.uid() or rol = 'tecnico');
create policy leer_mi_cliente on clientes for select to authenticated
  using (id = mi_cliente() or exists (select 1 from ordenes o where o.cliente_id = clientes.id and o.tecnico_id = auth.uid()));
create policy leer_mis_ordenes on ordenes for select to authenticated using (tecnico_id = auth.uid() or cliente_id = mi_cliente());
create policy cliente_solicita on ordenes for insert to authenticated
  with check (mi_rol() = 'cliente' and cliente_id = mi_cliente() and estado = 'Nueva' and tecnico_id is null and cot_estado = 'Borrador' and not cita_confirmada);
create policy leer_cotizacion on cotizacion_items for select to authenticated using (
  exists (select 1 from ordenes o where o.id = orden_id and (o.tecnico_id = auth.uid() or (o.cliente_id = mi_cliente() and o.cot_estado <> 'Borrador'))));
create policy tecnico_lee_materiales on materiales for select to authenticated using (mi_rol() = 'tecnico');
create policy tecnico_lee_usados on orden_materiales for select to authenticated
  using (exists (select 1 from ordenes o where o.id = orden_id and o.tecnico_id = auth.uid()));
create policy ver_fotos on fotos for select to authenticated using (puede_ver(orden_id));
create policy subir_fotos on fotos for insert to authenticated with check (puede_ver(orden_id) and subido_por = auth.uid());
create policy ver_bitacora on bitacora for select to authenticated using (puede_ver(orden_id));
create policy escribir_bitacora on bitacora for insert to authenticated
  with check (puede_ver(orden_id) and autor = auth.uid() and autor_nombre = mi_nombre());

-- Funciones: solo usuarios con sesión
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function tareas_diarias() from authenticated;
grant usage on sequence ot_numero to authenticated;

-- ───────── Fotos (Supabase Storage) ─────────
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false) on conflict do nothing;
create policy fotos_leer on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and puede_ver(((storage.foldername(name))[1])::uuid));
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and puede_ver(((storage.foldername(name))[1])::uuid));

-- ───────── Tarea diaria (opcional) ─────────
-- En Supabase: Database > Extensions > activar pg_cron, y luego ejecutar:
-- select cron.schedule('duplex-diario', '0 7 * * *', $$select tareas_diarias()$$);

-- ───────── Cambios en vivo (Realtime) ─────────
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table ordenes, bitacora;
  end if;
end $$;
