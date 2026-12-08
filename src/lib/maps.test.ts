import { describe, expect, it } from "vitest";
import {
  BICHI_CENTER,
  bichiGoogleMapsUrl,
  buildBichiMapQuery,
  coordsForWard,
  formatLocationLabel,
} from "./maps";

describe("Bichi map helpers", () => {
  it("focuses Sabon Gari, Bichi on Bichi town coordinates without duplicating Sabon Gari or Bichi", () => {
    const listing = { landmark: "Sabon Gari", areaName: "Sabon Gari", ward: "Bichi" };
    expect(formatLocationLabel(listing)).toBe("Sabon Gari, Bichi");
    expect(buildBichiMapQuery(listing)).toBe("Sabon Gari Bichi");
    expect(bichiGoogleMapsUrl(listing)).toBe(
      `https://www.google.com/maps/search/${encodeURIComponent("Sabon Gari Bichi")}/@${BICHI_CENTER.lat},${BICHI_CENTER.lng},${BICHI_CENTER.zoom}z`,
    );
  });

  it("uses agent landmark and appends Bichi for non-Bichi wards", () => {
    const listing = { landmark: "Fagolo Junction", ward: "Fagolo" };
    expect(formatLocationLabel(listing)).toBe("Fagolo Junction, Fagolo");
    expect(buildBichiMapQuery(listing)).toBe("Fagolo Junction Fagolo Bichi");
    expect(bichiGoogleMapsUrl(listing)).toBe(
      `https://www.google.com/maps/search/${encodeURIComponent("Fagolo Junction Fagolo Bichi")}/@${BICHI_CENTER.lat},${BICHI_CENTER.lng},${BICHI_CENTER.zoom}z`,
    );
  });

  it("uses verified Bichi LGA ward coordinates when available", () => {
    const danzabuwa = coordsForWard("Danzabuwa");
    expect(danzabuwa.lat).toBeCloseTo(12.341, 3);
    expect(danzabuwa.lng).toBeCloseTo(8.1104, 4);

    const url = bichiGoogleMapsUrl({ landmark: "Opposite Primary School", ward: "Danzabuwa" });
    expect(url).toContain(`/@${danzabuwa.lat},${danzabuwa.lng},${danzabuwa.zoom}z`);
  });

  it("avoids repeating Bichi when landmark already contains Bichi", () => {
    const listing = { landmark: "GRA Bichi", ward: "Bichi" };
    expect(buildBichiMapQuery(listing)).toBe("GRA Bichi");
  });

  it("keeps distinct landmark and area names without duplication", () => {
    const listing = { landmark: "Near Central Mosque", areaName: "Sabon Gari", ward: "Bichi" };
    expect(formatLocationLabel(listing)).toBe("Near Central Mosque, Sabon Gari, Bichi");
    expect(buildBichiMapQuery(listing)).toBe("Near Central Mosque Sabon Gari Bichi");
  });
});
