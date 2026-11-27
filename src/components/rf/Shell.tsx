import { Link } from "@tanstack/react-router";
import { Heart, Home, MessageSquare, Search, Briefcase, ShieldCheck, FlaskConical, Languages } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { actions, useStore } from "@/lib/store";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Home className="h-5 w-5" />
      </span>
      <span className="leading-tight">
        <span className="block text-lg font-extrabold text-primary">BichiFind</span>
        <span className="block text-xs text-muted-foreground">Bichi LGA • Kano State</span>
      </span>
    </Link>
  );
}

export function LanguageSwitch() {
  const { lang } = useStore();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <div role="group" aria-label="Language / Harshe" className="flex items-center rounded-md border bg-card p-0.5 text-xs font-semibold">
      <Languages className="mx-1 h-4 w-4 text-muted-foreground" />
      {(["en", "ha"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => actions.setLang(l)}
          className={lang === l ? "rounded bg-primary px-2 py-1 text-primary-foreground" : "rounded px-2 py-1 text-muted-foreground"}
        >
          {l === "en" ? "EN" : "HA"}
        </button>
      ))}
    </div>
  );
}

const navCls = "rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground";
const navActive = { className: "rounded-md px-3 py-2 text-sm font-semibold bg-primary-soft text-primary" };

export function Header() {
  const t = useT();
  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          <Link to="/search" className={navCls} activeProps={navActive}>{t("Search")}</Link>
          <Link to="/saved" className={navCls} activeProps={navActive}>{t("Saved")}</Link>
          <Link to="/enquiries" className={navCls} activeProps={navActive}>{t("My Enquiries")}</Link>
          <Link to="/verify" className={navCls} activeProps={navActive}>{t("Check agent")}</Link>
          <span className="ml-2"><LanguageSwitch /></span>
        </nav>
        <div className="flex items-center gap-1 md:hidden">
          <LanguageSwitch />
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  const t = useT();
  const items = [
    { to: "/", label: "Home", icon: Home },
    { to: "/search", label: "Search", icon: Search },
    { to: "/saved", label: "Saved", icon: Heart },
    { to: "/enquiries", label: "Enquiries", icon: MessageSquare },
    { to: "/verify", label: "Check agent", icon: ShieldCheck },
  ] as const;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-card md:hidden">
      <div className="grid grid-cols-5">
        {items.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            activeOptions={{ exact: true }}
            className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground"
            activeProps={{ className: "flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold text-primary" }}
          >
            <Icon className="h-5 w-5" />
            {t(label)}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:pb-12">{children}</main>;
}

export function DemoBadge({ label }: { label: string }) {
  const t = useT();
  if (import.meta.env.VITE_DEMO_MODE !== "true") return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
      <FlaskConical className="h-4 w-4" />
      <strong>{t("Demo Mode")}</strong>
      <span className="text-foreground/70">— {t(label)}. {t("Sample data only, saved in this browser.")}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: typeof Home; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card-base flex flex-col items-center px-6 py-14 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
        <Icon className="h-7 w-7" />
      </span>
      <h3 className="mt-4 text-lg font-bold">{title}</h3>
      <p className="mt-1 max-w-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Button that asks for confirmation before running a destructive action. */
export function ConfirmAction({
  trigger,
  title,
  text,
  confirmLabel,
  onConfirm,
  className,
}: {
  trigger: ReactNode;
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <AlertDialog>
      <AlertDialogTrigger className={className}>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
