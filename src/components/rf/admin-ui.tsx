import { Copy, Eye, EyeOff, ShieldAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { currentAdmin, useAdmin, type Admin } from "@/lib/admin";
import { useAuthUser } from "@/lib/api";
import { useT } from "@/lib/i18n";

export function useMe(): Admin | null {
  useAdmin();
  useAuthUser();
  return currentAdmin();
}

export function AField({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function PwInput({
  value,
  onChange,
  label,
  autoComplete = "current-password",
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <AField label={label}>
      <span className="relative block">
        <input
          className="input-base pr-12"
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide" : "Show"}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </span>
    </AField>
  );
}

export function AError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive"
    >
      {error}
    </p>
  );
}

/** Shows a one-time secret (PIN, password, codes). Once closed it cannot be viewed again. */
export function OnceBox({
  title,
  values,
  onClose,
}: {
  title: string;
  values: string[];
  onClose: () => void;
}) {
  const t = useT();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4"
    >
      <div className="card-base w-full max-w-sm p-5">
        <p className="font-bold">{title}</p>
        <p className="mt-1 text-sm text-warning">
          {t("Shown once only. Write it down now — it cannot be viewed again.")}
        </p>
        <div className="mt-3 space-y-2">
          {values.map((v) => (
            <div
              key={v}
              className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 font-mono text-lg font-bold tracking-wider"
            >
              {v}
              <button
                type="button"
                aria-label={t("Copy")}
                onClick={() => {
                  void navigator.clipboard?.writeText(v);
                  toast.success(t("Copied"));
                }}
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <button className="btn-primary mt-4 w-full" onClick={onClose}>
          {t("I have written it down")}
        </button>
      </div>
    </div>
  );
}

export function SuperOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  const t = useT();
  if (me?.role !== "super")
    return (
      <div className="card-base mx-auto mt-6 max-w-md p-6 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-warning" />
        <p className="mt-2 text-lg font-bold">{t("Super Admin only")}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("You do not have permission to open this page.")}
        </p>
      </div>
    );
  return <>{children}</>;
}

export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
