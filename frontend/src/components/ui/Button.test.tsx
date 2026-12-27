// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRef } from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Button, buttonVariants } from "./Button";

afterEach(cleanup);

describe("Button", () => {
  it("renders children and handles clicks", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Shield USDC</Button>);

    const btn = screen.getByRole("button", { name: "Shield USDC" });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("applies variant, size, fullWidth, and custom className", () => {
    render(
      <Button variant="outline" size="lg" fullWidth className="custom-btn">
        Backup
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "Backup" });
    expect(btn.className).toContain("border-zinc-700");
    expect(btn.className).toContain("px-8");
    expect(btn.className).toContain("w-full");
    expect(btn.className).toContain("custom-btn");
  });

  it("does not fire onClick when disabled and forwards ref", () => {
    const onClick = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} disabled onClick={onClick}>
        Disabled Action
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "Disabled Action" });
    expect(btn).toHaveProperty("disabled", true);
    expect(ref.current).toBe(btn);
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("exposes buttonVariants helper for links", () => {
    const classes = buttonVariants({ variant: "ghost", size: "sm" });
    expect(classes).toContain("text-zinc-400");
    expect(classes).toContain("px-3");
  });
});
