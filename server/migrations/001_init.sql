-- Lược đồ khởi tạo. Mọi khóa ngoại DEFERRABLE để công cụ phục hồi nạp dữ liệu theo thứ tự bất kỳ.
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  password_hash text not null,
  role text not null check (role in ('sales','lead','director','admin','support')),
  can_export boolean not null default false,
  can_view_business boolean not null default false,
  active boolean not null default true,
  must_change_password boolean not null default true,
  access_expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (role <> 'support' or access_expires_at is not null)
);
create unique index users_email on users (lower(email));

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);
create table memberships (
  team_id uuid not null references teams on delete cascade deferrable,
  user_id uuid not null references users deferrable,
  is_lead boolean not null default false,
  primary key (team_id, user_id)
);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade deferrable,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table config_versions (
  version int primary key,
  data jsonb not null,
  note text not null default '',
  created_by uuid references users deferrable,
  created_at timestamptz not null default now()
);

create table stages (
  key text primary key,
  name text not null,
  position int not null,
  kind text not null check (kind in ('open','quoted','won','lost')),
  active boolean not null default true
);

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text, phone_norm text, email text, website text, address text, tax_code text,
  source text,
  note text,
  custom jsonb not null default '{}',
  external_ref text unique,
  owner_id uuid not null references users deferrable,
  created_by uuid references users deferrable,
  search text not null default '',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index companies_owner on companies (owner_id);
create index companies_phone on companies (phone_norm);
create index companies_email on companies (lower(email));

create table contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  title text, phone text, phone_norm text, email text,
  search text not null default '',
  version int not null default 1,
  created_at timestamptz not null default now()
);
create index contacts_phone on contacts (phone_norm);
create index contacts_email on contacts (lower(email));
create table company_contacts (
  company_id uuid not null references companies on delete cascade deferrable,
  contact_id uuid not null references contacts on delete cascade deferrable,
  primary key (company_id, contact_id)
);
create index company_contacts_contact on company_contacts (contact_id);
create table company_shares (
  company_id uuid not null references companies on delete cascade deferrable,
  user_id uuid not null references users deferrable,
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  company_name text, phone text, phone_norm text, email text,
  source text not null,
  need text,
  expected_timing text,
  status text not null default 'new' check (status in ('new','contacting','qualified','disqualified')),
  disqualify_reason text,
  custom jsonb not null default '{}',
  external_ref text unique,
  owner_id uuid references users deferrable,
  created_by uuid references users deferrable,
  converted_at timestamptz,
  converted_company_id uuid references companies deferrable,
  converted_contact_id uuid references contacts deferrable,
  converted_deal_id uuid,
  search text not null default '',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'qualified') = (converted_deal_id is not null)),
  check (status <> 'disqualified' or disqualify_reason is not null)
);
create index leads_owner on leads (owner_id, status);
create index leads_phone on leads (phone_norm);
create index leads_email on leads (lower(email));

create table deals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  company_id uuid not null references companies deferrable,
  lead_id uuid references leads deferrable,
  stage_key text not null references stages deferrable,
  stage_entered_at timestamptz not null default now(),
  owner_id uuid not null references users deferrable,
  value numeric(18,2) not null default 0 check (value >= 0),
  currency text not null,
  source text,
  expected_close date,
  closed_at timestamptz,
  lost_reason text,
  won_ref text,
  handover_to uuid references users deferrable,
  handover_ref text,
  custom jsonb not null default '{}',
  created_by uuid references users deferrable,
  search text not null default '',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table leads add foreign key (converted_deal_id) references deals deferrable;
create index deals_owner on deals (owner_id);
create index deals_company on deals (company_id);
create index deals_stage on deals (stage_key);
create index deals_closed on deals (closed_at);
create table deal_contacts (
  deal_id uuid not null references deals on delete cascade deferrable,
  contact_id uuid not null references contacts on delete cascade deferrable,
  primary key (deal_id, contact_id)
);
create table deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references deals on delete cascade deferrable,
  from_stage text references stages deferrable,
  to_stage text not null references stages deferrable,
  user_id uuid references users deferrable,
  note text,
  at timestamptz not null default clock_timestamp()
);
create index deal_stage_history_deal on deal_stage_history (deal_id, at);
create table quote_versions (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references deals on delete cascade deferrable,
  number text not null,
  version int not null,
  amount numeric(18,2) not null check (amount >= 0),
  sent_on date not null,
  link text, note text,
  created_by uuid references users deferrable,
  created_at timestamptz not null default now(),
  unique (deal_id, version)
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null check (type in ('call','meeting','email','quote_followup','handover','other')),
  assignee_id uuid not null references users deferrable,
  due_at timestamptz not null,
  original_due_at timestamptz not null,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  lead_id uuid references leads deferrable,
  company_id uuid references companies deferrable,
  deal_id uuid references deals deferrable,
  schedule_version int not null default 1,
  version int not null default 1,
  created_by uuid references users deferrable,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references users deferrable,
  cancel_reason text
);
create index tasks_open on tasks (assignee_id, due_at) where status = 'open';
create index tasks_deal on tasks (deal_id);
create index tasks_lead on tasks (lead_id);
create index tasks_company on tasks (company_id);
create table task_reschedules (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks on delete cascade deferrable,
  from_due timestamptz not null,
  to_due timestamptz not null,
  reason text not null,
  user_id uuid references users deferrable,
  at timestamptz not null default clock_timestamp()
);
create table reminders (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks on delete cascade deferrable,
  schedule_version int not null,
  remind_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','sent','void')),
  unique (task_id, schedule_version)
);
create index reminders_due on reminders (remind_at) where status = 'pending';

create table activities (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('call','meeting','email','note','system')),
  body text not null,
  user_id uuid references users deferrable,
  lead_id uuid references leads deferrable,
  company_id uuid references companies deferrable,
  deal_id uuid references deals deferrable,
  task_id uuid references tasks deferrable,
  at timestamptz not null default clock_timestamp()
);
create index activities_lead on activities (lead_id, at);
create index activities_company on activities (company_id, at);
create index activities_deal on activities (deal_id, at);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads deferrable,
  company_id uuid references companies deferrable,
  deal_id uuid references deals deferrable,
  filename text not null,
  mime text not null,
  size bigint not null,
  uploaded_by uuid references users deferrable,
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users deferrable,
  title text not null,
  link text,
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on notifications (user_id, created_at desc);

create table import_batches (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('leads','companies')),
  filename text not null,
  status text not null check (status in ('preview','queued','done','failed')),
  created_by uuid not null references users deferrable,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create table import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references import_batches on delete cascade deferrable,
  line int not null,
  data jsonb not null,
  status text not null check (status in ('valid','duplicate','error','imported')),
  message text,
  record_id uuid,
  unique (batch_id, line)
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users deferrable,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb,
  at timestamptz not null default clock_timestamp()
);
create index audit_logs_at on audit_logs (at desc);

create table idempotency_keys (
  user_id uuid not null references users on delete cascade deferrable,
  key text not null,
  request_hash text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null,
  dedupe_key text unique,
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  status text not null default 'queued' check (status in ('queued','done','failed')),
  last_error text,
  created_at timestamptz not null default now()
);
create index jobs_ready on jobs (run_at) where status = 'queued';

create table outbox_events (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','delivered','skipped')),
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);

create table heartbeats (
  name text primary key,
  at timestamptz not null default now()
);
