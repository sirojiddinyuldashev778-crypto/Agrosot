-- AgroSot 002: kirim-chiqim (xarajatlar va boshqa kirimlar).
-- Sotuv tushumi agro.sales'da qoladi. Bu yerda sotuvdan tashqari pul harakati:
--   kind = 'out'  chiqim (o'g'it, ish haqi, gaz ...)
--   kind = 'in'   boshqa kirim (sotuvdan tashqari)
-- Faqat yangi narsalar qo'shiladi, 001 dagi jadvallarga tegilmaydi (agro_report yangi ko'rinishda qayta yoziladi).

create table if not exists agro.cash (
  id uuid primary key,                       -- telefon yaratadi: qayta yuborilsa ikki marta yozilmaydi
  created_at timestamptz not null default now(),
  client_at timestamptz,
  day date not null,
  user_id uuid not null references agro.users(id),
  kind text not null check (kind in ('in','out')),
  category text not null check (length(category) between 1 and 40),
  amount numeric(16,2) not null check (amount > 0 and amount < 100000000000),
  note text check (note is null or length(note) <= 200),
  status text not null default 'ok' check (status in ('ok','cancelled')),
  cancelled_at timestamptz,
  cancelled_by uuid references agro.users(id)
);
create index if not exists cash_day_idx on agro.cash(day);
alter table agro.cash enable row level security;

create or replace function agro.cash_json(c agro.cash) returns jsonb
language sql stable set search_path = agro, pg_temp as $$
  select jsonb_build_object('id', c.id, 'ts', (extract(epoch from c.created_at) * 1000)::bigint, 'day', c.day,
    'kind', c.kind, 'category', c.category, 'amount', c.amount, 'note', c.note, 'status', c.status,
    'user_id', c.user_id, 'user', (select name from agro.users where id = c.user_id),
    'cancelled_by', (select name from agro.users where id = c.cancelled_by))
$$;

-- Bir kunlik kirim-chiqim ro'yxati (sotuvchi faqat o'zinikini ko'radi)
create or replace function public.agro_cash(p_token text, p_day date) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users := agro.me(p_token);
begin
  return coalesce((select jsonb_agg(agro.cash_json(c) order by c.created_at desc) from agro.cash c
    where c.day = p_day and (u.role = 'owner' or c.user_id = u.id)), '[]'::jsonb);
end $$;

-- cash_create / cash_cancel
create or replace function public.agro_cash_command(p_token text, p_cmd text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare
  u agro.users := agro.me(p_token);
  b jsonb := coalesce(p_body, '{}'::jsonb);
  c agro.cash; v_id uuid; v_client timestamptz; v_day date; v_amount numeric; v_kind text; v_cat text; v_today date;
begin
  if p_cmd = 'cash_create' then
    begin v_id := (b->>'id')::uuid; exception when others then perform agro.fail('BAD_REQUEST'); end;
    if v_id is null then perform agro.fail('BAD_REQUEST'); end if;
    select * into c from agro.cash where id = v_id;
    if c.id is not null then return jsonb_build_object('cash', agro.cash_json(c), 'duplicate', true); end if;
    v_kind := b->>'kind';
    if v_kind is null or v_kind not in ('in','out') then perform agro.fail('BAD_REQUEST'); end if;
    v_cat := left(trim(coalesce(b->>'category','')), 40);
    if v_cat = '' then perform agro.fail('BAD_CATEGORY'); end if;
    begin v_amount := round((b->>'amount')::numeric, 2); exception when others then v_amount := null; end;
    if v_amount is null or v_amount <= 0 or v_amount >= 100000000000 then perform agro.fail('BAD_AMOUNT'); end if;
    begin v_client := (b->>'client_at')::timestamptz; exception when others then v_client := null; end;
    if v_client is not null and (v_client > now() + interval '1 day' or v_client < now() - interval '30 days') then v_client := null; end if;
    v_today := agro.local_day(now());
    begin v_day := (b->>'day')::date; exception when others then v_day := null; end;
    v_day := coalesce(v_day, agro.local_day(coalesce(v_client, now())));
    if v_day > v_today + 1 or v_day < v_today - 366 then perform agro.fail('BAD_DAY'); end if;
    insert into agro.cash(id, client_at, day, user_id, kind, category, amount, note)
    values (v_id, v_client, v_day, u.id, v_kind, v_cat, v_amount, nullif(left(trim(coalesce(b->>'note','')), 200), ''))
    returning * into c;
    return jsonb_build_object('cash', agro.cash_json(c));

  elsif p_cmd = 'cash_cancel' then
    begin v_id := (b->>'id')::uuid; exception when others then perform agro.fail('NOT_FOUND'); end;
    select * into c from agro.cash where id = v_id for update;
    if c.id is null then perform agro.fail('NOT_FOUND'); end if;
    if c.status = 'cancelled' then return jsonb_build_object('cash', agro.cash_json(c)); end if;
    if u.role <> 'owner' and (c.user_id <> u.id or c.created_at < now() - interval '30 minutes') then perform agro.fail('FORBIDDEN'); end if;
    update agro.cash set status = 'cancelled', cancelled_at = now(), cancelled_by = u.id where id = c.id returning * into c;
    return jsonb_build_object('cash', agro.cash_json(c));
  end if;
  perform agro.fail('UNKNOWN_COMMAND');
  return null;
end $$;

-- Hisobot: sotuv + boshqa kirim + chiqim + foyda
create or replace function public.agro_report(p_token text, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare u agro.users := agro.me(p_token); v_sales numeric; v_in numeric; v_out numeric;
begin
  if u.role <> 'owner' then perform agro.fail('FORBIDDEN'); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then perform agro.fail('BAD_PERIOD'); end if;
  v_sales := coalesce((select sum(total) from agro.sales where status = 'ok' and day between p_from and p_to), 0);
  v_in := coalesce((select sum(amount) from agro.cash where status = 'ok' and kind = 'in' and day between p_from and p_to), 0);
  v_out := coalesce((select sum(amount) from agro.cash where status = 'ok' and kind = 'out' and day between p_from and p_to), 0);
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'total', v_sales,
    'other_in', v_in,
    'expense', v_out,
    'profit', v_sales + v_in - v_out,
    'kg', coalesce((select sum(kg) from agro.sales where status = 'ok' and day between p_from and p_to), 0),
    'count', (select count(*) from agro.sales where status = 'ok' and day between p_from and p_to),
    'cancelled', (select count(*) from agro.sales where status = 'cancelled' and day between p_from and p_to),
    'sorts', coalesce((select jsonb_agg(x order by x->>'product', (x->>'order')::int, x->>'sort') from (
        select jsonb_build_object('product', i.product_name, 'sort', i.sort_name, 'unit', min(i.unit),
          'order', coalesce(min(so.sort_order), 999), 'kg', sum(i.kg), 'sum', sum(i.sum)) x
          from agro.sale_items i join agro.sales s on s.id = i.sale_id left join agro.sorts so on so.id = i.sort_id
         where s.status = 'ok' and s.day between p_from and p_to
         group by i.product_name, i.sort_name) t), '[]'::jsonb),
    'cats', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'category', category, 'sum', s, 'n', n) order by kind, s desc) from (
        select kind, category, sum(amount) s, count(*) n from agro.cash
         where status = 'ok' and day between p_from and p_to group by kind, category) t), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'kg', kg, 'sum', tot, 'n', n, 'in', cin, 'out', cout) order by d desc) from (
        select coalesce(a.day, b.day) d, coalesce(a.kg, 0) kg, coalesce(a.total, 0) tot, coalesce(a.n, 0) n,
               coalesce(b.cin, 0) cin, coalesce(b.cout, 0) cout
          from (select day, sum(kg) kg, sum(total) total, count(*) n from agro.sales
                 where status = 'ok' and day between p_from and p_to group by day) a
          full join (select day, sum(amount) filter (where kind = 'in') cin, sum(amount) filter (where kind = 'out') cout
                 from agro.cash where status = 'ok' and day between p_from and p_to group by day) b on a.day = b.day) dd), '[]'::jsonb));
end $$;

revoke all on function agro.cash_json(agro.cash) from public;
revoke all on function public.agro_cash(text,date), public.agro_cash_command(text,text,jsonb) from public;
do $$ begin
  if exists(select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function agro.cash_json(agro.cash) from anon, authenticated';
    execute 'revoke all on table agro.cash from anon, authenticated';
    execute 'grant execute on function public.agro_cash(text,date), public.agro_cash_command(text,text,jsonb) to anon';
    execute 'revoke all on function public.agro_cash(text,date), public.agro_cash_command(text,text,jsonb) from authenticated';
  end if;
end $$;
