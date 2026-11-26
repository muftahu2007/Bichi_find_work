// Photo checks for listing uploads. Resizing runs only in the browser (inside event handlers).
export const MAX_PHOTOS = 10;
export const PHOTO_MIN_MSG = "Add at least 1 photo / Ƙara hoto aƙalla 1";
export const PHOTO_MAX_MSG = "You can add up to 10 photos / Za ka iya ƙara hotuna har 10";
export const MAX_PHOTO_MB = 8;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function photoFileError(file: { type: string; size: number }): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return "Only JPG, PNG or WebP photos are allowed.";
  if (file.size > MAX_PHOTO_MB * 1024 * 1024) return "Each photo must be smaller than 8 MB.";
  return null;
}

/** Shrinks a photo so it loads fast on low-end phones and fits in demo browser storage. */
export function shrinkPhoto(file: File, max = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
}
