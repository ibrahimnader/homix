export type ReassignmentLine = { productId: number; sku: string | null; quantity: number; vendorId?: number | null };
export const CUSTOMER_STILL_NEEDS_REASON = "إعادة تخصيص - العميل لسه محتاج الطلب";
export const keepsSourcePendingForReason = (reason: string): boolean => reason.trim() === CUSTOMER_STILL_NEEDS_REASON;

/**
 * The same item: one line each, same quantity, same SKU, and the same product — or the same SKU from the same vendor.
 * The catalogue can hold two product rows for one item (a re-import gives it a new id, same title/SKU/vendor), and a
 * reassignment between two orders of that item must not be refused because their `productId`s differ.
 */
export const sameReassignmentItem = (
  source: ReassignmentLine[], target: ReassignmentLine[],
): boolean => {
  if (source.length !== 1 || target.length !== 1) return false;
  const from = source[0]!;
  const to = target[0]!;
  const sku = String(from.sku ?? "").trim();
  if (sku !== String(to.sku ?? "").trim() || Number(from.quantity) !== Number(to.quantity)) return false;
  if (Number(from.productId) === Number(to.productId)) return true;
  return sku !== "" && from.vendorId != null && to.vendorId != null && Number(from.vendorId) === Number(to.vendorId);
};

export type ReassignmentCandidateReason = "final_status" | "already_reassigned" | "item_mismatch";
export const REASSIGNMENT_CANDIDATE_REASON_LABELS: Record<ReassignmentCandidateReason, string> = {
  final_status: "الطلب منتهي (ملغي/مسلّم/مسترجع)",
  already_reassigned: "الطلب سبق إعادة تخصيصه",
  item_mismatch: "المنتج أو SKU أو الكمية لا تطابق الطلب الأصلي",
};

/** Mirrors the POST eligibility checks for one candidate target; null means eligible. */
export const reassignmentCandidateReason = (input: {
  targetIsFinal: boolean;
  alreadyReassigned: boolean;
  sourceLines: ReassignmentLine[];
  targetLines: ReassignmentLine[];
}): ReassignmentCandidateReason | null => {
  if (input.targetIsFinal) return "final_status";
  if (input.alreadyReassigned) return "already_reassigned";
  if (!sameReassignmentItem(input.sourceLines, input.targetLines)) return "item_mismatch";
  return null;
};
