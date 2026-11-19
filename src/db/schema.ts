import {
  check,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const messageSource = pgEnum("message_source", ["email", "form"]);
export const messageStatus = pgEnum("message_status", [
  "received",
  "extracting",
  "matching",
  "done",
  "no_request",
  "failed",
]);
export const assignedBy = pgEnum("assigned_by", ["model", "pm"]);
export const suggestionStatus = pgEnum("suggestion_status", ["open", "roadmap", "passed"]);
export const createdBy = pgEnum("created_by", ["model", "pm"]);
export const voteRole = pgEnum("vote_role", ["pm", "sales"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  domain: text("domain").notNull().unique(),
});

export const people = pgTable("people", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  orgId: uuid("org_id").references(() => organizations.id),
});

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: messageSource("source").notNull(),
    externalId: text("external_id").notNull(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id),
    subject: text("subject"),
    rawBody: text("raw_body").notNull(),
    cleanBody: text("clean_body"),
    status: messageStatus("status").notNull().default("received"),
    noRequestReason: text("no_request_reason"),
    errorCode: text("error_code"),
    attempts: integer("attempts").notNull().default(0),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("messages_source_external_id").on(t.source, t.externalId)],
);

export const suggestions = pgTable("suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  status: suggestionStatus("status").notNull().default("open"),
  roadmapPosition: integer("roadmap_position"),
  createdBy: createdBy("created_by").notNull(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const requests = pgTable("requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id")
    .notNull()
    .references(() => messages.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  quote: text("quote").notNull(),
  // bge-small-en-v1.5. Null until issue 02 adds embeddings.
  embedding: vector("embedding", { dimensions: 384 }),
  suggestionId: uuid("suggestion_id").references(() => suggestions.id),
  assignedBy: assignedBy("assigned_by"),
  matchReason: text("match_reason"),
  modelId: text("model_id"),
  createdAt: createdAt(),
});

/**
 * A customer's voice added by sales or the PM (issue 11). A person vote also stores the person's org
 * (null for free-mail). An org vote has no person. One vote per person, and one org vote per org,
 * per suggestion. FKs restrict, so curation must move votes before deleting a suggestion.
 */
export const votes = pgTable(
  "votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    suggestionId: uuid("suggestion_id")
      .notNull()
      .references(() => suggestions.id, { onDelete: "restrict" }),
    personId: uuid("person_id").references(() => people.id, { onDelete: "restrict" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "restrict" }),
    castByRole: voteRole("cast_by_role").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("votes_suggestion_person").on(t.suggestionId, t.personId).where(sql`${t.personId} is not null`),
    uniqueIndex("votes_suggestion_org").on(t.suggestionId, t.orgId).where(sql`${t.personId} is null`),
    check("votes_has_customer", sql`${t.personId} is not null or ${t.orgId} is not null`),
  ],
);

export type MessageStatus = (typeof messageStatus.enumValues)[number];
