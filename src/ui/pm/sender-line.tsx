const ICON = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, "aria-hidden": true } as const;

function PersonIcon() {
  return (
    <svg {...ICON} className="shrink-0">
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M3 13.5c.8-2.4 2.7-3.5 5-3.5s4.2 1.1 5 3.5" />
    </svg>
  );
}

function OrgIcon() {
  return (
    <svg {...ICON} className="shrink-0">
      <path d="M3 14V3h6v11M9 6.5h4V14M2 14h12M5 5.5h2M5 8h2M5 10.5h2M11 9h0M11 11h0" />
    </svg>
  );
}

function EmailIcon() {
  return (
    <svg {...ICON} className="shrink-0">
      <rect x="2" y="3.5" width="12" height="9" rx="1" />
      <path d="m2.5 4.5 5.5 4 5.5-4" />
    </svg>
  );
}

function FormIcon() {
  return (
    <svg {...ICON} className="shrink-0">
      <rect x="3" y="2" width="10" height="12" rx="1" />
      <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" />
    </svg>
  );
}

/**
 * Who sent a request, where they work and how it arrived, as three labelled parts with an icon each,
 * so a name, an org and a channel can't be mistaken for one another. A free-mail sender has no org.
 */
export function SenderLine({ name, org, channel }: { name: string; org: string | null; channel: "email" | "form" }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-md text-muted">
      <span className="inline-flex items-center gap-1.5">
        <PersonIcon />
        <span className="sr-only">Sender: </span>
        <span className="font-semibold text-ink">{name}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <OrgIcon />
        <span className="sr-only">Org: </span>
        {org ? <span className="text-ink">{org}</span> : <span className="italic">No org (personal email address)</span>}
      </span>
      <span className="inline-flex items-center gap-1.5">
        {channel === "email" ? <EmailIcon /> : <FormIcon />}
        <span className="sr-only">Channel: </span>
        {channel === "email" ? "Sent by email" : "Sent through the web form"}
      </span>
    </p>
  );
}
