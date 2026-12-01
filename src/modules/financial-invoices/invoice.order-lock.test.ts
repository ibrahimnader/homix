import { assertNoNonDraftInvoiceLocks, buildVendorChangeLockMessage, findNonDraftInvoiceLocks } from "./invoice.order-lock";

const mockQuery = jest.fn();
jest.mock("../../infrastructure/database", () => ({ sequelize: { query: (...args: unknown[]) => mockQuery(...args) } }));

const row = (status: string, over: Record<string, unknown> = {}) => ({ invoiceCode: "INV-0063", invoiceId: 63, invoiceVendorId: 1, orderId: 7, status, ...over });

describe("non-draft invoice lock helper", () => {
  beforeEach(() => mockQuery.mockReset());

  it("looks up only reviewed/frozen/transferred invoices, counted lines, and skips the query for no orders", async () => {
    expect(await findNonDraftInvoiceLocks([])).toEqual([]);
    expect(mockQuery).not.toHaveBeenCalled();
    mockQuery.mockResolvedValue([row("reviewed")]);
    expect(await findNonDraftInvoiceLocks([7, 7, 0])).toEqual([{ invoiceCode: "INV-0063", invoiceId: 63, invoiceVendorId: 1, orderId: 7, status: "reviewed" }]);
    const [sql, options] = mockQuery.mock.calls[0]!;
    expect(sql).toContain("IN ('reviewed', 'frozen', 'transferred')");
    expect(sql).toContain("l.state IN ('included', 'frozen')");
    expect(options.replacements).toEqual({ ids: [7] });
  });

  it("allows draft / no invoice (no rows)", async () => {
    mockQuery.mockResolvedValue([]);
    await expect(assertNoNonDraftInvoiceLocks([7])).resolves.toBeUndefined();
  });

  it.each([
    ["reviewed", "الطلب على الفاتورة INV-0063 (تمت المراجعة) — رجّع الفاتورة لمعلّقة أولاً"],
    ["frozen", "الطلب على الفاتورة INV-0063 (مجمدة) — رجّع الفاتورة لمعلّقة أولاً"],
    ["transferred", "الفاتورة اتحوّلت، سوّيها يدويًا قبل نقل الطلب لصانع تاني"],
  ])("refuses 409 for %s", async (status, text) => {
    mockQuery.mockResolvedValue([row(status)]);
    await expect(assertNoNonDraftInvoiceLocks([7])).rejects.toMatchObject({ statusCode: 409, code: "ORDER_ON_INVOICE_VENDOR_LOCKED", message: expect.stringContaining(text) });
  });

  it("a change to the invoice's own vendor is not a vendor change", async () => {
    mockQuery.mockResolvedValue([row("reviewed")]);
    await expect(assertNoNonDraftInvoiceLocks([7], { newVendorId: 1 })).resolves.toBeUndefined();
    await expect(assertNoNonDraftInvoiceLocks([7], { newVendorId: 2 })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("message lists every locked invoice", () => {
    expect(buildVendorChangeLockMessage([
      { invoiceCode: "INV-1", invoiceId: 1, invoiceVendorId: 1, orderId: 7, status: "reviewed" },
      { invoiceCode: null, invoiceId: 2, invoiceVendorId: 1, orderId: 7, status: "transferred" },
    ]).split("\n")).toHaveLength(2);
  });
});
