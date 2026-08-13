import { jest } from "@jest/globals";
import { mockReq, mockRes, rows } from "./helpers.js";

const query = jest.fn();
const sendNotification = jest.fn();
const sendNotificationToRole = jest.fn();

jest.unstable_mockModule("../config/db.js", () => ({ default: { query } }));
jest.unstable_mockModule("../utils/notify.js", () => ({
  sendNotification,
  sendNotificationToRole,
}));

const {
  createOrder,
  getOrders,
  updateOrderStatus,
  assignDriver,
  getAvailableOrdersForDrivers,
  driverAcceptOrder,
  markAsDelivered,
  confirmOrder,
  cancelOrder,
  customerCancelOrder,
  driverCancelOrder,
  getMyDriverOrders,
  getMyCustomerOrders,
  getOrderItems,
  getRestaurantOrders,
  driverPickup,
  updateDriverLocation,
  getDriverLocation,
  getDriverEarnings,
  getMyPoints,
} = await import("../controllers/orderController.js");

const thisMonth = () => new Date().toISOString().slice(0, 7);

beforeEach(() => {
  query.mockReset();
  sendNotification.mockReset();
  sendNotificationToRole.mockReset();
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("createOrder", () => {
  const openRestaurant = {
    id: 9,
    is_open: true,
    min_order: 500,
    delivery_time_min: 20,
    delivery_time_max: 20,
  };

  const req = (body = {}) =>
    mockReq({
      user: { id: 4 },
      body: {
        restaurant_id: 9,
        items: [{ id: 1, name: "Pizza", quantity: 2, price: "450" }],
        total: 900,
        delivery_address: "Str 1",
        delivery_fee: 200,
        ...body,
      },
    });

  it("inserts the order, its items, loyalty points and notifies the owner", async () => {
    query
      .mockResolvedValueOnce(rows(openRestaurant)) // restaurant
      .mockResolvedValueOnce(rows({ id: 20 })) // insert order
      .mockResolvedValueOnce(rows()) // insert item
      .mockResolvedValueOnce(rows()) // loyalty points
      .mockResolvedValueOnce(rows({ id: 3 })); // owner lookup
    const res = mockRes();

    await createOrder(req(), res);

    expect(query.mock.calls[1][1]).toEqual([
      4, 9, 900, "Str 1", 200, null, 0, null, null, null,
    ]);
    expect(query.mock.calls[2][1]).toEqual([20, 1, "Pizza", 2, 450, null]);
    expect(query.mock.calls[3][1]).toEqual([90, 4]);
    expect(sendNotification).toHaveBeenCalledWith(
      3,
      "New Order 🍕",
      "New order #20 → 900 DA",
      { type: "new_order", order_id: "20" }
    );
    expect(res.body).toEqual({
      message: "Order created 🎉",
      order_id: 20,
      estimated_minutes: 20,
      points_earned: 90,
    });
  });

  it("bumps the promo code usage and stores the coordinates", async () => {
    query
      .mockResolvedValueOnce(rows(openRestaurant))
      .mockResolvedValueOnce(rows()) // promo usage
      .mockResolvedValueOnce(rows({ id: 20 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await createOrder(
      req({
        promo_code: "save10",
        discount: 90,
        delivery_latitude: "36.75",
        delivery_longitude: "3.06",
        scheduled_at: "2026-08-14T18:00:00Z",
      }),
      res
    );

    expect(query.mock.calls[1][1]).toEqual(["SAVE10"]);
    expect(query.mock.calls[2][1]).toEqual([
      4,
      9,
      900,
      "Str 1",
      200,
      "save10",
      90,
      "2026-08-14T18:00:00Z",
      36.75,
      3.06,
    ]);
  });

  it("nets redeemed points off the earned ones", async () => {
    query
      .mockResolvedValueOnce(rows(openRestaurant))
      .mockResolvedValueOnce(rows({ loyalty_points: 100 })) // balance check
      .mockResolvedValueOnce(rows({ id: 20 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await createOrder(req({ redeem_points: 50 }), res);

    expect(query.mock.calls[4][1]).toEqual([40, 4]);
    expect(res.body.points_earned).toBe(90);
  });

  it("rejects a redemption the customer cannot afford", async () => {
    query
      .mockResolvedValueOnce(rows(openRestaurant))
      .mockResolvedValueOnce(rows({ loyalty_points: 10 }));
    const res = mockRes();

    await createOrder(req({ redeem_points: 50 }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Not enough points" });
  });

  it("skips the loyalty update when the net change is zero", async () => {
    query
      .mockResolvedValueOnce(rows(openRestaurant))
      .mockResolvedValueOnce(rows({ loyalty_points: 500 }))
      .mockResolvedValueOnce(rows({ id: 20 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows()); // owner lookup
    const res = mockRes();

    await createOrder(req({ redeem_points: 90 }), res);

    expect(
      query.mock.calls.some((c) => c[0].includes("SET loyalty_points"))
    ).toBe(false);
    expect(res.body.order_id).toBe(20);
  });

  it("does not notify when the owner has no fcm token", async () => {
    query
      .mockResolvedValueOnce(rows(openRestaurant))
      .mockResolvedValueOnce(rows({ id: 20 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows()); // no owner row
    const res = mockRes();

    await createOrder(req(), res);

    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("404s for an unknown restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await createOrder(req(), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "Restaurant not found" });
  });

  it("rejects an order for a closed restaurant", async () => {
    query.mockResolvedValueOnce(rows({ ...openRestaurant, is_open: false }));
    const res = mockRes();

    await createOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Restaurant is currently closed" });
  });

  it("rejects an order below the restaurant minimum", async () => {
    query.mockResolvedValueOnce(rows({ ...openRestaurant, min_order: 2000 }));
    const res = mockRes();

    await createOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Minimum order is 2000 DA" });
  });

  it("falls back to the default delivery window when the restaurant has none", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    query
      .mockResolvedValueOnce(rows({ id: 9, is_open: true }))
      .mockResolvedValueOnce(rows({ id: 20 }))
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows())
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await createOrder(req(), res);

    expect(res.body.estimated_minutes).toBe(20);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await createOrder(req(), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("plain list endpoints", () => {
  it.each([
    ["getOrders", getOrders, mockReq()],
    ["getAvailableOrdersForDrivers", getAvailableOrdersForDrivers, mockReq()],
    ["getMyDriverOrders", getMyDriverOrders, mockReq({ user: { id: 5 } })],
    ["getMyCustomerOrders", getMyCustomerOrders, mockReq({ user: { id: 4 } })],
    ["getOrderItems", getOrderItems, mockReq({ params: { id: "20" } })],
  ])("%s returns the rows", async (_name, handler, req) => {
    query.mockResolvedValue(rows({ id: 20 }));
    const res = mockRes();

    await handler(req, res);

    expect(res.body).toEqual([{ id: 20 }]);
  });

  it.each([
    ["getOrders", getOrders, mockReq()],
    ["getAvailableOrdersForDrivers", getAvailableOrdersForDrivers, mockReq()],
    ["getMyDriverOrders", getMyDriverOrders, mockReq({ user: { id: 5 } })],
    ["getMyCustomerOrders", getMyCustomerOrders, mockReq({ user: { id: 4 } })],
    ["getOrderItems", getOrderItems, mockReq({ params: { id: "20" } })],
  ])("%s answers 500 on failure", async (_name, handler, req) => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await handler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "db down" });
  });
});

describe("updateOrderStatus", () => {
  it("updates the status", async () => {
    query.mockResolvedValue(rows({ id: 20, status: "confirmed" }));
    const res = mockRes();

    await updateOrderStatus(
      mockReq({ params: { id: "20" }, body: { status: "confirmed" } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual(["confirmed", "20"]);
    expect(res.body.message).toBe("Order status updated");
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await updateOrderStatus(mockReq({ params: { id: "20" }, body: {} }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateOrderStatus(mockReq({ params: { id: "20" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("assignDriver", () => {
  it("assigns the driver", async () => {
    query.mockResolvedValue(rows({ id: 20, driver_id: 5 }));
    const res = mockRes();

    await assignDriver(
      mockReq({ params: { id: "20" }, body: { driver_id: 5 } }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([5, "20"]);
    expect(res.body.message).toBe("Driver assigned");
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await assignDriver(mockReq({ params: { id: "20" }, body: {} }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await assignDriver(mockReq({ params: { id: "20" }, body: {} }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("driverAcceptOrder", () => {
  const req = () => mockReq({ user: { id: 5 }, params: { id: "20" } });

  it("charges the base fee to the restaurant when delivery was free", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, restaurant_id: 9, delivery_fee: 0 }))
      .mockResolvedValueOnce(rows({ latitude: null, longitude: null }))
      .mockResolvedValueOnce(rows({ month_points: 0, points_month: null }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(query.mock.calls[3][1]).toEqual([5, "20", 100, "restaurant"]);
    expect(sendNotification).toHaveBeenCalledWith(
      4,
      "Order Accepted 🚗",
      "A driver is on the way to deliver your order!",
      { type: "order_on_the_way", order_id: "20" }
    );
    expect(res.body.message).toBe("Order accepted by driver");
  });

  it("prices the distance and funds the fee from the customer", async () => {
    query
      .mockResolvedValueOnce(
        rows({
          id: 20,
          restaurant_id: 9,
          delivery_fee: 200,
          delivery_latitude: 36.8,
          delivery_longitude: 3.1,
        })
      )
      .mockResolvedValueOnce(rows({ latitude: 36.75, longitude: 3.06 }))
      .mockResolvedValueOnce(rows({ month_points: 0, points_month: null }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(query.mock.calls[3][1]).toEqual([5, "20", 230, "customer"]);
  });

  it("applies the driver's monthly level bonus", async () => {
    query
      .mockResolvedValueOnce(
        rows({
          id: 20,
          restaurant_id: 9,
          delivery_fee: 200,
          delivery_latitude: 36.8,
          delivery_longitude: 3.1,
        })
      )
      .mockResolvedValueOnce(rows({ latitude: 36.75, longitude: 3.06 }))
      .mockResolvedValueOnce(rows({ month_points: 500, points_month: thisMonth() }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(query.mock.calls[3][1][2]).toBe(250);
  });

  it("ignores stale monthly points from a previous month", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, restaurant_id: 9, delivery_fee: 0 }))
      .mockResolvedValueOnce(rows({ latitude: null, longitude: null }))
      .mockResolvedValueOnce(rows({ month_points: 5000, points_month: "2020-01" }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(query.mock.calls[3][1][2]).toBe(100);
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "Order not found" });
  });

  it("400s when another driver already took the order", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, restaurant_id: 9, delivery_fee: 0 }))
      .mockResolvedValueOnce(rows({ latitude: null, longitude: null }))
      .mockResolvedValueOnce(rows({ month_points: 0, points_month: null }))
      .mockResolvedValueOnce(rows()); // conditional update matched nothing
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Order already taken or not found" });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await driverAcceptOrder(req(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("markAsDelivered", () => {
  it("awards monthly points to customer, driver and owner then notifies", async () => {
    query
      .mockResolvedValueOnce(
        rows({ id: 20, user_id: 4, driver_id: 5, restaurant_id: 9, total: "900" })
      )
      .mockResolvedValueOnce(rows()) // customer points
      .mockResolvedValueOnce(rows()) // driver points
      .mockResolvedValueOnce(rows({ owner_id: 3 })) // owner lookup
      .mockResolvedValueOnce(rows()); // owner points
    const res = mockRes();

    await markAsDelivered(mockReq({ params: { id: "20" } }), res);

    expect(query.mock.calls[1][1]).toEqual([4, thisMonth(), 90]);
    expect(query.mock.calls[2][1]).toEqual([5, thisMonth(), 10]);
    expect(query.mock.calls[4][1]).toEqual([3, thisMonth(), 5]);
    expect(sendNotification).toHaveBeenCalledWith(
      4,
      "Order Delivered ✅",
      "Your order has been delivered. Enjoy your meal! 🍽",
      { type: "order_delivered", order_id: "20" }
    );
  });

  it("still delivers when awarding points fails", async () => {
    query
      .mockResolvedValueOnce(
        rows({ id: 20, user_id: 4, driver_id: null, restaurant_id: 9, total: "900" })
      )
      .mockRejectedValueOnce(new Error("points table missing"));
    const res = mockRes();

    await markAsDelivered(mockReq({ params: { id: "20" } }), res);

    expect(res.body.message).toBe("Order delivered");
    expect(sendNotification).toHaveBeenCalled();
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await markAsDelivered(mockReq({ params: { id: "20" } }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await markAsDelivered(mockReq({ params: { id: "20" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("confirmOrder", () => {
  const req = () => mockReq({ user: { id: 3 }, params: { id: "20" } });

  it("confirms a pending order and notifies drivers and the customer", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9 }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));
    const res = mockRes();

    await confirmOrder(req(), res);

    expect(query.mock.calls[1][1]).toEqual(["20", 9]);
    expect(sendNotificationToRole).toHaveBeenCalledWith(
      "driver",
      "Order Ready 🍽",
      "Order #20 is confirmed and ready for pickup!",
      { type: "order_confirmed", order_id: "20" }
    );
    expect(sendNotification).toHaveBeenCalledWith(
      4,
      "Order Confirmed ✅",
      "Your order has been confirmed by the restaurant!",
      { type: "order_confirmed", order_id: "20" }
    );
  });

  it("403s when the user owns no restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await confirmOrder(req(), res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "Not your restaurant" });
  });

  it("400s when the order is not pending anymore", async () => {
    query.mockResolvedValueOnce(rows({ id: 9 })).mockResolvedValueOnce(rows());
    const res = mockRes();

    await confirmOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Order not found or already confirmed" });
    expect(sendNotificationToRole).not.toHaveBeenCalled();
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await confirmOrder(req(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("cancelOrder", () => {
  const req = (body = {}) =>
    mockReq({ user: { id: 3 }, params: { id: "20" }, body });

  it("cancels with the given reason and notifies the customer", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9 }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));
    const res = mockRes();

    await cancelOrder(req({ reason: "Out of dough" }), res);

    expect(query.mock.calls[1][1]).toEqual(["Out of dough", "20", 9]);
    expect(sendNotification.mock.calls[0][2]).toContain("Out of dough");
  });

  it("falls back to a default reason", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9 }))
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }));

    await cancelOrder(req(), mockRes());

    expect(query.mock.calls[1][1][0]).toBe("Restaurant unavailable");
  });

  it("403s when the user owns no restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await cancelOrder(req(), res);

    expect(res.statusCode).toBe(403);
  });

  it("400s when the order is no longer pending", async () => {
    query.mockResolvedValueOnce(rows({ id: 9 })).mockResolvedValueOnce(rows());
    const res = mockRes();

    await cancelOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Order not found or already processed" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await cancelOrder(req(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("customerCancelOrder", () => {
  const req = (body = {}) =>
    mockReq({ user: { id: 4 }, params: { id: "20" }, body });

  it("cancels the customer's own pending order and notifies the owner", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, restaurant_id: 9 }))
      .mockResolvedValueOnce(rows({ id: 3 }));
    const res = mockRes();

    await customerCancelOrder(req({ reason: "Changed my mind" }), res);

    expect(query.mock.calls[0][1]).toEqual(["Changed my mind", "20", 4]);
    expect(sendNotification.mock.calls[0][0]).toBe(3);
    expect(res.body.message).toBe("Order cancelled");
  });

  it("skips the notification when the owner has no token", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, restaurant_id: 9 }))
      .mockResolvedValueOnce(rows());
    const res = mockRes();

    await customerCancelOrder(req(), res);

    expect(query.mock.calls[0][1][0]).toBe("Customer cancelled");
    expect(sendNotification).not.toHaveBeenCalled();
    expect(res.body.message).toBe("Order cancelled");
  });

  it("400s when the order is already confirmed", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await customerCancelOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: "Cannot cancel — order already confirmed or not found",
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await customerCancelOrder(req(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("driverCancelOrder", () => {
  const req = (body = {}) =>
    mockReq({ user: { id: 5 }, params: { id: "20" }, body });

  it("puts the order back to confirmed and re-broadcasts it", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }))
      .mockResolvedValueOnce(rows({ id: 20, status: "confirmed", driver_id: null }));
    const res = mockRes();

    await driverCancelOrder(req({ reason: "Bike broke" }), res);

    expect(query.mock.calls[0][1]).toEqual(["20", 5]);
    expect(sendNotification.mock.calls[0][2]).toContain("Bike broke");
    expect(sendNotificationToRole).toHaveBeenCalledWith(
      "driver",
      "Order Available Again 🔔",
      "Order #20 is available for pickup!",
      { type: "order_confirmed", order_id: "20" }
    );
    expect(res.body.message).toBe(
      "Order cancelled by driver, back to available"
    );
  });

  it("falls back to a default reason", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 20, user_id: 4 }))
      .mockResolvedValueOnce(rows({ id: 20 }));

    await driverCancelOrder(req(), mockRes());

    expect(sendNotification.mock.calls[0][2]).toContain("Driver unavailable");
  });

  it("400s when the order is not the driver's active one", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await driverCancelOrder(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: "Cannot cancel — order not found or not yours",
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await driverCancelOrder(req(), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getRestaurantOrders", () => {
  it("returns the orders of the owner's restaurant", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 9 }))
      .mockResolvedValueOnce(rows({ id: 20 }));
    const res = mockRes();

    await getRestaurantOrders(mockReq({ user: { id: 3 } }), res);

    expect(query.mock.calls[1][1]).toEqual([9]);
    expect(res.body).toEqual([{ id: 20 }]);
  });

  it("404s when the owner has no restaurant", async () => {
    query.mockResolvedValueOnce(rows());
    const res = mockRes();

    await getRestaurantOrders(mockReq({ user: { id: 3 } }), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "No restaurant found" });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getRestaurantOrders(mockReq({ user: { id: 3 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("driverPickup", () => {
  it("flips picked_up for the assigned driver", async () => {
    query.mockResolvedValue(rows({ id: 20, picked_up: true }));
    const res = mockRes();

    await driverPickup(mockReq({ user: { id: 5 }, params: { id: "20" } }), res);

    expect(query.mock.calls[0][1]).toEqual(["20", 5]);
    expect(res.body.message).toBe("Picked up");
  });

  it("404s when the order is not the driver's", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await driverPickup(mockReq({ user: { id: 5 }, params: { id: "20" } }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await driverPickup(mockReq({ user: { id: 5 }, params: { id: "20" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("updateDriverLocation", () => {
  it("stores the coordinates for the driver's order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await updateDriverLocation(
      mockReq({
        user: { id: 5 },
        params: { id: "20" },
        body: { latitude: 36.75, longitude: 3.06 },
      }),
      res
    );

    expect(query.mock.calls[0][1]).toEqual([36.75, 3.06, "20", 5]);
    expect(res.body).toEqual({ success: true });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await updateDriverLocation(
      mockReq({ user: { id: 5 }, params: { id: "20" }, body: {} }),
      res
    );

    expect(res.statusCode).toBe(500);
  });
});

describe("getDriverLocation", () => {
  it("returns the stored coordinates", async () => {
    query.mockResolvedValue(
      rows({ driver_latitude: 36.75, driver_longitude: 3.06 })
    );
    const res = mockRes();

    await getDriverLocation(mockReq({ params: { id: "20" } }), res);

    expect(res.body).toEqual({ latitude: 36.75, longitude: 3.06 });
  });

  it("reports unavailable when the driver has not reported a position", async () => {
    query.mockResolvedValue(
      rows({ driver_latitude: null, driver_longitude: null })
    );
    const res = mockRes();

    await getDriverLocation(mockReq({ params: { id: "20" } }), res);

    expect(res.body).toEqual({ available: false });
  });

  it("404s for an unknown order", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await getDriverLocation(mockReq({ params: { id: "20" } }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getDriverLocation(mockReq({ params: { id: "20" } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getDriverEarnings", () => {
  it("returns numeric totals plus the recent deliveries", async () => {
    query
      .mockResolvedValueOnce(
        rows({ total: "3600", this_month: "1200", deliveries: "12" })
      )
      .mockResolvedValueOnce(rows({ id: 20, driver_fee: "230" }));
    const res = mockRes();

    await getDriverEarnings(mockReq({ user: { id: 5 } }), res);

    expect(res.body).toEqual({
      total: 3600,
      this_month: 1200,
      deliveries: 12,
      recent: [{ id: 20, driver_fee: "230" }],
    });
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getDriverEarnings(mockReq({ user: { id: 5 } }), res);

    expect(res.statusCode).toBe(500);
  });
});

describe("getMyPoints", () => {
  it("returns this month's standing and the spendable balance", async () => {
    query.mockResolvedValue(
      rows({
        role: "customer",
        loyalty_points: "120",
        month_points: "300",
        points_month: thisMonth(),
      })
    );
    const res = mockRes();

    await getMyPoints(mockReq({ user: { id: 4 } }), res);

    expect(res.body).toEqual({
      role: "customer",
      loyalty_points: 120,
      month_points: 300,
    });
  });

  it("zeroes a stale month's standing", async () => {
    query.mockResolvedValue(
      rows({
        role: "driver",
        loyalty_points: null,
        month_points: "900",
        points_month: "2020-01",
      })
    );
    const res = mockRes();

    await getMyPoints(mockReq({ user: { id: 5 } }), res);

    expect(res.body).toEqual({
      role: "driver",
      loyalty_points: 0,
      month_points: 0,
    });
  });

  it("404s for an unknown user", async () => {
    query.mockResolvedValue(rows());
    const res = mockRes();

    await getMyPoints(mockReq({ user: { id: 4 } }), res);

    expect(res.statusCode).toBe(404);
  });

  it("answers 500 on failure", async () => {
    query.mockRejectedValue(new Error("db down"));
    const res = mockRes();

    await getMyPoints(mockReq({ user: { id: 4 } }), res);

    expect(res.statusCode).toBe(500);
  });
});
