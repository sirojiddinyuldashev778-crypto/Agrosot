-- AgroSot 003: foydalanuvchi rolini o'zgartirish (bir nechta egasi bo'lishi mumkin).
-- Egasi boshqa foydalanuvchini "Egasi" yoki "Sotuvchi" qila oladi. O'z rolini o'zgartira olmaydi,
-- shuning uchun kamida bitta faol egasi doim qoladi.
create or replace function public.agro_admin_command(p_token text, p_cmd text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare
  u agro.users := agro.me(p_token);
  b jsonb := coalesce(p_body, '{}'::jsonb);
  t agro.users; v_id uuid; v_role text;
begin
  if u.role <> 'owner' then perform agro.fail('FORBIDDEN'); end if;
  if p_cmd = 'user_role' then
    begin v_id := (b->>'id')::uuid; exception when others then perform agro.fail('NOT_FOUND'); end;
    v_role := b->>'role';
    if v_role is null or v_role not in ('owner','seller') then perform agro.fail('BAD_REQUEST'); end if;
    if v_id = u.id then perform agro.fail('FORBIDDEN'); end if;
    select * into t from agro.users where id = v_id for update;
    if t.id is null then perform agro.fail('NOT_FOUND'); end if;
    update agro.users set role = v_role where id = v_id;
    return jsonb_build_object('id', v_id, 'role', v_role);
  end if;
  perform agro.fail('UNKNOWN_COMMAND');
  return null;
end $$;

revoke all on function public.agro_admin_command(text,text,jsonb) from public;
do $$ begin
  if exists(select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.agro_admin_command(text,text,jsonb) to anon';
    execute 'revoke all on function public.agro_admin_command(text,text,jsonb) from authenticated';
  end if;
end $$;
