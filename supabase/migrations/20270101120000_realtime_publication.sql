-- Realtime: publish change events for the tables the site listens to. Row Level Security still applies.
-- No data or policy changes. Undo with: alter publication supabase_realtime drop table public.<name>;
do $$
declare t text;
begin
  foreach t in array array['competitions','competition_rules','teams','players','squad_members','matches','match_events',
    'standings_snapshots','featured_picks','news','lineups','lineup_players','squad_requests','notifications','notification_reads']
  loop
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
