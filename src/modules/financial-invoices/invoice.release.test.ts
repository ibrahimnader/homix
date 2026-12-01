import { InvoiceService } from "./invoice.service";
import type { InvoiceRow, LineRow } from "./invoice.types";
import { autoReleaseOrders, autoReleaseProductOrders } from "./invoice.auto-release";

jest.mock("../../config/env", () => ({ env: { UPLOADS_DIR: "uploads" } }));
jest.mock("../../infrastructure/database", () => ({ sequelize: { query: jest.fn(), transaction: jest.fn() } }));
jest.mock("../../shared/logger", () => ({ logger: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));
const mockLogger = (jest.requireMock("../../shared/logger") as { logger: { error: jest.Mock } }).logger;

/** Release («ترحيل للصانع الحالي»): an order that moved to another vendor leaves the previous vendor's DRAFT invoice. */
const NOW = new Date("2026-11-04T10:00:00Z");
const actor = { id: 9 };

const invoice = (overrides: Partial<InvoiceRow> = {}): InvoiceRow => ({
  adjustmentsTotal: 0, billingDay: 28, code: "INV-2026-0063", collectionTotal: 0, companyDueTotal: 0, createdAt: NOW, finesTotal: 0,
  frozenAt: null, frozenDurationMs: 0, id: 63, netAmount: 0, ordersCount: 0, periodEnd: "2026-10-28T21:59:59.999Z", periodStart: "2026-10-13T22:00:00.000Z",
  receiptMime: null, receiptName: null, receiptPath: null, receiptUploadedAt: null, reviewedAt: null, status: "draft",
  transferAmount: null, transferredAt: null, updatedAt: NOW, vendorDueTotal: 0, vendorId: 1, vendorName: "Couch", vendorShippingCost: 0, warehouseCost: 0,
  ...overrides,
});
const lineRow = (overrides: Partial<LineRow> = {}): LineRow => ({
  collectionTotal: 1000, companyDue: 200, companyDueOverride: null, fines: 0, finesOverride: null, id: 11, invoiceId: 63, isWarehouseDelivery: false,
  operationNumber: "OP35707", orderId: 35707, orderNumber: "35707", overrideReason: null, paymentStatus: 1, paymentStatusLabel: "", productCode: "A",
  state: "included", stateChangedAt: null, stateReason: null, vendorDue: 800, vendorDueOverride: null, vendorShippingCost: 0, warehouseCost: 600,
  ...overrides,
});

const makeRepo = (current: InvoiceRow = invoice(), currentVendor: { vendorId: number; vendorName: string | null } | null = { vendorId: 2, vendorName: "baitut" }) => {
  const state = { current, currentVendor, lines: [lineRow()] as LineRow[] };
  const repo = {
    deleteLine: jest.fn(async (lineId: number) => {
      const before = state.lines.length;
      state.lines = state.lines.filter((row) => Number(row.id) !== Number(lineId));
      return state.lines.length < before;
    }),
    findCurrentVendor: jest.fn(async () => state.currentVendor),
    findInvoice: jest.fn(async () => state.current),
    findLine: jest.fn(async (_i: unknown, lineId: number) => state.lines.find((row) => Number(row.id) === Number(lineId))),
    insertEvent: jest.fn(async (..._args: unknown[]) => undefined),
    listAdjustments: jest.fn(async () => []),
    listLines: jest.fn(async () => state.lines),
    listMovedLines: jest.fn(async (filter: { invoiceId?: number }) => state.lines
      .filter((row) => ["included", "frozen", "removed"].includes(row.state) && (filter.invoiceId === undefined || Number(row.invoiceId) === Number(filter.invoiceId)))
      .map((row) => ({
        currentVendorId: state.currentVendor?.vendorId ?? 0, currentVendorName: state.currentVendor?.vendorName ?? null, invoiceCode: state.current.code ?? null,
        invoiceId: Number(state.current.id), invoiceStatus: state.current.status, invoiceVendorId: Number(state.current.vendorId), lineId: Number(row.id),
        operationNumber: row.operationNumber, orderId: Number(row.orderId), orderNumber: row.orderNumber, state: row.state, vendorDue: row.vendorDue,
      }))),
    transaction: jest.fn(async (work: (tx: unknown) => unknown) => work({})),
    updateTotals: jest.fn(async () => undefined),
  };
  return { repo, state };
};
const service = (repo: unknown) =>
  new InvoiceService({ getReport: jest.fn(), now: () => NOW, removeStoredFile: jest.fn(async () => undefined), repo: repo as never });

describe("releaseLine", () => {
  test("deletes the row, recomputes totals under the invoice lock (same tx) and writes line.released", async () => {
    const { repo, state } = makeRepo();
    state.lines = [lineRow(), lineRow({ id: 12, orderId: 36000, operationNumber: "OP36000", vendorDue: 100 })];
    const result = await service(repo).releaseLine(63, 11, actor);
    expect(repo.findInvoice).toHaveBeenCalledWith(63, expect.anything(), true);
    expect(repo.deleteLine).toHaveBeenCalledWith(11, expect.anything());
    expect(state.lines.map((row) => row.id)).toEqual([12]);
    // totals were recomputed from the REMAINING lines
    expect(repo.updateTotals).toHaveBeenCalledWith(63, expect.objectContaining({ ordersCount: 1 }), expect.anything());
    expect(repo.transaction).toHaveBeenCalledTimes(1);
    expect(repo.insertEvent).toHaveBeenCalledWith({
      action: "line.released", actorId: 9,
      detail: { fromVendorId: 1, lineId: 11, operationNumber: "OP35707", orderId: 35707, orderNumber: "35707", previousState: "included", toVendorId: 2, vendorDue: 800 },
      invoiceId: 63, vendorId: 1,
    }, expect.anything());
    expect(result).toMatchObject({ orderId: 35707, toVendorId: 2, toVendorName: "baitut" });
  });

  test.each(["included", "frozen", "removed"] as const)("allows a %s line (a removed one still locks the order)", async (state) => {
    const { repo, state: data } = makeRepo();
    data.lines = [lineRow({ state })];
    await service(repo).releaseLine(63, 11, actor);
    expect(repo.deleteLine).toHaveBeenCalledTimes(1);
    expect(repo.insertEvent.mock.calls[0]![0]).toMatchObject({ detail: expect.objectContaining({ previousState: state }) });
  });

  test.each(["reviewed", "frozen", "transferred", "consolidated"] as const)("refuses 409 on a %s invoice and deletes nothing", async (status) => {
    const { repo } = makeRepo(invoice({ status }));
    await expect(service(repo).releaseLine(63, 11, actor)).rejects.toMatchObject({ statusCode: 409 });
    expect(repo.deleteLine).not.toHaveBeenCalled();
    expect(repo.insertEvent).not.toHaveBeenCalled();
    expect(repo.updateTotals).not.toHaveBeenCalled();
  });

  test("refuses 409 when the order still belongs to the invoice's vendor and points to «شيل البند»", async () => {
    const { repo } = makeRepo(invoice(), { vendorId: 1, vendorName: "Couch" });
    await expect(service(repo).releaseLine(63, 11, actor)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("شيل البند") });
    expect(repo.deleteLine).not.toHaveBeenCalled();
  });

  test("404 for an unknown line, an unknown/deleted order or a missing invoice", async () => {
    const missingLine = makeRepo();
    await expect(service(missingLine.repo).releaseLine(63, 999, actor)).rejects.toMatchObject({ statusCode: 404 });
    const noOrder = makeRepo(invoice(), null);
    await expect(service(noOrder.repo).releaseLine(63, 11, actor)).rejects.toMatchObject({ statusCode: 404 });
    const noInvoice = makeRepo();
    noInvoice.repo.findInvoice.mockResolvedValue(null as never);
    await expect(service(noInvoice.repo).releaseLine(63, 11, actor)).rejects.toMatchObject({ statusCode: 404 });
    for (const { repo } of [missingLine, noOrder, noInvoice]) expect(repo.deleteLine).not.toHaveBeenCalled();
  });

  test("a deferred line holds no lock: nothing to release (409)", async () => {
    const { repo, state } = makeRepo();
    state.lines = [lineRow({ state: "deferred" })];
    await expect(service(repo).releaseLine(63, 11, actor)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("FK safety / idempotence", () => {
  test("the line row is deleted by id only; a repeated release finds nothing (404) and writes no second event", async () => {
    const { repo } = makeRepo();
    const svc = service(repo);
    await svc.releaseLine(63, 11, actor);
    await expect(svc.releaseLine(63, 11, actor)).rejects.toMatchObject({ statusCode: 404 });
    expect(repo.deleteLine).toHaveBeenCalledTimes(1);
    expect(repo.insertEvent).toHaveBeenCalledTimes(1);
  });

  test("a delete that finds the row already gone (race) writes no event and no totals", async () => {
    const { repo } = makeRepo();
    repo.deleteLine.mockResolvedValue(false);
    const result = await service(repo).releaseMovedLines(63, actor);
    expect(result).toMatchObject({ released: 0, orderIds: [] });
    expect(repo.insertEvent).not.toHaveBeenCalled();
    expect(repo.updateTotals).not.toHaveBeenCalled();
  });

  test("repository SQL: deleteLine deletes one row by id; nothing references financial_invoice_lines", async () => {
    const { sequelize } = jest.requireMock("../../infrastructure/database") as { sequelize: { query: jest.Mock } };
    sequelize.query.mockResolvedValue([{ id: 11 }]);
    const { InvoiceRepository } = jest.requireActual("./invoice.repo") as typeof import("./invoice.repo");
    expect(await new InvoiceRepository().deleteLine(11, {} as never)).toBe(true);
    const [sql, options] = sequelize.query.mock.calls.at(-1)!;
    expect(sql).toBe("DELETE FROM financial_invoice_lines WHERE id = :lineId RETURNING id");
    expect(options.replacements).toEqual({ lineId: 11 });
    sequelize.query.mockResolvedValue([]);
    expect(await new InvoiceRepository().deleteLine(11, {} as never)).toBe(false);
    // the migration declares no FK to the lines table (events keep the line id inside JSON detail)
    const migration = require("fs").readFileSync(require("path").join(process.cwd(), "migrations/add-financial-invoices.js"), "utf8") as string;
    expect(migration).not.toMatch(/REFERENCES\s+financial_invoice_lines/i);
  });

  test("listMovedLines only looks at DRAFT invoices and releasable states, comparing the live first-line vendor", async () => {
    const { sequelize } = jest.requireMock("../../infrastructure/database") as { sequelize: { query: jest.Mock } };
    sequelize.query.mockResolvedValue([]);
    const { InvoiceRepository } = jest.requireActual("./invoice.repo") as typeof import("./invoice.repo");
    await new InvoiceRepository().listMovedLines({ orderIds: [5] });
    const [sql] = sequelize.query.mock.calls.at(-1)!;
    expect(sql).toContain("i.status = 'draft'");
    expect(sql).toContain("l.state IN ('included', 'frozen', 'removed')");
    expect(sql).toContain('fl."vendorId" <> i."vendorId"');
    expect(sql).toContain('ORDER BY ol.id LIMIT 1');
  });
});

describe("releaseMovedLines (bulk)", () => {
  test("releases every moved line of the draft in one transaction, one event each", async () => {
    const { repo, state } = makeRepo();
    state.lines = [lineRow(), lineRow({ id: 12, orderId: 36000, state: "removed" })];
    const result = await service(repo).releaseMovedLines(63, actor);
    expect(result).toMatchObject({ released: 2, orderIds: [35707, 36000] });
    expect(repo.insertEvent).toHaveBeenCalledTimes(2);
    expect(repo.updateTotals).toHaveBeenCalledTimes(1);
    expect(repo.transaction).toHaveBeenCalledTimes(1);
  });
  test("nothing moved -> released 0 and no writes; non-draft -> 409", async () => {
    const empty = makeRepo();
    empty.state.lines = [];
    expect(await service(empty.repo).releaseMovedLines(63, actor)).toMatchObject({ released: 0 });
    expect(empty.repo.updateTotals).not.toHaveBeenCalled();
    const locked = makeRepo(invoice({ status: "reviewed" }));
    await expect(service(locked.repo).releaseMovedLines(63, actor)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("auto-release after a vendor change", () => {
  test("releases the moved lines of the orders on a DRAFT invoice (system actor allowed)", async () => {
    const { repo } = makeRepo();
    const done = await service(repo).releaseOrdersToCurrentVendor([35707, 35707, 0], null);
    expect(done).toEqual([{ invoiceId: 63, orderIds: [35707] }]);
    expect(repo.deleteLine).toHaveBeenCalledTimes(1);
    expect(repo.insertEvent.mock.calls[0]![0]).toMatchObject({ action: "line.released", actorId: null });
  });

  test("no invoice / no line = no-op without a transaction; never touches a non-draft invoice", async () => {
    const none = makeRepo();
    none.state.lines = [];
    expect(await service(none.repo).releaseOrdersToCurrentVendor([1], 3)).toEqual([]);
    expect(none.repo.transaction).not.toHaveBeenCalled();
    const reviewed = makeRepo(invoice({ status: "reviewed" }));
    expect(await service(reviewed.repo).releaseOrdersToCurrentVendor([35707], 3)).toEqual([]);
    expect(reviewed.repo.deleteLine).not.toHaveBeenCalled();
    expect(await service(none.repo).releaseOrdersToCurrentVendor([], 3)).toEqual([]);
  });

  test("sync path: releases by product through the same transaction", async () => {
    const { repo } = makeRepo();
    const done = await service(repo).releaseProductOrdersToCurrentVendor(55, 4);
    expect(repo.listMovedLines).toHaveBeenCalledWith({ productId: 55 });
    expect(repo.listMovedLines).toHaveBeenCalledWith({ invoiceId: 63, productId: 55 }, expect.anything());
    expect(done).toEqual([{ invoiceId: 63, orderIds: [35707] }]);
  });

  test("a failure is logged and swallowed (the vendor change stays), success is reported", async () => {
    mockLogger.error.mockClear();
    const failing = { releaseOrdersToCurrentVendor: jest.fn().mockRejectedValue(new Error("deadlock")) };
    await expect(autoReleaseOrders([7], 3, failing as never)).resolves.toEqual([]);
    expect(mockLogger.error).toHaveBeenCalledTimes(1);
    const failingSync = { releaseProductOrdersToCurrentVendor: jest.fn().mockRejectedValue(new Error("boom")) };
    await expect(autoReleaseProductOrders(55, null, failingSync as never)).resolves.toEqual([]);
    expect(mockLogger.error).toHaveBeenCalledTimes(2);
    const ok = { releaseOrdersToCurrentVendor: jest.fn().mockResolvedValue([{ invoiceId: 63, orderIds: [7] }]) };
    await expect(autoReleaseOrders([7], 3, ok as never)).resolves.toEqual([{ invoiceId: 63, orderIds: [7] }]);
    expect(ok.releaseOrdersToCurrentVendor).toHaveBeenCalledWith([7], 3);
  });
});
