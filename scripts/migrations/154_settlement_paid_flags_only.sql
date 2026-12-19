-- Marks a settlement row that only exists to hold paid flags (sound /
-- photographer ticked paid from the Shows list) and was never saved through the
-- Settlement tab. Such a row counts as "no settlement yet" (lib/settlements
-- isSavedSettlement). Saving the form clears the mark. Additive: existing rows
-- all read false, i.e. exactly as before.
alter table settlements add column if not exists paid_flags_only boolean not null default false;
