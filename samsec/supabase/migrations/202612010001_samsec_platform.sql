begin;

create type public.enquiry_status as enum (
  'NEW',
  'REVIEWING',
  'QUOTED',
  'APPROVED',
  'IN PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED'
);

create type public.publication_status as enum ('DRAFT', 'PUBLISHED');

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 2 and 140),
  category text not null check (category in (
    'Web Development',
    'Cybersecurity',
    'AI and Automation',
    'Software Applications',
    'API Integrations',
    'Personal Research'
  )),
  description text not null check (char_length(description) between 10 and 5000),
  objectives text not null default '' check (char_length(objectives) <= 3000),
  features text[] not null default '{}',
  technologies text[] not null default '{}',
  development_stages jsonb not null default '[]'::jsonb check (jsonb_typeof(development_stages) = 'array'),
  project_status text not null default 'IN_PROGRESS' check (project_status in (
    'PLANNING',
    'IN_PROGRESS',
    'ON_HOLD',
    'COMPLETED'
  )),
  cover_image_path text,
  gallery_paths text[] not null default '{}',
  live_url text check (live_url is null or live_url ~ '^https://'),
  repository_url text check (repository_url is null or repository_url ~ '^https://'),
  completion_date date,
  featured boolean not null default false,
  published boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  title text not null check (char_length(title) between 2 and 160),
  description text not null check (char_length(description) between 5 and 5000),
  milestone text not null default '' check (char_length(milestone) <= 200),
  completion_percentage smallint check (completion_percentage between 0 and 100),
  image_paths text[] not null default '{}',
  status public.publication_status not null default 'DRAFT',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.service_enquiries (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique default (
    'SAM-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text not null check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 40),
  company text not null default '' check (char_length(company) <= 120),
  service text not null check (char_length(service) between 2 and 120),
  project_title text not null check (char_length(project_title) between 2 and 140),
  description text not null check (char_length(description) between 10 and 3000),
  budget text not null default '' check (char_length(budget) <= 100),
  timeline text not null check (char_length(timeline) between 2 and 80),
  attachment_path text,
  status public.enquiry_status not null default 'NEW',
  internal_notes text not null default '' check (char_length(internal_notes) <= 10000),
  quotation_details text not null default '' check (char_length(quotation_details) <= 10000),
  quotation_amount numeric(12, 2) check (quotation_amount is null or quotation_amount >= 0),
  quotation_currency text check (quotation_currency is null or quotation_currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  company text not null default '' check (char_length(company) <= 120),
  feedback text not null check (char_length(feedback) between 10 and 2000),
  received_at date,
  permission_confirmed boolean not null default false,
  verified boolean not null default false,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  id text primary key default 'default' check (id = 'default'),
  contact_email text not null default 'samseclabs@gmail.com' check (char_length(contact_email) <= 254),
  whatsapp_primary text not null default '2348050765940' check (whatsapp_primary ~ '^[0-9]{10,15}$'),
  whatsapp_secondary text not null default '2347048521696' check (whatsapp_secondary ~ '^[0-9]{10,15}$'),
  instagram_url text not null default 'https://instagram.com/samoh_gee' check (instagram_url ~ '^https://'),
  x_url text not null default 'https://x.com/SAMSEC_LABS' check (x_url ~ '^https://'),
  facebook_url text not null default 'https://web.facebook.com/profile.php?id=61592116739602' check (facebook_url ~ '^https://'),
  hero_eyebrow text not null default 'Independent digital studio' check (char_length(hero_eyebrow) <= 100),
  hero_headline_primary text not null default 'Building digital solutions.' check (char_length(hero_headline_primary) <= 160),
  hero_headline_secondary text not null default 'Strengthening digital security.' check (char_length(hero_headline_secondary) <= 160),
  hero_description text not null default 'SAMSEC LABS brings considered web development and responsible security practice together to help people build with confidence.' check (char_length(hero_description) <= 500),
  updated_at timestamptz not null default now()
);

insert into public.site_settings (id)
values ('default')
on conflict (id) do nothing;

create table public.api_rate_limits (
  scope text not null,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  window_start timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (scope, key_hash, window_start)
);

create index projects_public_order_idx on public.projects (featured desc, created_at desc)
  where published and not archived;
create index updates_public_order_idx on public.project_updates (published_at desc)
  where status = 'PUBLISHED';
create index enquiries_created_order_idx on public.service_enquiries (created_at desc);
create index testimonials_public_order_idx on public.testimonials (received_at desc)
  where verified and published and permission_confirmed;

create or replace function public.is_samsec_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role' = 'super_admin', false);
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_set_updated_at
before update on public.projects
for each row execute function public.set_updated_at();

create trigger project_updates_set_updated_at
before update on public.project_updates
for each row execute function public.set_updated_at();

create trigger service_enquiries_set_updated_at
before update on public.service_enquiries
for each row execute function public.set_updated_at();

create trigger testimonials_set_updated_at
before update on public.testimonials
for each row execute function public.set_updated_at();

create trigger site_settings_set_updated_at
before update on public.site_settings
for each row execute function public.set_updated_at();

create or replace function public.consume_rate_limit(
  p_scope text,
  p_key_hash text,
  p_max_requests integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz;
  v_request_count integer;
begin
  if p_scope not in ('enquiry', 'admin_login', 'admin_email', 'admin_media')
     or p_key_hash !~ '^[a-f0-9]{64}$'
     or p_max_requests < 1
     or p_max_requests > 100
     or p_window_seconds < 1
     or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );

  insert into public.api_rate_limits (scope, key_hash, window_start, request_count)
  values (p_scope, p_key_hash, v_window_start, 1)
  on conflict (scope, key_hash, window_start)
  do update set request_count = public.api_rate_limits.request_count + 1
  returning request_count into v_request_count;

  delete from public.api_rate_limits
  where window_start < now() - interval '1 day';

  return v_request_count <= p_max_requests;
end;
$$;

create or replace function public.is_storage_path_referenced(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects
    where cover_image_path = p_path or p_path = any(gallery_paths)
  )
  or exists (
    select 1 from public.project_updates
    where p_path = any(image_paths)
  )
  or exists (
    select 1 from public.service_enquiries
    where attachment_path = p_path
  );
$$;

alter table public.projects enable row level security;
alter table public.project_updates enable row level security;
alter table public.service_enquiries enable row level security;
alter table public.testimonials enable row level security;
alter table public.site_settings enable row level security;
alter table public.api_rate_limits enable row level security;
alter table storage.objects enable row level security;

revoke all on public.projects, public.project_updates, public.service_enquiries,
  public.testimonials, public.site_settings, public.api_rate_limits
  from public, anon, authenticated;
grant select on public.projects, public.project_updates, public.testimonials, public.site_settings
  to anon, authenticated;
grant insert, update on public.projects, public.project_updates, public.testimonials
  to authenticated;
grant update on public.site_settings to authenticated;
grant select, update on public.service_enquiries to authenticated;
grant all on public.projects, public.project_updates, public.service_enquiries,
  public.testimonials, public.site_settings to service_role;

revoke all on function public.is_samsec_admin() from public, anon;
grant execute on function public.is_samsec_admin() to authenticated, service_role;
revoke all on function public.set_updated_at() from public, anon, authenticated;
grant execute on function public.set_updated_at() to authenticated, service_role;
revoke all on function public.consume_rate_limit(text, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.consume_rate_limit(text, text, integer, integer)
  to service_role;
revoke all on function public.is_storage_path_referenced(text)
  from public, anon, authenticated, service_role;
grant execute on function public.is_storage_path_referenced(text)
  to service_role;

create policy projects_read_published
on public.projects for select to anon, authenticated
using (published and not archived);
create policy projects_admin_all
on public.projects for all to authenticated
using (public.is_samsec_admin())
with check (public.is_samsec_admin());

create policy project_updates_read_published
on public.project_updates for select to anon, authenticated
using (status = 'PUBLISHED' and published_at is not null and published_at <= now());
create policy project_updates_admin_all
on public.project_updates for all to authenticated
using (public.is_samsec_admin())
with check (public.is_samsec_admin());

create policy service_enquiries_admin_all
on public.service_enquiries for all to authenticated
using (public.is_samsec_admin())
with check (public.is_samsec_admin());

create policy testimonials_read_verified_published
on public.testimonials for select to anon, authenticated
using (verified and published and permission_confirmed);
create policy testimonials_admin_all
on public.testimonials for all to authenticated
using (public.is_samsec_admin())
with check (public.is_samsec_admin());

create policy site_settings_read
on public.site_settings for select to anon, authenticated
using (id = 'default');
create policy site_settings_admin_update
on public.site_settings for update to authenticated
using (id = 'default' and public.is_samsec_admin())
with check (id = 'default' and public.is_samsec_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('portfolio-public', 'portfolio-public', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']),
  ('enquiry-private', 'enquiry-private', false, 3145728, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'portfolio-public'
      and name = 'portfolio-public'
      and public
      and file_size_limit = 3145728
      and cardinality(allowed_mime_types) = 3
      and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']
  ) then
    raise exception 'Existing portfolio-public bucket configuration conflicts with SAMSEC requirements';
  end if;

  if not exists (
    select 1 from storage.buckets
    where id = 'enquiry-private'
      and name = 'enquiry-private'
      and not public
      and file_size_limit = 3145728
      and cardinality(allowed_mime_types) = 4
      and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  ) then
    raise exception 'Existing enquiry-private bucket configuration conflicts with SAMSEC requirements';
  end if;
end;
$$;

drop policy if exists portfolio_media_public_read on storage.objects;
create policy portfolio_media_public_read
on storage.objects for select to anon, authenticated
using (bucket_id = 'portfolio-public');

drop policy if exists portfolio_media_admin_insert on storage.objects;
create policy portfolio_media_admin_insert
on storage.objects for insert to authenticated
with check (bucket_id = 'portfolio-public' and public.is_samsec_admin());

drop policy if exists portfolio_media_admin_update on storage.objects;
create policy portfolio_media_admin_update
on storage.objects for update to authenticated
using (bucket_id = 'portfolio-public' and public.is_samsec_admin())
with check (bucket_id = 'portfolio-public' and public.is_samsec_admin());

drop policy if exists portfolio_media_admin_delete on storage.objects;
create policy portfolio_media_admin_delete
on storage.objects for delete to authenticated
using (bucket_id = 'portfolio-public' and public.is_samsec_admin());

drop policy if exists enquiry_media_admin_read on storage.objects;
create policy enquiry_media_admin_read
on storage.objects for select to authenticated
using (bucket_id = 'enquiry-private' and public.is_samsec_admin());

drop policy if exists enquiry_media_admin_insert on storage.objects;
create policy enquiry_media_admin_insert
on storage.objects for insert to authenticated
with check (bucket_id = 'enquiry-private' and public.is_samsec_admin());

drop policy if exists enquiry_media_admin_update on storage.objects;
create policy enquiry_media_admin_update
on storage.objects for update to authenticated
using (bucket_id = 'enquiry-private' and public.is_samsec_admin())
with check (bucket_id = 'enquiry-private' and public.is_samsec_admin());

drop policy if exists enquiry_media_admin_delete on storage.objects;
create policy enquiry_media_admin_delete
on storage.objects for delete to authenticated
using (bucket_id = 'enquiry-private' and public.is_samsec_admin());

commit;
