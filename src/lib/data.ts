import house1 from "@/assets/house1.jpg";
import house2 from "@/assets/house2.jpg";
import interior from "@/assets/interior.jpg";
import house3 from "@/assets/house3.jpg";
import house4 from "@/assets/house4.jpg";
import house5 from "@/assets/house5.jpg";
import shop3 from "@/assets/shop3.jpg";
import shop4 from "@/assets/shop4.jpg";
import shop5 from "@/assets/shop5.jpg";
import land3 from "@/assets/land3.jpg";
import land4 from "@/assets/land4.jpg";
import land5 from "@/assets/land5.jpg";
import shop1 from "@/assets/shop1.jpg";
import shop2 from "@/assets/shop2.jpg";
import land1 from "@/assets/land1.jpg";
import land2 from "@/assets/land2.jpg";

export type Category = "house" | "shop" | "land";
export type Deal = "rent" | "sale";
export type ListingStatus = "published" | "unpublished" | "draft";

export interface Listing {
  id: string;
  category: Category;
  title: string;
  deal: Deal;
  price: number; // rent for "rent", sale price for "sale"
  ward: string;
  landmark: string;
  images: string[];
  description: string;
  agentId: string;
  /** Optional display metadata populated from live backend listing responses. */
  agentName?: string;
  isVerified?: boolean;
  status: ListingStatus;
  /** Shop size exactly as the agent typed it (free text, max 60 chars). Houses and land have none. */
  shopSize?: string;
  beds?: number;
  baths?: number;
  houseType?: string;
  shopType?: string;
  /** Land size exactly as the agent wrote it (free text, max 100 chars). */
  plotText?: string;
  ownerAuthorized?: boolean;
  /** Agent who ticked "The owner has authorized this listing", and when. */
  ownerAuthorizedBy?: string;
  ownerAuthorizedAt?: string;
  rentPeriod?: "year" | "month";
  /** Area (unguwa) within the ward, chosen from the admin-managed list. */
  areaName?: string;
  availability?: "available" | "under_offer" | "taken" | undefined;
  createdAt: string;
}

export interface Agent {
  id: string;
  /** Public agent ID that visitors can verify. */
  code: string;
  name: string;
  phone: string;
  email?: string;
  ward: string;
  status: "active" | "suspended";
  joined: string;
  mustChangePin?: boolean;
}

export interface Enquiry {
  id: string;
  listingId: string;
  name: string;
  message: string;
  date: string;
  status: "new" | "replied";
}

/** The 11 wards of Bichi LGA (SRS order). Single source for every ward list. */
export const WARDS = [
  "Badume",
  "Bichi",
  "Danzabuwa",
  "Fagolo",
  "Kaukau",
  "Kwamarawa",
  "Kyalli",
  "Muntsira",
  "Saye",
  "Waire",
  "Yallami",
];
/** Areas (unguwa) as supplied. Their wards are not known yet, so they start unassigned. */
export const UNASSIGNED_AREAS = [
  "Hagagawa",
  "Yarkasuwa",
  "Innigawa",
  "Makera",
  "Ciciya",
  "Zango",
  "Sha’iskawa",
  "Dakali",
  "Kofar Kudu",
  "Buɗen Gari",
  "Buɗen Waje",
  "Kanawa",
  "NEPA",
  "Kewaye",
  "Agalawa",
  "Santar Mato",
  "Santar Amarya",
  "Yar Sani",
  "Yalwa",
  "Sabon Gari",
];

export type ContactChannel = "call" | "whatsapp" | "association";
/** A recorded enquiry: a seeker tapped Call, WhatsApp or an association button on a listing. */
export interface AgentEnquiry {
  id: string;
  listingId: string;
  agentId: string;
  channel: ContactChannel;
  /** ISO date-time of the tap. */
  at: string;
}
/** Seed of 8 recorded enquiries so the agent page is not empty. "Reset demo data" restores it. */
export const ENQUIRY_SEED: AgentEnquiry[] = [
  { id: "q1", listingId: "l1", agentId: "a1", channel: "call", at: "2026-10-28T09:41:00.000Z" },
  { id: "q2", listingId: "l6", agentId: "a1", channel: "whatsapp", at: "2026-10-27T14:05:00.000Z" },
  {
    id: "q3",
    listingId: "l9",
    agentId: "a1",
    channel: "association",
    at: "2026-10-26T11:22:00.000Z",
  },
  { id: "q4", listingId: "l2", agentId: "a2", channel: "whatsapp", at: "2026-10-28T16:48:00.000Z" },
  { id: "q5", listingId: "l4", agentId: "a2", channel: "call", at: "2026-10-25T10:12:00.000Z" },
  {
    id: "q6",
    listingId: "l7",
    agentId: "a2",
    channel: "association",
    at: "2026-10-27T08:30:00.000Z",
  },
  { id: "q7", listingId: "l11", agentId: "a5", channel: "call", at: "2026-10-24T13:57:00.000Z" },
  {
    id: "q8",
    listingId: "l13",
    agentId: "a3",
    channel: "whatsapp",
    at: "2026-10-23T17:09:00.000Z",
  },
];

export const HOUSE_TYPES = ["Bungalow", "Duplex", "Flat", "Self-contain", "Room", "Other"];
export const SHOP_TYPES = ["Shop", "Office", "Warehouse", "Kiosk", "Plaza unit"];
export const IMAGE_POOL: Record<Category, string[]> = {
  house: [house1, house2, house3, house4, house5, interior],
  shop: [shop1, shop2, shop3, shop4, shop5],
  land: [land1, land2, land3, land4, land5],
};

export const AGENTS: Agent[] = [
  {
    id: "a1",
    code: "RF-001",
    name: "Aminu Bello",
    phone: "08000000001",
    ward: "Bichi",
    status: "active",
    joined: "2025-02-11",
  },
  {
    id: "a2",
    code: "RF-002",
    name: "Hauwa Sani",
    phone: "08000000002",
    ward: "Fagolo",
    status: "active",
    joined: "2025-04-03",
  },
  {
    id: "a3",
    code: "RF-003",
    name: "Bala Yusuf",
    phone: "08000000003",
    email: "bala@example.com",
    ward: "Danzabuwa",
    status: "active",
    joined: "2025-08-20",
  },
  {
    id: "a4",
    code: "RF-004",
    name: "Ibrahim Garba",
    phone: "08000000004",
    ward: "Saye",
    status: "suspended",
    joined: "2024-11-09",
  },
  {
    id: "a5",
    code: "RF-005",
    name: "Sani Lawan",
    phone: "08000000005",
    ward: "Muntsira",
    status: "active",
    joined: "2025-06-15",
  },
];

export const LISTINGS: Listing[] = [
  {
    id: "l1",
    category: "house",
    title: "3 Bedroom Bungalow",
    deal: "rent",
    price: 500000,
    ward: "Bichi",
    landmark: "Near Central Mosque",
    images: [house1, interior],
    description:
      "Spacious bungalow with tiled floors, POP ceiling, borehole water and a secure compound. Close to the market and main road.",
    agentId: "a1",
    status: "published",
    beds: 3,
    baths: 2,
    houseType: "Bungalow",
    createdAt: "2026-10-18",
  },
  {
    id: "l2",
    category: "house",
    title: "4 Bedroom Duplex",
    deal: "sale",
    price: 25000000,
    ward: "Bichi",
    landmark: "GRA Bichi",
    images: [house2],
    description:
      "Modern duplex with balconies, fitted kitchen, gated compound and parking for three cars.",
    agentId: "a2",
    status: "published",
    beds: 4,
    baths: 3,
    houseType: "Duplex",
    createdAt: "2026-10-16",
  },
  {
    id: "l3",
    category: "house",
    title: "2 Bedroom Flat",
    deal: "rent",
    price: 300000,
    ward: "Danzabuwa",
    landmark: "Opposite Primary School",
    images: [house4],
    description: "Clean, well-ventilated flat in a quiet neighbourhood. Prepaid meter installed.",
    agentId: "a3",
    status: "published",
    beds: 2,
    baths: 1,
    houseType: "Flat",
    createdAt: "2026-10-14",
  },
  {
    id: "l4",
    category: "house",
    title: "3 Bedroom Bungalow",
    deal: "sale",
    price: 16000000,
    ward: "Fagolo",
    landmark: "Fagolo Junction",
    images: [house3],
    description:
      "Family bungalow on a full plot with room to expand. Certificate of Occupancy available.",
    agentId: "a2",
    status: "published",
    beds: 3,
    baths: 2,
    houseType: "Bungalow",
    createdAt: "2026-10-10",
  },
  {
    id: "l5",
    category: "house",
    title: "Self-contain Room",
    deal: "rent",
    price: 120000,
    ward: "Muntsira",
    landmark: "Near Bichi Dam road",
    images: [house5],
    description:
      "Affordable self-contain with private toilet and kitchenette. Ideal for students and young workers.",
    agentId: "a5",
    status: "published",
    beds: 1,
    baths: 1,
    houseType: "Self-contain",
    createdAt: "2026-10-08",
  },
  {
    id: "l6",
    category: "shop",
    title: "Roadside Shop",
    deal: "rent",
    price: 250000,
    ward: "Bichi",
    landmark: "Bichi Main Market",
    images: [shop1],
    description:
      "Lock-up shop with roller shutter on a busy market street. High foot traffic all week.",
    agentId: "a1",
    status: "published",
    shopType: "Shop",
    createdAt: "2026-10-17",
  },
  {
    id: "l7",
    category: "shop",
    title: "Plaza Unit with Glass Front",
    deal: "rent",
    price: 600000,
    ward: "Bichi",
    landmark: "Kano–Katsina Road",
    images: [shop2],
    description: "Tiled, well-lit unit in a new plaza. Suitable for pharmacy, boutique or office.",
    agentId: "a2",
    status: "published",
    shopSize: "45 m²",
    shopType: "Plaza unit",
    createdAt: "2026-10-12",
  },
  {
    id: "l8",
    category: "shop",
    title: "Small Warehouse",
    deal: "sale",
    price: 9500000,
    ward: "Saye",
    landmark: "Saye Motor Park",
    images: [shop3],
    description: "Storage space with wide loading door and security post.",
    agentId: "a5",
    status: "published",
    shopSize: "150 m²",
    shopType: "Warehouse",
    createdAt: "2026-10-05",
  },
  {
    id: "l9",
    category: "land",
    title: "1 Plot of Land",
    deal: "sale",
    price: 3000000,
    ward: "Bichi",
    landmark: "Behind General Hospital",
    images: [land1],
    description: "Dry, level residential plot in a developing area. Survey plan ready.",
    agentId: "a1",
    status: "published",
    plotText: "1 plot",
    createdAt: "2026-10-15",
  },
  {
    id: "l10",
    category: "land",
    title: "2 Plots of Land",
    deal: "sale",
    price: 6500000,
    ward: "Fagolo",
    landmark: "Fagolo Village",
    images: [land2],
    description: "Two adjoining plots, good for a family compound or small estate.",
    agentId: "a2",
    status: "published",
    plotText: "2 plots",
    createdAt: "2026-10-11",
  },
  {
    id: "l11",
    category: "land",
    title: "1 Acre Farmland",
    deal: "rent",
    price: 150000,
    ward: "Muntsira",
    landmark: "Near Bichi Dam",
    images: [land3],
    description: "Fenced farmland near water, available on yearly lease for dry-season farming.",
    agentId: "a5",
    status: "published",
    plotText: "1 acre",
    createdAt: "2026-10-09",
  },
  {
    id: "l12",
    category: "land",
    title: "Half Plot of Land",
    deal: "sale",
    price: 1500000,
    ward: "Saye",
    landmark: "Saye Primary School",
    images: [land4],
    description: "Affordable half plot, ideal for a starter home.",
    agentId: "a4",
    status: "published",
    plotText: "Half plot",
    createdAt: "2026-10-02",
  },
  {
    id: "l13",
    category: "shop",
    title: "Corner Kiosk",
    deal: "rent",
    price: 8000,
    rentPeriod: "month",
    ward: "Danzabuwa",
    landmark: "Kofar Fada junction",
    images: [shop4],
    description: "Small kiosk on a busy corner, good for recharge cards, POS or provisions.",
    agentId: "a3",
    status: "published",
    shopType: "Kiosk",
    createdAt: "2026-10-13",
  },
  {
    id: "l14",
    category: "shop",
    title: "Office Space in Plaza",
    deal: "rent",
    price: 450000,
    ward: "Fagolo",
    landmark: "Fagolo Junction plaza",
    images: [shop5],
    description: "Tiled office space with glass door on the first floor of a quiet plaza.",
    agentId: "a2",
    status: "published",
    shopSize: "30 m²",
    shopType: "Office",
    createdAt: "2026-10-07",
  },
  {
    id: "l15",
    category: "land",
    title: "Residential Plot",
    deal: "sale",
    price: 2200000,
    ward: "Danzabuwa",
    landmark: "Behind Primary School",
    images: [land5],
    description: "Level plot on a dry access road, close to the school and town centre.",
    agentId: "a3",
    status: "published",
    plotText: "1 plot, 50 × 100 feet",
    createdAt: "2026-10-06",
  },
];

export const ENQUIRIES: Enquiry[] = [
  {
    id: "e1",
    listingId: "l1",
    name: "Yusuf Bello",
    message: "Is the bungalow still available? I'd like to inspect on Saturday.",
    date: "2026-10-20",
    status: "new",
  },
  {
    id: "e2",
    listingId: "l6",
    name: "Zainab Musa",
    message: "Can the rent be paid in two instalments?",
    date: "2026-10-19",
    status: "replied",
  },
  {
    id: "e3",
    listingId: "l9",
    name: "Abdul Kabir",
    message: "Please share the survey plan before I visit.",
    date: "2026-10-17",
    status: "new",
  },
];

export const CURRENT_AGENT_ID = "a1";

export function formatNaira(n: number, deal?: Deal, perYear = " / year") {
  return "₦" + n.toLocaleString("en-NG") + (deal === "rent" ? perYear : "");
}

/** Price text for a listing. */
export function formatListingPrice(
  l: Pick<Listing, "price" | "deal" | "rentPeriod">,
  t: (s: string) => string = (s) => s,
) {
  const year = ` ${t((l as Listing).rentPeriod === "month" ? "/ month" : "/ year")}`;
  return formatNaira(l.price, l.deal, year);
}

/** Short, easy-to-read form of a large amount, e.g. "₦25 million". Null below one million. */
export function shortNaira(n: number, t: (s: string) => string = (s) => s): string | null {
  if (n < 1_000_000) return null;
  const v = n >= 1_000_000_000 ? n / 1_000_000_000 : n / 1_000_000;
  const unit = n >= 1_000_000_000 ? t("billion") : t("million");
  return `₦${Number(v.toFixed(2)).toLocaleString("en-NG")} ${unit}`;
}

/** Size text for houses and shops; null when no measurement was given. */
export function sizeText(l: Pick<Listing, "category" | "shopSize">): string | null {
  return l.category === "shop" && l.shopSize?.trim() ? l.shopSize.trim() : null;
}

export const DEAL_LABEL: Record<Deal, string> = { rent: "For Rent", sale: "For Sale" };

export const CATEGORY_LABEL: Record<Category, string> = {
  house: "House",
  shop: "Shop",
  land: "Land",
};

/** "1 Bed" / "2 Beds" etc. */
export const plural = (n: number | undefined, one: string, many: string) =>
  (n ?? 0) === 1 ? one : many;
