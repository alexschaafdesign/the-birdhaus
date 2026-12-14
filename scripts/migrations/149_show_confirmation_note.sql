-- An optional note per show, added to its RSVP and donation confirmation
-- emails ("bring a book!"). Null = the standard email. Additive only: one new
-- nullable text column on shows; no existing column changes.
alter table shows add column if not exists confirmation_note text;
