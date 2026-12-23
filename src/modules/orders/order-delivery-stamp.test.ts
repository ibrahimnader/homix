import { shouldStampDeliveryDate } from "./order-delivery-stamp";

describe("shouldStampDeliveryDate", () => {
  it("stamps when the order becomes delivered and has no date", () => {
    expect(shouldStampDeliveryDate({ previousStatus: 8, nextStatus: 5 })).toBe(true);
    expect(shouldStampDeliveryDate({ previousStatus: 2, nextStatus: "5", payloadDeliveryDate: null, storedDeliveryDate: null })).toBe(true);
  });

  it("never stamps an order that was already delivered (re-saving an old delivered order)", () => {
    expect(shouldStampDeliveryDate({ previousStatus: 5, nextStatus: 5 })).toBe(false);
    expect(shouldStampDeliveryDate({ previousStatus: "5", nextStatus: 5, storedDeliveryDate: null })).toBe(false);
  });

  it("keeps a date that was sent or already stored", () => {
    expect(shouldStampDeliveryDate({ previousStatus: 8, nextStatus: 5, payloadDeliveryDate: "2026-12-01" })).toBe(false);
    expect(shouldStampDeliveryDate({ previousStatus: 8, nextStatus: 5, storedDeliveryDate: new Date() })).toBe(false);
  });

  it("only applies to the delivered status", () => {
    expect(shouldStampDeliveryDate({ previousStatus: 2, nextStatus: 8 })).toBe(false);
  });
});

import { normalizeOrderMutationPayload } from "./order.helpers";

describe("normalizeOrderMutationPayload and the delivery date", () => {
  it("re-saving an already delivered order without a date does not give it today's date", () => {
    const payload = normalizeOrderMutationPayload({ status: 5, paymentStatus: 2 }, { status: 5, deliveryDate: null, deliveryBy: 2 });
    expect(payload.deliveryDate).toBeUndefined();
  });

  it("an order that becomes delivered is stamped", () => {
    const payload = normalizeOrderMutationPayload({ status: 5 }, { status: 8, deliveryDate: null, deliveryBy: 1 });
    expect(typeof payload.deliveryDate).toBe("string");
  });

  it("a delivery date that was sent is kept", () => {
    const payload = normalizeOrderMutationPayload({ status: 5, deliveryDate: "2026-12-01T10:00:00.000Z" }, { status: 8, deliveryBy: 1 });
    expect(payload.deliveryDate).toBe("2026-12-01T10:00:00.000Z");
  });
});
