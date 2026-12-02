import type { Listing } from "./data";

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(",", 2);
  const mime = header?.match(/data:([^;]+)/)?.[1] || "image/jpeg";
  const bin = atob(b64 || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function listingToBackendStatus(l: Pick<Listing, "status" | "availability">): string {
  if (l.status === "draft") return "draft";
  if (l.availability === "under_offer") return "under_offer";
  if (l.availability === "taken") return "rented_sold";
  return "available";
}

export function buildListingFormData(
  l: Listing,
  wardId: number,
  areaId: number,
  options?: { isPatch?: boolean }
): FormData {
  const fd = new FormData();
  fd.append("category", l.category);
  fd.append("listing_type", l.deal);
  fd.append("price", String(l.price));
  fd.append(
    "price_period",
    l.deal === "rent" ? (l.rentPeriod === "month" ? "per_month" : "per_annum") : "outright_sale"
  );
  fd.append("ward", String(wardId));
  fd.append("area", String(areaId));
  fd.append("title", l.title);
  fd.append("description", l.description);
  fd.append("status", listingToBackendStatus(l));
  fd.append("owner_authorization_confirmed", l.ownerAuthorized ? "true" : "false");

  if (l.category === "house") {
    if (l.beds) fd.append("bedrooms", String(l.beds));
    if (l.baths) fd.append("bathrooms", String(l.baths));
    if (l.houseType) fd.append("house_type", l.houseType);
  } else if (l.category === "shop") {
    if (l.shopSize) fd.append("size", l.shopSize);
    if (l.shopType) fd.append("location_type", l.shopType);
  } else if (l.category === "land") {
    if (l.plotText) fd.append("plot_description", l.plotText);
  }

  const keepUrls: string[] = [];
  let newIdx = 0;
  for (const img of l.images ?? []) {
    if (img.startsWith("data:")) {
      const blob = dataUrlToBlob(img);
      const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
      fd.append("photos", blob, `photo_${newIdx++}.${ext}`);
    } else if (!img.startsWith("blob:")) {
      keepUrls.push(img);
    }
  }

  if (options?.isPatch) {
    fd.append("keep_photo_urls", JSON.stringify(keepUrls));
  } else {
    for (const url of keepUrls) {
      fd.append("photo_urls", url);
    }
  }

  return fd;
}
