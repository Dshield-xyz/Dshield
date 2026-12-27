// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, act } from "@testing-library/react";
import { ToastProvider, useToast, inferTone } from "./Toast";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function ToastTrigger() {
  const { toast } = useToast();
  return (
    <div>
      <button onClick={() => toast("Error: transaction rejected")}>
        Trigger Error
      </button>
      <button onClick={() => toast("Deposit successful!")}>
        Trigger Success
      </button>
      <button onClick={() => toast("Syncing pool…", "info")}>
        Trigger Info
      </button>
    </div>
  );
}

describe("Toast", () => {
  it("infers tones from message text", () => {
    expect(inferTone("Error: network timeout")).toBe("error");
    expect(inferTone("Withdrawal complete")).toBe("success");
    expect(inferTone("Proof verified")).toBe("success");
    expect(inferTone("Waiting for confirmation…")).toBe("info");
  });

  it("displays toasts and dismisses them on click or keyboard activation", () => {
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByText("Trigger Error"));
    expect(screen.getByText("Error: transaction rejected")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Error: transaction rejected")).toBeNull();

    fireEvent.click(screen.getByText("Trigger Success"));
    expect(screen.getByText("Deposit successful!")).toBeTruthy();

    const dismissBtn = screen.getByRole("button", { name: "Dismiss" });
    fireEvent.keyDown(dismissBtn, { key: "Enter" });
    expect(screen.queryByText("Deposit successful!")).toBeNull();
  });

  it("auto-dismisses toasts after their tone-specific timeout", () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByText("Trigger Info"));
    expect(screen.getByText("Syncing pool…")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(3600);
    });
    expect(screen.queryByText("Syncing pool…")).toBeNull();
  });
});
