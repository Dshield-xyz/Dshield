// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRef } from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Input } from "./Input";

afterEach(cleanup);

describe("Input", () => {
  it("associates label and hint with the input via generated ids", () => {
    render(
      <Input
        label="Amount (USDC)"
        hint="Enter any positive amount."
        placeholder="0.00"
      />,
    );

    const input = screen.getByLabelText("Amount (USDC)");
    const hint = screen.getByText("Enter any positive amount.");
    expect(input.getAttribute("aria-describedby")).toBe(hint.id);
    expect(hint.id).toBe(`${input.id}-hint`);
  });

  it("respects custom id, mono styling, value changes, and ref forwarding", () => {
    const onChange = vi.fn();
    const ref = createRef<HTMLInputElement>();
    render(
      <Input
        ref={ref}
        id="recipient-field"
        label="Recipient"
        mono
        value=""
        onChange={onChange}
      />,
    );

    const input = screen.getByLabelText("Recipient") as HTMLInputElement;
    expect(input.id).toBe("recipient-field");
    expect(input.className).toContain("font-mono");
    expect(input.getAttribute("aria-describedby")).toBeNull();
    expect(ref.current).toBe(input);

    fireEvent.change(input, { target: { value: "GABC" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
