import { calculateFineForRule, type FineOrder, type FineRule } from "./fine-calculation";

const rule: FineRule = {
  id: 1, trigger: "delivery_delay", amountType: "percent", amount: 1,
  frequency: "daily", basis: "subtotal", graceHours: 24, maxAmount: 250,
  effectiveFrom: "2026-10-01T00:00:00.000Z", active: true,
};
const order: FineOrder = {
  status: 2, orderDate: "2026-10-02T00:00:00.000Z",
  expectedDeliveryDate: "2026-10-10T00:00:00.000Z", deliveryDate: null,
  subTotalPrice: 10000, totalPrice: 12000, shippingFees: 0, totalCost: 7000,
};

describe("dynamic fine rules", () => {
  it("applies grace hours, daily rate and cap", () => {
    expect(calculateFineForRule(rule, order, new Date("2026-10-14T01:00:00.000Z"))).toBe(250);
  });
  it("does not charge before grace expires or before effective date", () => {
    expect(calculateFineForRule(rule, order, new Date("2026-10-10T23:00:00.000Z"))).toBe(0);
    expect(calculateFineForRule({ ...rule, effectiveFrom: "2026-10-15T00:00:00.000Z" }, order, new Date("2026-10-14T00:00:00.000Z"))).toBe(0);
  });
  it("supports a fixed one-time rule", () => {
    expect(calculateFineForRule({ ...rule, amountType: "fixed", amount: 500, frequency: "once", maxAmount: null }, order, new Date("2026-10-14T00:00:00.000Z"))).toBe(500);
  });
  it("freezes a late warehouse receipt at the actual receiving date", () => {
    const received = { ...order, status: 8, shippingReceiveDate: "2026-10-12T00:00:00.000Z" };
    expect(calculateFineForRule(rule, received, new Date("2026-10-16T00:00:00.000Z"))).toBe(100);
  });
});

describe("profitMargin (the «commission» basis)", () => {
  const { profitMargin } = require("./fine-calculation");
  it("is price + shipping − cost, as on the order screen", () => {
    expect(profitMargin({ subTotalPrice: 11999, shippingFees: 750, totalCost: 7500 })).toBe(5249);
  });
  it("accepts numeric strings from the database and a missing shipping fee", () => {
    expect(profitMargin({ subTotalPrice: "7636.00", shippingFees: null, totalCost: "4000" })).toBe(3636);
  });
  it("never goes below zero", () => {
    expect(profitMargin({ subTotalPrice: 1000, shippingFees: 0, totalCost: 7000 })).toBe(0);
  });
});
