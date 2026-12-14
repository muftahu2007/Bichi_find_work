import { MapPin, Search } from "lucide-react";
import { HOUSE_TYPES, SHOP_TYPES } from "@/lib/data";
import { choosableAreas, useAdmin } from "@/lib/admin";
import type { Filters } from "@/lib/filters";
import { CategoryPicker } from "./CategoryPicker";
import { useT } from "@/lib/i18n";
import { usePublicLocations } from "@/lib/locations";

/** Shows typed digits with thousands separators; the filter keeps plain digits. */
export function withCommas(digits: string) {
  return digits ? Number(digits).toLocaleString("en-NG") : "";
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

export function FilterPanel({
  value,
  onChange,
  onSearch,
}: {
  value: Filters;
  onChange: (f: Filters) => void;
  onSearch: () => void;
}) {
  const t = useT();
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => onChange({ ...value, [k]: v });
  const admin = useAdmin();
  const publicLocs = usePublicLocations();
  const useLiveLocs = publicLocs.loaded && publicLocs.wards.length > 0;
  const wardNames = useLiveLocs
    ? publicLocs.wards.map((w) => w.name)
    : admin.wards.map((w) => w.name);
  const matchedWard = useLiveLocs ? publicLocs.wards.find((w) => w.name === value.ward) : undefined;
  const areaNames = useLiveLocs
    ? (matchedWard?.areas.map((a) => a.name) ?? [])
    : value.ward
      ? choosableAreas(admin, value.ward, value.area || undefined)
      : [];
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch();
      }}
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input
          className="input-base pl-10!"
          placeholder={t("Search by location, ward, landmark…")}
          value={value.q}
          onChange={(e) => set("q", e.target.value)}
        />
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold">{t("What are you looking for?")}</p>
        <CategoryPicker value={value.category} onChange={(c) => set("category", c)} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label={t("Ward / location")}>
          <select
            className="input-base"
            value={value.ward}
            onChange={(e) => onChange({ ...value, ward: e.target.value, area: "" })}
          >
            <option value="">{t("All wards")}</option>
            {wardNames.map((w) => (
              <option key={w}>{w}</option>
            ))}
          </select>
        </Field>
        {areaNames.length > 0 && (
          <Field label={t("Area")}>
            <select
              className="input-base"
              value={value.area}
              onChange={(e) => set("area", e.target.value)}
            >
              <option value="">{t("All areas")}</option>
              {areaNames.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("Rent or Sale")}>
          <select
            className="input-base"
            value={value.deal}
            onChange={(e) =>
              onChange({ ...value, deal: e.target.value as Filters["deal"], period: "" })
            }
          >
            <option value="">{t("All")}</option>
            <option value="rent">{t("For Rent")}</option>
            <option value="sale">{t("For Sale")}</option>
          </select>
        </Field>
        {value.deal === "rent" && (
          <Field label={t("Price period")}>
            <select
              className="input-base"
              value={value.period}
              onChange={(e) => set("period", e.target.value as Filters["period"])}
            >
              <option value="">{t("All")}</option>
              <option value="year">{t("Per annum")}</option>
              <option value="month">{t("Per month")}</option>
            </select>
          </Field>
        )}
        <Field label={t("Min price (₦)")}>
          <input
            className="input-base"
            inputMode="numeric"
            placeholder={t("Any")}
            value={withCommas(value.min)}
            onChange={(e) => set("min", e.target.value.replace(/\D/g, ""))}
          />
        </Field>
        <Field label={t("Max price (₦)")}>
          <input
            className="input-base"
            inputMode="numeric"
            placeholder={t("Any")}
            value={withCommas(value.max)}
            onChange={(e) => set("max", e.target.value.replace(/\D/g, ""))}
          />
        </Field>
      </div>

      <div className="rounded-xl bg-muted p-3">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <MapPin className="h-4 w-4 text-primary" />
          {t(
            value.category === "house"
              ? "House details"
              : value.category === "shop"
                ? "Shop details"
                : "Land details",
          )}
        </p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {value.category === "house" && (
            <>
              <Field label={t("Bedrooms")}>
                <select
                  className="input-base"
                  value={value.beds}
                  onChange={(e) => set("beds", e.target.value)}
                >
                  <option value="">{t("Any")}</option>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}+
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Bathrooms")}>
                <select
                  className="input-base"
                  value={value.baths}
                  onChange={(e) => set("baths", e.target.value)}
                >
                  <option value="">{t("Any")}</option>
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n}+
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Property type")}>
                <select
                  className="input-base"
                  value={value.houseType}
                  onChange={(e) => set("houseType", e.target.value)}
                >
                  <option value="">{t("Any")}</option>
                  {HOUSE_TYPES.map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
          {value.category === "shop" && (
            <>
              <Field label={t("Commercial type")}>
                <select
                  className="input-base"
                  value={value.shopType}
                  onChange={(e) => set("shopType", e.target.value)}
                >
                  <option value="">{t("Any")}</option>
                  {SHOP_TYPES.map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
        </div>
      </div>

      <button type="submit" className="btn-primary w-full py-3.5! text-base">
        <Search className="h-5 w-5" /> {t("Search")}
      </button>
    </form>
  );
}
