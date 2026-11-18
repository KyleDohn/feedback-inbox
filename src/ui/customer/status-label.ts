export type Tone = "neutral" | "info" | "success" | "attention";
export type StatusLabel = { label: string; tone: Tone };

const RECEIVED: StatusLabel = { label: "Received", tone: "neutral" };
const READING: StatusLabel = { label: "Being read", tone: "info" };
const READ: StatusLabel = { label: "Read by the team", tone: "success" };

const LABELS: Record<string, StatusLabel> = {
  received: RECEIVED,
  extracting: READING,
  matching: READING,
  // A customer never learns their message had no product request.
  done: READ,
  no_request: READ,
  // The API already turns `failed` into `delayed` (D-056).
  delayed: { label: "Taking longer than usual", tone: "attention" },
};

/** The words a customer sees for a message status. An unknown status reads as Received, never the raw word. */
export function customerStatusLabel(status: string): StatusLabel {
  return Object.hasOwn(LABELS, status) ? LABELS[status] : RECEIVED;
}
