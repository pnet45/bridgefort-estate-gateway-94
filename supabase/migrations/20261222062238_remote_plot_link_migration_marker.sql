-- Production schema changes were applied through the Supabase managed migration API
-- at version 20261222062238. That API assigned the execution timestamp before the
-- existing 20261222090000 foundation migration. Keep this dependency-free marker
-- so local migration history can match production without trying to run the
-- plot-link DDL before its prerequisite tables exist.
select 1;
