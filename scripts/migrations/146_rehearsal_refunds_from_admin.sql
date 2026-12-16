-- Refunds started from admin (lib/rehearsal/payments.ts refundSession). Additive.
-- Which session a refund was for, when the site knows. Null = made in Square.
alter table rehearsal_refunds add column if not exists booking_id bigint references rehearsal_bookings (id) on delete cascade;
-- Square can accept a refund and still turn it down later; then it's put back.
alter table rehearsal_refunds add column if not exists failed_at timestamptz;
