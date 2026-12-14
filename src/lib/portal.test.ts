import { describe, expect, it } from "vitest";
import { newPinError } from "./portal";
import { EMPTY_DRAFT, validateFields } from "@/components/rf/ListingForm";

describe("PIN form rules", () => {
  it("rejects obvious PINs and mismatches", () => {
    for (const pin of ["000000", "111111", "123456", "654321"])
      expect(newPinError(pin, pin)?.en).toBe("PIN is too easy to guess");
    expect(newPinError("482916", "482917")?.en).toBe("PINs do not match");
  });
});

describe("listing form rules", () => {
  const base = {
    ...EMPTY_DRAFT,
    deal: "rent" as const,
    title: "Nice house",
    price: "1000",
    ward: "Bichi",
    areaName: "GRA",
    landmark: "Near mosque",
    beds: "2",
    houseType: "Flat",
    description: "A good house in a quiet place.",
    ownerAuthorized: true,
  };
  const ok = { wards: ["Bichi"], areas: ["GRA"] };
  it("needs 1 to 10 photos", () => {
    expect(validateFields({ ...base, images: [] }).images).toMatch(/^Add at least 1 photo/);
    expect(validateFields({ ...base, images: Array(11).fill("x") }).images).toMatch(
      /^You can add up to 10 photos/,
    );
    expect(
      validateFields({ ...base, images: Array(10).fill("x") }, "publish", ok).images,
    ).toBeUndefined();
  });
  it("only accepts an area from the chosen ward", () => {
    expect(
      validateFields({ ...base, images: ["x"], areaName: "Saye Town" }, "publish", ok).areaName,
    ).toBeDefined();
    expect(validateFields({ ...base, images: ["x"] }, "publish", ok).areaName).toBeUndefined();
  });
  it("refuses publishing without a ward or an area", () => {
    expect(validateFields({ ...base, images: ["x"], ward: "" }, "publish", ok).ward).toBeDefined();
    expect(
      validateFields({ ...base, images: ["x"], areaName: "" }, "publish", ok).areaName,
    ).toBeDefined();
  });
  it("refuses any area when none has been assigned to the ward", () => {
    expect(
      validateFields({ ...base, images: ["x"] }, "publish", { wards: ["Bichi"], areas: [] })
        .areaName,
    ).toBeDefined();
  });
  it("never accepts Rent and Sale together", () => {
    expect(validateFields({ ...base, images: ["x"], deal: "both" as never }).deal).toBeDefined();
  });
  it("requires the owner authorization tick", () => {
    expect(
      validateFields({ ...base, images: ["x"], ownerAuthorized: false }).ownerAuthorized,
    ).toBeDefined();
  });
});
