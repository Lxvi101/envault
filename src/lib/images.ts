const SIZE = 128;
const MAX_SVG_BYTES = 64 * 1024;

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read the image"));
    reader.readAsDataURL(file);
  });

/** Turns an image file into a small `data:` URL that can be stored inside an item. */
export async function toIcon(file: File): Promise<string> {
  const url = await readAsDataUrl(file);
  // SVGs are only ever shown through <img>, where they can't run scripts or load anything.
  if (file.type === "image/svg+xml") {
    if (file.size > MAX_SVG_BYTES) throw new Error("This SVG is too large. Use one under 64 KB, or a PNG.");
    return url;
  }

  const image = new Image();
  image.src = url;
  await image.decode().catch(() => {
    throw new Error("This image format is not supported");
  });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const scale = Math.min(SIZE / image.naturalWidth, SIZE / image.naturalHeight);
  const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale];
  canvas.getContext("2d")!.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
  return canvas.toDataURL("image/png");
}
