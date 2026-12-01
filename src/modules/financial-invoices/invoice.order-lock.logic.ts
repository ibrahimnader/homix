import { AppError } from "../../shared/errors";

/**
 * Pure half of the vendor-change guard (no DB import, so services and their tests can use it without a connection).
 * The financial report bills an order to the vendor of its FIRST order line's product, so anything that
 * changes that vendor (order edit with vendorId, a product re-pointed to another vendor) silently moves a counted invoice line
 * to the wrong vendor. While the line sits on a REVIEWED / FROZEN / TRANSFERRED invoice the change is refused (409, nothing
 * written); on a DRAFT invoice it is allowed and the errors check (`vendor_changed`) flags the line for removal.
 */
export const ORDER_VENDOR_LOCKED_CODE = "ORDER_ON_INVOICE_VENDOR_LOCKED";

export type NonDraftInvoiceLock = {
  invoiceCode: string | null;
  invoiceId: number;
  invoiceVendorId: number;
  orderId: number;
  status: string;
};

const STATUS_WORD: Record<string, string> = { frozen: "مجمدة", reviewed: "تمت المراجعة", transferred: "اتحوّلت" };

export const buildVendorChangeLockMessage = (locks: ReadonlyArray<NonDraftInvoiceLock>): string =>
  locks.map((lock) => {
    const code = lock.invoiceCode ?? `#${lock.invoiceId}`;
    const word = STATUS_WORD[lock.status] ?? lock.status;
    return lock.status === "transferred"
      ? `الطلب على الفاتورة ${code} (${word}) — الفاتورة اتحوّلت، سوّيها يدويًا قبل نقل الطلب لصانع تاني`
      : `الطلب على الفاتورة ${code} (${word}) — رجّع الفاتورة لمعلّقة أولاً`;
  }).join("\n");

/** Throws 409 when `found` has a lock. `newVendorId`, when known, lets a no-op change (same vendor as the invoice's) through. */
export const refuseVendorChangeOnLocks = (found: ReadonlyArray<NonDraftInvoiceLock>, newVendorId?: number | null): void => {
  const locks = newVendorId ? found.filter((lock) => lock.invoiceVendorId !== Number(newVendorId)) : found;
  if (locks.length === 0) return;
  throw new AppError(buildVendorChangeLockMessage(locks), 409, ORDER_VENDOR_LOCKED_CODE, { locks });
};
