import { randomUUID } from "crypto";

// Error with an HTTP status attached, for failures that should reach the client
// with a specific code instead of a generic 500.
export class ApiError extends Error {
  constructor(status, message, { code, cause } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (cause) this.cause = cause;
  }
}

// Postgres SQLSTATE codes that mean "the request was bad", not "we broke".
const PG_STATUS = {
  "23505": [409, "Duplicate value: this record already exists"],
  "23503": [409, "Related record is missing or still referenced"],
  "23502": [400, "A required field is missing"],
  "23514": [400, "A field value is not allowed"],
  "22P02": [400, "A field has an invalid value"],
  "22003": [400, "A numeric value is out of range"],
  "22007": [400, "A date/time value is invalid"],
};

const classify = (err) => {
  if (err instanceof ApiError) {
    return { status: err.status, message: err.message, code: err.code };
  }

  // express.json() / body parsing
  if (err.type === "entity.parse.failed") {
    return { status: 400, message: "Invalid JSON body", code: err.type };
  }
  if (err.type === "entity.too.large") {
    return { status: 413, message: "Request body is too large", code: err.type };
  }

  // multer (file uploads)
  if (err.name === "MulterError") {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return { status, message: `Upload failed: ${err.message}`, code: err.code };
  }

  if (err.name === "TokenExpiredError") {
    return { status: 401, message: "Token expired", code: err.name };
  }
  if (err.name === "JsonWebTokenError") {
    return { status: 401, message: "Invalid token", code: err.name };
  }

  if (typeof err.code === "string" && PG_STATUS[err.code]) {
    const [status, message] = PG_STATUS[err.code];
    return { status, message, code: err.code };
  }

  const status = err.status || err.statusCode;
  if (status >= 400 && status < 500) {
    return { status, message: err.message, code: err.code };
  }

  return {
    status: 500,
    message: "Internal server error",
    code: err.code,
  };
};

export const notFoundHandler = (req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
};

// Single place where every failure is logged with context and turned into a
// consistent JSON body. Internal details (driver messages, stacks) stay in the
// logs unless the process is explicitly running outside production.
export const errorHandler = (err, req, res, next) => {
  const requestId = randomUUID();
  const { status, message, code } = classify(err);

  const context = [
    `[${requestId}]`,
    `${req.method} ${req.originalUrl}`,
    `-> ${status}`,
    req.user?.id ? `user=${req.user.id}` : null,
    code ? `code=${code}` : null,
  ]
    .filter(Boolean)
    .join(" ");

  if (status >= 500) {
    console.error(`ERROR ${context}`, err);
  } else {
    console.warn(`WARN ${context}: ${err.message}`);
  }

  // Once a response has started streaming we can only abort the connection;
  // trying to send another body would throw inside the error middleware.
  if (res.headersSent) {
    return next(err);
  }

  const body = { error: message, request_id: requestId };
  if (code && status < 500) body.code = code;
  if (status >= 500 && process.env.NODE_ENV !== "production") {
    body.detail = err.message;
  }

  res.status(status).json(body);
};

// Crashes that escape request handling: log them with the reason instead of
// letting Node print a bare warning (or exit silently) and losing the cause.
export const installProcessErrorHandlers = () => {
  process.on("unhandledRejection", (reason) => {
    console.error("UNHANDLED REJECTION:", reason);
  });

  process.on("uncaughtException", (err) => {
    console.error("UNCAUGHT EXCEPTION — shutting down:", err);
    process.exit(1);
  });
};
