// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import type { ShieldedNote } from "@/lib/notes";

const TEST_WALLET = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWNA";
const TEST_POOL_ID = "CPOOL123";
const TEST_USDC_ID = "CUSDC123";

const SAMPLE_NOTE: ShieldedNote = {
  nullifier: "12345",
  secret: "67890",
  commitment: "aa".repeat(32),
  leafIndex: 0,
  amount: "50000000", // 5 USDC
  asset: TEST_USDC_ID,
  spent: false,
  createdAt: 1700000000000,
  poolId: TEST_POOL_ID,
};

let mockAddress: string | null = null;
let mockActiveNotes: ShieldedNote[] = [];
const mockSignTransaction = vi.fn(async () => "signed-withdraw-xdr");
const mockToast = vi.fn();
const mockQueryContract = vi.fn();
const mockBuildContractCall = vi.fn();
const mockSubmitTransaction = vi.fn();
const mockProveWithdrawalBatch = vi.fn();
const mockMarkNoteSpent = vi.fn();
const mockSaveNote = vi.fn();

vi.mock("@stellar/stellar-sdk", () => ({
  nativeToScVal: vi.fn((val: unknown) => val),
  scValToNative: vi.fn((val: unknown) => val),
  xdr: {
    ScVal: {
      scvBytes: vi.fn((b: unknown) => b),
      scvVec: vi.fn((v: unknown) => v),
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
  ensureUsdcTrustline: vi.fn(async () => undefined),
  hasUsdcTrustline: vi.fn(async () => true),
  getUsdcSacId: vi.fn(() => TEST_USDC_ID),
  relayWithdrawal: vi.fn(async () => null),
  fetchWithdrawFeeQuote: vi.fn(async () => null),
  POOL_CONTRACT_ID: "CPOOL123",
}));

vi.mock("@/lib/poseidon2", () => ({
  computeCommitment: vi.fn(async () => "0x" + "bb".repeat(32)),
  computeNullifierHash: vi.fn(async () => "0x" + "cc".repeat(32)),
  computeRecipientHash: vi.fn(async () => "0x" + "dd".repeat(32)),
  buildMerkleTree: vi.fn(async () => ({
    root: "0x" + "11".repeat(32),
    pathSiblings: [],
    pathBits: [],
  })),
  assetToField: vi.fn(async () => "1"),
}));

vi.mock("@/lib/indexer", () => ({
  syncDepositsFromChain: vi.fn(async () => 1),
  fetchCommitmentsFromChain: vi.fn(async () => [SAMPLE_NOTE.commitment]),
  fetchMerkleProofFromService: vi.fn(async () => null),
}));

vi.mock("@/lib/prover", () => ({
  proveWithdrawal: vi.fn(),
  proveWithdrawalBatch: (...args: unknown[]) =>
    mockProveWithdrawalBatch(...args),
}));

vi.mock("@/lib/sync", () => ({
  resolvePendingLeafIndexes: vi.fn(async () => 0),
  syncSpentNotes: vi.fn(async () => 0),
}));

vi.mock("@/lib/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notes")>();
  return {
    ...actual,
    getActiveNotes: vi.fn(() => mockActiveNotes),
    getNotes: vi.fn(() => mockActiveNotes),
    markNoteSpent: (...args: unknown[]) => mockMarkNoteSpent(...args),
    saveNote: (...args: unknown[]) => mockSaveNote(...args),
    saveNoteIfNew: vi.fn(),
  };
});

vi.mock("@/lib/deposits", () => ({
  getAllCommitments: vi.fn(() => [SAMPLE_NOTE.commitment]),
  clearDeposits: vi.fn(),
}));

import WithdrawPage from "./page";

describe("WithdrawPage", () => {
  beforeEach(() => {
    mockAddress = TEST_WALLET;
    mockActiveNotes = [SAMPLE_NOTE];
    vi.clearAllMocks();
    mockQueryContract.mockImplementation(async (_pool: string, fn: string) => {
      if (fn === "is_nullifier_used") return false;
      if (fn === "get_root") return Buffer.from("11".repeat(32), "hex");
      return null;
    });
    mockProveWithdrawalBatch.mockResolvedValue([
      { proof: "aa".repeat(32), publicInputs: "bb".repeat(32) },
    ]);
    mockBuildContractCall.mockResolvedValue({
      toXDR: () => "unsigned-withdraw-xdr",
    });
    mockSubmitTransaction.mockResolvedValue("tx-hash-withdraw");
  });

  afterEach(cleanup);

  it("renders ConnectGate when wallet is disconnected", () => {
    mockAddress = null;

    render(<WithdrawPage />);
    expect(
      screen.getByText(/Connect your wallet to redeem your shielded notes/i),
    ).toBeTruthy();
  });

  it("renders empty state when user has no active notes", () => {
    mockActiveNotes = [];

    render(<WithdrawPage />);
    expect(
      screen.getByText(/You don't have any notes to withdraw yet/i),
    ).toBeTruthy();
  });

  it("validates partial withdrawal amounts exceeding the note value", () => {
    render(<WithdrawPage />);

    fireEvent.click(screen.getByText(/Leaf #0/i));
    const amountInput = screen.getByPlaceholderText("5");
    fireEvent.change(amountInput, { target: { value: "99" } });

    expect(screen.getByText(/This note only holds/i)).toBeTruthy();
    const withdrawBtn = screen.getByRole("button", {
      name: /Generate Proof & Withdraw/i,
    }) as HTMLButtonElement;
    expect(withdrawBtn.disabled).toBe(true);
  });

  it("completes a single-note withdrawal happy path with mocked prover and wallet", async () => {
    render(<WithdrawPage />);

    fireEvent.click(screen.getByText(/Leaf #0/i));
    fireEvent.click(screen.getByPlaceholderText("5"));
    fireEvent.change(screen.getByPlaceholderText("5"), {
      target: { value: "2" },
    });

    const withdrawBtn = screen.getByRole("button", {
      name: /Generate Proof & Withdraw/i,
    });
    fireEvent.click(withdrawBtn);

    await waitFor(() => {
      expect(mockProveWithdrawalBatch).toHaveBeenCalledTimes(1);
      expect(mockSignTransaction).toHaveBeenCalledWith("unsigned-withdraw-xdr");
      expect(mockSubmitTransaction).toHaveBeenCalledWith("signed-withdraw-xdr");
      expect(mockMarkNoteSpent).toHaveBeenCalledWith(SAMPLE_NOTE.commitment);
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.stringContaining("re-shielded into a new note"),
      "success",
    );
  });

  it("surfaces error state when a note nullifier has already been spent on-chain", async () => {
    mockQueryContract.mockImplementation(async (_pool: string, fn: string) => {
      if (fn === "is_nullifier_used") return true;
      return null;
    });

    render(<WithdrawPage />);

    fireEvent.click(screen.getByText(/Leaf #0/i));
    fireEvent.change(screen.getByPlaceholderText("5"), {
      target: { value: "2" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Generate Proof & Withdraw/i }),
    );

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.stringContaining("already been withdrawn"),
        "error",
      );
    });
    expect(screen.getByText("✗ failed")).toBeTruthy();
  });
});
