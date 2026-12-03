-- Remembers which events were already sent to Telegram.
create table telegram_notified (
    nkey       varchar(120) primary key,
    created_at timestamptz not null default now()
);
alter table telegram_notified enable row level security;

-- Do not announce things that already exist.
insert into telegram_notified (nkey) select 'claim:' || id from payment_claims;
insert into telegram_notified (nkey)
    select 'order:' || id || ':' || floor(extract(epoch from updated_at) * 1000)::bigint
    from orders where status = 'PENDING';
insert into telegram_notified (nkey) select 'refund:' || id from orders where status = 'REFUND_REQUESTED';
