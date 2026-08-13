import { jest } from "@jest/globals";

// Minimal Express req/res doubles: `res` records the status/payload so tests can
// assert on what the handler answered.
export const mockRes = () => {
  const res = {
    statusCode: 200,
    body: undefined,
    status: jest.fn(function (code) {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn(function (payload) {
      res.body = payload;
      return res;
    }),
    send: jest.fn(function (payload) {
      res.body = payload;
      return res;
    }),
  };
  return res;
};

export const mockReq = ({ body = {}, params = {}, user, headers = {} } = {}) => ({
  body,
  params,
  user,
  headers,
});

// Query result shaped like node-postgres returns.
export const rows = (...r) => ({ rows: r, rowCount: r.length });
