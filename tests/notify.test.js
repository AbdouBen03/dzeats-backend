import { jest } from "@jest/globals";
import { rows } from "./helpers.js";

const query = jest.fn();
const send = jest.fn();
jest.unstable_mockModule("../config/db.js", () => ({
  default: { query },
}));
jest.unstable_mockModule("../config/firebase.js", () => ({
  default: { messaging: () => ({ send }) },
}));

const { sendNotification, sendNotificationToRole } = await import(
  "../utils/notify.js"
);

describe("sendNotification", () => {
  beforeEach(() => {
    query.mockReset();
    send.mockReset();
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("sends an FCM message to the user's stored token", async () => {
    query.mockResolvedValue(rows({ fcm_token: "token-1" }));

    await sendNotification(3, "Title", "Body", { order_id: "9" });

    expect(query).toHaveBeenCalledWith(expect.stringContaining("fcm_token"), [3]);
    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0][0];
    expect(message.token).toBe("token-1");
    expect(message.notification).toEqual({ title: "Title", body: "Body" });
    expect(message.data).toEqual({
      order_id: "9",
      click_action: "FLUTTER_NOTIFICATION_CLICK",
    });
  });

  it("does nothing when the user has no token", async () => {
    query.mockResolvedValue(rows());

    await sendNotification(3, "Title", "Body");

    expect(send).not.toHaveBeenCalled();
  });

  it("swallows send failures instead of throwing", async () => {
    query.mockResolvedValue(rows({ fcm_token: "token-1" }));
    send.mockRejectedValue(new Error("fcm down"));

    await expect(sendNotification(3, "Title", "Body")).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      "NOTIFICATION ERROR:",
      "fcm down"
    );
  });
});

describe("sendNotificationToRole", () => {
  beforeEach(() => {
    query.mockReset();
    send.mockReset();
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("fans out one notification per user with that role", async () => {
    query
      .mockResolvedValueOnce(rows({ id: 1 }, { id: 2 }))
      .mockResolvedValue(rows({ fcm_token: "t" }));

    await sendNotificationToRole("driver", "Title", "Body");

    expect(query.mock.calls[0][1]).toEqual(["driver"]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("swallows lookup failures", async () => {
    query.mockRejectedValue(new Error("db down"));

    await expect(
      sendNotificationToRole("driver", "Title", "Body")
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      "ROLE NOTIFICATION ERROR:",
      "db down"
    );
    expect(send).not.toHaveBeenCalled();
  });
});
