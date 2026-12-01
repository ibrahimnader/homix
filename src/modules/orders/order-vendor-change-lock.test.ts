import { USER_TYPES } from "../../../config/constants";
import { OrderService } from "./order.service";

jest.mock("../dashboard/dashboard-aggregate.service", () => ({
  DashboardAggregateService: jest.fn().mockImplementation(() => ({ backfill: jest.fn(), refreshRange: jest.fn() })),
}));

/** Order edit with vendorId (legacy writer copies the products to the other vendor) vs. reviewed / frozen / transferred invoices. */
const stored = { id: 7, orderNumber: "H7", status: 2, shipmentStatus: 3, manufactureStatus: 2, confirmationStatus: 2 };
const staff = { id: 3, userType: "1" } as never;
const lock = (status: string) => ({ invoiceCode: "INV-0063", invoiceId: 63, invoiceVendorId: 1, orderId: 7, status });

const build = (locks: unknown[] = []) => {
  const repository = {
    findNonDraftInvoiceLocks: jest.fn().mockResolvedValue(locks),
    createOrderLog: jest.fn(),
    findInvoiceLockedOrders: jest.fn().mockResolvedValue(new Map()),
    findOrderEntities: jest.fn().mockResolvedValue([stored]),
    findOrderEntity: jest.fn().mockResolvedValue(stored),
    findVendorOwnedOrderIds: jest.fn().mockImplementation(async (ids: number[]) => ids),
  };
  const gateway = { bulkUpdate: jest.fn().mockResolvedValue({ message: "ok", status: true }), updateOrder: jest.fn().mockResolvedValue({ data: { id: 7 }, status: true }) };
  const service = new OrderService(repository as never, gateway as never);
  (service as unknown as { refreshAggregateForDates: unknown }).refreshAggregateForDates = jest.fn();
  return { gateway, repository, service };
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

  it("allows a draft invoice / no invoice (no locking rows)", async () => {
    const { gateway, service } = build([]);
    await service.updateOrder(7, { vendorId: 2 }, staff);
    expect(gateway.updateOrder).toHaveBeenCalledTimes(1);
  });

  it("does not even look at invoices when the edit has no vendorId", async () => {
    const { gateway, repository, service } = build([lock("reviewed")]);
    await service.updateOrder(7, { notes: "x" }, staff);
    expect(repository.findNonDraftInvoiceLocks).not.toHaveBeenCalled();
    expect(gateway.updateOrder).toHaveBeenCalledTimes(1);
  });

  it("vendors stay forbidden: vendorId is dropped from their payload and no invoice lookup happens", async () => {
    const { gateway, repository, service } = build([lock("reviewed")]);
    await service.updateOrder(7, { vendorId: 2, notes: "x" }, { id: 4, userType: USER_TYPES.VENDOR, vendorId: 1 } as never);
    expect(repository.findNonDraftInvoiceLocks).not.toHaveBeenCalled();
    expect(gateway.updateOrder.mock.calls[0]![1]).not.toHaveProperty("vendorId");
  });
});
