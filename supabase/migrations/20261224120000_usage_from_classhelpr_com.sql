-- Timer and Seating Plan move to classhelpr.com/timer and /seating-plan (Tom
-- 2026-12-24). bump_suite_usage only counted calls from their old addresses, so
-- from the new one it would silently count nothing. This adds
-- https://classhelpr.com to both and keeps the old ones. The rest is the live
-- function, read 2026-12-24 and unchanged. Applied by hand through the Supabase
-- MCP to the classhelpr project; ask Tom first.

create or replace function public.bump_suite_usage(p_app text, p_event text)
returns boolean
language plpgsql
volatile
security definer
set search_path to ''
as $$
declare
  v_origin text := coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'origin',
    ''
  );
  v_local boolean := v_origin ~ '^http://localhost(:[0-9]{1,5})?$';
begin
  if p_app = 'mapr' then
    if not (v_local or v_origin in ('https://mapr.classhelpr.com', 'https://classhelpr.com')) then
      return false;
    end if;
    if p_event is null or not (p_event = any (array[
      'active-day-free', 'active-day-pro',
      'active-week-free', 'active-week-pro',
      'active-month-free', 'active-month-pro',
      'landing-shown', 'first-room-created', 'room-opened',
      'groups-made', 'jobs-assigned',
      'full-screen-groups', 'full-screen-jobs',
      'export', 'shuffle', 'auto-fill', 'bulk-shuffle',
      'seating-rule-added', 'pick-a-name'
    ])) then
      return false;
    end if;
  elsif p_app = 'timr' then
    if not (v_local or v_origin in ('https://timr.classhelpr.com', 'https://classhelpr.com')) then
      return false;
    end if;
    if p_event is null or not (p_event = any (array[
      'active-day', 'active-week', 'active-month',
      'timer-started-preset', 'timer-started-custom', 'timer-finished',
      'stopwatch-started', 'clock-shown',
      'noise-meter-on', 'voice-bar-on',
      'full-screen', 'pop-out',
      'theme-leaves', 'theme-candles', 'theme-space', 'theme-ocean',
      'theme-cyber', 'theme-biolum', 'theme-kelp', 'theme-dna', 'theme-koi',
      'theme-magnetic', 'theme-neural', 'theme-hadron', 'theme-quantum',
      -- November and December candidates, listed before they ship.
      'theme-aurora', 'theme-poppies', 'theme-diyas', 'theme-rain', 'theme-frost',
      'theme-village', 'theme-pond', 'theme-window', 'theme-sleigh',
      'theme-snowfall', 'theme-lights'
    ])) then
      return false;
    end if;
  else
    return false;
  end if;

  insert into public.suite_usage_daily as u (day, app, event, count)
  values ((now() at time zone 'America/Edmonton')::date, p_app, p_event, 1)
  on conflict (day, app, event) do update set count = u.count + 1;

  return true;
end
$$;

-- create or replace keeps the existing grants; restated so this file alone
-- says who may call it.
revoke all on function public.bump_suite_usage(text, text) from public, anon, authenticated;
grant execute on function public.bump_suite_usage(text, text) to anon, authenticated;
