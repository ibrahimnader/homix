import { QueryTypes, type Transaction } from "sequelize";

import { sequelize } from "../../infrastructure/database";
import { refuseVendorChangeOnLocks, type NonDraftInvoiceLock } from "./invoice.order-lock.logic";

export * from "./invoice.order-lock.logic";

/** DB half of the vendor-change guard; same lookup style as the order-regression-guard (`lookupInvoiceLockedOrders`). */
/** Counted (included/frozen) lines of `orderIds` on reviewed/frozen/transferred invoices. One indexed query (lines.orderId). */
export const findNonDraftInvoiceLocks = async (orderIds: number[], transaction?: Transaction): Promise<NonDraftInvoiceLock[]> => {
  const ids = [...new Set(orderIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return [];
  const rows = await sequelize.query(
    `SELECT l."orderId" AS "orderId", i.id AS "invoiceId", i.code AS "invoiceCode", i."vendorId" AS "invoiceVendorId", i.status AS status
     FROM financial_invoice_lines l JOIN financial_invoices i ON i.id = l."invoiceId"
     WHERE l."orderId" IN (:ids) AND l.state IN ('included', 'frozen') AND i.status IN ('reviewed', 'frozen', 'transferred')
     ORDER BY l."orderId", i.id`,
    { replacements: { ids }, type: QueryTypes.SELECT, ...(transaction ? { transaction } : {}) },
  ) as Array<{ invoiceCode: string | null; invoiceId: number | string; invoiceVendorId: number | string; orderId: number | string; status: string }>;
  return rows.map((row) => ({
    invoiceCode: row.invoiceCode ?? null, invoiceId: Number(row.invoiceId), invoiceVendorId: Number(row.invoiceVendorId),
    orderId: Number(row.orderId), status: String(row.status),
  }));
};

/** Must run BEFORE the first write so a refusal leaves nothing behind. */
export const assertNoNonDraftInvoiceLocks = async (
  orderIds: number[],
  options: { newVendorId?: number | null; transaction?: Transaction } = {},
): Promise<void> => refuseVendorChangeOnLocks(await findNonDraftInvoiceLocks(orderIds, options.transaction), options.newVendorId);

/**
 * Product re-pointed to another vendor: the locked lines that would be affected are those of orders whose FIRST live line is
 * this product (the report's vendor rule) and whose invoice belongs to a different vendor than `newVendorId`.
 */
export const findNonDraftInvoiceLocksForProduct = async (productId: number, newVendorId: number): Promise<NonDraftInvoiceLock[]> => {
  const rows = await sequelize.query(
    `SELECT l."orderId" AS "orderId", i.id AS "invoiceId", i.code AS "invoiceCode", i."vendorId" AS "invoiceVendorId", i.status AS status
     FROM "orderLines" first_line
     JOIN financial_invoice_lines l ON l."orderId" = first_line."orderId" AND l.state IN ('included', 'frozen')
     JOIN financial_invoices i ON i.id = l."invoiceId" AND i.status IN ('reviewed', 'frozen', 'transferred') AND i."vendorId" <> :newVendorId
     WHERE first_line."productId" = :productId AND first_line."deletedAt" IS NULL
       AND first_line.id = (SELECT MIN(x.id) FROM "orderLines" x WHERE x."orderId" = first_line."orderId" AND x."deletedAt" IS NULL)
     ORDER BY l."orderId", i.id LIMIT 50`,
    { replacements: { newVendorId, productId }, type: QueryTypes.SELECT },
  ) as Array<{ invoiceCode: string | null; invoiceId: number | string; invoiceVendorId: number | string; orderId: number | string; status: string }>;
  return rows.map((row) => ({
    invoiceCode: row.invoiceCode ?? null, invoiceId: Number(row.invoiceId), invoiceVendorId: Number(row.invoiceVendorId),
    orderId: Number(row.orderId), status: String(row.status),
  }));
};
