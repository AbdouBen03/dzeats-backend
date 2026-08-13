import { createUploader } from "./cloudinary.js";

// Community food photos: own folder, capped to 1080px wide but aspect ratio
// preserved (crop: "limit") so posts aren't force-cropped to a square.
export const upload = createUploader("dzeats/community", [
  { width: 1080, crop: "limit" },
]);
