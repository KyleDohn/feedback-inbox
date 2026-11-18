# 05: Matching and ranking

**Depends on:** 02. **PRD:** Pipeline step 4, Data model (rank), PM view (list).

## Goal
New requests join the right existing suggestion, or create a new one, and the PM list ranks suggestions by people, orgs and mentions.

## Scope
- A vector search over `requests.embedding` (pgvector, cosine) that groups the hits by suggestion and takes the top 5 distinct suggestions, each with its title and 2–3 member summaries.
- A matcher using `claude-sonnet-5-5`, with structured output `{decision, suggestion_id?, new_title?, reason}`. The prompt is versioned (`match.v1`), and the model is configurable so the eval can try Haiku.
- Validation: a returned `suggestion_id` must be one of the candidates. Anything else counts as schema-invalid.
- The match queue runs at concurrency 1. Requests with `suggestion_id` already set are skipped, and `assigned_by = pm` requests are never touched.
- Rank query: people, orgs and mentions per suggestion. The PM list is sortable by each and by newest, and shows a "New" badge for unreviewed model-created suggestions.
- `match_reason` is stored and shown on each request.

### From issue 02
- Requests already carry `bge-small` embeddings (unit length, 384 dims), so nearest-neighbour search can use cosine or inner product directly.
- `new_title` should follow the capability-phrase rule (D-037).
- The `Matcher` interface still takes `ExtractedRequest`. It will likely need the request's id and embedding.

## Acceptance criteria
- With a fake matcher: a paraphrase joins the existing bucket, an unrelated request creates a new one, and a hallucinated `suggestion_id` is rejected.
- Two duplicate messages submitted together end up in one bucket.
- The rank counts are correct: three people at one org plus one person sending twice gives people=4, orgs=2, mentions=5, given the right fixture.
- With no existing suggestions, the match step creates one without calling the model.

## Open questions for grilling
- A minimum similarity below which we skip the model and create a new bucket directly. The default is no threshold until the eval shows one is needed.

## Outcome
_Filled in by /finish-issue._
