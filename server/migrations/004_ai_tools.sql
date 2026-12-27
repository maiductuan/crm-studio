-- 0.3.0: cổng MCP và cảnh báo cơ hội. Chỉ thêm bảng, không sửa dữ liệu cũ.
create table api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade deferrable,
  name text not null check (length(name) between 1 and 60),
  token_hash text not null unique,
  hint text not null check (length(hint) = 4),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references users deferrable,
  check (expires_at > created_at and expires_at <= created_at + interval '91 days')
);
create index api_tokens_user on api_tokens (user_id) where revoked_at is null;

-- Đúng một dòng, giống ai_settings.
create table mcp_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  daily_rows_per_user int not null default 500 check (daily_rows_per_user between 20 and 5000),
  acknowledged_by uuid references users deferrable,
  acknowledged_at timestamptz,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  check (not enabled or (acknowledged_by is not null and acknowledged_at is not null))
);
insert into mcp_settings default values;

-- token_id không có khóa ngoại, vì api_tokens không nằm trong bản sao lưu.
create table mcp_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users deferrable,
  token_id uuid not null,
  tool text not null,
  status text not null check (status in ('ok','invalid','limited','error')),
  row_count int not null default 0 check (row_count >= 0),
  record_ids uuid[] not null default '{}',
  ms int not null check (ms >= 0),
  at timestamptz not null default now()
);
create index mcp_calls_user on mcp_calls (user_id, at);
create index mcp_calls_at on mcp_calls (at);

-- Ảnh chụp cảnh báo mỗi sáng, dùng để thông báo và đo hiệu quả. Chỉ chứa mã dấu hiệu và số đếm.
create table deal_risks (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  deal_id uuid not null references deals on delete cascade deferrable,
  owner_id uuid not null references users deferrable,
  level text not null check (level in ('high','medium')),
  signals jsonb not null,
  wrong_by uuid references users deferrable,
  created_at timestamptz not null default now(),
  unique (day, deal_id)
);
create index deal_risks_owner on deal_risks (owner_id, day);

-- Chỉ có hiệu lực với đúng người phụ trách lúc bấm và khi không có dấu hiệu ngoài danh sách codes.
create table deal_risk_snoozes (
  deal_id uuid primary key references deals on delete cascade deferrable,
  owner_id uuid not null references users deferrable,
  until date not null,
  codes text[] not null,
  created_by uuid not null references users deferrable,
  created_at timestamptz not null default now()
);
