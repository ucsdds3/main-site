-- Undo application form schema (through proposal section 4.4).
-- Drops form tables. Restores Applications.application_url as a required http(s) URL
-- and removes cycle, form_mode, and requires_resume.

drop policy if exists application_answers_delete on public."ApplicationAnswers";
drop policy if exists application_answers_update on public."ApplicationAnswers";
drop policy if exists application_answers_insert on public."ApplicationAnswers";
drop policy if exists application_answers_select on public."ApplicationAnswers";

drop policy if exists application_submissions_update on public."ApplicationSubmissions";
drop policy if exists application_submissions_insert on public."ApplicationSubmissions";
drop policy if exists application_submissions_select on public."ApplicationSubmissions";

drop policy if exists application_questions_delete on public."ApplicationQuestions";
drop policy if exists application_questions_update on public."ApplicationQuestions";
drop policy if exists application_questions_insert on public."ApplicationQuestions";
drop policy if exists application_questions_select on public."ApplicationQuestions";

drop policy if exists form_questions_delete on public."FormQuestions";
drop policy if exists form_questions_update on public."FormQuestions";
drop policy if exists form_questions_insert on public."FormQuestions";
drop policy if exists form_questions_select on public."FormQuestions";

drop trigger if exists application_answers_set_updated_at on public."ApplicationAnswers";
drop trigger if exists application_answers_guard on public."ApplicationAnswers";
drop trigger if exists application_submissions_set_updated_at on public."ApplicationSubmissions";
drop trigger if exists application_submissions_guard on public."ApplicationSubmissions";

drop table if exists public."ApplicationAnswers";
drop table if exists public."ApplicationSubmissions";
drop table if exists public."ApplicationQuestions";
drop table if exists public."FormQuestions";

drop function if exists public.application_answers_guard();
drop function if exists public.application_submissions_guard();
drop function if exists public.form_question_options_ok(jsonb);
drop function if exists public.current_member_id();

alter table public."Applications" drop constraint if exists applications_team_key_fkey;
alter table public."Applications" drop constraint if exists applications_form_url_check;
alter table public."Applications" drop constraint if exists applications_form_mode_check;
alter table public."Applications" drop constraint if exists applications_cycle_check;

alter table public."Applications" drop column if exists cycle;
alter table public."Applications" drop column if exists form_mode;
alter table public."Applications" drop column if exists requires_resume;

alter table public."Applications" alter column application_url set not null;
alter table public."Applications" drop constraint if exists applications_url_check;
alter table public."Applications"
  add constraint applications_url_check check (application_url ~* '^https?://');

drop trigger if exists teammember_set_updated_at on public."TeamMember";
drop trigger if exists teammember_reject_deleted_team on public."TeamMember";
drop function if exists public.teammember_reject_deleted_team();

alter table public."TeamMember" drop constraint if exists teammember_title_check;
alter table public."TeamMember" alter column member_id drop not null;
alter table public."TeamMember" alter column team_id drop not null;
alter table public."TeamMember" drop column if exists updated_at;

notify pgrst, 'reload schema';
