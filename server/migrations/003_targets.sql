-- Mục tiêu giá trị chốt theo tháng của từng người. Mục tiêu nhóm và công ty là tổng của các thành viên.
create table sales_targets (
  user_id uuid not null references users deferrable,
  month date not null check (extract(day from month) = 1),
  amount numeric(18,2) not null check (amount > 0),
  set_by uuid references users deferrable,
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);
create index sales_targets_month on sales_targets (month);
