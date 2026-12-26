import { keepsSourcePendingForReason, reassignmentCandidateReason, sameReassignmentItem } from "./reassignment.logic";

const source = [{ productId: 17, sku: "CHAIR-BLUE", quantity: 2 }];
describe("shipment reassignment matching", () => {
  it("accepts only the same product, SKU and quantity", () => {
    expect(sameReassignmentItem(source, [{ ...source[0]! }])).toBe(true);
    expect(sameReassignmentItem(source, [{ ...source[0]!, productId: 18 }])).toBe(false);
    expect(sameReassignmentItem(source, [{ ...source[0]!, sku: "CHAIR-RED" }])).toBe(false);
    expect(sameReassignmentItem(source, [{ ...source[0]!, quantity: 1 }])).toBe(false);
    expect(sameReassignmentItem(source, [])).toBe(false);
  });
});

describe("shipment reassignment source status", () => {
  it("keeps the source pending only when the selected status says the customer still needs it", () => {
    expect(keepsSourcePendingForReason("إعادة تخصيص - العميل لسه محتاج الطلب")).toBe(true);
    expect(keepsSourcePendingForReason("ملغي - لا يوجد رد")).toBe(false);
  });
});

describe("reassignment candidate eligibility", () => {
  const base = { targetIsFinal: false, alreadyReassigned: false, sourceLines: source, targetLines: [{ ...source[0]! }] };
  it("returns null for a matching, open, unreassigned target", () => {
    expect(reassignmentCandidateReason(base)).toBeNull();
  });
  it("reports why a target is rejected, in POST check order", () => {
    expect(reassignmentCandidateReason({ ...base, targetIsFinal: true, alreadyReassigned: true })).toBe("final_status");
    expect(reassignmentCandidateReason({ ...base, alreadyReassigned: true })).toBe("already_reassigned");
    expect(reassignmentCandidateReason({ ...base, targetLines: [{ ...source[0]!, quantity: 9 }] })).toBe("item_mismatch");
  });
});

describe("sameReassignmentItem with a duplicated catalogue product", () => {
  const source = [{ productId: 264943, sku: "1039@WOD19", quantity: 1, vendorId: 193202 }];

  it("accepts the same SKU, quantity and vendor even when the product row is a duplicate (different productId)", () => {
    expect(sameReassignmentItem(source, [{ productId: 266012, sku: "1039@WOD19", quantity: 1, vendorId: 193202 }])).toBe(true);
  });

  it("still refuses a different SKU, quantity or vendor", () => {
    expect(sameReassignmentItem(source, [{ productId: 266012, sku: "1019@WOD11", quantity: 1, vendorId: 193202 }])).toBe(false);
    expect(sameReassignmentItem(source, [{ productId: 266012, sku: "1039@WOD19", quantity: 2, vendorId: 193202 }])).toBe(false);
    expect(sameReassignmentItem(source, [{ productId: 266012, sku: "1039@WOD19", quantity: 1, vendorId: 999 }])).toBe(false);
  });

  it("does not trust a blank SKU or an unknown vendor to bridge two different product rows", () => {
    expect(sameReassignmentItem([{ productId: 1, sku: "", quantity: 1, vendorId: 5 }], [{ productId: 2, sku: "", quantity: 1, vendorId: 5 }])).toBe(false);
    expect(sameReassignmentItem([{ productId: 1, sku: "A", quantity: 1, vendorId: null }], [{ productId: 2, sku: "A", quantity: 1, vendorId: null }])).toBe(false);
  });

  it("makes the candidate eligible, so the picker no longer shows the red mismatch for it", () => {
    expect(reassignmentCandidateReason({ targetIsFinal: false, alreadyReassigned: false, sourceLines: source, targetLines: [{ productId: 266012, sku: "1039@WOD19", quantity: 1, vendorId: 193202 }] })).toBeNull();
  });
});
