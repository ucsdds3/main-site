-- Native application forms: tables and invariants through proposal section 4.4.
--
-- Stops before the submission lifecycle (section 4.5). There is no
-- submit / withdraw / review RPC here. status, review_status, review_notes,
-- and submitted_at can change only when the transaction sets
-- ds3.submission_rpc = on. Later lifecycle functions will set that flag.
--
-- TeamMember already ships as member_id + team_id + title (title is the
-- proposal's role). This file only fills the section 3.4 gaps: NOT NULL
-- membership, title length, updated_at, and no new assignment to a
-- soft-deleted BoardTeams row.
--
-- If FormQuestion / ApplicationQuestion / ApplicationSubmission already exist
-- (dashboard sketches), they are renamed to the plural proposal names and
-- tightened in place. Fresh databases create those tables here.
--
-- Revert: supabase/migrations/revert/20261202063712_application_forms_schema.sql

-- ------------------------------------------------------------------ helpers

create or replace function public.current_member_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select m.id
  from public."Members" m
  where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and coalesce(m.deleted, false) = false
  order by m.id
  limit 1;
$$;

revoke all on function public.current_member_id() from public;
grant execute on function public.current_member_id() to authenticated;

-- Select-question options: jsonb array of 2–30 non-empty strings.
-- CHECK constraints cannot contain subqueries; this function can.
create or replace function public.form_question_options_ok(options jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select options is not null
    and pg_catalog.jsonb_typeof(options) = 'array'
    and pg_catalog.jsonb_array_length(options) between 2 and 30
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(options) as elem
      where pg_catalog.jsonb_typeof(elem) <> 'string'
         or pg_catalog.length(pg_catalog.btrim(elem #>> '{}')) < 1
    );
$$;

revoke all on function public.form_question_options_ok(jsonb) from public;
grant execute on function public.form_question_options_ok(jsonb) to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.form_question_options_ok(jsonb) to service_role;
  end if;
end $$;

-- ------------------------------------------------------------------ TeamMember (section 3.4 leftovers)

alter table public."TeamMember"
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  n int;
begin
  select count(*) into n
  from public."TeamMember"
  where member_id is null or team_id is null;
  if n > 0 then
    raise exception
      'TeamMember has % rows with null member_id or team_id; fix them before applying this migration',
      n;
  end if;

  select count(*) into n
  from public."TeamMember"
  where title is not null
    and (length(btrim(title)) < 1 or length(btrim(title)) > 100);
  if n > 0 then
    raise exception
      'TeamMember.title has % rows outside length 1–100',
      n;
  end if;
end $$;

alter table public."TeamMember" alter column member_id set not null;
alter table public."TeamMember" alter column team_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'teammember_title_check'
      and conrelid = 'public."TeamMember"'::regclass
  ) then
    alter table public."TeamMember"
      add constraint teammember_title_check
      check (title is null or length(btrim(title)) between 1 and 100);
  end if;
end $$;

create or replace function public.teammember_reject_deleted_team()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.team_id is not null and exists (
    select 1
    from public."BoardTeams" bt
    where bt.id = new.team_id
      and coalesce(bt.deleted, false) = true
  ) then
    raise exception 'cannot assign member % to deleted board team %', new.member_id, new.team_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists teammember_reject_deleted_team on public."TeamMember";
create trigger teammember_reject_deleted_team
  before insert or update of team_id on public."TeamMember"
  for each row execute function public.teammember_reject_deleted_team();

drop trigger if exists teammember_set_updated_at on public."TeamMember";
create trigger teammember_set_updated_at
  before update on public."TeamMember"
  for each row execute function public.set_updated_at();

comment on column public."TeamMember".title is
  'Role title on that committee (the proposal calls this role). Trimmed length 1–100 when set.';

-- ------------------------------------------------------------------ Applications (section 4.4)

alter table public."Applications" add column if not exists cycle text;
alter table public."Applications" add column if not exists requires_resume boolean;

do $$
declare
  typ text;
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'Applications'
      and column_name = 'form_mode'
  ) then
    alter table public."Applications" add column form_mode text;
  end if;

  select data_type into typ
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'Applications'
    and column_name = 'form_mode';

  if typ is distinct from 'text' then
    alter table public."Applications"
      alter column form_mode type text using form_mode::text;
  end if;
end $$;

update public."Applications"
set form_mode = 'external'
where form_mode is null;

update public."Applications"
set form_mode = lower(form_mode)
where form_mode is not null
  and lower(form_mode) in ('external', 'native')
  and form_mode <> lower(form_mode);

update public."Applications"
set requires_resume = false
where requires_resume is null;

do $$
declare
  bad text;
begin
  select string_agg(distinct form_mode, ', ' order by form_mode) into bad
  from public."Applications"
  where form_mode is not null
    and form_mode not in ('external', 'native');
  if bad is not null then
    raise exception 'Applications.form_mode has values outside external|native: %', bad;
  end if;

  select string_agg(distinct cycle, ', ' order by cycle) into bad
  from public."Applications"
  where cycle is not null
    and cycle !~ '^(FA|WI|SP|SU)[0-9]{2}$';
  if bad is not null then
    raise exception 'Applications.cycle must match FA|WI|SP|SU + YY; found %', bad;
  end if;
end $$;

alter table public."Applications" alter column form_mode set default 'external';
alter table public."Applications" alter column form_mode set not null;
alter table public."Applications" alter column requires_resume set default false;
alter table public."Applications" alter column requires_resume set not null;

-- Drop every existing application_url check (the original name, or a dashboard
-- name) so native forms can store a null URL.
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'Applications'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%application_url%'
  loop
    execute format('alter table public."Applications" drop constraint %I', r.conname);
  end loop;
end $$;

alter table public."Applications" alter column application_url drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'applications_form_mode_check'
      and conrelid = 'public."Applications"'::regclass
  ) then
    alter table public."Applications"
      add constraint applications_form_mode_check
      check (form_mode in ('external', 'native'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'applications_cycle_check'
      and conrelid = 'public."Applications"'::regclass
  ) then
    alter table public."Applications"
      add constraint applications_cycle_check
      check (cycle is null or cycle ~ '^(FA|WI|SP|SU)[0-9]{2}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'applications_form_url_check'
      and conrelid = 'public."Applications"'::regclass
  ) then
    alter table public."Applications"
      add constraint applications_form_url_check
      check (
        (
          form_mode = 'external'
          and application_url is not null
          and application_url ~* '^https?://'
        )
        or (
          form_mode = 'native'
          and (application_url is null or application_url ~* '^https?://')
        )
      );
  end if;
end $$;

do $$
declare
  bad text;
begin
  select string_agg(distinct a.team_key, ', ' order by a.team_key) into bad
  from public."Applications" a
  where not exists (
    select 1 from public."BoardTeams" bt where bt.team_key = a.team_key
  );
  if bad is not null then
    raise exception 'Applications.team_key is not in BoardTeams: %', bad;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'applications_team_key_fkey'
      and conrelid = 'public."Applications"'::regclass
  ) then
    alter table public."Applications"
      add constraint applications_team_key_fkey
      foreign key (team_key) references public."BoardTeams" (team_key);
  end if;
end $$;

comment on column public."Applications".cycle is
  'Quarter key FA|WI|SP|SU + two-digit year. Null until an executive sets it.';
comment on column public."Applications".form_mode is
  'external keeps application_url required; native allows it to be null and is filled on the portal.';
comment on column public."Applications".requires_resume is
  'When true, a native submission must include a resume URL. Enforced by the later submit RPC.';

-- ------------------------------------------------------------------ rename dashboard sketches

do $$
begin
  if to_regclass('public."FormQuestion"') is not null
     and to_regclass('public."FormQuestions"') is not null then
    raise exception 'Both FormQuestion and FormQuestions exist; keep one before migrating';
  end if;
  if to_regclass('public."FormQuestions"') is null
     and to_regclass('public."FormQuestion"') is not null then
    alter table public."FormQuestion" rename to "FormQuestions";
  end if;

  if to_regclass('public."ApplicationQuestion"') is not null
     and to_regclass('public."ApplicationQuestions"') is not null then
    raise exception 'Both ApplicationQuestion and ApplicationQuestions exist; keep one before migrating';
  end if;
  if to_regclass('public."ApplicationQuestions"') is null
     and to_regclass('public."ApplicationQuestion"') is not null then
    alter table public."ApplicationQuestion" rename to "ApplicationQuestions";
  end if;

  if to_regclass('public."ApplicationSubmission"') is not null
     and to_regclass('public."ApplicationSubmissions"') is not null then
    raise exception 'Both ApplicationSubmission and ApplicationSubmissions exist; keep one before migrating';
  end if;
  if to_regclass('public."ApplicationSubmissions"') is null
     and to_regclass('public."ApplicationSubmission"') is not null then
    alter table public."ApplicationSubmission" rename to "ApplicationSubmissions";
  end if;
end $$;

-- ------------------------------------------------------------------ create (no-op when the sketch already existed)

create table if not exists public."FormQuestions" (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  type text,
  prompt text,
  help_text text,
  options jsonb,
  max_length integer,
  created_by bigint
);

create table if not exists public."ApplicationQuestions" (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  application_id bigint,
  question_id bigint,
  sort_order integer,
  required boolean
);

create table if not exists public."ApplicationSubmissions" (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  application_id bigint,
  member_id bigint,
  resume_link text,
  status text,
  review_status text,
  review_notes text,
  submitted_at timestamptz
);

create table if not exists public."ApplicationAnswers" (
  submission_id bigint not null,
  question_id bigint not null,
  answer jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (submission_id, question_id)
);

-- ------------------------------------------------------------------ normalize sketch columns

do $$
declare
  col text;
  typ text;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'question_type'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'type'
  ) then
    raise exception 'FormQuestions has both question_type and type';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'question_type'
  ) then
    alter table public."FormQuestions" rename column question_type to type;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'text_prompt'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'prompt'
  ) then
    raise exception 'FormQuestions has both text_prompt and prompt';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'text_prompt'
  ) then
    alter table public."FormQuestions" rename column text_prompt to prompt;
  end if;

  select data_type into typ
  from information_schema.columns
  where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'type';
  if typ is not null and typ <> 'text' then
    alter table public."FormQuestions"
      alter column type type text using type::text;
  end if;

  select data_type into typ
  from information_schema.columns
  where table_schema = 'public' and table_name = 'FormQuestions' and column_name = 'options';
  if typ = 'json' then
    alter table public."FormQuestions"
      alter column options type jsonb using options::jsonb;
  end if;

  -- Dashboard export sometimes shows these with a space instead of an underscore.
  select a.attname into col
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'ApplicationQuestions'
    and a.attnum > 0
    and not a.attisdropped
    and a.attname in ('application id', 'applicationid', 'app_id')
  limit 1;
  if col is not null and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ApplicationQuestions'
      and column_name = 'application_id'
  ) then
    execute format(
      'alter table public."ApplicationQuestions" rename column %I to application_id',
      col
    );
  end if;

  select a.attname into col
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'ApplicationQuestions'
    and a.attnum > 0
    and not a.attisdropped
    and a.attname in ('question id', 'questionid')
  limit 1;
  if col is not null and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ApplicationQuestions'
      and column_name = 'question_id'
  ) then
    execute format(
      'alter table public."ApplicationQuestions" rename column %I to question_id',
      col
    );
  end if;

  select data_type into typ
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'ApplicationSubmissions'
    and column_name = 'status';
  if typ is not null and typ <> 'text' then
    alter table public."ApplicationSubmissions"
      alter column status type text using status::text;
  end if;

  select data_type into typ
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'ApplicationSubmissions'
    and column_name = 'review_status';
  if typ is not null and typ <> 'text' then
    alter table public."ApplicationSubmissions"
      alter column review_status type text using review_status::text;
  end if;
end $$;

alter table public."FormQuestions" add column if not exists created_at timestamptz not null default now();
alter table public."FormQuestions" add column if not exists type text;
alter table public."FormQuestions" add column if not exists prompt text;
alter table public."FormQuestions" add column if not exists help_text text;
alter table public."FormQuestions" add column if not exists options jsonb;
alter table public."FormQuestions" add column if not exists max_length integer;
alter table public."FormQuestions" add column if not exists created_by bigint;

alter table public."ApplicationQuestions" add column if not exists created_at timestamptz not null default now();
alter table public."ApplicationQuestions" add column if not exists application_id bigint;
alter table public."ApplicationQuestions" add column if not exists question_id bigint;
alter table public."ApplicationQuestions" add column if not exists sort_order integer;
alter table public."ApplicationQuestions" add column if not exists required boolean;

alter table public."ApplicationSubmissions" add column if not exists created_at timestamptz not null default now();
alter table public."ApplicationSubmissions" add column if not exists updated_at timestamptz not null default now();
alter table public."ApplicationSubmissions" add column if not exists application_id bigint;
alter table public."ApplicationSubmissions" add column if not exists member_id bigint;
alter table public."ApplicationSubmissions" add column if not exists resume_link text;
alter table public."ApplicationSubmissions" add column if not exists status text;
alter table public."ApplicationSubmissions" add column if not exists review_status text;
alter table public."ApplicationSubmissions" add column if not exists review_notes text;
alter table public."ApplicationSubmissions" add column if not exists submitted_at timestamptz;

update public."FormQuestions"
set type = lower(type)
where type is not null
  and lower(type) in (
    'short_text', 'long_text', 'single_select', 'multi_select', 'url', 'yes_no'
  )
  and type <> lower(type);

update public."ApplicationSubmissions"
set status = lower(status)
where status is not null
  and lower(status) in ('draft', 'submitted', 'withdrawn')
  and status <> lower(status);

update public."ApplicationSubmissions"
set review_status = lower(review_status)
where review_status is not null
  and lower(review_status) in ('pending', 'interview', 'accepted', 'rejected')
  and review_status <> lower(review_status);

update public."ApplicationSubmissions"
set status = 'draft'
where status is null;

update public."ApplicationQuestions"
set required = false
where required is null;

-- Fill missing sort positions past the current max so existing order is kept.
with nulls as (
  select
    id,
    application_id,
    row_number() over (partition by application_id order by id) as rn
  from public."ApplicationQuestions"
  where sort_order is null
),
maxes as (
  select application_id, coalesce(max(sort_order), -1) as max_sort
  from public."ApplicationQuestions"
  group by application_id
)
update public."ApplicationQuestions" q
set sort_order = maxes.max_sort + nulls.rn
from nulls
join maxes on maxes.application_id is not distinct from nulls.application_id
where q.id = nulls.id;

do $$
declare
  n int;
  bad text;
begin
  select count(*) into n from public."FormQuestions" where type is null or prompt is null or btrim(prompt) = '';
  if n > 0 then
    raise exception
      'FormQuestions has % rows with a null type or blank prompt',
      n;
  end if;

  select string_agg(distinct type, ', ' order by type) into bad
  from public."FormQuestions"
  where type not in (
    'short_text', 'long_text', 'single_select', 'multi_select', 'url', 'yes_no'
  );
  if bad is not null then
    raise exception 'FormQuestions.type has values outside the question types: %', bad;
  end if;

  select count(*) into n
  from public."FormQuestions"
  where type in ('single_select', 'multi_select')
    and not public.form_question_options_ok(options);
  if n > 0 then
    raise exception
      'FormQuestions has % select rows whose options are not a 2–30 array of non-empty strings',
      n;
  end if;

  select count(*) into n
  from public."FormQuestions"
  where type not in ('single_select', 'multi_select')
    and options is not null;
  if n > 0 then
    raise exception 'FormQuestions has % non-select rows with options set', n;
  end if;

  select count(*) into n
  from public."FormQuestions"
  where (type = 'short_text' and max_length is not null and max_length not between 1 and 500)
     or (type = 'long_text' and max_length is not null and max_length not between 1 and 5000)
     or (type not in ('short_text', 'long_text') and max_length is not null);
  if n > 0 then
    raise exception
      'FormQuestions has % rows whose max_length does not match the question type',
      n;
  end if;

  select count(*) into n
  from public."FormQuestions" q
  where q.created_by is not null
    and not exists (select 1 from public."Members" m where m.id = q.created_by);
  if n > 0 then
    raise exception 'FormQuestions.created_by has % values that are not Members.id', n;
  end if;

  select count(*) into n
  from public."ApplicationQuestions"
  where application_id is null or question_id is null or sort_order is null;
  if n > 0 then
    raise exception
      'ApplicationQuestions has % rows with null application_id, question_id, or sort_order',
      n;
  end if;

  select count(*) into n from (
    select 1
    from public."ApplicationQuestions"
    group by application_id, question_id
    having count(*) > 1
  ) d;
  if n > 0 then
    raise exception 'ApplicationQuestions has % duplicate (application_id, question_id) pairs', n;
  end if;

  select count(*) into n from (
    select 1
    from public."ApplicationQuestions"
    group by application_id, sort_order
    having count(*) > 1
  ) d;
  if n > 0 then
    raise exception 'ApplicationQuestions has % duplicate (application_id, sort_order) pairs', n;
  end if;

  select count(*) into n
  from public."ApplicationQuestions" aq
  where not exists (select 1 from public."Applications" a where a.id = aq.application_id)
     or not exists (select 1 from public."FormQuestions" q where q.id = aq.question_id);
  if n > 0 then
    raise exception 'ApplicationQuestions has % rows whose application or question does not exist', n;
  end if;

  select count(*) into n
  from public."ApplicationSubmissions"
  where application_id is null or member_id is null;
  if n > 0 then
    raise exception 'ApplicationSubmissions has % rows with null application_id or member_id', n;
  end if;

  select string_agg(distinct status, ', ' order by status) into bad
  from public."ApplicationSubmissions"
  where status not in ('draft', 'submitted', 'withdrawn');
  if bad is not null then
    raise exception 'ApplicationSubmissions.status has values outside draft|submitted|withdrawn: %', bad;
  end if;

  select string_agg(distinct review_status, ', ' order by review_status) into bad
  from public."ApplicationSubmissions"
  where review_status is not null
    and review_status not in ('pending', 'interview', 'accepted', 'rejected');
  if bad is not null then
    raise exception
      'ApplicationSubmissions.review_status has values outside pending|interview|accepted|rejected: %',
      bad;
  end if;

  select count(*) into n from (
    select 1
    from public."ApplicationSubmissions"
    group by application_id, member_id
    having count(*) > 1
  ) d;
  if n > 0 then
    raise exception 'ApplicationSubmissions has % duplicate (application_id, member_id) pairs', n;
  end if;

  select count(*) into n
  from public."ApplicationSubmissions" s
  where not exists (select 1 from public."Applications" a where a.id = s.application_id)
     or not exists (select 1 from public."Members" m where m.id = s.member_id);
  if n > 0 then
    raise exception 'ApplicationSubmissions has % rows whose application or member does not exist', n;
  end if;

  select count(*) into n
  from public."ApplicationAnswers" ans
  where octet_length(ans.answer::text) > 20480;
  if n > 0 then
    raise exception 'ApplicationAnswers has % rows whose answer payload exceeds 20 KB', n;
  end if;
end $$;

alter table public."FormQuestions" alter column type set not null;
alter table public."FormQuestions" alter column prompt set not null;
alter table public."ApplicationQuestions" alter column application_id set not null;
alter table public."ApplicationQuestions" alter column question_id set not null;
alter table public."ApplicationQuestions" alter column sort_order set not null;
alter table public."ApplicationQuestions" alter column required set default false;
alter table public."ApplicationQuestions" alter column required set not null;
alter table public."ApplicationSubmissions" alter column application_id set not null;
alter table public."ApplicationSubmissions" alter column member_id set not null;
alter table public."ApplicationSubmissions" alter column status set default 'draft';
alter table public."ApplicationSubmissions" alter column status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'form_questions_type_check'
      and conrelid = 'public."FormQuestions"'::regclass
  ) then
    alter table public."FormQuestions"
      add constraint form_questions_type_check
      check (type in (
        'short_text', 'long_text', 'single_select', 'multi_select', 'url', 'yes_no'
      ));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'form_questions_prompt_check'
      and conrelid = 'public."FormQuestions"'::regclass
  ) then
    alter table public."FormQuestions"
      add constraint form_questions_prompt_check
      check (length(btrim(prompt)) >= 1);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'form_questions_options_check'
      and conrelid = 'public."FormQuestions"'::regclass
  ) then
    alter table public."FormQuestions"
      add constraint form_questions_options_check
      check (
        case
          when type in ('single_select', 'multi_select') then public.form_question_options_ok(options)
          else options is null
        end
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'form_questions_max_length_check'
      and conrelid = 'public."FormQuestions"'::regclass
  ) then
    alter table public."FormQuestions"
      add constraint form_questions_max_length_check
      check (
        case type
          when 'short_text' then max_length is null or max_length between 1 and 500
          when 'long_text' then max_length is null or max_length between 1 and 5000
          else max_length is null
        end
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'form_questions_created_by_fkey'
      and conrelid = 'public."FormQuestions"'::regclass
  ) then
    alter table public."FormQuestions"
      add constraint form_questions_created_by_fkey
      foreign key (created_by) references public."Members" (id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_questions_application_id_fkey'
      and conrelid = 'public."ApplicationQuestions"'::regclass
  ) then
    alter table public."ApplicationQuestions"
      add constraint application_questions_application_id_fkey
      foreign key (application_id) references public."Applications" (id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_questions_question_id_fkey'
      and conrelid = 'public."ApplicationQuestions"'::regclass
  ) then
    alter table public."ApplicationQuestions"
      add constraint application_questions_question_id_fkey
      foreign key (question_id) references public."FormQuestions" (id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_questions_application_question_key'
      and conrelid = 'public."ApplicationQuestions"'::regclass
  ) then
    alter table public."ApplicationQuestions"
      add constraint application_questions_application_question_key
      unique (application_id, question_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_questions_application_sort_key'
      and conrelid = 'public."ApplicationQuestions"'::regclass
  ) then
    alter table public."ApplicationQuestions"
      add constraint application_questions_application_sort_key
      unique (application_id, sort_order) deferrable initially deferred;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_submissions_application_id_fkey'
      and conrelid = 'public."ApplicationSubmissions"'::regclass
  ) then
    alter table public."ApplicationSubmissions"
      add constraint application_submissions_application_id_fkey
      foreign key (application_id) references public."Applications" (id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_submissions_member_id_fkey'
      and conrelid = 'public."ApplicationSubmissions"'::regclass
  ) then
    alter table public."ApplicationSubmissions"
      add constraint application_submissions_member_id_fkey
      foreign key (member_id) references public."Members" (id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_submissions_application_member_key'
      and conrelid = 'public."ApplicationSubmissions"'::regclass
  ) then
    alter table public."ApplicationSubmissions"
      add constraint application_submissions_application_member_key
      unique (application_id, member_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_submissions_status_check'
      and conrelid = 'public."ApplicationSubmissions"'::regclass
  ) then
    alter table public."ApplicationSubmissions"
      add constraint application_submissions_status_check
      check (status in ('draft', 'submitted', 'withdrawn'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_submissions_review_status_check'
      and conrelid = 'public."ApplicationSubmissions"'::regclass
  ) then
    alter table public."ApplicationSubmissions"
      add constraint application_submissions_review_status_check
      check (
        review_status is null
        or review_status in ('pending', 'interview', 'accepted', 'rejected')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_answers_submission_id_fkey'
      and conrelid = 'public."ApplicationAnswers"'::regclass
  ) then
    alter table public."ApplicationAnswers"
      add constraint application_answers_submission_id_fkey
      foreign key (submission_id) references public."ApplicationSubmissions" (id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_answers_question_id_fkey'
      and conrelid = 'public."ApplicationAnswers"'::regclass
  ) then
    alter table public."ApplicationAnswers"
      add constraint application_answers_question_id_fkey
      foreign key (question_id) references public."FormQuestions" (id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'application_answers_payload_check'
      and conrelid = 'public."ApplicationAnswers"'::regclass
  ) then
    alter table public."ApplicationAnswers"
      add constraint application_answers_payload_check
      check (octet_length(answer::text) <= 20480);
  end if;
end $$;

create index if not exists form_questions_created_by_idx
  on public."FormQuestions" (created_by);

create index if not exists application_questions_question_id_idx
  on public."ApplicationQuestions" (question_id);

create index if not exists application_submissions_member_id_idx
  on public."ApplicationSubmissions" (member_id);

create index if not exists application_answers_question_id_idx
  on public."ApplicationAnswers" (question_id);

comment on table public."FormQuestions" is
  'Question bank. Every form question is a row here; forms only reference these rows.';
comment on table public."ApplicationQuestions" is
  'Ordered questions on one application. unique (application_id, sort_order) is deferred so a reorder can swap positions in one transaction.';
comment on table public."ApplicationSubmissions" is
  'One row per member per application. status and review fields change only through submission RPCs.';
comment on table public."ApplicationAnswers" is
  'One answer per question on a submission. Stored JSON is at most 20 KB.';

-- ------------------------------------------------------------------ guards (section 4.4 invariants, not the lifecycle RPCs)

create or replace function public.application_submissions_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Missing setting is null. `not null` does not enter an IF, so treat unset as off.
  via_rpc boolean := coalesce(current_setting('ds3.submission_rpc', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1
      from public."Applications" a
      where a.id = new.application_id
        and a.deleted = false
        and a.form_mode = 'native'
    ) then
      raise exception 'submissions can only be created for a live native application'
        using errcode = '23514';
    end if;

    if not via_rpc and (
      new.status is distinct from 'draft'
      or new.review_status is not null
      or new.review_notes is not null
      or new.submitted_at is not null
    ) then
      raise exception
        'status, review_status, review_notes, and submitted_at can only be set by submission RPCs'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.application_id is distinct from old.application_id
     or new.member_id is distinct from old.member_id then
    raise exception 'application_id and member_id cannot be changed'
      using errcode = '42501';
  end if;

  if not via_rpc and (
    new.status is distinct from old.status
    or new.review_status is distinct from old.review_status
    or new.review_notes is distinct from old.review_notes
    or new.submitted_at is distinct from old.submitted_at
  ) then
    raise exception
      'status, review_status, review_notes, and submitted_at can only be changed by submission RPCs'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.application_answers_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  via_rpc boolean := coalesce(current_setting('ds3.submission_rpc', true), '') = 'on';
  app_id bigint;
  sub_status text;
  target_submission bigint;
  target_question bigint;
begin
  if tg_op = 'DELETE' then
    target_submission := old.submission_id;
    target_question := old.question_id;
  else
    target_submission := new.submission_id;
    target_question := new.question_id;
  end if;

  select s.application_id, s.status
    into app_id, sub_status
  from public."ApplicationSubmissions" s
  where s.id = target_submission;

  if app_id is null then
    raise exception 'submission % not found', target_submission
      using errcode = '23503';
  end if;

  if sub_status is distinct from 'draft' and not via_rpc then
    raise exception 'answers are locked once a submission leaves draft'
      using errcode = '42501';
  end if;

  if tg_op <> 'DELETE' and not exists (
    select 1
    from public."ApplicationQuestions" q
    where q.application_id = app_id
      and q.question_id = target_question
  ) then
    raise exception 'question % is not attached to this application', target_question
      using errcode = '23514';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.application_submissions_guard() from public;
revoke all on function public.application_answers_guard() from public;

drop trigger if exists application_submissions_guard on public."ApplicationSubmissions";
create trigger application_submissions_guard
  before insert or update on public."ApplicationSubmissions"
  for each row execute function public.application_submissions_guard();

drop trigger if exists application_submissions_set_updated_at on public."ApplicationSubmissions";
create trigger application_submissions_set_updated_at
  before update on public."ApplicationSubmissions"
  for each row execute function public.set_updated_at();

drop trigger if exists application_answers_guard on public."ApplicationAnswers";
create trigger application_answers_guard
  before insert or update or delete on public."ApplicationAnswers"
  for each row execute function public.application_answers_guard();

drop trigger if exists application_answers_set_updated_at on public."ApplicationAnswers";
create trigger application_answers_set_updated_at
  before update on public."ApplicationAnswers"
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------ RLS

alter table public."FormQuestions" enable row level security;
alter table public."ApplicationQuestions" enable row level security;
alter table public."ApplicationSubmissions" enable row level security;
alter table public."ApplicationAnswers" enable row level security;

drop policy if exists form_questions_select on public."FormQuestions";
create policy form_questions_select on public."FormQuestions"
  for select to authenticated
  using (
    (select public.is_board_or_exec())
    or exists (
      select 1
      from public."ApplicationQuestions" aq
      where aq.question_id = id
    )
  );

drop policy if exists form_questions_insert on public."FormQuestions";
create policy form_questions_insert on public."FormQuestions"
  for insert to authenticated
  with check ((select public.is_executive()));

drop policy if exists form_questions_update on public."FormQuestions";
create policy form_questions_update on public."FormQuestions"
  for update to authenticated
  using ((select public.is_executive()))
  with check ((select public.is_executive()));

drop policy if exists form_questions_delete on public."FormQuestions";
create policy form_questions_delete on public."FormQuestions"
  for delete to authenticated
  using ((select public.is_executive()));

-- Board and Executive read every attachment. Members read questions on openings
-- that have already opened, and on applications they have a submission for.
drop policy if exists application_questions_select on public."ApplicationQuestions";
create policy application_questions_select on public."ApplicationQuestions"
  for select to authenticated
  using (
    (select public.is_board_or_exec())
    or exists (
      select 1
      from public."Applications" a
      where a.id = application_id
        and a.deleted = false
        and a.opens_at <= now()
    )
    or exists (
      select 1
      from public."ApplicationSubmissions" s
      where s.application_id = "ApplicationQuestions".application_id
        and s.member_id = (select public.current_member_id())
    )
  );

drop policy if exists application_questions_insert on public."ApplicationQuestions";
create policy application_questions_insert on public."ApplicationQuestions"
  for insert to authenticated
  with check ((select public.is_executive()));

drop policy if exists application_questions_update on public."ApplicationQuestions";
create policy application_questions_update on public."ApplicationQuestions"
  for update to authenticated
  using ((select public.is_executive()))
  with check ((select public.is_executive()));

drop policy if exists application_questions_delete on public."ApplicationQuestions";
create policy application_questions_delete on public."ApplicationQuestions"
  for delete to authenticated
  using ((select public.is_executive()));

-- Own rows, including drafts. Board and Executive see everything except drafts.
drop policy if exists application_submissions_select on public."ApplicationSubmissions";
create policy application_submissions_select on public."ApplicationSubmissions"
  for select to authenticated
  using (
    member_id = (select public.current_member_id())
    or (
      status <> 'draft'
      and (select public.is_board_or_exec())
    )
  );

drop policy if exists application_submissions_insert on public."ApplicationSubmissions";
create policy application_submissions_insert on public."ApplicationSubmissions"
  for insert to authenticated
  with check (
    member_id = (select public.current_member_id())
    and status = 'draft'
    and review_status is null
    and submitted_at is null
  );

drop policy if exists application_submissions_update on public."ApplicationSubmissions";
create policy application_submissions_update on public."ApplicationSubmissions"
  for update to authenticated
  using (
    member_id = (select public.current_member_id())
    and status = 'draft'
  )
  with check (
    member_id = (select public.current_member_id())
    and status = 'draft'
  );

drop policy if exists application_answers_select on public."ApplicationAnswers";
create policy application_answers_select on public."ApplicationAnswers"
  for select to authenticated
  using (
    exists (
      select 1
      from public."ApplicationSubmissions" s
      where s.id = submission_id
    )
  );

drop policy if exists application_answers_insert on public."ApplicationAnswers";
create policy application_answers_insert on public."ApplicationAnswers"
  for insert to authenticated
  with check (
    exists (
      select 1
      from public."ApplicationSubmissions" s
      where s.id = submission_id
        and s.member_id = (select public.current_member_id())
        and s.status = 'draft'
    )
  );

drop policy if exists application_answers_update on public."ApplicationAnswers";
create policy application_answers_update on public."ApplicationAnswers"
  for update to authenticated
  using (
    exists (
      select 1
      from public."ApplicationSubmissions" s
      where s.id = submission_id
        and s.member_id = (select public.current_member_id())
        and s.status = 'draft'
    )
  )
  with check (
    exists (
      select 1
      from public."ApplicationSubmissions" s
      where s.id = submission_id
        and s.member_id = (select public.current_member_id())
        and s.status = 'draft'
    )
  );

drop policy if exists application_answers_delete on public."ApplicationAnswers";
create policy application_answers_delete on public."ApplicationAnswers"
  for delete to authenticated
  using (
    exists (
      select 1
      from public."ApplicationSubmissions" s
      where s.id = submission_id
        and s.member_id = (select public.current_member_id())
        and s.status = 'draft'
    )
  );

revoke all on public."FormQuestions" from public, anon;
revoke all on public."ApplicationQuestions" from public, anon;
revoke all on public."ApplicationSubmissions" from public, anon;
revoke all on public."ApplicationAnswers" from public, anon;

grant select, insert, update, delete on public."FormQuestions" to authenticated;
grant select, insert, update, delete on public."ApplicationQuestions" to authenticated;
grant select, insert, update on public."ApplicationSubmissions" to authenticated;
grant select, insert, update, delete on public."ApplicationAnswers" to authenticated;

do $$
declare
  seq text;
  tbl text;
begin
  foreach tbl in array array['FormQuestions', 'ApplicationQuestions', 'ApplicationSubmissions']
  loop
    seq := pg_get_serial_sequence(format('public.%I', tbl), 'id');
    if seq is not null then
      execute format('grant usage, select on sequence %s to authenticated', seq);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
