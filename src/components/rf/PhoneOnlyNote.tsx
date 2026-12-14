import { Smartphone } from "lucide-react";

/** Seekers have no accounts: Saved and My Enquiries live only in this browser. */
export function PhoneOnlyNote() {
  return (
    <p className="mb-4 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
      <Smartphone className="h-4 w-4 shrink-0" /> Saved on this phone only / An ajiye a wannan wayar
      kawai
    </p>
  );
}
