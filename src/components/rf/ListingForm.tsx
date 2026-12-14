import { useState } from "react";
import { ImagePlus, Save, Send, X } from "lucide-react";
import {
  CATEGORY_LABEL,
  HOUSE_TYPES,
  SHOP_TYPES,
  WARDS,
  type Category,
  type Listing,
} from "@/lib/data";
import { CategoryPicker } from "./CategoryPicker";
import { PropertyCard } from "./PropertyCard";
import { PLOT_SIZE_MAX, SHOP_SIZE_MAX, validatePlotSize } from "@/lib/land";
import {
  MAX_PHOTOS,
  PHOTO_MAX_MSG,
  PHOTO_MIN_MSG,
  photoFileError,
  shrinkPhoto,
} from "@/lib/photos";
import { useT } from "@/lib/i18n";
import { choosableAreas, choosableWards, useAdmin } from "@/lib/admin";
import { usePublicLocations } from "@/lib/locations";

export interface Draft {
  category: Category;
  deal: "" | "rent" | "sale";
  title: string;
  price: string;
  ward: string;
  landmark: string;
  description: string;
  shopSize: string;
  beds: string;
  baths: string;
  houseType: string;
  shopType: string;
  plotSize: string;
  images: string[];
  ownerAuthorized: boolean;
  rentPeriod: "year" | "month";
  areaName: string;
}

export const EMPTY_DRAFT: Draft = {
  category: "house",
  deal: "",
  title: "",
  price: "",
  ward: "",
  landmark: "",
  description: "",
  shopSize: "",
  beds: "",
  baths: "",
  houseType: "",
  shopType: "",
  plotSize: "",
  images: [],
  ownerAuthorized: false,
  rentPeriod: "year",
  areaName: "",
};

export function draftFromListing(l: Listing): Draft {
  return {
    category: l.category,
    deal: (l.deal as string) === "sale" ? "sale" : "rent",
    title: l.title,
    price: String(l.price),
    ward: l.ward,
    landmark: l.landmark,
    description: l.description,
    shopSize: l.shopSize ?? "",
    beds: l.beds != null ? String(l.beds) : "",
    baths: l.baths != null ? String(l.baths) : "",
    houseType: l.houseType ?? "",
    shopType: l.shopType ?? "",
    plotSize: l.plotText ?? "",
    images: l.images,
    ownerAuthorized: l.ownerAuthorized ?? false,
    rentPeriod: l.rentPeriod ?? "year",
    areaName: l.areaName ?? "",
  };
}

export function draftToListing(
  d: Draft,
  id: string,
  createdAt: string,
  agentId = "",
  status: Listing["status"] = "published",
): Listing {
  return {
    id,
    category: d.category,
    title: d.title.trim(),
    deal: (d.deal || "rent") as Listing["deal"],
    price: Number(d.price || 0),
    ...(d.deal === "rent" ? { rentPeriod: d.rentPeriod } : {}),
    ...(d.areaName ? { areaName: d.areaName } : {}),
    ward: d.ward,
    landmark: d.landmark.trim(),
    images: d.images ?? [],
    description: d.description.trim(),
    agentId,
    status,
    ownerAuthorized: d.ownerAuthorized ?? false,
    ...(d.category === "house"
      ? {
          beds: Number(d.beds || 0),
          baths: Number(d.baths || 0),
          ...(d.houseType ? { houseType: d.houseType } : {}),
        }
      : {}),
    ...(d.category === "shop"
      ? {
          shopType: d.shopType,
          ...(d.shopSize.trim() ? { shopSize: d.shopSize.trim().slice(0, SHOP_SIZE_MAX) } : {}),
        }
      : {}),
    ...(d.category === "land"
      ? {
          plotText: d.plotSize.trim(),
        }
      : {}),
    createdAt,
  };
}

export type FieldKey =
  | "deal"
  | "price"
  | "title"
  | "ward"
  | "landmark"
  | "beds"
  | "houseType"
  | "shopType"
  | "areaName"
  | "plotSize"
  | "description"
  | "images"
  | "ownerAuthorized";

/** Field-by-field errors (English message keys, translated on display). */
export function validateFields(
  d: Draft,
  mode: "publish" | "draft" = "publish",
  allowed?: { wards: string[]; areas: string[] },
): Partial<Record<FieldKey, string>> {
  const okWards = allowed?.wards ?? WARDS;
  // Without an explicit list no area is choosable: areas must first be assigned to a ward by an admin.
  const okAreas = allowed?.areas ?? [];
  const e: Partial<Record<FieldKey, string>> = {};
  if (d.deal !== "rent" && d.deal !== "sale") e.deal = "Choose Rent or Sale / Zaɓi Haya ko Sayarwa";
  if (d.title.trim().length < 5) e.title = "Title needs at least 5 characters.";
  if (!(Number(d.price) > 0)) e.price = "Enter a price greater than zero.";
  if (!d.ward || !okWards.includes(d.ward)) e.ward = "Select a ward.";
  else if (!d.areaName || !okAreas.includes(d.areaName))
    e.areaName = "Select an area / Zaɓi unguwa";
  if (d.landmark.trim().length < 3) e.landmark = "Add a landmark or nearest point.";
  if (d.category === "house" && !(Number(d.beds) > 0)) e.beds = "Enter the number of bedrooms.";
  if (d.category === "shop" && !d.shopType) e.shopType = "Select the commercial type.";
  if (d.category === "land") {
    const plotErr = validatePlotSize(d.plotSize);
    if (plotErr) e.plotSize = plotErr;
  }
  if (d.description.trim().length < 20) e.description = "Description needs at least 20 characters.";
  if (mode === "publish") {
    if (!(d.images?.length > 0)) e.images = PHOTO_MIN_MSG;
    if (d.images.length > MAX_PHOTOS) e.images = PHOTO_MAX_MSG;
    if (!d.ownerAuthorized)
      e.ownerAuthorized =
        "Tick: The owner has authorized this listing / Yi alama: Mai kadarar ya amince";
  }
  return e;
}

/** Content checks shared by drafts and published listings (no photo/authorisation checks). */
export function validate(d: Draft, allowed?: { wards: string[]; areas: string[] }): string[] {
  return Object.values(validateFields(d, "draft", allowed));
}

function Field({
  label,
  children,
  error,
}: {
  label: string;
  children: React.ReactNode;
  error?: string | undefined;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-muted-foreground">{label}</span>
      {children}
      {error && (
        <span className="mt-1 block text-xs font-semibold text-destructive" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function ListingForm({
  initial,
  agentId,
  editingId,
  editingCreatedAt,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial: Draft;
  agentId?: string;
  submitLabel?: string;
  editingId?: string | undefined;
  editingCreatedAt?: string | undefined;
  onSave: (l: Listing) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const t = useT();
  const [d, setD] = useState<Draft>(initial);
  const [errs, setErrs] = useState<Partial<Record<FieldKey, string>>>({});
  const [photoMsg, setPhotoMsg] = useState("");
  const [saving, setSaving] = useState(false);
  agentId = agentId ?? "";
  const adminS = useAdmin();
  const publicLocs = usePublicLocations();
  const useLiveLocs = publicLocs.loaded && publicLocs.wards.length > 0;
  const wardOpts = useLiveLocs
    ? Array.from(
        new Set([...publicLocs.wards.map((w) => w.name), ...(initial.ward ? [initial.ward] : [])]),
      )
    : choosableWards(adminS, initial.ward);
  const matchedPublicWard = useLiveLocs
    ? publicLocs.wards.find((w) => w.name === d.ward)
    : undefined;
  const areaOpts = useLiveLocs
    ? Array.from(
        new Set([
          ...(matchedPublicWard?.areas.map((a) => a.name) ?? []),
          ...(d.ward === initial.ward && initial.areaName ? [initial.areaName] : []),
        ]),
      )
    : choosableAreas(adminS, d.ward, d.ward === initial.ward ? initial.areaName : undefined);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  const save = async (mode: "publish" | "draft") => {
    if (saving) return;
    const found = validateFields(d, mode, { wards: wardOpts, areas: areaOpts });
    setErrs(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() =>
        document
          .querySelector("[data-listing-form] [role=alert]")
          ?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    const id = editingId ?? `u${Date.now().toString(36)}`;
    const createdAt = editingCreatedAt ?? new Date().toISOString().slice(0, 10);
    setSaving(true);
    try {
      await onSave(
        draftToListing(d, id, createdAt, agentId, mode === "publish" ? "published" : "draft"),
      );
    } finally {
      setSaving(false);
    }
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setPhotoMsg("");
    const room = MAX_PHOTOS - d.images.length;
    const list = Array.from(files);
    if (list.length > room) setPhotoMsg(PHOTO_MAX_MSG);
    const added: string[] = [];
    for (const f of list.slice(0, room)) {
      const err = photoFileError(f);
      if (err) {
        setPhotoMsg(`${f.name}: ${t(err)}`);
        continue;
      }
      try {
        added.push(await shrinkPhoto(f));
      } catch {
        setPhotoMsg(`${f.name}: ${t("This file could not be read as a photo.")}`);
      }
    }
    if (added.length) setD((p) => ({ ...p, images: [...p.images, ...added] }));
  };

  const err = (k: FieldKey) => (errs[k] ? t(errs[k]!) : undefined);
  const preview = draftToListing(
    d,
    editingId ?? "preview",
    new Date().toISOString().slice(0, 10),
    agentId,
  );
  const errorCount = Object.keys(errs).length;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <form
        data-listing-form
        className="card-base space-y-4 p-4 md:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          save("publish");
        }}
        noValidate
      >
        <div>
          <p className="mb-2 text-sm font-semibold">{t("Category")}</p>
          <CategoryPicker value={d.category} onChange={(c) => set("category", c)} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Rent or Sale")} error={err("deal")}>
            <select
              className="input-base"
              value={d.deal}
              onChange={(e) =>
                setD((p) => ({ ...p, deal: e.target.value as Draft["deal"], rentPeriod: "year" }))
              }
            >
              <option value="">{t("Select…")}</option>
              <option value="rent">{t("For Rent")}</option>
              <option value="sale">{t("For Sale")}</option>
            </select>
          </Field>
          <Field label={t("Price (₦)")} error={err("price")}>
            <input
              className="input-base"
              inputMode="numeric"
              placeholder="500000"
              value={d.price}
              onChange={(e) => set("price", e.target.value.replace(/\D/g, ""))}
            />
          </Field>
          <Field label="Period / Lokaci">
            {d.deal === "rent" ? (
              <select
                className="input-base"
                value={d.rentPeriod}
                onChange={(e) => set("rentPeriod", e.target.value as Draft["rentPeriod"])}
              >
                <option value="year">Per annum / A shekara</option>
                <option value="month">Per month / A wata</option>
              </select>
            ) : (
              <select className="input-base" value="sale" disabled>
                <option value="sale">
                  {d.deal === "sale"
                    ? "Outright sale / Sayarwa gaba ɗaya"
                    : "Choose Rent or Sale first / Zaɓi Haya ko Sayarwa"}
                </option>
              </select>
            )}
          </Field>
        </div>

        <Field label={t("Listing title")} error={err("title")}>
          <input
            className="input-base"
            placeholder={t("e.g. 3 Bedroom Bungalow")}
            value={d.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Ward")} error={err("ward")}>
            <select
              className="input-base"
              value={d.ward}
              onChange={(e) => setD((p) => ({ ...p, ward: e.target.value, areaName: "" }))}
            >
              <option value="">{t("Select ward…")}</option>
              {wardOpts.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </Field>
          <Field label="Area / Unguwa" error={err("areaName")}>
            <select
              className="input-base"
              value={d.areaName}
              disabled={!d.ward}
              onChange={(e) => set("areaName", e.target.value)}
            >
              <option value="">
                {d.ward
                  ? "Select area… / Zaɓi unguwa…"
                  : "Choose a ward first / Zaɓi mazaba tukuna"}
              </option>
              {areaOpts.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            {d.ward && (
              <span className="mt-1 block text-xs text-muted-foreground">
                Area not in the list? Ask an admin to add it. / Babu unguwar? Roƙi shugaba ya ƙara
                ta.
              </span>
            )}
          </Field>
          <Field label={t("Landmark / nearest point")} error={err("landmark")}>
            <input
              className="input-base"
              placeholder={t("e.g. Near Central Mosque")}
              value={d.landmark}
              onChange={(e) => set("landmark", e.target.value)}
            />
          </Field>
        </div>

        <div className="rounded-xl bg-muted p-3">
          <p className="mb-2 text-sm font-semibold">{t(`${CATEGORY_LABEL[d.category]} details`)}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {d.category === "shop" && (
              <Field label={t("Size (optional)")}>
                <input
                  className="input-base"
                  maxLength={SHOP_SIZE_MAX}
                  placeholder="e.g. 10 × 12 feet, or about 30 m²"
                  value={d.shopSize}
                  onChange={(e) => set("shopSize", e.target.value.slice(0, SHOP_SIZE_MAX))}
                />
              </Field>
            )}
            {d.category === "house" && (
              <>
                <Field label={t("Bedrooms")} error={err("beds")}>
                  <select
                    className="input-base"
                    value={d.beds}
                    onChange={(e) => set("beds", e.target.value)}
                  >
                    <option value="">{t("Select…")}</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Bathrooms")}>
                  <select
                    className="input-base"
                    value={d.baths}
                    onChange={(e) => set("baths", e.target.value)}
                  >
                    <option value="">{t("Select…")}</option>
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Property type")} error={err("houseType")}>
                  <select
                    className="input-base"
                    value={d.houseType}
                    onChange={(e) => set("houseType", e.target.value)}
                  >
                    <option value="">{t("Select…")}</option>
                    {HOUSE_TYPES.map((x) => (
                      <option key={x} value={x}>
                        {t(x)}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            {d.category === "shop" && (
              <Field label={t("Commercial type")} error={err("shopType")}>
                <select
                  className="input-base"
                  value={d.shopType}
                  onChange={(e) => set("shopType", e.target.value)}
                >
                  <option value="">{t("Select…")}</option>
                  {SHOP_TYPES.map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {d.category === "land" && (
              <>
                <div className="sm:col-span-2">
                  <Field label={t("Plot size")} error={err("plotSize")}>
                    <input
                      className="input-base"
                      maxLength={PLOT_SIZE_MAX}
                      placeholder={t("e.g. 1 plot, 50 × 100 feet")}
                      value={d.plotSize}
                      onChange={(e) => set("plotSize", e.target.value)}
                    />
                  </Field>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(
                      "Write it the way you would tell a buyer, for example: Half plot, 2 plots, 50 × 50 each, 1 acre.",
                    )}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        <Field label={t("Description")} error={err("description")}>
          <textarea
            className="input-base min-h-28"
            placeholder={t("Describe the property, its condition and what is nearby…")}
            value={d.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>

        {/* Photos */}
        <div>
          <p className="mb-1 text-sm font-semibold">
            {t("Photos")} ({d.images.length}/{MAX_PHOTOS})
          </p>
          <p className="mb-2 text-xs text-muted-foreground">
            {t("JPG, PNG or WebP, up to 8 MB each. The first photo is the cover.")}
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {d.images.map((src, i) => (
              <div key={i} className="relative overflow-hidden rounded-lg border">
                <img
                  src={src}
                  alt={`${t("Photo")} ${i + 1}`}
                  className="aspect-[4/3] w-full object-cover"
                />
                {i === 0 && (
                  <span className="absolute left-1 top-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                    {t("Cover")}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`${t("Remove photo")} ${i + 1}`}
                  onClick={() =>
                    set(
                      "images",
                      d.images.filter((_, j) => j !== i),
                    )
                  }
                  className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-card text-foreground shadow"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            {d.images.length < MAX_PHOTOS && (
              <label className="grid aspect-[4/3] cursor-pointer place-items-center rounded-lg border-2 border-dashed bg-card text-center text-xs font-semibold text-muted-foreground hover:border-primary">
                <span>
                  <ImagePlus className="mx-auto mb-1 h-6 w-6" />
                  {t("Add photos")}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    void addPhotos(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
          {photoMsg && (
            <p className="mt-1 text-xs font-semibold text-destructive" role="alert">
              {photoMsg}
            </p>
          )}
          {err("images") && (
            <p className="mt-1 text-xs font-semibold text-destructive" role="alert">
              {err("images")}
            </p>
          )}
        </div>

        {/* Owner authorisation */}
        <div className="rounded-xl border-2 border-primary/30 bg-primary-soft p-3">
          <label className="flex items-start gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0"
              checked={d.ownerAuthorized}
              onChange={(e) => set("ownerAuthorized", e.target.checked)}
            />
            <span>
              The owner has authorized this listing / Mai kadarar ya amince da wannan tallan{" "}
              <span className="text-destructive">*</span>
            </span>
          </label>
          {err("ownerAuthorized") && (
            <p className="mt-1 text-xs font-semibold text-destructive" role="alert">
              {err("ownerAuthorized")}
            </p>
          )}
        </div>

        {errorCount > 0 && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">
            {t("Please fix the {n} highlighted fields.", { n: errorCount })}
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            <Send className="h-4 w-4" />{" "}
            {saving ? t("Saving…") : (submitLabel ?? t("Publish listing"))}
          </button>
          <button
            type="button"
            disabled={saving}
            className="btn-outline"
            onClick={() => void save("draft")}
          >
            <Save className="h-4 w-4" /> {t("Save as draft")}
          </button>
          {onCancel && (
            <button type="button" disabled={saving} className="btn-outline" onClick={onCancel}>
              {t("Cancel")}
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {t("Drafts are hidden from the public. Publishing needs photos and owner authorisation.")}
        </p>
      </form>

      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <p className="mb-2 text-sm font-semibold text-muted-foreground">{t("Live preview")}</p>
        <PropertyCard l={preview} stacked />
        <p className="mt-2 text-xs text-muted-foreground">
          {t("This is how visitors will see your listing.")}
        </p>
      </aside>
    </div>
  );
}
