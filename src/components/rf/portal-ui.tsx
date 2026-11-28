import { useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, LogOut } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { getState } from "@/lib/store";
import { getActiveAgentSession, getPortal, portalLogout, QUESTIONS, MSG, type Bi } from "@/lib/portal";
import { api, setToken } from "@/lib/api";

/** English text with Hausa underneath. */
export function B({ t, className }: { t: Bi; className?: string }) {
  return (
    <span className={className}>
      {t.en}
      <span className="block text-[0.85em] font-normal text-muted-foreground">{t.ha}</span>
    </span>
  );
}
export const bi = (t: Bi) => `${t.en} / ${t.ha}`;

export function DemoNote({ children }: { children: ReactNode }) {
  return null;
}

export function ErrorBox({ error }: { error: Bi | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
      <B t={error} />
    </div>
  );
}

export function SecretInput({ label, value, onChange, pin, id }: { label: Bi; value: string; onChange: (v: string) => void; pin?: boolean; id: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold"><B t={label} /></label>
      <div className="relative">
        <input
          id={id}
          className="input-base pr-12"
          type={show ? "text" : "password"}
          inputMode={pin ? "numeric" : "text"}
          pattern={pin ? "[0-9]*" : undefined}
          maxLength={pin ? 6 : 80}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(pin ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide / Ɓoye" : "Show / Nuna"}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export function QuestionSelect({ value, onChange, id }: { value: number | null; onChange: (q: number | null) => void; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold"><B t={{ en: "Security question", ha: "Tambayar tsaro" }} /></label>
      <select id={id} className="input-base" value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">— Choose / Zaɓi —</option>
        {Object.entries(QUESTIONS).map(([k, q]) => (
          <option key={k} value={k}>{q.en} / {q.ha}</option>
        ))}
      </select>
    </div>
  );
}

export function Countdown({ until, onDone }: { until: number; onDone?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, until - now);
  useEffect(() => { if (left === 0) onDone?.(); }, [left, onDone]);
  const h = Math.floor(left / 3600_000);
  const m = Math.floor((left % 3600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return <strong className="tabular-nums">{h ? `${h}:` : ""}{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}</strong>;
}

/**
 * Simulated server check before every portal action: returns the agent id,
 * or logs out (session ended / account suspended) and returns null.
 */
export function useGuardedAction() {
  const navigate = useNavigate();
  return (): string | null => {
    const v = getActiveAgentSession(getPortal(), getState().agents);
    if (!v || v.agent.status !== "active") {
      api.auth.logout().catch(() => {});
      setToken(null);
      portalLogout();
      if (v) toast.error(bi(MSG.suspended));
      navigate({ to: "/agent" });
      return null;
    }
    return v.agent.id;
  };
}

export function LogoutButton() {
  const navigate = useNavigate();
  return (
    <button
      className="btn-outline px-3! py-2! text-sm"
      onClick={() => {
        api.auth.logout().catch(() => {});
        setToken(null);
        portalLogout();
        navigate({ to: "/agent" });
      }}
    >
      <LogOut className="h-4 w-4" /> Log out / Fita
    </button>
  );
}
