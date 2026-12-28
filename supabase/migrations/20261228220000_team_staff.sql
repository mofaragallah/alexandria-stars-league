-- Coaching staff names, editable by the team official (manager) and competition admins.
alter table public.teams add column if not exists head_coach text check (char_length(head_coach)<=60);
alter table public.teams add column if not exists assistant_coach text check (char_length(assistant_coach)<=60);

create or replace function public.set_team_staff(p_team uuid, p_head text, p_assistant text) returns void
language plpgsql security definer set search_path='' as
$$
begin
  if not coalesce(private.manages(p_team) or private.is_admin(private.team_comp(p_team)), false) then
    raise exception 'permission denied' using errcode='42501';
  end if;
  update public.teams set head_coach=nullif(btrim(p_head),''), assistant_coach=nullif(btrim(p_assistant),'') where id=p_team;
end $$;
revoke execute on function public.set_team_staff(uuid,text,text) from public, anon;
grant execute on function public.set_team_staff(uuid,text,text) to authenticated;

-- A new season keeps each team's coaching staff.
create or replace function public.new_season(p_comp uuid, p_name_ar text, p_name_en text, p_teams boolean, p_squads boolean)
returns uuid language plpgsql security invoker set search_path='' as
$$
declare old public.competitions; n uuid; t public.teams; nt uuid;
begin
  if not private.is_owner() then raise exception 'permission denied' using errcode='42501'; end if;
  select * into old from public.competitions where id=p_comp for update;
  if not found then raise exception 'competition not found'; end if;
  insert into public.competitions(slug,name_ar,name_en,venue,season,sort,archived)
    values ('c-'||gen_random_uuid(),btrim(p_name_ar),btrim(p_name_en),old.venue,coalesce(old.season,1)+1,old.sort,true) returning id into n;
  insert into public.competition_rules(competition_id,version,squad_min,squad_max,min_age,youth_under,youth_max_squad,youth_max_starters,
      registration_open,points_win,points_draw,tiebreakers,yellows_per_ban,yellow_ban_matches,red_ban_matches,lineup_lock_minutes,max_subs,starters,created_by)
    select n,1,squad_min,squad_max,min_age,youth_under,youth_max_squad,youth_max_starters,false,points_win,points_draw,tiebreakers,
      yellows_per_ban,yellow_ban_matches,red_ban_matches,lineup_lock_minutes,max_subs,starters,(select auth.uid())
    from public.competition_rules where competition_id=p_comp order by version desc limit 1;
  if p_teams then
    for t in select * from public.teams where competition_id=p_comp and not archived loop
      insert into public.teams(competition_id,name_ar,name_en,logo_url,head_coach,assistant_coach)
        values (n,t.name_ar,t.name_en,t.logo_url,t.head_coach,t.assistant_coach) returning id into nt;
      if p_squads then
        insert into public.squad_members(competition_id,player_id,team_id,shirt_number,position)
          select n,player_id,nt,shirt_number,position from public.squad_members where team_id=t.id;
      end if;
      insert into public.user_roles(user_id,role,team_id,competition_id)
        select user_id,role,nt,case when competition_id is null then null else n end from public.user_roles
        where team_id=t.id and role in ('manager','player') on conflict do nothing;
    end loop;
  end if;
  insert into public.user_roles(user_id,role,competition_id)
    select user_id,role,n from public.user_roles where competition_id=p_comp and role='organizer' on conflict do nothing;
  update public.competitions set ended_at=coalesce(ended_at,now()) where id=p_comp;
  return n;
end $$;
