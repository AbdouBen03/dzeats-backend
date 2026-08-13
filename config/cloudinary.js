import { v2 as cloudinary } from "cloudinary";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import multer from "multer";
import dotenv from "dotenv";
dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const ALLOWED_FORMATS = ["jpg", "jpeg", "png", "webp"];

// Multer middleware storing uploads in a Cloudinary folder with the given
// transformation, e.g. createUploader("dzeats/menu", [{ width: 500, ... }]).
export const createUploader = (folder, transformation) =>
  multer({
    storage: new CloudinaryStorage({
      cloudinary,
      params: { folder, allowed_formats: ALLOWED_FORMATS, transformation },
    }),
  });

// Menu item photos: square thumbnails.
export const upload = createUploader("dzeats/menu", [
  { width: 500, height: 500, crop: "fill" },
]);

export default cloudinary;
