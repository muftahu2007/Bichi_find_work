import { FlaskConical, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { DEMO_KEYS } from "@/lib/admin";
import { ConfirmAction } from "./Shell";

const RECOVERY_CODES = ["K7M2-P9QD", "T4XW-8HNB", "R3VJ-6CZL", "H8QF-2MSE", "W5GY-9KTA"];

function resetDemo() {
  for (const k of DEMO_KEYS) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  }
  window.location.href = "/";
}

/** Floating demo helper shown only when VITE_DEMO_MODE=true. */
export function DemoGuide() {
  const [open, setOpen] = useState(false);
  if (import.meta.env.VITE_DEMO_MODE !== "true") return null;
  return (
    <div className="fixed bottom-20 right-4 z-40 flex flex-col items-end md:bottom-6">
      {open && (
        <div
          role="dialog"
          aria-label="Demo guide"
          className="card-base mb-3 max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-4 text-sm shadow-xl"
        >
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 font-bold text-warning">
              <FlaskConical className="h-4 w-4" /> DEMO ONLY
            </p>
            <button type="button" aria-label="Close demo guide" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Remove this guide before the real build.</p>
          <ul className="mt-3 space-y-1 font-semibold">
            <li>Public site — /</li>
            <li>Agent portal — /agent</li>
            <li>Admin dashboard — /admin</li>
          </ul>
          <p className="mt-3 font-bold">Admin logins</p>
          <ul className="mt-1 space-y-0.5 font-mono text-xs">
            <li>superadmin / Demo@1234</li>
            <li>
              adminb / Temp@5678{" "}
              <span className="font-sans text-muted-foreground">(must change at first sign-in)</span>
            </li>
          </ul>
          <p className="mt-3 font-bold">Super Admin recovery codes</p>
          <ul className="mt-1 space-y-0.5 font-mono text-xs">
            {RECOVERY_CODES.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="mt-3 font-bold">Agent logins (phone / PIN)</p>
          <ul className="mt-1 space-y-0.5 font-mono text-xs">
            <li>
              08000000001 / 135790{" "}
              <span className="font-sans text-muted-foreground">(first sign-in setup)</span>
            </li>
            <li>08000000002 / 482915</li>
            <li>08000000003 or bala@example.com / 482915</li>
          </ul>
          <p className="mt-3 text-xs">First assign areas to wards under Admin → Wards &amp; areas, then areas will show in the agent listing form.</p>
          <p className="mt-1 text-xs text-muted-foreground">Suspended agent test: the Saye listing "Half Plot of Land" (RF-004).</p>
          <ConfirmAction
            className="btn-outline mt-4 w-full text-sm"
            trigger={
              <>
                <RotateCcw className="h-4 w-4" /> Reset demo data
              </>
            }
            title="Reset demo data?"
            text="This clears everything saved in this browser (listings, agents, admin accounts) and restores the original demo data."
            confirmLabel="Reset"
            onConfirm={resetDemo}
          />
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground shadow-lg"
      >
        <FlaskConical className="h-4 w-4" /> Demo guide
      </button>
    </div>
  );
}
