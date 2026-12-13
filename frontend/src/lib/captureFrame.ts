/**
 * Draws the current frame of a <video> to a JPEG Blob.
 * Returns null when the frame can't be read. Segments served from another origin
 * taint the canvas, and then toBlob throws. Callers should fall back to the server
 * frame endpoint.
 */
export async function captureVideoFrame(
  video: HTMLVideoElement,
  quality = 0.92,
): Promise<Blob | null> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return null;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  try {
    ctx.drawImage(video, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
    });
  } catch {
    // SecurityError from a tainted canvas.
    return null;
  }
}
