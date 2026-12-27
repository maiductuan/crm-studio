-- Nhãn và trợ lý AI. Chỉ thêm bảng và cột, không sửa dữ liệu cũ.
alter table leads add column ai_opt_out boolean not null default false;
alter table companies add column ai_opt_out boolean not null default false;

create table tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 40),
  name_norm text not null unique,
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  active boolean not null default true,
  created_by uuid references users deferrable,
  created_at timestamptz not null default now()
);

create table record_tags (
  id uuid primary key default gen_random_uuid(),
  tag_id uuid not null references tags deferrable,
  lead_id uuid references leads on delete cascade deferrable,
  company_id uuid references companies on delete cascade deferrable,
  deal_id uuid references deals on delete cascade deferrable,
  created_by uuid references users deferrable,
  created_at timestamptz not null default now(),
  check (num_nonnulls(lead_id, company_id, deal_id) = 1),
  unique nulls not distinct (tag_id, lead_id, company_id, deal_id)
);
create index record_tags_lead on record_tags (lead_id) where lead_id is not null;
create index record_tags_company on record_tags (company_id) where company_id is not null;
create index record_tags_deal on record_tags (deal_id) where deal_id is not null;

-- Khóa API được mã hóa bằng AI_SECRET ở máy chủ; cơ sở dữ liệu và bản sao lưu chỉ giữ bản mã.
create table ai_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('anthropic','openai')),
  base_url text,
  model text not null,
  json_mode text not null default 'schema' check (json_mode in ('schema','object')),
  key_cipher text,
  key_hint text,
  price_in numeric(12,4) not null check (price_in >= 0),
  price_out numeric(12,4) not null check (price_out >= 0),
  version int not null default 1,
  created_at timestamptz not null default now(),
  check (kind = 'anthropic' or base_url is not null)
);

-- Đúng một dòng. Tách khỏi config_versions để hoàn tác quy trình không vô tình bật lại AI.
create table ai_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  provider_id uuid references ai_providers deferrable,
  monthly_budget_micros bigint not null default 50000000 check (monthly_budget_micros >= 0),
  daily_runs_per_user int not null default 30 check (daily_runs_per_user between 1 and 500),
  retention_days int not null default 90 check (retention_days between 7 and 365),
  acknowledged_by uuid references users deferrable,
  acknowledged_at timestamptz,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  check (not enabled or provider_id is not null),
  check (not enabled or (acknowledged_by is not null and acknowledged_at is not null))
);
insert into ai_settings default values;

create table ai_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users deferrable,
  kind text not null check (kind in ('summary','next_steps','script','intake')),
  lead_id uuid references leads deferrable,
  company_id uuid references companies deferrable,
  deal_id uuid references deals deferrable,
  record_version int,
  request_key text not null,
  request_hash text not null,
  status text not null default 'running' check (status in ('running','succeeded','failed')),
  error_code text,
  provider_id uuid references ai_providers on delete set null deferrable,
  provider text not null,
  model text not null,
  prompt_version text not null,
  sources jsonb not null default '{}',
  output jsonb,
  input_tokens int,
  output_tokens int,
  reserved_micros bigint not null check (reserved_micros >= 0),
  cost_micros bigint check (cost_micros >= 0),
  feedback smallint check (feedback in (-1, 1)),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (num_nonnulls(lead_id, company_id, deal_id) = 1
    or (kind = 'intake' and num_nonnulls(lead_id, company_id, deal_id) = 0)),
  check ((status = 'running') = (finished_at is null)),
  unique (user_id, request_key)
);
create unique index ai_runs_one_active on ai_runs (user_id) where status = 'running';
create index ai_runs_created on ai_runs (created_at);
create index ai_runs_user on ai_runs (user_id, created_at desc);

create table ai_proposals (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references ai_runs on delete cascade deferrable,
  position int not null,
  action text not null check (action in ('create_lead','update_field','add_activity','create_task','add_tag')),
  payload jsonb,
  evidence text check (length(evidence) <= 200),
  grounded boolean not null,
  status text not null default 'pending' check (status in ('pending','applied','rejected','expired')),
  applied_payload jsonb,
  result_id uuid,
  decided_by uuid references users deferrable,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'expired' or (payload is null and evidence is null)),
  unique (run_id, position)
);
create index ai_proposals_pending on ai_proposals (created_at) where status = 'pending';
