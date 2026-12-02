-- Rehearsal: the public interest form no longer asks "How often" (the
-- schedule question in notes covers it), so a lead's frequency may be null.
-- Older leads keep theirs; the check constraint still limits non-null values.
-- Backward-compatible: the live code always writes a value.

alter table rehearsal_leads alter column frequency drop not null;
