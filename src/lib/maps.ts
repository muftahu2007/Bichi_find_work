export interface MapCoords {
  lat: number;
  lng: number;
  zoom: number;
}

/** Geographic center of Bichi town (Bichi LGA, Kano State). */
export const BICHI_CENTER: MapCoords = { lat: 12.2342, lng: 8.2411, zoom: 14 };

/** Verified ward centers inside Bichi LGA; other wards fall back to Bichi town center. */
const WARD_COORDS: Record<string, MapCoords> = {
  bichi: BICHI_CENTER,
  badume: { lat: 12.2225, lng: 8.3063, zoom: 14 },
  danzabuwa: { lat: 12.341, lng: 8.1104, zoom: 14 },
  waire: { lat: 12.3508, lng: 8.2348, zoom: 14 },
};

export interface ListingLocationInput {
  landmark?: string;
  areaName?: string;
  ward?: string;
}

function dedupeParts(parts: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const val = raw?.trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

/** Returns the Bichi LGA coordinates used to anchor the Google Maps viewport. */
export function coordsForWard(ward?: string): MapCoords {
  const key = ward?.trim().toLowerCase() ?? "";
  return WARD_COORDS[key] ?? BICHI_CENTER;
}

/** Human-readable location label combining unique landmark, area, and ward names. */
export function formatLocationLabel(l: ListingLocationInput): string {
  return dedupeParts([l.landmark, l.areaName, l.ward]).join(", ");
}

/** Builds a Google Maps search query anchored to the listing's landmark/area inside Bichi. */
export function buildBichiMapQuery(l: ListingLocationInput): string {
  const base = dedupeParts([l.landmark, l.areaName]);
  const ward = l.ward?.trim();
  const hasBichiInBase = base.some((p) => p.toLowerCase().includes("bichi"));

  if (ward) {
    const wardKey = ward.toLowerCase();
    if (
      !base.some((p) => p.toLowerCase() === wardKey) &&
      !(wardKey === "bichi" && hasBichiInBase)
    ) {
      base.push(ward);
    }
  }

  if (!base.some((p) => p.toLowerCase().includes("bichi"))) {
    base.push("Bichi");
  }

  return base.join(" ") || "Bichi";
}

/**
 * Builds a Google Maps URL centered on Bichi (with `@lat,lng,zoom`) while searching for
 * the agent's recommended landmark or area (e.g. "Sabon Gari Bichi") so Google Maps
 * does not drift to unrelated districts like Sabon Gari in Kano metropolis.
 */
export function bichiGoogleMapsUrl(l: ListingLocationInput): string {
  const query = buildBichiMapQuery(l);
  const { lat, lng, zoom } = coordsForWard(l.ward);
  return `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${lat},${lng},${zoom}z`;
}
