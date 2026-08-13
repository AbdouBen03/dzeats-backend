import { HttpError } from "./httpError.js";

// First row of a query result, or an HTTP error when nothing matched.
export const requireRow = (result, message, status = 404) => {
  if (result.rows.length === 0) throw new HttpError(status, message);
  return result.rows[0];
};

// URL of a file uploaded through the Cloudinary multer storage.
export const uploadedFileUrl = (req) => (req.file ? req.file.path : null);
