# 04: Email ingestion

**Depends on:** 02 (03 is preferred). **PRD:** Ingest (email), Clean.

## Goal
Raw customer email (`.eml`) enters through the inbound webhook, gets cleaned of everything that isn't the customer's new text, and flows through the same pipeline as the form.

## Scope
- `POST /api/inbound/email` takes raw RFC822 and parses it with `mailparser`. It deduplicates on `Message-ID`.
- Stripping quoted replies and signatures (`email-reply-parser`). Attachments are ignored.
- People from the `From` header. Orgs from the domain, with a free-mail domain list mapping to the person alone.
- A "Send as email" panel in the Customer view: a few prefilled `.eml` templates (single ask, multiple asks with a signature and quoted thread, a thank-you), editable before sending.
- Synthetic `.eml` fixtures under `fixtures/email/` for tests.

## Acceptance criteria
- Posting the same `.eml` twice creates one message.
- A reply that quotes an earlier request only extracts the new text's requests.
- Signature content (phone, title, address) never reaches the model.
- Malformed MIME returns a 400 with a clear error and stores nothing. Bodies that are empty after cleaning end as `no_request`.
- Two senders at `acme.com` share an org. Two `gmail.com` senders don't.

## Open questions for grilling
- How the endpoint receives the email: the raw body as `message/rfc822`, or JSON wrapping the raw text?
- The free-mail domain list: a small static list is probably enough.

## Outcome
_Filled in by /finish-issue._
