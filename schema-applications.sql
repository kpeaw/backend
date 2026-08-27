-- KPEA — add-on schema for "Apply as Nominee" feature
-- Run this in the Supabase SQL editor IN ADDITION to the original schema.sql (don't need to re-run that one).

create table if not exists nomination_applications (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references categories(id),
  full_name text not null,
  facebook_url text,
  email text,
  whatsapp text not null,
  mpesa_phone text not null,
  amount int not null default 500,
  paystack_reference text unique,
  payment_status text default 'pending', -- pending | success | failed
  review_status text default 'pending',  -- pending | accepted | rejected
  admin_note text,
  created_at timestamptz default now()
);

create index if not exists idx_applications_category on nomination_applications(category_id);
create index if not exists idx_applications_payment_status on nomination_applications(payment_status);
create index if not exists idx_applications_review_status on nomination_applications(review_status);
