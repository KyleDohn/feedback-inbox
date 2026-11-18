import { simpleParser } from "mailparser";
import EmailReplyParser from "email-reply-parser";
import { cleanText } from "./clean";

/**
 * Cleaning for email (PRD pipeline step 1). Takes the stored raw `.eml` and returns only the
 * customer's new text, masked: headers, attachments, quoted replies and signatures are dropped.
 * An HTML-only email uses the plain text mailparser derives from the HTML.
 */
export async function cleanEmail(raw: string): Promise<string> {
  const parsed = await simpleParser(raw, { skipImageLinks: true, skipTextLinks: true });
  const text = parsed.text ?? "";
  const visible = new EmailReplyParser().parseReply(text.replace(/\r\n?/g, "\n"));
  return cleanText(dropNameBlock(dropSignOff(visible), parsed.from?.value[0]?.name ?? ""));
}

// A line that is only a sign-off, such as "Thanks," or "Best regards". Anything after it is
// the signature: a name, title, company, address or phone number.
const SIGN_OFF =
  /^(thanks|thank you|many thanks|thanks again|best|best regards|best wishes|kind regards|warm regards|regards|cheers|sincerely|yours|all the best)[,.!]?$/i;
const SIGN_OFF_WINDOW = 10;

function dropSignOff(text: string): string {
  const lines = text.trimEnd().split("\n");
  const start = Math.max(0, lines.length - SIGN_OFF_WINDOW);
  for (let i = start; i < lines.length; i++) {
    if (SIGN_OFF.test(lines[i].trim())) return lines.slice(0, i).join("\n");
  }
  return lines.join("\n");
}

/**
 * A signature with no sign-off line: a final paragraph whose first line is the sender's own name
 * (full or first) from the From header, followed by a title, company or address. Issue 06's eval
 * found these left in every such email, which sent names and titles to the model. A final
 * paragraph that only mentions the name in a sentence is kept, and so is a message that is
 * nothing but the name block.
 */
function dropNameBlock(text: string, senderName: string): string {
  const name = senderName.trim().toLowerCase();
  if (!name) return text;
  const paragraphs = text.trimEnd().split(/\n\s*\n/);
  if (paragraphs.length < 2) return text;
  const firstLine = paragraphs[paragraphs.length - 1].split("\n")[0].trim().toLowerCase();
  const firstName = name.split(/\s+/)[0];
  if (firstLine !== name && firstLine !== firstName) return text;
  return paragraphs.slice(0, -1).join("\n\n");
}
