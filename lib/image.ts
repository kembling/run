/**
 * Browser-side photo preparation before upload.
 * Phone photos are often 3–12 MB and 4000+ px; Gemini doesn't need that much.
 * Downscaling to ≤ 1600 px JPEG makes uploads faster, keeps us under the 8 MB
 * server limit, and uses fewer AI tokens. Formats the browser can't decode
 * (e.g. HEIC in Chrome) are sent unchanged: the server and Gemini accept them.
 */
const MAX_SIDE = 1600;
const SMALL_ENOUGH = 1.5 * 1024 * 1024;

export async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file; // undecodable here (HEIC etc.): let the server handle it
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= SMALL_ENOUGH) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } finally {
    bitmap.close();
  }
}
