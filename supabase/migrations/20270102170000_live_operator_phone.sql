alter table public.match_operators add column phone text;
drop function public.live_operator(uuid,text,uuid);
create function public.live_operator(p_match uuid, p_email text default null, p_remove uuid default null, p_phone text default null)
returns table(user_id uuid, email text, phone text) language plpgsql security definer set search_path='' as
$$ #variable_conflict use_column
declare u uuid; ph text := nullif(btrim(p_phone),'');
begin
  if not coalesce(private.is_admin(private.match_comp(p_match)),false) then raise exception 'permission denied' using errcode='42501'; end if;
  if p_email is not null then
    select a.id into u from auth.users a where lower(a.email)=lower(btrim(p_email)) and a.email_confirmed_at is not null;
    if u is null then raise exception 'مفيش حساب متأكد بالإيميل ده'; end if;
    ph := coalesce(ph,
      (select o.phone from public.match_operators o where o.user_id=u and o.phone is not null order by o.created_at desc limit 1),
      (select regexp_replace(coalesce(nullif(a.raw_user_meta_data->>'phone',''),a.phone),'^\+?2(?=01)','') from auth.users a where a.id=u));
    if ph is null or ph !~ '^01[0125][0-9]{8}$' then raise exception 'اكتب رقم موبايل مصري صحيح (11 رقم)'; end if;
    insert into public.match_operators(match_id,user_id,phone) values (p_match,u,ph) on conflict (match_id,user_id) do update set phone=excluded.phone;
  end if;
  if p_remove is not null then delete from public.match_operators o where o.match_id=p_match and o.user_id=p_remove; end if;
  return query select o.user_id, a.email::text, o.phone from public.match_operators o join auth.users a on a.id=o.user_id where o.match_id=p_match;
end $$;
revoke all on function public.live_operator(uuid,text,uuid,text) from public, anon;
grant execute on function public.live_operator(uuid,text,uuid,text) to authenticated;
