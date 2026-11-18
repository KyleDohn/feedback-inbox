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

## Plan

Agreed in grilling on 2026-11-17.

**Approach**
- **Transport:** `POST /api/inbound/email` takes the raw `.eml` as the request body (`message/rfc822` or `text/plain`). A body over 1 MB gets `413`. The responses match the form: `201 {message_id, status}` for a new message, `200` with the original id for a repeated `Message-ID`, and `400 {error: "malformed_email", detail}` with nothing stored. *Why:* it's the shape the PRD describes, fixtures post unchanged, and there's no metadata to wrap.
- **Parse at ingest, clean in the pipeline:** ingest runs `mailparser` only for `Message-ID`, `From` and `Subject`, and stores the whole `.eml` in `raw_body`. The extract stage's clean step re-parses the body, strips it and masks it. *Why:* ingest stays fast, `raw_body` stays raw, and all cleaning happens in one place.
- **Malformed (400):** the message doesn't parse, has no valid `From` address, has no `Message-ID`, or has an empty body. There's no hash fallback. *Why:* it's the minimum needed to deduplicate and attribute a message.
- **Stripping:** `email-reply-parser` removes quoted replies and signatures that start with `-- `. Then a sign-off heuristic runs: in the last 10 lines, a line that is only a sign-off ("Thanks", "Best", "Regards", "Cheers", "Sincerely" and similar, with an optional comma) is dropped along with everything after it. Masking runs last. Attachments are ignored, and an HTML-only email uses `mailparser`'s derived text. *Why:* the library misses sign-offs without `-- `, and those carry titles and addresses.
- **Empty after cleaning:** the model isn't called. The message ends `no_request` with the reason "Nothing left after removing quoted text and signatures". *Why:* it costs no tokens, and the acceptance criterion asks for exactly this.
- **People and orgs:** the name is the `From` display name, or the address's local part when there isn't one. The org comes from the domain, and free-mail domains mean no org. Both reuse the form's upserts, moved into a shared module. *Why:* one rule for both channels, kept simple.
- **Send as email panel (Customer view):** three editable `.eml` templates: single ask, multiple asks with a signature and quoted thread, and a thank-you.
  - `From` is prefilled from the acting-as email, and each template load gets a fresh `Message-ID`, so sending twice shows "Already received".
  - A note appears when `From` is changed to an address that isn't yours.
  - The submissions list shows the subject, or the start of the cleaned text, instead of `raw_body`.
- **Dependencies:** exact pins on versions released at least a week ago: `mailparser@3.14.3` and `email-reply-parser@3.0.0`. *Why:* supply-chain safety.

**Files**
- `src/ingest/parse-email.ts`: header parsing and validation.
- `src/ingest/ingest-email.ts`: stores the message.
- `src/ingest/upsert.ts`: the shared person and org upserts.
- `src/pipeline/clean-email.ts`: re-parses the body, strips it and masks it.
- `src/pipeline/stages.ts`: cleans by source and skips the model on an empty body.
- `src/app/api/inbound/email/route.ts`: the webhook.
- `src/app/customer/`: the panel.
- `src/queries/messages.ts`: the preview.
- `fixtures/email/*.eml`: the test fixtures.

## Outcome
_Filled in by /finish-issue._
