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

## Dogfood

Run on 2026-11-17 against `inbox_dogfood` with real Haiku. The GIF is `issue-04-email-ingestion.gif`.

**Happy path**
- [x] **pass:** Send as email (single ask) → "Email received". The row shows `email · Exporting reports` and goes `received` → `done`.
- [x] **pass:** Thread template → `clean_body` is only the new text. The requests are "Add dark mode to dashboard" and "Add single sign-on with Okta", with no signature, phone or quoted CSV ask.
- [x] **pass:** Thank-you template → `no_request`, listed under No product request by its subject.
- [x] **pass:** `jordan@` and `lee@acme.test` share the `acme.test` org, and `pat@` and `rae@gmail.com` have none. Checked in the database, because the PM list doesn't show org counts until issue 05.

**Bad input**
- [x] **pass:** The same draft sent twice → "Already received", and one row.
- [x] **pass:** No Message-ID → 400 "The email has no Message-ID header.", and nothing stored.
- [x] **fixed** (`ac25be6`): an empty body or garbage text said "no Message-ID header", which was accurate but confusing. They now say "The request body is empty…" and "This doesn't look like an email…".
- [x] **pass:** From changed to another address → the note shows, and the message stays out of my list.
- [x] **pass:** Quote-only reply → `no_request` "Nothing left after removing quoted text and signatures". The worker logged 13ms and no tokens, so there was no model call.
- [x] **pass:** 1.1 MB → 413 and `application/json` → 415.

**Failure**
- [x] **pass:** With the worker stopped, the email is accepted as `received`. The restarted worker picks it up.
- [x] **pass:** `FAULT_INJECT=extract:auth` → the customer sees `delayed`, and Needs attention shows "Worker down test" with the credentials explanation. Restarting without the fault and clicking Retry → `done`.

## Outcome

**Shipped**
- `POST /api/inbound/email`: a raw `.eml` body, deduplicated on Message-ID, with `400 malformed_email`, `413` and `415`.
- `cleanEmail` in the extract stage strips quoted replies, `-- ` signatures, sign-off signatures and attachments, then masks.
- An email that's empty after cleaning ends `no_request` without a model call.
- People and orgs come from the From header, through upserts shared with the form.
- The Send as email panel has three templates.
- Customer and Needs attention previews never show an email's raw body.
- Seven synthetic fixtures in `fixtures/email/`.
- 158 tests (28 new). Dogfood: 12 items, all passing after one fix.

**Deviations from the plan**
- `/api/my/messages` returns `preview` instead of `body` (D-072).
- The webhook answers `415` for other content types.
- Empty and garbage bodies get their own plain explanations (dogfood).
- The panel has a "New Message-ID" button.

**Follow-ups**
- A signature with no sign-off line (for example, a bare name and title) isn't stripped. Masking still catches phone numbers. Filed into issue 06, so the eval measures it.
- A provider-specific adapter (Postmark or SendGrid JSON) is out of scope by the PRD's "Not doing". If it's ever needed, it goes in front of `ingestEmail`.
