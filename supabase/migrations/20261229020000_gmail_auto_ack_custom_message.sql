-- Per-connected-Gmail-account acknowledgement copy. Disabled remains the default.
alter table public.gmail_oauth_tokens
  add column if not exists gmail_auto_ack_subject text not null default 'We have received your message',
  add column if not exists gmail_auto_ack_body text not null default E'Thank you for contacting Bridgefort Homes Development Ltd.\\n\\nWe appreciate your message and confirm that it has been received. Our team is currently reviewing your enquiry and will get back to you within 24 hours.\\n\\nKind regards,\\nBridgefort Homes Development Ltd';

alter table public.gmail_oauth_tokens
  add constraint gmail_auto_ack_subject_length_check
    check (char_length(gmail_auto_ack_subject) between 1 and 180),
  add constraint gmail_auto_ack_body_length_check
    check (char_length(gmail_auto_ack_body) between 1 and 5000);
