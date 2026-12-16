-- A show's own full text for its RSVP and donation confirmation emails,
-- written in the show form. Null = the standard email. When a body is set it
-- replaces the standard one entirely, confirmation_note included. Additive
-- only: new nullable text columns on shows; no existing column changes.
alter table shows add column if not exists rsvp_email_subject text;
alter table shows add column if not exists rsvp_email_body text;
alter table shows add column if not exists donation_email_subject text;
alter table shows add column if not exists donation_email_body text;
