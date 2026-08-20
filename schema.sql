-- KPEA (Kenya Political Excellence Award) — Supabase schema
-- Run this in the Supabase SQL editor for the new KPEA project.

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  sort_order int default 0,
  active boolean default true,
  created_at timestamptz default now()
);

create table if not exists nominees (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references categories(id) on delete cascade,
  full_name text not null,
  photo_url text,
  description text,
  votes_count int default 0,
  active boolean default true,
  created_at timestamptz default now()
);

create table if not exists votes (
  id uuid primary key default gen_random_uuid(),
  nominee_id uuid references nominees(id) on delete cascade,
  category_id uuid references categories(id),
  phone text not null,
  vote_count int not null,
  amount int not null, -- KSh, votes * 20
  paystack_reference text unique,
  status text default 'pending', -- pending | success | failed
  created_at timestamptz default now()
);

create table if not exists admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz default now()
);

create table if not exists settings (
  key text primary key,
  value text
);

insert into settings (key, value) values ('voting_open', 'true')
  on conflict (key) do nothing;

-- Seed categories (nominees added later via admin panel)
insert into categories (name, slug, sort_order) values
  ('Best Political Party', 'best-political-party', 1),
  ('Best Female Inspiring Leader', 'best-female-inspiring-leader', 2),
  ('Best Young Leader', 'best-young-leader', 3),
  ('Best Aspiring Leader', 'best-aspiring-leader', 4)
on conflict (slug) do nothing;

create index if not exists idx_nominees_category on nominees(category_id);
create index if not exists idx_votes_nominee on votes(nominee_id);
create index if not exists idx_votes_status on votes(status);
