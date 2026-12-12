-- AgroSot: asosiy baza (oddiy PostgreSQL, Supabase'ga xos narsa yo'q)
-- Jadvallar tashqariga ochilmagan "agro" sxemasida. Brauzer faqat server (Worker)
-- orqali, public sxemadagi agro_* funksiyalarini chaqiradi.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists agro;
revoke all on schema agro from public;

create table agro.users (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[0-9]{9,15}$'),
  name text not null check (length(name) between 1 and 60),
  role text not null check (role in ('owner','seller')),
  pass_hash text not null,
  active boolean not null default true,
  failed int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table agro.sessions (
  token_hash text primary key,
  user_id uuid not null references agro.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on agro.sessions(user_id);

create table agro.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 40),
  color text not null default '#D9533B' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  shape text not null default 'round' check (shape in ('round','long')),
  sort_order int not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table agro.sorts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references agro.products(id),
  name text not null check (length(name) between 1 and 40),
  price numeric(14,2) not null default 0 check (price >= 0),
  unit text not null default 'kg' check (unit in ('kg','dona','quti','bog''')),
  sort_order int not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on agro.sorts(product_id);

create table agro.price_history (
  id bigserial primary key,
  sort_id uuid not null references agro.sorts(id),
  old_price numeric(14,2),
  new_price numeric(14,2) not null,
  user_id uuid references agro.users(id),
  at timestamptz not null default now()
);

create table agro.sales (
  id uuid primary key,                       -- telefon yaratadi: qayta yuborilsa ikki marta yozilmaydi
  created_at timestamptz not null default now(),
  client_at timestamptz,
  day date not null,
  user_id uuid not null references agro.users(id),
  kg numeric(14,3) not null,
  total numeric(16,2) not null,
  status text not null default 'ok' check (status in ('ok','cancelled')),
  cancelled_at timestamptz,
  cancelled_by uuid references agro.users(id),
  note text check (note is null or length(note) <= 200)
);
create index on agro.sales(day);

create table agro.sale_items (
  sale_id uuid not null references agro.sales(id),
  line int not null,
  sort_id uuid not null references agro.sorts(id),
  product_name text not null,
  sort_name text not null,
  unit text not null default 'kg',
  kg numeric(14,3) not null check (kg > 0 and kg < 1000000),
  price numeric(14,2) not null check (price > 0),
  base_price numeric(14,2) not null,
  sum numeric(16,2) not null,
  primary key (sale_id, line)
);
create index on agro.sale_items(sort_id);

alter table agro.users enable row level security;
alter table agro.sessions enable row level security;
alter table agro.products enable row level security;
alter table agro.sorts enable row level security;
alter table agro.price_history enable row level security;
alter table agro.sales enable row level security;
alter table agro.sale_items enable row level security;

-- ---------- ichki yordamchilar ----------

create or replace function agro.local_day(t timestamptz) returns date
language sql immutable as $$ select (t at time zone 'Asia/Tashkent')::date $$;

create or replace function agro.fail(code text) returns void
language plpgsql as $$ begin raise exception '%', code using errcode = 'P0001'; end $$;

create or replace function agro.norm_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p,''), '[^0-9]', '', 'g');
begin
  if length(d) = 9 then d := '998' || d; end if;
  return d;
end $$;

create or replace function agro.new_session(uid uuid) returns text
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare tok text := encode(gen_random_bytes(32), 'hex');
begin
  delete from agro.sessions where expires_at < now();
  insert into agro.sessions(token_hash, user_id, expires_at)
  values (encode(digest(tok, 'sha256'), 'hex'), uid, now() + interval '60 days');
  return tok;
end $$;

create or replace function agro.me(p_token text) returns agro.users
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users; h text;
begin
  if p_token is null or length(p_token) <> 64 then perform agro.fail('SIGN_IN_REQUIRED'); end if;
  h := encode(digest(p_token, 'sha256'), 'hex');
  select us.* into u from agro.sessions s join agro.users us on us.id = s.user_id
   where s.token_hash = h and s.expires_at > now() and us.active;
  if u.id is null then perform agro.fail('SIGN_IN_REQUIRED'); end if;
  update agro.sessions set last_seen = now(), expires_at = greatest(expires_at, now() + interval '60 days')
   where token_hash = h and last_seen < now() - interval '1 hour';
  return u;
end $$;

create or replace function agro.check_password(p text) returns void
language plpgsql as $$
begin
  if p is null or length(p) < 6 or length(p) > 128 then perform agro.fail('WEAK_PASSWORD'); end if;
end $$;

-- ---------- tashqi funksiyalar (Worker chaqiradi) ----------

create or replace function public.agro_status() returns jsonb
language sql security definer set search_path = agro, pg_temp as $$
  select jsonb_build_object('needs_setup', not exists(select 1 from agro.users))
$$;

create or replace function public.agro_setup(p_phone text, p_name text, p_password text) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare uid uuid; ph text := agro.norm_phone(p_phone);
begin
  perform pg_advisory_xact_lock(4242);
  if exists(select 1 from agro.users) then perform agro.fail('ALREADY_SET_UP'); end if;
  if ph !~ '^[0-9]{9,15}$' then perform agro.fail('BAD_PHONE'); end if;
  perform agro.check_password(p_password);
  insert into agro.users(phone, name, role, pass_hash)
  values (ph, left(coalesce(nullif(trim(p_name),''),'Egasi'),60), 'owner', crypt(p_password, gen_salt('bf', 10)))
  returning id into uid;
  return jsonb_build_object('token', agro.new_session(uid));
end $$;

create or replace function public.agro_login(p_phone text, p_password text) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users; ph text := agro.norm_phone(p_phone);
begin
  select * into u from agro.users where phone = ph;
  if u.id is null or not u.active then
    perform crypt(coalesce(p_password,''), gen_salt('bf', 10));
    perform agro.fail('LOGIN_FAILED');
  end if;
  if u.locked_until is not null and u.locked_until > now() then perform agro.fail('LOCKED'); end if;
  if u.pass_hash <> crypt(coalesce(p_password,''), u.pass_hash) then
    update agro.users set
      locked_until = case when failed + 1 >= 5 then now() + interval '10 minutes' else null end,
      failed = case when failed + 1 >= 5 then 0 else failed + 1 end
     where id = u.id;
    return jsonb_build_object('error', 'LOGIN_FAILED');
  end if;
  update agro.users set failed = 0, locked_until = null where id = u.id;
  return jsonb_build_object('token', agro.new_session(u.id));
end $$;

create or replace function public.agro_logout(p_token text) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
begin
  delete from agro.sessions where token_hash = encode(digest(coalesce(p_token,''), 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end $$;

create or replace function agro.sale_json(s agro.sales) returns jsonb
language sql stable security definer set search_path = agro, pg_temp as $$
  select jsonb_build_object('id', s.id, 'ts', (extract(epoch from s.created_at) * 1000)::bigint, 'day', s.day,
    'kg', s.kg, 'total', s.total, 'status', s.status, 'note', s.note,
    'user', (select name from agro.users where id = s.user_id), 'user_id', s.user_id,
    'cancelled_by', (select name from agro.users where id = s.cancelled_by),
    'items', coalesce((select jsonb_agg(jsonb_build_object('sid', i.sort_id, 'product', i.product_name, 'sort', i.sort_name,
       'unit', i.unit, 'kg', i.kg, 'price', i.price, 'base', i.base_price, 'sum', i.sum) order by i.line)
       from agro.sale_items i where i.sale_id = s.id), '[]'::jsonb))
$$;

create or replace function public.agro_state(p_token text) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users := agro.me(p_token); r jsonb;
begin
  select jsonb_build_object(
    'me', jsonb_build_object('id', u.id, 'name', u.name, 'phone', u.phone, 'role', u.role),
    'today', agro.local_day(now()),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color, 'shape', shape, 'order', sort_order, 'hidden', hidden) order by sort_order, created_at) from agro.products), '[]'::jsonb),
    'sorts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'pid', product_id, 'name', name, 'price', price, 'unit', unit, 'order', sort_order, 'hidden', hidden) order by sort_order, created_at) from agro.sorts), '[]'::jsonb),
    'users', case when u.role = 'owner' then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'phone', phone, 'role', role, 'active', active) order by created_at) from agro.users), '[]'::jsonb) else '[]'::jsonb end
  ) into r;
  return r;
end $$;

create or replace function public.agro_sales(p_token text, p_day date) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users := agro.me(p_token);
begin
  return coalesce((select jsonb_agg(agro.sale_json(s) order by s.created_at desc) from agro.sales s
    where s.day = p_day and (u.role = 'owner' or s.user_id = u.id)), '[]'::jsonb);
end $$;

create or replace function public.agro_report(p_token text, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users := agro.me(p_token);
begin
  if u.role <> 'owner' then perform agro.fail('FORBIDDEN'); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then perform agro.fail('BAD_PERIOD'); end if;
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'total', coalesce((select sum(total) from agro.sales where status = 'ok' and day between p_from and p_to), 0),
    'kg', coalesce((select sum(kg) from agro.sales where status = 'ok' and day between p_from and p_to), 0),
    'count', (select count(*) from agro.sales where status = 'ok' and day between p_from and p_to),
    'cancelled', (select count(*) from agro.sales where status = 'cancelled' and day between p_from and p_to),
    'sorts', coalesce((select jsonb_agg(x order by x->>'product', (x->>'order')::int, x->>'sort') from (
        select jsonb_build_object('product', i.product_name, 'sort', i.sort_name, 'unit', min(i.unit),
          'order', coalesce(min(so.sort_order), 999), 'kg', sum(i.kg), 'sum', sum(i.sum)) x
          from agro.sale_items i join agro.sales s on s.id = i.sale_id left join agro.sorts so on so.id = i.sort_id
         where s.status = 'ok' and s.day between p_from and p_to
         group by i.product_name, i.sort_name) t), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kg', kg, 'sum', total, 'n', n) order by day desc) from (
        select day, sum(kg) kg, sum(total) total, count(*) n from agro.sales
         where status = 'ok' and day between p_from and p_to group by day) d), '[]'::jsonb));
end $$;

create or replace function public.agro_command(p_token text, p_cmd text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare
  u agro.users := agro.me(p_token);
  b jsonb := coalesce(p_body, '{}'::jsonb);
  v_id uuid; v_old numeric; s agro.sales; it jsonb; so agro.sorts; pr agro.products;
  n int := 0; v_kg numeric; v_price numeric; tkg numeric := 0; ttot numeric := 0; v_client timestamptz;
begin
  if p_cmd = 'sale_create' then
    v_id := (b->>'id')::uuid;
    select * into s from agro.sales where id = v_id;
    if s.id is not null then return jsonb_build_object('sale', agro.sale_json(s), 'duplicate', true); end if;
    if jsonb_typeof(b->'items') <> 'array' or jsonb_array_length(b->'items') = 0 or jsonb_array_length(b->'items') > 100 then perform agro.fail('EMPTY_SALE'); end if;
    begin v_client := (b->>'client_at')::timestamptz; exception when others then v_client := null; end;
    if v_client is not null and (v_client > now() + interval '1 day' or v_client < now() - interval '30 days') then v_client := null; end if;
    insert into agro.sales(id, client_at, day, user_id, kg, total, note)
    values (v_id, v_client, agro.local_day(coalesce(v_client, now())), u.id, 0, 0, nullif(left(trim(coalesce(b->>'note','')),200),''));
    for it in select * from jsonb_array_elements(b->'items') loop
      n := n + 1;
      select * into so from agro.sorts where id = (it->>'sid')::uuid;
      if so.id is null then perform agro.fail('UNKNOWN_SORT'); end if;
      select * into pr from agro.products where id = so.product_id;
      v_kg := round((it->>'kg')::numeric, 3);
      v_price := round(coalesce((it->>'price')::numeric, so.price), 2);
      if v_kg is null or v_kg <= 0 or v_kg >= 1000000 then perform agro.fail('BAD_KG'); end if;
      if v_price is null or v_price <= 0 or v_price > 100000000 then perform agro.fail('BAD_PRICE'); end if;
      insert into agro.sale_items(sale_id, line, sort_id, product_name, sort_name, unit, kg, price, base_price, sum)
      values (v_id, n, so.id, pr.name, so.name, so.unit, v_kg, v_price, so.price, round(v_kg * v_price));
      tkg := tkg + v_kg; ttot := ttot + round(v_kg * v_price);
    end loop;
    update agro.sales set kg = tkg, total = ttot where id = v_id returning * into s;
    return jsonb_build_object('sale', agro.sale_json(s));

  elsif p_cmd = 'sale_cancel' then
    select * into s from agro.sales where id = (b->>'id')::uuid for update;
    if s.id is null then perform agro.fail('NOT_FOUND'); end if;
    if s.status = 'cancelled' then return jsonb_build_object('sale', agro.sale_json(s)); end if;
    if u.role <> 'owner' and (s.user_id <> u.id or s.created_at < now() - interval '30 minutes') then perform agro.fail('FORBIDDEN'); end if;
    update agro.sales set status = 'cancelled', cancelled_at = now(), cancelled_by = u.id where id = s.id returning * into s;
    return jsonb_build_object('sale', agro.sale_json(s));

  elsif p_cmd = 'password' then
    if u.pass_hash <> crypt(coalesce(b->>'current',''), u.pass_hash) then perform agro.fail('LOGIN_FAILED'); end if;
    perform agro.check_password(b->>'next');
    update agro.users set pass_hash = crypt(b->>'next', gen_salt('bf', 10)) where id = u.id;
    delete from agro.sessions where user_id = u.id and token_hash <> encode(digest(p_token, 'sha256'), 'hex');
    return jsonb_build_object('ok', true);
  end if;

  -- quyidagilar faqat egasi uchun
  if u.role <> 'owner' then perform agro.fail('FORBIDDEN'); end if;

  if p_cmd = 'product_save' then
    v_id := nullif(b->>'id','')::uuid;
    if v_id is null then
      insert into agro.products(name, color, shape, sort_order)
      values (left(trim(b->>'name'),40), coalesce(b->>'color','#D9533B'), coalesce(b->>'shape','round'),
              coalesce((b->>'order')::int, (select coalesce(max(sort_order),0)+1 from agro.products)))
      returning id into v_id;
    else
      update agro.products set name = coalesce(left(trim(b->>'name'),40), name), color = coalesce(b->>'color', color),
        shape = coalesce(b->>'shape', shape), hidden = coalesce((b->>'hidden')::boolean, hidden), updated_at = now()
       where id = v_id;
      if not found then perform agro.fail('NOT_FOUND'); end if;
    end if;
    return jsonb_build_object('id', v_id);

  elsif p_cmd = 'sort_save' then
    v_id := nullif(b->>'id','')::uuid;
    if v_id is null then
      if not exists(select 1 from agro.products where id = (b->>'pid')::uuid) then perform agro.fail('NOT_FOUND'); end if;
      insert into agro.sorts(product_id, name, price, unit, sort_order)
      values ((b->>'pid')::uuid, left(trim(b->>'name'),40), coalesce((b->>'price')::numeric, 0), coalesce(b->>'unit','kg'),
              coalesce((b->>'order')::int, (select coalesce(max(sort_order),0)+1 from agro.sorts where product_id = (b->>'pid')::uuid)))
      returning id into v_id;
      if coalesce((b->>'price')::numeric, 0) > 0 then
        insert into agro.price_history(sort_id, old_price, new_price, user_id) values (v_id, null, (b->>'price')::numeric, u.id);
      end if;
    else
      select price into v_old from agro.sorts where id = v_id;
      if not found then perform agro.fail('NOT_FOUND'); end if;
      update agro.sorts set name = coalesce(left(trim(b->>'name'),40), name), price = coalesce((b->>'price')::numeric, price),
        unit = coalesce(b->>'unit', unit), hidden = coalesce((b->>'hidden')::boolean, hidden), updated_at = now()
       where id = v_id;
      if b ? 'price' and (b->>'price')::numeric is distinct from v_old then
        insert into agro.price_history(sort_id, old_price, new_price, user_id) values (v_id, v_old, (b->>'price')::numeric, u.id);
      end if;
    end if;
    return jsonb_build_object('id', v_id);

  elsif p_cmd = 'template' then
    if exists(select 1 from agro.products) then perform agro.fail('NOT_EMPTY'); end if;
    insert into agro.products(name, color, shape, sort_order) values ('Pomidor', '#D9533B', 'round', 1) returning id into v_id;
    insert into agro.sorts(product_id, name, price, sort_order) select v_id, g || '-sort', 0, g from generate_series(1,5) g;
    insert into agro.products(name, color, shape, sort_order) values ('Bodring', '#3E8E4F', 'long', 2) returning id into v_id;
    insert into agro.sorts(product_id, name, price, sort_order) select v_id, g || '-sort', 0, g from generate_series(1,5) g;
    return jsonb_build_object('ok', true);

  elsif p_cmd = 'user_save' then
    v_id := nullif(b->>'id','')::uuid;
    if v_id is null then
      if agro.norm_phone(b->>'phone') !~ '^[0-9]{9,15}$' then perform agro.fail('BAD_PHONE'); end if;
      if exists(select 1 from agro.users where phone = agro.norm_phone(b->>'phone')) then perform agro.fail('PHONE_TAKEN'); end if;
      perform agro.check_password(b->>'password');
      insert into agro.users(phone, name, role, pass_hash)
      values (agro.norm_phone(b->>'phone'), left(coalesce(nullif(trim(b->>'name'),''),'Sotuvchi'),60), 'seller', crypt(b->>'password', gen_salt('bf', 10)))
      returning id into v_id;
    else
      if v_id = u.id and (b ? 'active') then perform agro.fail('FORBIDDEN'); end if;
      update agro.users set name = coalesce(left(nullif(trim(b->>'name'),''),60), name), active = coalesce((b->>'active')::boolean, active)
       where id = v_id;
      if b ? 'password' then
        perform agro.check_password(b->>'password');
        update agro.users set pass_hash = crypt(b->>'password', gen_salt('bf', 10)), failed = 0, locked_until = null where id = v_id;
        delete from agro.sessions where user_id = v_id;
      end if;
      if (b->>'active')::boolean is false then delete from agro.sessions where user_id = v_id; end if;
    end if;
    return jsonb_build_object('id', v_id);
  end if;

  perform agro.fail('UNKNOWN_COMMAND');
  return null;
end $$;

-- Faqat shu funksiyalar tashqariga ochiq
revoke all on all functions in schema agro from public;
revoke all on function public.agro_status(), public.agro_setup(text,text,text), public.agro_login(text,text),
  public.agro_logout(text), public.agro_state(text), public.agro_sales(text,date), public.agro_report(text,date,date),
  public.agro_command(text,text,jsonb) from public;
do $$ begin
  if exists(select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all functions in schema agro from anon, authenticated';
    execute 'revoke all on all tables in schema agro from anon, authenticated';
    execute 'grant execute on function public.agro_status(), public.agro_setup(text,text,text), public.agro_login(text,text),
      public.agro_logout(text), public.agro_state(text), public.agro_sales(text,date), public.agro_report(text,date,date),
      public.agro_command(text,text,jsonb) to anon';
    execute 'revoke all on function public.agro_status(), public.agro_setup(text,text,text), public.agro_login(text,text),
      public.agro_logout(text), public.agro_state(text), public.agro_sales(text,date), public.agro_report(text,date,date),
      public.agro_command(text,text,jsonb) from authenticated';
  end if;
end $$;
