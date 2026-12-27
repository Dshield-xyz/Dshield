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
import type { ComplianceReport } from "@/lib/report";
import type { ViewDisclosureBundle } from "@/lib/viewDisclosure";

const SAMPLE_NOTE: ShieldedNote = {
  nullifier: "12345",
  secret: "67890",
  commitment: "aa".repeat(32),
  leafIndex: 3,
  amount: "25000000",
  asset: "CUSDC123",
  spent: false,
  createdAt: 1700000000000,
  poolId: "CPOOL123",
};

const SAMPLE_REPORT: ComplianceReport = {
  generatedAt: 1700000000000,
  network: "testnet",
  poolId: "CPOOL123",
  commitment: "0x" + "aa".repeat(32),
  nullifierHash: "0x" + "cc".repeat(32),
  leafIndex: 3,
  integrityOk: true,
  depositConfirmed: true,
  withdrawn: false,
  depositTx: null,
  withdrawTx: null,
};

const SAMPLE_BUNDLE: ViewDisclosureBundle = {
  v: 1,
  poolId: "CPOOL123",
  merkleRoot: "0x" + "11".repeat(32),
  generatedAt: 1700000000000,
  viewKey: "vk-derived-123",
  amount: "25000000",
  proof: "deadbeef",
  publicInputs: "cafebabe",
};

const mockToast = vi.fn();
const mockBuildComplianceReport = vi.fn();
const mockBuildViewDisclosureProof = vi.fn();

vi.mock("@/components/WalletProvider", () => ({
  useWallet: () => ({
    address: null,
    signTransaction: vi.fn(),
  }),
}));

vi.mock("@/components/ui/Toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("@/lib/sync", () => ({
  syncSpentNotes: vi.fn(async () => 0),
}));

vi.mock("@/lib/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/notes")>();
  return {
    ...actual,
    getNotes: vi.fn(() => [SAMPLE_NOTE]),
    saveNoteIfNew: vi.fn(),
    deriveViewingKey: vi.fn(async () => "vk-derived-123"),
  };
});

vi.mock("@/lib/report", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/report")>();
  return {
    ...actual,
    buildComplianceReport: (...args: unknown[]) =>
      mockBuildComplianceReport(...args),
  };
});

vi.mock("@/lib/viewDisclosure", () => ({
  buildViewDisclosureProof: (...args: unknown[]) =>
    mockBuildViewDisclosureProof(...args),
}));

import CompliancePage from "./page";

describe("CompliancePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBuildComplianceReport.mockResolvedValue(SAMPLE_REPORT);
    mockBuildViewDisclosureProof.mockResolvedValue(SAMPLE_BUNDLE);
  });

  afterEach(cleanup);

  it("generates a compliance report and expands verified on-chain details", async () => {
    render(<CompliancePage />);

    fireEvent.click(screen.getByText(/Leaf #3/i));
    fireEvent.click(screen.getByRole("button", { name: "Generate Report" }));

    expect(await screen.findByText("Complete")).toBeTruthy();
    expect(screen.getByText("1 of 1 complete")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(await screen.findByText("Note valid")).toBeTruthy();
    expect(screen.getByText(/Confirmed on-chain \(leaf #3\)/i)).toBeTruthy();
  });

  it("displays an error badge and message when compliance report generation fails", async () => {
    mockBuildComplianceReport.mockRejectedValue(
      new Error("Horizon indexer offline"),
    );

    render(<CompliancePage />);

    fireEvent.click(screen.getByText(/Leaf #3/i));
    fireEvent.click(screen.getByRole("button", { name: "Generate Report" }));

    expect(await screen.findByText("Error")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { expanded: false }));
    expect(await screen.findByText(/Horizon indexer offline/i)).toBeTruthy();
  });

  it("supports Viewing Key mode happy path and handles proof generation errors", async () => {
    render(<CompliancePage />);

    fireEvent.click(screen.getByRole("button", { name: "Viewing Key mode" }));
    fireEvent.click(screen.getByText(/Leaf #3/i));

    expect(await screen.findByText("vk-derived-123")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Generate Viewing Proof" }),
    );
    expect(await screen.findByText("Proof ready")).toBeTruthy();
    expect(screen.getByText("Download proof (.json)")).toBeTruthy();

    // Clear and test failure mode
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    mockBuildViewDisclosureProof.mockRejectedValueOnce(
      new Error("Prover worker crashed"),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Generate Viewing Proof" }),
    );
    await waitFor(() => {
      expect(screen.getByText(/Prover worker crashed/i)).toBeTruthy();
    });
  });
});
