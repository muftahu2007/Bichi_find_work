import { logAudit } from "@/lib/admin";
import { findAgent } from "@/lib/portal";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { useState } from "react";
import { B, Countdown, DemoNote, ErrorBox, SecretInput } from "@/components/rf/portal-ui";
import { getPortal, login, setPortal, type Bi } from "@/lib/portal";
import { getState, actions } from "@/lib/store";
import { api } from "@/lib/api";

export const Route = createFileRoute("/agent/")({ component: Login });

function Login() {
  const navigate = useNavigate();
  const [id, setId] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<Bi | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const res = await api.auth.agentLogin(id, pin);
      actions.login(res.agent_id);
      navigate({ to: res.must_change_pin ? "/agent/setup" : "/agent/listings" });
      return;
    } catch (apiErr: any) {
      if (apiErr.status === 403 && apiErr.message?.toLowerCase().includes("suspend")) {
        setError({ en: "Account not active, contact administrator.", ha: "Asusun ba ya aiki, tuntuɓi shugaba." });
        return;
      }
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 15 * 60_000);
        setError({ en: "Too many wrong PINs. Try again in 15 minutes", ha: "PIN ba daidai ba sau da yawa. Sake gwadawa bayan minti 15" });
        return;
      }
      if (apiErr.status === 400 || apiErr.status === 401) {
        setError({ en: apiErr.message || "Phone or PIN not correct", ha: "Lamba ko PIN ba daidai ba ne" });
        setPin("");
        return;
      }

      // If network fails (backend offline), fall back to simulated local rules
      const wasLocked = lockedUntil > Date.now();
      const { state, result } = login(getPortal(), getState().agents, id, pin, Date.now());
      setPortal(state);
      if (result.ok) {
        navigate({ to: result.mustChangePin ? "/agent/setup" : "/agent/listings" });
        return;
      }
      setPin("");
      setError(result.error);
      setLockedUntil(result.lockedUntil ?? 0);
      const a = findAgent(getState().agents, id);
      const target = a ? `${a.name} (${a.code})` : "Unknown phone/email";
      if (result.lockedUntil && result.lockedUntil > Date.now() && !wasLocked) logAudit("agent", "Agent sign-in locked for 15 minutes", target);
      else if (!result.lockedUntil) logAudit("agent", result.error.en === "Account not active, contact administrator." ? "Suspended agent tried to sign in" : "Failed agent sign-in", target);
    }
  };

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-extrabold"><B t={{ en: "Agent sign in", ha: "Shiga a matsayin wakili" }} /></h1>
      <form onSubmit={submit} className="card-base mt-4 space-y-4 p-5">
        <div>
          <label htmlFor="ident" className="mb-1 block text-sm font-semibold"><B t={{ en: "Phone number or email", ha: "Lambar waya ko imel" }} /></label>
          <input id="ident" className="input-base" inputMode="tel" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} placeholder="0800 000 0001" />
        </div>
        <SecretInput id="pin" pin label={{ en: "6-digit PIN", ha: "PIN mai lambobi 6" }} value={pin} onChange={setPin} />
        {lockedUntil > Date.now() ? (
          <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <B t={{ en: "Too many wrong PINs. Try again in", ha: "PIN ba daidai ba sau da yawa. Sake gwadawa bayan" }} />{" "}
            <Countdown until={lockedUntil} onDone={() => { setLockedUntil(0); setError(null); }} />
          </div>
        ) : (
          <ErrorBox error={error} />
        )}
        <button className="btn-primary w-full" disabled={lockedUntil > Date.now()}><LogIn className="h-4 w-4" /> Sign in / Shiga</button>
        <Link to="/agent/forgot" className="block text-center text-sm font-semibold text-primary">Forgot PIN? / Ka manta PIN?</Link>
        <DemoNote>PIN checks and the 5-try / 15-minute lock run in this browser only. Seed logins: 08000000001 (PIN 135790), 08000000002 or bala@example.com (PIN 482915).</DemoNote>
      </form>
    </div>
  );
}
