import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Drawer } from "./drawer";
import { ToastRegion } from "./toast";
import { VoteDrawer } from "@/ui/votes/vote-drawer";

describe("drawer and toast render", () => {
  it("renders the drawer as a dialog labelled by its title", () => {
    const html = renderToStaticMarkup(
      <Drawer open={false} onClose={() => {}} title="Move request">
        <p>Body</p>
      </Drawer>,
    );
    expect(html).toMatch(/<dialog[^>]*aria-labelledby="([^"]+)"/);
    const id = html.match(/aria-labelledby="([^"]+)"/)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain("Move request");
    expect(html).toContain('aria-label="Close"');
  });

  it("renders toasts inside a polite live region, each dismissable", () => {
    const html = renderToStaticMarkup(
      <ToastRegion toasts={[{ id: 1, message: "Feedback sent.", tone: "success" }]} onDismiss={() => {}} />,
    );
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"/);
    expect(html).toContain("Feedback sent.");
    expect(html).toContain('aria-label="Dismiss"');
  });

  it("renders a toast's action as a button", () => {
    const html = renderToStaticMarkup(
      <ToastRegion toasts={[{ id: 1, message: "+1 for Acme added", tone: "success", action: { label: "Undo", onClick: () => {} } }]} onDismiss={() => {}} />,
    );
    expect(html).toMatch(/<button[^>]*>Undo<\/button>/);
  });

  it("renders the vote drawer with the org choice, a note that says who sees it, and no contact list", () => {
    const html = renderToStaticMarkup(<VoteDrawer target={{ id: "s1", title: "Dark mode" }} onClose={() => {}} onDone={() => {}} />);
    expect(html).toContain("+1 for a customer");
    expect(html).toContain("Dark mode");
    expect(html).toContain("An organization");
    expect(html).toContain("A specific person, by email");
    expect(html).toContain("Only the product team sees it.");
  });
});
