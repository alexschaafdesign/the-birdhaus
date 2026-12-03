-- New shows start with an online ticket cap of 50 (was NULL = no cap). A
-- column default, so every way a show is created gets it; existing shows keep
-- whatever they have. The cap can still be changed or cleared per show in the
-- admin's Tickets section. Backward-compatible: no column or type change.

alter table shows alter column ticket_limit set default 50;
