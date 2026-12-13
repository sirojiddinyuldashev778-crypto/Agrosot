-- AgroSot 004: kirish 1 yil saqlanadi va har foydalanishda yangilanadi (oldin 60 kun edi).
create or replace function agro.new_session(uid uuid) returns text
language plpgsql security definer set search_path = agro, extensions, pg_temp as $$
declare tok text := encode(gen_random_bytes(32), 'hex');
begin
  delete from agro.sessions where expires_at < now();
  insert into agro.sessions(token_hash, user_id, expires_at)
  values (encode(digest(tok, 'sha256'), 'hex'), uid, now() + interval '365 days');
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
  update agro.sessions set last_seen = now(), expires_at = greatest(expires_at, now() + interval '365 days')
   where token_hash = h and last_seen < now() - interval '1 hour';
  return u;
end $$;

revoke all on function agro.new_session(uuid), agro.me(text) from public;
do $$ begin
  if exists(select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function agro.new_session(uuid), agro.me(text) from anon, authenticated';
  end if;
end $$;
