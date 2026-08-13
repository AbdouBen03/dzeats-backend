import cloudinary, { createUploader } from "./cloudinary.js";

// Restaurant banners: wide 2:1 crop.
export const uploadRestaurant = createUploader("dzeats/restaurants", [
  { width: 800, height: 400, crop: "fill" },
]);

export default cloudinary;
