-- Rehearsal: paying through Square before the session (lib/rehearsal/prepay.ts).
-- Additive. Everything is off until a band is switched on: existing bands and
-- bookings keep prepay = false and behave exactly as before.

alter table rehearsal_bands add column if not exists prepay boolean not null default false;
-- Whether a newly added band starts with prepay on.
alter table rehearsal_settings add column if not exists prepay_new_bands boolean not null default false;

-- Copied from the band when a session is booked, so switching a band on only
-- affects sessions booked from then on. price_cents (already there) holds the
-- price of a prepay session.
alter table rehearsal_bookings add column if not exists prepay boolean not null default false;
alter table rehearsal_bookings add column if not exists paid_cents int not null default 0 check (paid_cents >= 0);
alter table rehearsal_bookings add column if not exists due_at timestamptz;
alter table rehearsal_bookings add column if not exists pay_reminder_sent_at timestamptz;
alter table rehearsal_bookings add column if not exists overdue_notified_at timestamptz;
-- "Let it stand": Alex is fine with this one being paid late.
alter table rehearsal_bookings add column if not exists pay_waived_at timestamptz;
-- "Not refunding": a cancelled, paid session Alex decided to keep the money for.
alter table rehearsal_bookings add column if not exists refund_waived_at timestamptz;

-- One Square checkout. open -> paid -> refunded; closed = the link was
-- withdrawn (session cancelled, moved, repriced, or replaced by a newer link).
create table if not exists rehearsal_payments (
  id bigint generated always as identity primary key,
  band_id bigint not null references rehearsal_bands (id) on delete restrict,
  status text not null default 'open' check (status in ('open', 'closed', 'paid', 'refunded')),
  amount_cents int not null check (amount_cents > 0),
  -- Where Square sends the band afterwards (/rehearsal/paid/<key>), so their
  -- private booking link is never handed to Square.
  return_key text not null unique check (char_length(return_key) >= 24),
  square_link_id text not null,
  square_order_id text not null unique,
  square_payment_id text unique,
  url text not null,
  -- Something Alex had to be told about (paid twice, wrong amount, …).
  problem text not null default '' check (char_length(problem) <= 1000),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists rehearsal_payments_band_idx on rehearsal_payments (band_id, created_at);

create table if not exists rehearsal_payment_items (
  payment_id bigint not null references rehearsal_payments (id) on delete cascade,
  booking_id bigint not null references rehearsal_bookings (id) on delete restrict,
  amount_cents int not null check (amount_cents > 0),
  refunded_cents int not null default 0 check (refunded_cents between 0 and amount_cents),
  primary key (payment_id, booking_id)
);
create index if not exists rehearsal_payment_items_booking_idx on rehearsal_payment_items (booking_id);

-- Each Square refund once, however many times Square tells us about it.
create table if not exists rehearsal_refunds (
  square_refund_id text primary key,
  payment_id bigint not null references rehearsal_payments (id) on delete cascade,
  amount_cents int not null,
  created_at timestamptz not null default now()
);
