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
  buildContractCall: vi.fn(async () => ({
    fee: "1000",
    toXDR: () => "mock-xdr",
  })),
  submitTransaction: vi.fn(async () => "tx-hash-1"),
  queryContract: vi.fn(async () => "1000000000"),
  getPoolId: vi.fn(() => TEST_POOL_ID),
  ensureUsdcTrustline: vi.fn(async () => undefined),
  hasUsdcTrustline: vi.fn(async () => true),
  faucetUsdc: vi.fn(async () => undefined),
  getUsdcSacId: vi.fn(() => TEST_USDC_ID),
  relayWithdrawal: vi.fn(async () => null),
  fetchWithdrawFeeQuote: vi.fn(async () => null),
  POOL_CONTRACT_ID: TEST_POOL_ID,
}));

vi.mock("@/lib/poseidon2", () => ({
  computeCommitment: vi.fn(async () => "0x" + "ab".repeat(32)),
  assetToField: vi.fn(async () => "1"),
  computeNullifierHash: vi.fn(async () => "0x" + "cd".repeat(32)),
  computeRecipientHash: vi.fn(async () => "0x" + "ef".repeat(32)),
  buildMerkleTree: vi.fn(async () => ({
    root: "0x00",
    pathSiblings: [],
    pathBits: [],
  })),
}));

vi.mock("@/lib/sync", () => ({
  fetchLeafIndex: vi.fn(async () => 0),
  resolvePendingLeafIndexes: vi.fn(async () => 0),
  syncSpentNotes: vi.fn(async () => 0),
}));

vi.mock("@/lib/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notes")>();
  return {
    ...actual,
    getActiveNotes: vi.fn(() => []),
    getNotes: vi.fn(() => [
      {
        nullifier: "123",
        secret: "456",
        commitment: "aa".repeat(32),
        leafIndex: 0,
        amount: "10000000",
        asset: TEST_USDC_ID,
        spent: false,
        createdAt: 1700000000000,
        poolId: TEST_POOL_ID,
      },
    ]),
    deriveViewingKey: vi.fn(async () => "vk-test-key"),
    saveNote: vi.fn(),
    saveNoteIfNew: vi.fn(),
    setNoteLeafIndex: vi.fn(),
  };
});

vi.mock("@/lib/deposits", () => ({
  saveDeposit: vi.fn(),
  getAllCommitments: vi.fn(() => []),
  clearDeposits: vi.fn(),
}));

const mockBuildViewDisclosureProof = vi.fn();
vi.mock("@/lib/viewDisclosure", () => ({
  buildViewDisclosureProof: (...args: unknown[]) =>
    mockBuildViewDisclosureProof(...args),
}));

describe("Wizard-backed pages (deposit, withdraw, compliance)", () => {
  beforeEach(() => {
    mockAddress = null;
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("gates DepositPage behind ConnectGate when wallet is disconnected and enters confirm step when connected", async () => {
    const { default: DepositPage } = await import("./deposit/page");

    const { rerender } = render(<DepositPage />);
    expect(
      screen.getByText(/Connect your wallet to shield USDC/i),
    ).toBeTruthy();

    mockAddress = TEST_WALLET;
    rerender(<DepositPage />);

    const input = screen.getByPlaceholderText("0.00");
    fireEvent.change(input, { target: { value: "5" } });

    const submitBtn = screen.getByRole("button", { name: /Shield 5/i });
    fireEvent.click(submitBtn);

    expect(await screen.findByText("Confirm Deposit")).toBeTruthy();

    // Canceling closes the confirmation step cleanly
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByText("Confirm Deposit")).toBeNull();
    });
  });

  it("gates WithdrawPage behind ConnectGate when disconnected and renders notes view when connected", async () => {
    const { default: WithdrawPage } = await import("./withdraw/page");

    const { rerender } = render(<WithdrawPage />);
    expect(
      screen.getByText(/Connect your wallet to redeem your shielded notes/i),
    ).toBeTruthy();

    mockAddress = TEST_WALLET;
    rerender(<WithdrawPage />);

    expect(screen.getByText(/Your Notes \(0 available\)/i)).toBeTruthy();
  });

  it("drives CompliancePage viewing-key proof steps and error state through useWizardFlow", async () => {
    mockBuildViewDisclosureProof.mockImplementation(
      async (_note: unknown, onStage: (s: "executing" | "proving") => void) => {
        onStage("executing");
        onStage("proving");
        throw new Error("Circuit unavailable");
      },
    );

    const { default: CompliancePage } = await import("./compliance/page");
    render(<CompliancePage />);

    fireEvent.click(screen.getByRole("button", { name: "Viewing Key mode" }));

    // Select the seeded note by its leaf text
    fireEvent.click(screen.getByText(/Leaf #0/i));

    const proveBtn = await screen.findByRole("button", {
      name: "Generate Viewing Proof",
    });
    fireEvent.click(proveBtn);

    expect(await screen.findByText(/Circuit unavailable/i)).toBeTruthy();

    // Switching mode resets wizard error state cleanly
    fireEvent.click(
      screen.getByRole("button", { name: "Generate Reports mode" }),
    );
    expect(screen.queryByText(/Circuit unavailable/i)).toBeNull();
  });
});
