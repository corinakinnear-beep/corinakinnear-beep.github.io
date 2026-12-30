-- Questions sent to clients, answered by text or voice memo.
create table if not exists public.client_questions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  note_id uuid references public.meeting_notes(id) on delete set null,
  room text default '',
  question text not null,
  sent_by uuid references public.profiles(id),
  created_at timestamptz default now()
);
create unique index if not exists client_questions_note on public.client_questions(note_id) where note_id is not null;
create index if not exists client_questions_project on public.client_questions(project_id);

create table if not exists public.question_replies (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.client_questions(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null default '',
  audio_path text,
  audio_seconds int,
  created_at timestamptz default now(),
  seen_at timestamptz,
  check (body <> '' or audio_path is not null)
);
create index if not exists question_replies_question on public.question_replies(question_id);
create index if not exists question_replies_project on public.question_replies(project_id);

alter table public.client_questions enable row level security;
alter table public.question_replies enable row level security;

drop policy if exists cq_read on public.client_questions;
create policy cq_read on public.client_questions for select to authenticated using (public.is_member(project_id));
drop policy if exists cq_take_back on public.client_questions;
create policy cq_take_back on public.client_questions for delete to authenticated using (public.is_designer(project_id));
drop policy if exists qr_read on public.question_replies;
create policy qr_read on public.question_replies for select to authenticated using (public.is_member(project_id));
drop policy if exists qr_add on public.question_replies;
create policy qr_add on public.question_replies for insert to authenticated with check (
  author_id = auth.uid() and public.is_member(project_id) and seen_at is null
  and exists (select 1 from public.client_questions q where q.id = question_id and q.project_id = question_replies.project_id)
  and (audio_path is null or audio_path like project_id::text || '/' || question_id::text || '/%'));

-- Voice memos live in a private bucket: only people in the project can open them.
insert into storage.buckets (id, name, public, file_size_limit) values ('voice', 'voice', false, 26214400) on conflict (id) do nothing;
drop policy if exists voice_read on storage.objects;
create policy voice_read on storage.objects for select to authenticated using (
  bucket_id = 'voice' and exists (select 1 from public.project_members m where m.user_id = auth.uid() and m.project_id::text = split_part(name, '/', 1)));
drop policy if exists voice_add on storage.objects;
create policy voice_add on storage.objects for insert to authenticated with check (
  bucket_id = 'voice' and exists (select 1 from public.project_members m where m.user_id = auth.uid() and m.project_id::text = split_part(name, '/', 1)));

-- The designer sends a batch: one notification per client, however many questions.
create or replace function public.send_questions(p_project uuid, p_notes uuid[]) returns int
language plpgsql security definer set search_path to 'public' as $$
declare n int; pname text; who text; list text;
begin
  if not public.is_designer(p_project) then raise exception 'Only the designer can send questions'; end if;
  with ins as (
    insert into public.client_questions (project_id, note_id, room, question, sent_by)
    select p_project, mn.id, coalesce(mn.room, ''), mn.question, auth.uid()
    from public.meeting_notes mn
    where mn.id = any (p_notes) and mn.project_id = p_project and coalesce(mn.question, '') <> ''
    order by mn.created_at
    on conflict do nothing returning question)
  select count(*), string_agg(question, E'\n\n') into n, list from ins;
  if n = 0 then return 0; end if;
  select name into pname from public.projects where id = p_project;
  select coalesce(name, email) into who from public.profiles where id = auth.uid();
  perform public.notify_project(p_project, auth.uid(), 'client',
    who || case when n = 1 then ' has a question for you · ' else ' has ' || n || ' questions for you · ' end || pname,
    'Type your answer or record a voice memo, whichever is easier.' || E'\n\n' || case when length(list) > 700 then left(list, 700) || '…' else list end, '#conversation');
  return n;
end $$;

-- Answers given close together arrive as one notification.
create or replace function public.on_question_reply() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare pname text; who text; author_role text; q text; line text; r record; subj text;
begin
  select name into pname from public.projects where id = new.project_id;
  select coalesce(name, email) into who from public.profiles where id = new.author_id;
  select role into author_role from public.project_members where project_id = new.project_id and user_id = new.author_id;
  select question into q from public.client_questions where id = new.question_id;
  line := left(q, 160) || E'\n— ' || case when new.audio_path is not null then 'Voice memo' else left(new.body, 300) end;
  subj := who || case when author_role = 'designer' then ' replied about your answers · ' else ' answered your questions · ' end || pname;
  for r in select m.user_id from public.project_members m where m.project_id = new.project_id and m.user_id <> new.author_id
    and m.role = case when author_role = 'designer' then 'client' else 'designer' end
  loop
    update public.notifications set body = left(body || E'\n\n' || line, 2000), created_at = now()
      where id = (select id from public.notifications where to_user = r.user_id and project_id = new.project_id and subject = subj and sent_at is null and seen_at is null order by created_at desc limit 1);
    if not found then
      insert into public.notifications (project_id, to_user, subject, body, link) values (new.project_id, r.user_id, subj, line, '#conversation');
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists question_reply_notify on public.question_replies;
create trigger question_reply_notify after insert on public.question_replies for each row execute function public.on_question_reply();

create or replace function public.mark_question_replies_seen(p_project uuid) returns void
language sql security definer set search_path to 'public' as $$
  update public.question_replies set seen_at = now() where project_id = p_project and seen_at is null and author_id <> auth.uid() and public.is_designer(p_project);
$$;

create or replace function public.rename_room(p_project uuid, p_old text, p_new text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_designer(p_project) then raise exception 'Only the designer can edit the project'; end if;
  update public.projects set rooms = array_replace(rooms, p_old, p_new) where id = p_project;
  update public.intake_sections set room = p_new, title = p_new where project_id = p_project and room = p_old;
  update public.notes set room = p_new where project_id = p_project and room = p_old;
  update public.meeting_notes set room = p_new where project_id = p_project and room = p_old;
  update public.client_questions set room = p_new where project_id = p_project and room = p_old;
end $$;

revoke execute on function public.send_questions(uuid, uuid[]), public.mark_question_replies_seen(uuid), public.on_question_reply() from public, anon;
grant execute on function public.send_questions(uuid, uuid[]), public.mark_question_replies_seen(uuid) to authenticated;
