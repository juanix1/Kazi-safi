-- Client-uploaded reference photos for project listings.
create table if not exists public.project_photos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now()
);
alter table public.project_photos enable row level security;

drop policy if exists project_photos_select_participants on public.project_photos;
create policy project_photos_select_participants on public.project_photos
for select to authenticated
using (exists (
  select 1 from public.projects p
  where p.id = project_id
    and (p.client_id = auth.uid() or p.fundi_id = auth.uid() or p.status = 'open')
));

drop policy if exists project_photos_insert_client on public.project_photos;
create policy project_photos_insert_client on public.project_photos
for insert to authenticated
with check (
  uploaded_by = auth.uid()
  and exists (select 1 from public.projects p where p.id = project_id and p.client_id = auth.uid())
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-photos', 'project-photos', false, 12582912, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 12582912, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists project_photos_storage_insert on storage.objects;
create policy project_photos_storage_insert on storage.objects
for insert to authenticated
with check (bucket_id = 'project-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists project_photos_storage_select on storage.objects;
create policy project_photos_storage_select on storage.objects
for select to authenticated
using (bucket_id = 'project-photos' and exists (
  select 1 from public.project_photos pp
  join public.projects p on p.id = pp.project_id
  where pp.path = name
    and (p.client_id = auth.uid() or p.fundi_id = auth.uid() or p.status = 'open')
));
