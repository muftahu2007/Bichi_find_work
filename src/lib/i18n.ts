import { useStore } from "./store";

export type Lang = "en" | "ha";

// Hausa translations for public-site strings. Missing keys fall back to English.
const HA: Record<string, string> = {
  "No longer available": "Ba ta nan yanzu",
  Remove: "Cire",
  Listing: "Kadara",
  "View property": "Duba kadarar",
  "Clear history": "Share tarihi",
  "Clear your contact history?": "A share tarihin tuntuɓarka?",
  "This removes the list from this phone. Agents are not affected.":
    "Wannan zai cire jerin daga wannan wayar. Ba zai shafi wakilai ba.",
  "No enquiries yet": "Babu tambaya tukuna",
  "Properties you call or WhatsApp from this phone will appear here.":
    "Kadarorin da ka kira ko ka yi wa WhatsApp daga wannan wayar za su bayyana a nan.",
  Called: "An kira",
  "WhatsApp message": "Saƙon WhatsApp",
  "Contacted association": "An tuntuɓi ƙungiya",
  Home: "Gida",
  Search: "Nema",
  Saved: "Ajiyayyu",
  Enquiries: "Tambayoyi",
  "Check agent": "Duba wakili",
  "Agent Portal": "Shafin wakili",
  Association: "Ƙungiya",
  "My enquiries": "Tambayoyina",
  "Send an enquiry": "Aika tambaya",
  "Send enquiry": "Aika tambaya",
  "/ year": "/ shekara",
  "/ month": "/ wata",
  Area: "Unguwa",
  "All areas": "Duk unguwanni",
  "Price period": "Lokacin biya",
  "Per annum": "A shekara",
  "Per month": "A wata",
  House: "Gida",
  Shop: "Shago",
  Land: "Fili",
  "Plot size": "Girman fili",
  "e.g. 1 plot, 50 × 100 feet": "misali 1 fili, ƙafa 50 × 100",
  "Write it the way you would tell a buyer, for example: Half plot, 2 plots, 50 × 50 each, 1 acre.":
    "Rubuta shi yadda za ka faɗa wa mai saye, misali: Rabin fili, filaye 2, 50 × 50 kowanne, eka 1.",
  "Enter the plot size.": "Shigar da girman fili.",
  "Plot size can be at most 100 characters.": "Girman fili bai wuce haruffa 100 ba.",
  "For Rent": "Na haya",
  "For Sale": "Na sayarwa",
  All: "Duka",
  "Featured Houses": "Fitattun gidaje",
  "Featured Shops": "Fitattun shaguna",
  "Featured Land": "Fitattun filaye",
  "View all": "Duba duka",
  "No listings found. Try changing your filters.": "Ba a sami kadara ba. Gwada canza zaɓuɓɓukanka.",
  million: "miliyan",
  billion: "biliyan",
  "Size (optional)": "Girma (ba dole ba)",
  Other: "Wani",
  "Not specified": "Ba a bayyana ba",
  "No size given": "Ba a bayar da girma ba",
  "Check an agent": "Duba wakili",
  "Enter the agent's ID (for example RF-001) or their phone number.":
    "Shigar da lambar shaidar wakili (misali RF-001) ko lambar wayarsa.",
  "Agent ID or phone number": "Lambar wakili ko lambar waya",
  Check: "Duba",
  "We could not verify this agent. Please be careful and contact the Association Office.":
    "Ba mu iya tabbatar da wannan wakili ba. Don Allah a yi hankali kuma a tuntuɓi ofishin ƙungiya.",
  "This agent is currently suspended, contact the admin.":
    "An dakatar da wannan wakili a yanzu, a tuntuɓi mai gudanarwa.",
  "Verified Agent": "Wakili tabbatacce",
  Ward: "Mazaba",
  "Bichi Agents Association": "Ƙungiyar wakilai ta Bichi",
  "Browse listings": "Duba kadarori",
  "Sample phone numbers in this demo.": "Lambobin waya na gwaji ne a wannan samfurin.",
  Call: "Kira",
  Size: "Girma",
  Cancel: "Soke",
  Confirm: "Tabbatar",
  "via association": "ta ƙungiya",
  "1 enquiry": "tambaya 1",
  "{n} enquiries": "{n} tambayoyi",
  "Enquiries per listing": "Tambayoyi a kowace kadara",
};

export function translate(lang: Lang, s: string) {
  return lang === "ha" ? (HA[s] ?? s) : s;
}

export function useT() {
  const { lang } = useStore();
  return (s: string, vars?: Record<string, string | number>) =>
    translate(lang, s).replace(/\{(\w+)\}/g, (m, k: string) =>
      vars && k in vars ? String(vars[k]) : m,
    );
}
