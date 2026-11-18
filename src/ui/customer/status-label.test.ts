import { describe, expect, it } from "vitest";
import { customerStatusLabel } from "./status-label";

describe("customerStatusLabel", () => {
  it("gives every status the customer can receive a plain label", () => {
    expect(customerStatusLabel("received")).toEqual({ label: "Received", tone: "neutral" });
    expect(customerStatusLabel("extracting")).toEqual({ label: "Being read", tone: "info" });
    expect(customerStatusLabel("matching")).toEqual({ label: "Being read", tone: "info" });
    expect(customerStatusLabel("delayed")).toEqual({ label: "Taking longer than usual", tone: "attention" });
  });

  it("never tells the customer their message had no request", () => {
    expect(customerStatusLabel("no_request")).toEqual(customerStatusLabel("done"));
    expect(customerStatusLabel("done")).toEqual({ label: "Read by the team", tone: "success" });
  });

  it("falls back to Received for a status it doesn't know, never the raw word", () => {
    expect(customerStatusLabel("failed")).toEqual({ label: "Received", tone: "neutral" });
    expect(customerStatusLabel("something_new")).toEqual({ label: "Received", tone: "neutral" });
  });
});
