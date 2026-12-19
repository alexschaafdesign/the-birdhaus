-- How a Square donation came in: 'advance' (online, before the show) or 'door'
-- (the QR code on the night's door sign, lib/door-mode). Set by the Square
-- webhook from the order's reference_id. Door rows count as Square income but
-- not toward the online cap. Additive: every existing row is an advance sale.
alter table ticket_purchases add column if not exists channel text not null default 'advance'
  check (channel in ('advance', 'door'));
