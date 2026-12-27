// @vitest-environment jsdom
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProgressSteps } from "./ProgressSteps";

afterEach(cleanup);

const STEPS = ["checking", "proving", "signing", "submitting"] as const;

describe("ProgressSteps", () => {
  it("renders label, progressbar semantics, and segment highlights for intermediate steps", () => {
    render(
      <ProgressSteps
        label="Generating proof…"
        steps={STEPS}
        current="proving"
      />,
    );

    expect(screen.getByText("Generating proof…")).toBeTruthy();
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    expect(bar.getAttribute("aria-label")).toBe("Progress: Generating proof…");

    const segments = Array.from(bar.children);
    expect(segments).toHaveLength(4);
    expect(segments[0].className).toContain("bg-white");
    expect(segments[1].className).toContain("bg-white");
    expect(segments[2].className).toContain("bg-zinc-700");
    expect(segments[3].className).toContain("bg-zinc-700");
  });

  it("reaches 100% progress on the final step", () => {
    render(
      <ProgressSteps
        label="Sending to network…"
        steps={STEPS}
        current="submitting"
      />,
    );

    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    const segments = Array.from(bar.children);
    expect(segments.every((seg) => seg.className.includes("bg-white"))).toBe(
      true,
    );
  });
});
