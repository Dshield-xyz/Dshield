"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@/components/WalletProvider";
import { friendlyError } from "@/lib/errors";
import type { ProgressStepsProps } from "@/components/ui/ProgressSteps";

export type WizardPhase<TStep extends string> =
  | "idle"
  | "confirm"
  | "done"
  | TStep;

export interface WizardWalletState {
  address: string | null;
  signTransaction: (xdr: string) => Promise<string>;
  /** True when a wallet address is currently connected. */
  isConnected: boolean;
  /** True when the flow requires a wallet and none is connected. */
  isGated: boolean;
}

export interface UseWizardFlowOptions<TStep extends string> {
  /** Ordered list of active/progress step keys for ProgressSteps. */
  steps: readonly TStep[];
  /** Optional map of step key -> human-readable label. */
  labels?: Partial<Record<WizardPhase<TStep>, string>>;
  /** Initial step. Defaults to "idle". */
  initialStep?: WizardPhase<TStep>;
  /** When true, marks the flow as wallet-gated until a wallet connects. */
  requireWallet?: boolean;
  /** Optional error callback (e.g. toast notification) invoked on failures. */
  onError?: (message: string, rawError: unknown) => void;
}

export interface WizardRunControls<TStep extends string> {
  setStep: (step: WizardPhase<TStep>, labelOverride?: string | null) => void;
  enterConfirm: () => void;
  setError: (message: string | null) => void;
}

export interface WizardRunOptions<TStep extends string> {
  /** Step to enter immediately before invoking the async callback. */
  initialStep?: WizardPhase<TStep>;
  /** Prefix prepended to the formatted error message on failure. */
  errorPrefix?: string;
  /**
   * Whether to reset step back to "idle" in `finally` unless `enterConfirm()`
   * was called or `done` was explicitly reached. Defaults to true.
   */
  resetStepOnFinally?: boolean;
  /** Optional cleanup hook executed in `finally`. */
  onFinally?: () => void;
}

export interface UseWizardFlowResult<TStep extends string> {
  step: WizardPhase<TStep>;
  steps: readonly TStep[];
  currentStepIndex: number;
  progress: number;
  stepLabel: string;
  isLoading: boolean;
  isConfirming: boolean;
  error: string | null;
  wallet: WizardWalletState;
  /** Ready-to-render props for <ProgressSteps />, or null when not in an active step. */
  progressProps: ProgressStepsProps | null;
  setStep: (step: WizardPhase<TStep>, labelOverride?: string | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (message: string | null) => void;
  clearError: () => void;
  enterConfirm: () => void;
  cancelConfirm: (onCancel?: () => void) => void;
  fail: (err: unknown, prefix?: string) => string;
  reset: () => void;
  run: <T>(
    task: (controls: WizardRunControls<TStep>) => Promise<T>,
    options?: WizardRunOptions<TStep>,
  ) => Promise<T | undefined>;
}

/**
 * Shared multi-step wizard and async form-state hook for Deposit, Withdraw,
 * and Compliance flows. Consolidates step transitions, loading/error handling,
 * confirmation-step gating, wallet connection gating, and ProgressSteps props
 * in a single place.
 */
export function useWizardFlow<TStep extends string>({
  steps,
  labels,
  initialStep = "idle",
  requireWallet = false,
  onError,
}: UseWizardFlowOptions<TStep>): UseWizardFlowResult<TStep> {
  const { address, signTransaction } = useWallet();
  const [step, setStepState] = useState<WizardPhase<TStep>>(initialStep);
  const [labelOverride, setLabelOverride] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Track the latest step synchronously inside async `run()` callbacks so
  // `finally` can preserve explicit transitions to "confirm" or "done".
  const stepRef = useRef<WizardPhase<TStep>>(initialStep);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const setStep = useCallback(
    (next: WizardPhase<TStep>, customLabel?: string | null) => {
      stepRef.current = next;
      setStepState(next);
      setLabelOverride(customLabel ?? null);
    },
    [],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const enterConfirm = useCallback(() => {
    stepRef.current = "confirm";
    setStepState("confirm");
    setLabelOverride(null);
    setIsLoading(false);
  }, []);

  const cancelConfirm = useCallback((onCancel?: () => void) => {
    stepRef.current = "idle";
    setStepState("idle");
    setLabelOverride(null);
    setError(null);
    onCancel?.();
  }, []);

  const fail = useCallback((err: unknown, prefix?: string): string => {
    const formatted = friendlyError(err);
    const message = prefix ? `${prefix}${formatted}` : formatted;
    setError(message);
    onErrorRef.current?.(message, err);
    return message;
  }, []);

  const reset = useCallback(() => {
    stepRef.current = initialStep;
    setStepState(initialStep);
    setLabelOverride(null);
    setIsLoading(false);
    setError(null);
  }, [initialStep]);

  const wallet: WizardWalletState = useMemo(
    () => ({
      address,
      signTransaction,
      isConnected: Boolean(address),
      isGated: requireWallet && !address,
    }),
    [address, requireWallet, signTransaction],
  );

  const run = useCallback(
    async <T,>(
      task: (controls: WizardRunControls<TStep>) => Promise<T>,
      options?: WizardRunOptions<TStep>,
    ): Promise<T | undefined> => {
      if (requireWallet && !address) {
        return undefined;
      }

      setIsLoading(true);
      setError(null);
      if (options?.initialStep !== undefined) {
        setStep(options.initialStep);
      }

      try {
        return await task({
          setStep,
          enterConfirm,
          setError,
        });
      } catch (err) {
        fail(err, options?.errorPrefix);
        return undefined;
      } finally {
        setIsLoading(false);
        const shouldResetStep = options?.resetStepOnFinally ?? true;
        if (
          shouldResetStep &&
          stepRef.current !== "confirm" &&
          stepRef.current !== "done"
        ) {
          setStep("idle");
        }
        options?.onFinally?.();
      }
    },
    [address, enterConfirm, fail, requireWallet, setStep],
  );

  const currentStepIndex = useMemo(() => {
    return (steps as readonly string[]).indexOf(step);
  }, [steps, step]);

  const progress = useMemo(() => {
    if (steps.length === 0 || currentStepIndex < 0) {
      return step === "done" ? 100 : 0;
    }
    return Math.round(((currentStepIndex + 1) / steps.length) * 100);
  }, [currentStepIndex, step, steps.length]);

  const stepLabel = useMemo(() => {
    if (labelOverride) return labelOverride;
    return labels?.[step] ?? "";
  }, [labelOverride, labels, step]);

  const progressProps: ProgressStepsProps | null = useMemo(() => {
    if (currentStepIndex < 0) return null;
    return {
      label: stepLabel,
      steps,
      current: step,
    };
  }, [currentStepIndex, step, stepLabel, steps]);

  return {
    step,
    steps,
    currentStepIndex,
    progress,
    stepLabel,
    isLoading,
    isConfirming: step === "confirm",
    error,
    wallet,
    progressProps,
    setStep,
    setLoading: setIsLoading,
    setError,
    clearError,
    enterConfirm,
    cancelConfirm,
    fail,
    reset,
    run,
  };
}
