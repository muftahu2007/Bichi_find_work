import { Check, Home, Store, Trees } from "lucide-react";
import type { Category } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Category; label: string; hint: string; icon: typeof Home }[] = [
  { value: "house", label: "House", hint: "Homes & rooms", icon: Home },
  { value: "shop", label: "Shop", hint: "Shops & offices", icon: Store },
  { value: "land", label: "Land", hint: "Plots & farmland", icon: Trees },
];

export function CategoryPicker({
  value,
  onChange,
}: {
  value: Category;
  onChange: (c: Category) => void;
}) {
  const t = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t("Property category")}
      className="grid grid-cols-3 gap-2 sm:gap-3"
    >
      {OPTIONS.map(({ value: v, label, hint, icon: Icon }) => {
        const active = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(v)}
            className={cn(
              "relative flex flex-col items-center gap-1.5 rounded-xl border-2 px-2 py-4 transition-colors",
              active
                ? "border-primary bg-primary text-primary-foreground shadow-md"
                : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary-soft",
            )}
          >
            {active && (
              <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-primary-foreground text-primary">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
            <Icon className="h-7 w-7" />
            <span className="text-base font-bold">{t(label)}</span>
            <span
              className={cn(
                "hidden text-xs sm:block",
                active ? "text-primary-foreground/85" : "text-muted-foreground",
              )}
            >
              {t(hint)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
