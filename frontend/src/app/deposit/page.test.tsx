// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";

const TEST_WALLET = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWNA";
const TEST_POOL_ID = "CPOOL123";
const TEST_USDC_ID = "CUSDC123";

let mockAddress: string | null = null;
const mockSignTransaction = vi.fn(async () => "signed-xdr");
const mockToast = vi.fn();
const mockBuildContractCall = vi.fn();
const mockSubmitTransaction = vi.fn();
const mockQueryContract = vi.fn();
const mockSaveNote = vi.fn();
const mockSetNoteLeafIndex = vi.fn();
const mockSaveDeposit = vi.fn();

vi.mock("@stellar/stellar-sdk", () => ({
  nativeToScVal: vi.fn((val: unknown) => val),
  scValToNative: vi.fn((val: unknown) => val),
  xdr: {
    ScVal: {
      scvBytes: vi.fn((b: unknown) => b),
    },
  },
}));

vi.mock("@/components/WalletProvider", () => ({
  useWallet: () => ({
    address: mockAddress,
    signTransaction: mockSignTransaction,
  }),
}));

vi.mock("@/components/ui/Toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("@/lib/stellar", () => ({
  buildContractCall: (...args: unknown[]) => mockBuildContractCall(...args),
  submitTransaction: (...args: unknown[]) => mockSubmitTransaction(...args),
  queryContract: (...args: unknown[]) => mockQueryContract(...args),
  getPoolId: vi.fn(() => TEST_POOL_ID),
  ensureUsdcTrustline: vi.fn(async () => undefined),
  faucetUsdc: vi.fn(async () => undefined),
  getUsdcSacId: vi.fn(() => TEST_USDC_ID),
}));

vi.mock("@/lib/poseidon2", () => ({
  computeCommitment: vi.fn(async () => "0x" + "ab".repeat(32)),
  assetToField: vi.fn(async () => "1"),
}));

vi.mock("@/lib/sync", () => ({
  fetchLeafIndex: vi.fn(async () => 7),
}));

vi.mock("@/lib/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notes")>();
  return {
    ...actual,
    saveNote: (...args: unknown[]) => mockSaveNote(...args),
    setNoteLeafIndex: (...args: unknown[]) => mockSetNoteLeafIndex(...args),
  };
});

vi.mock("@/lib/deposits", () => ({
  saveDeposit: (...args: unknown[]) => mockSaveDeposit(...args),
}));

import DepositPage from "./page";

describe("DepositPage", () => {
  beforeEach(() => {
    mockAddress = TEST_WALLET;
    vi.clearAllMocks();
    mockQueryContract.mockResolvedValue("1000000000");
    mockBuildContractCall.mockResolvedValue({
      fee: "10000",
      toXDR: () => "unsigned-xdr",
    });
    mockSubmitTransaction.mockResolvedValue("tx-hash-deposit");
  });

  afterEach(cleanup);

  it("renders ConnectGate when wallet is disconnected", () => {
    mockAddress = null;

    render(<DepositPage />);
    expect(
      screen.getByText(/Connect your wallet to shield USDC/i),
    ).toBeTruthy();
  });

  it("validates zero and oversized amounts before enabling submission", () => {
    render(<DepositPage />);

    const input = screen.getByPlaceholderText("0.00");
    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.getByText("Enter an amount greater than zero.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Enter an amount" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.change(input, { target: { value: "999999999999999" } });
    expect(screen.getByText(/Too large/i)).toBeTruthy();
  });

  it("completes the full deposit happy path: prepare, confirm, sign, submit, and display note backup", async () => {
    render(<DepositPage />);

    const input = screen.getByPlaceholderText("0.00");
    fireEvent.change(input, { target: { value: "10" } });

    fireEvent.click(screen.getByRole("button", { name: /Shield 10/i }));
    expect(await screen.findByText("Confirm Deposit")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(mockSignTransaction).toHaveBeenCalledWith("unsigned-xdr");
      expect(mockSubmitTransaction).toHaveBeenCalledWith("signed-xdr");
      expect(mockSaveNote).toHaveBeenCalledTimes(1);
      expect(mockSetNoteLeafIndex).toHaveBeenCalledWith("ab".repeat(32), 7);
      expect(mockSaveDeposit).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText(/Back up your shielded note/i)).toBeTruthy();
    expect(screen.getByText("Download note backup (.txt)")).toBeTruthy();
  });

  it("cancels confirmation without signing or submitting", async () => {
    render(<DepositPage />);

    fireEvent.change(screen.getByPlaceholderText("0.00"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Shield 5/i }));
    expect(await screen.findByText("Confirm Deposit")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByText("Confirm Deposit")).toBeNull();
    });
    expect(mockSignTransaction).not.toHaveBeenCalled();
    expect(mockSubmitTransaction).not.toHaveBeenCalled();
  });

  it("toasts a friendly error when transaction preparation fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockBuildContractCall.mockRejectedValue(new Error("RPC unreachable"));

    render(<DepositPage />);

    fireEvent.change(screen.getByPlaceholderText("0.00"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Shield 10/i }));

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.stringContaining("RPC unreachable"),
        "error",
      );
    });
    expect(screen.queryByText("Confirm Deposit")).toBeNull();
    errorSpy.mockRestore();
  });
});
