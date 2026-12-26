// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, renderHook, act } from "@testing-library/react";
import { useWizardFlow } from "./useWizardFlow";
import { ProgressSteps } from "@/components/ui/ProgressSteps";

let mockWalletAddress: string | null = "GABC1234567890";
const mockSignTransaction = vi.fn(async (xdr: string) => `signed:${xdr}`);

vi.mock("@/components/WalletProvider", () => ({
  useWallet: () => ({
    address: mockWalletAddress,
    signTransaction: mockSignTransaction,
  }),
}));

const STEPS = ["step_one", "step_two", "step_three"] as const;
const LABELS = {
  step_one: "First step…",
  step_two: "Second step…",
  step_three: "Final step…",
};

describe("useWizardFlow", () => {
  beforeEach(() => {
    mockWalletAddress = "GABC1234567890";
    vi.clearAllMocks();
  });

  it("initializes in idle state with zero progress and null progressProps", () => {
    const { result } = renderHook(() =>
      useWizardFlow({ steps: STEPS, labels: LABELS }),
    );

    expect(result.current.step).toBe("idle");
    expect(result.current.currentStepIndex).toBe(-1);
    expect(result.current.progress).toBe(0);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isConfirming).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.progressProps).toBeNull();
  });

  it("tracks step progression, label overrides, and renders ProgressSteps", () => {
    const { result } = renderHook(() =>
      useWizardFlow({ steps: STEPS, labels: LABELS }),
    );

    act(() => {
      result.current.setStep("step_one");
    });
    expect(result.current.currentStepIndex).toBe(0);
    expect(result.current.progress).toBe(33);
    expect(result.current.stepLabel).toBe("First step…");
    expect(result.current.progressProps).toEqual({
      label: "First step…",
      steps: STEPS,
      current: "step_one",
    });

    act(() => {
      result.current.setStep("step_two", "Custom sub-stage…");
    });
    expect(result.current.progress).toBe(67);
    expect(result.current.stepLabel).toBe("Custom sub-stage…");

    const { getByRole, getByText } = render(
      <ProgressSteps {...result.current.progressProps!} />,
    );
    expect(getByText("Custom sub-stage…")).toBeTruthy();
    expect(getByRole("progressbar").getAttribute("aria-valuenow")).toBe("67");
  });

  it("handles confirmation step transitions inside run() and cancelConfirm()", async () => {
    const onCancelCleanup = vi.fn();
    const { result } = renderHook(() =>
      useWizardFlow({ steps: STEPS, labels: LABELS, requireWallet: true }),
    );

    await act(async () => {
      await result.current.run(
        async ({ setStep, enterConfirm }) => {
          setStep("step_one");
          enterConfirm();
        },
        { initialStep: "step_one" },
      );
    });

    // Confirmation state is preserved after run() completes
    expect(result.current.step).toBe("confirm");
    expect(result.current.isConfirming).toBe(true);
    expect(result.current.isLoading).toBe(false);

    act(() => {
      result.current.cancelConfirm(onCancelCleanup);
    });

    expect(result.current.step).toBe("idle");
    expect(result.current.isConfirming).toBe(false);
    expect(onCancelCleanup).toHaveBeenCalledTimes(1);
  });

  it("captures errors via friendlyError, invokes onError, and resets loading/step", async () => {
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useWizardFlow({ steps: STEPS, labels: LABELS, onError }),
    );

    await act(async () => {
      await result.current.run(
        async ({ setStep }) => {
          setStep("step_two");
          throw new Error("Simulated failure");
        },
        { initialStep: "step_one" },
      );
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.step).toBe("idle");
    expect(result.current.error).toContain("Simulated failure");
    expect(onError).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.reset();
    });
    expect(result.current.error).toBeNull();
  });

  it("gates execution when requireWallet is true and no wallet is connected", async () => {
    mockWalletAddress = null;
    const task = vi.fn(async () => "should-not-run");

    const { result } = renderHook(() =>
      useWizardFlow({ steps: STEPS, requireWallet: true }),
    );

    expect(result.current.wallet.isConnected).toBe(false);
    expect(result.current.wallet.isGated).toBe(true);

    let output: string | undefined;
    await act(async () => {
      output = await result.current.run(task);
    });

    expect(output).toBeUndefined();
    expect(task).not.toHaveBeenCalled();
  });
});
