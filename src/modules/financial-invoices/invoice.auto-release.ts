import { logger } from "../../shared/logger";
import { InvoiceRepository } from "./invoice.repo";
import { InvoiceService } from "./invoice.service";

/**
 * Best-effort release right after a vendor change (the legacy order/product writers are not transactional, so a failure here is logged and
 * NEVER undoes or fails the vendor change; the `vendor_changed` errors check stays the safety net).
 * Release never prices anything, so the report provider is not needed.
 */
let service: InvoiceService | undefined;
const releaser = (): InvoiceService => {
  service ??= new InvoiceService({
    getReport: async () => { throw new Error("report not available in auto-release"); },
    repo: new InvoiceRepository(),
  });
  return service;
};

export type AutoReleaseResult = Array<{ invoiceId: number; orderIds: number[] }>;

export const autoReleaseOrders = async (orderIds: number[], actorId: number | null, svc: Pick<InvoiceService, "releaseOrdersToCurrentVendor"> = releaser()): Promise<AutoReleaseResult> => {
  try {
    const done = await svc.releaseOrdersToCurrentVendor(orderIds, actorId);
    if (done.length > 0) logger.info({ done, orderIds }, "vendor change: lines released from the previous vendor's draft invoice");
    return done;
  } catch (error) {
    logger.error({ err: error, orderIds }, "vendor change: auto-release of the invoice line failed (use «أخطاء وتصحيحات» -> ترحيل للصانع الحالي)");
    return [];
  }
};

export const autoReleaseProductOrders = async (productId: number, actorId: number | null, svc: Pick<InvoiceService, "releaseProductOrdersToCurrentVendor"> = releaser()): Promise<AutoReleaseResult> => {
  try {
    const done = await svc.releaseProductOrdersToCurrentVendor(productId, actorId);
    if (done.length > 0) logger.info({ done, productId }, "product vendor change: lines released from the previous vendor's draft invoice");
    return done;
  } catch (error) {
    logger.error({ err: error, productId }, "product vendor change: auto-release of invoice lines failed (use «أخطاء وتصحيحات» -> ترحيل للصانع الحالي)");
    return [];
  }
};
