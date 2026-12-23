const { ORDER_STATUS } = require("../../../config/constants") as { ORDER_STATUS: { DELIVERED: number } };

/**
 * `deliveryDate` is stamped with «now» only at the moment an order BECOMES delivered. Re-saving an order that was already delivered
 * (a bulk edit that re-sends its status, a payment or delivery-by change) must leave it alone: an old delivered order whose date was
 * never recorded would otherwise get today's date and land in the current invoice cycle.
 */
export const shouldStampDeliveryDate = ({
  previousStatus,
  nextStatus,
  payloadDeliveryDate,
  storedDeliveryDate,
}: {
  previousStatus: unknown;
  nextStatus: unknown;
  payloadDeliveryDate?: unknown;
  storedDeliveryDate?: unknown;
}): boolean =>
  Number(nextStatus) === ORDER_STATUS.DELIVERED
  && Number(previousStatus) !== ORDER_STATUS.DELIVERED
  && !payloadDeliveryDate
  && !storedDeliveryDate;
