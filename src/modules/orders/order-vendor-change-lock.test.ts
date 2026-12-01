import { USER_TYPES } from "../../../config/constants";
import { OrderService } from "./order.service";

jest.mock("../dashboard/dashboard-aggregate.service", () => ({
  DashboardAggregateService: jest.fn().mockImplementation(() => ({ backfill: jest.fn(), refreshRange: jest.fn() })),
}));

/** Order edit with vendorId (legacy writer copies the products to the other vendor) vs. reviewed / frozen / transferred invoices. */
const stored = { id: 7, orderNumber: "H7", status: 2, shipmentStatus: 3, manufactureStatus: 2, confirmationStatus: 2 };
const staff = { id: 3, userType: "1" } as never;
const lock = (status: string) => ({ invoiceCode: "INV-0063", invoiceId: 63, invoiceVendorId: 1, orderId: 7, status });

const build = (locks: unknown[] = [], release: jest.Mock = jest.fn().mockResolvedValue([])) => {
  const repository = {
    findNonDraftInvoiceLocks: jest.fn().mockResolvedValue(locks),
    createOrderLog: jest.fn(),
    findInvoiceLockedOrders: jest.fn().mockResolvedValue(new Map()),
    findOrderEntities: jest.fn().mockResolvedValue([stored]),
    findOrderEntity: jest.fn().mockResolvedValue(stored),
    findVendorOwnedOrderIds: jest.fn().mockImplementation(async (ids: number[]) => ids),
  };
  const gateway = { bulkUpdate: jest.fn().mockResolvedValue({ message: "ok", status: true }), updateOrder: jest.fn().mockResolvedValue({ data: { id: 7 }, status: true }) };
  const service = new OrderService(repository as never, gateway as never, undefined, release);
  (service as unknown as { refreshAggregateForDates: unknown }).refreshAggregateForDates = jest.fn();
  return { gateway, release, repository, service };
};

describe("order vendor change vs financial invoices", () => {
  it.each(["reviewed", "frozen", "transferred"])("refuses 409 on a %s invoice and writes nothing", async (status) => {
    const { gateway, repository, service } = build([lock(status)]);
    await expect(service.updateOrder(7, { vendorId: 2 }, staff)).rejects.toMatchObject({
      statusCode: 409, code: "ORDER_ON_INVOICE_VENDOR_LOCKED", message: expect.stringContaining("INV-0063"),
    });
    expect(gateway.updateOrder).not.toHaveBeenCalled();
    expect(repository.createOrderLog).not.toHaveBeenCalled();
  });

  it("allows a draft invoice / no invoice (no locking rows) and releases the order's line from the previous vendor's draft AFTER the write", async () => {
    const { gateway, release, service } = build([]);
    await service.updateOrder(7, { vendorId: 2 }, staff);
    expect(gateway.updateOrder).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith([7], 3);
    expect(release.mock.invocationCallOrder[0]!).toBeGreaterThan(gateway.updateOrder.mock.invocationCallOrder[0]!);
  });

  it("a failing release is logged, never undoes or fails the vendor change", async () => {
    const { gateway, service } = build([], jest.fn().mockRejectedValue(new Error("db down")));
    await expect(service.updateOrder(7, { vendorId: 2 }, staff)).resolves.toBeDefined();
    expect(gateway.updateOrder).toHaveBeenCalledTimes(1);
  });

  it("refused (409) changes release nothing; edits without vendorId release nothing", async () => {
    const refused = build([lock("reviewed")]);
    await expect(refused.service.updateOrder(7, { vendorId: 2 }, staff)).rejects.toMatchObject({ statusCode: 409 });
    expect(refused.release).not.toHaveBeenCalled();
    const plain = build([]);
    await plain.service.updateOrder(7, { notes: "x" }, staff);
    expect(plain.release).not.toHaveBeenCalled();
  });

  it("does not even look at invoices when the edit has no vendorId", async () => {
    const { gateway, repository, service } = build([lock("reviewed")]);
    await service.updateOrder(7, { notes: "x" }, staff);
    expect(repository.findNonDraftInvoiceLocks).not.toHaveBeenCalled();
    expect(gateway.updateOrder).toHaveBeenCalledTimes(1);
  });

  it("vendors stay forbidden: vendorId is dropped from their payload and no invoice lookup happens", async () => {
    const { gateway, release, repository, service } = build([lock("reviewed")]);
    await service.updateOrder(7, { vendorId: 2, notes: "x" }, { id: 4, userType: USER_TYPES.VENDOR, vendorId: 1 } as never);
    expect(repository.findNonDraftInvoiceLocks).not.toHaveBeenCalled();
    expect(gateway.updateOrder.mock.calls[0]![1]).not.toHaveProperty("vendorId");
    expect(release).not.toHaveBeenCalled();
  });
});
