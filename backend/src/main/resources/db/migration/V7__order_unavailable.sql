-- Remembers which products were marked unavailable for a specific order, so they are not offered to that customer again.
create table order_unavailable (
    order_id   uuid   not null references orders (id) on delete cascade,
    product_id bigint not null references products (id) on delete cascade,
    primary key (order_id, product_id)
);
alter table order_unavailable enable row level security;
