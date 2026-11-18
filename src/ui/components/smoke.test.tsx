import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Drawer } from "./drawer";
import { ToastRegion } from "./toast";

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
});
