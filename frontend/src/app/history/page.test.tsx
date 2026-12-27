// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import type { ShieldedNote } from "@/lib/notes";
import type { KycRecord } from "@/lib/kyc";

const TEST_WALLET = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWNA";

let mockAddress: string | null = TEST_WALLET;
let mockNotes: ShieldedNote[] = [];
let mockKyc: KycRecord | null = null;

vi.mock("@/components/WalletProvider", () => ({
  useWallet: () => ({
    address: mockAddress,
    signTransaction: vi.fn(),
  }),
}));

vi.mock("@/lib/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notes")>();
  return {
    ...actual,
    getNotes: vi.fn(() => mockNotes),
  };
});

vi.mock("@/lib/kyc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/kyc")>();
  return {
    ...actual,
    getKyc: vi.fn(() => mockKyc),
  };
});

import HistoryPage from "./page";

describe("HistoryPage", () => {
  beforeEach(() => {
    mockAddress = TEST_WALLET;
    mockNotes = [];
    mockKyc = null;
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it("renders ConnectGate when wallet is disconnected", () => {
    mockAddress = null;

    render(<HistoryPage />);
    expect(
      screen.getByText(/Connect your wallet to see your shielded activity/i),
    ).toBeTruthy();
  });

  it("renders empty activity state with deposit CTA when no notes exist", () => {
    render(<HistoryPage />);

    expect(
      screen.getByText(/No activity yet — your shielded history will appear here/i),
    ).toBeTruthy();
    expect(screen.getByText("Make your first deposit")).toBeTruthy();
  });

  it("renders deposits, withdrawals, KYC events, filters, and empty-filter state", () => {
    mockNotes = [
      {
        nullifier: "1",
        secret: "2",
        commitment: "aa".repeat(32),
        leafIndex: 0,
        amount: "10000000",
        asset: "CUSDC123",
        spent: true,
        createdAt: 1700000000000,
        poolId: "CPOOL123",
      },
    ];
    mockKyc = {
      preimage: "kyc-preimage-1",
      hash: "ff".repeat(32),
      createdAt: 1700000005000,
      registeredOnChain: true,
    };

    render(<HistoryPage />);

    expect(screen.getByText("3 items")).toBeTruthy();
    expect(screen.getByText("Deposit")).toBeTruthy();
    expect(screen.getByText("Withdrawal")).toBeTruthy();
    expect(screen.getByText("KYC Registered")).toBeTruthy();

    // Filter to Withdrawals only
    fireEvent.click(screen.getByRole("button", { name: "Withdrawals" }));
    expect(screen.getByText("1 item")).toBeTruthy();
    expect(screen.queryByText("KYC Registered")).toBeNull();

    // Verify CSV/JSON export controls are available
    expect(screen.getByRole("button", { name: /Export CSV/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Export JSON/i })).toBeTruthy();
  });

  it("shows empty-filter message when active filter has no matching items", () => {
    mockNotes = [
      {
        nullifier: "1",
        secret: "2",
        commitment: "bb".repeat(32),
        leafIndex: 0,
        amount: "10000000",
        asset: "CUSDC123",
        spent: false,
        createdAt: 1700000000000,
        poolId: "CPOOL123",
      },
    ];

    render(<HistoryPage />);

    fireEvent.click(screen.getByRole("button", { name: "Withdrawals" }));
    expect(screen.getByText("Nothing matches this filter.")).toBeTruthy();
  });
});
