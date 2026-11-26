import { logAudit } from "@/lib/admin";
import { findAgent } from "@/lib/portal";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { B, Countdown, DemoNote, ErrorBox, SecretInput } from "@/components/rf/portal-ui";
import { getPortal, QUESTIONS, resetPin, resetQuestion, setPortal, type Bi } from "@/lib/portal";
import { isValidPhone } from "@/lib/auth";
import { getState } from "@/lib/store";
import { api } from "@/lib/api";

export const Route = createFileRoute("/agent/forgot")({ component: Forgot });

function Forgot() {
  const [phone, setPhone] = useState("");
  const [q, setQ] = useState<number | null>(null);
  const [answer, setAnswer] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState<Bi | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [done, setDone] = useState(false);

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPhone(phone)) return setError({ en: "Enter a valid phone number", ha: "Shigar da lambar waya daidai" });
    setError(null);

    try {
      const res = await api.auth.agentForgotPinQuestion(phone);
      if (res && res.question_id) {
        setQ(res.question_id);
        return;
      }
    } catch (apiErr: any) {
      if (apiErr.status === 400 || apiErr.status === 404) {
        setError({ en: apiErr.message || "No security question set for this phone", ha: "Babu tambayar tsaro da aka saita don wannan lambar waya" });
        return;
      }
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 30 * 60_000);
        setError({ en: "Too many wrong attempts. Try again in 30 minutes", ha: "An gwada ba daidai ba sau da yawa. Sake gwadawa bayan minti 30" });
        return;
      }
    }

    setQ(resetQuestion(getPortal(), getState().agents, phone));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await api.auth.agentForgotPinReset({
        phone,
        answer,
        new_pin: pin,
        confirm_pin: pin2,
      });
      return setDone(true);
    } catch (apiErr: any) {
      if (apiErr.status === 400) {
        setError({ en: apiErr.message || "Answer or details not correct", ha: "Amsa ko bayanai ba daidai ba ne" });
        return;
      }
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 30 * 60_000);
        setError({ en: "Too many wrong answers. Try again in 30 minutes", ha: "Amsa ba daidai ba sau da yawa. Sake gwadawa bayan minti 30" });
        return;
      }
    }

    const { state, result } = resetPin(getPortal(), getState().agents, phone, answer, pin, pin2, Date.now());
    setPortal(state);
    const a = findAgent(getState().agents, phone);
    const target = a ? `${a.name} (${a.code})` : "Unknown phone";
    if (result.ok) { logAudit(target, "Agent PIN reset with security question (all sessions ended)", target); return setDone(true); }
    if (result.lockedUntil && result.lockedUntil - Date.now() > 31 * 60_000) logAudit("agent", "Forgot-PIN locked for 10 hours", target);
    else if (result.lockedUntil && result.lockedUntil !== lockedUntil) logAudit("agent", "Forgot-PIN locked for 30 minutes", target);
    setError(result.error);
    setLockedUntil(result.lockedUntil ?? 0);
  };

  if (done)
    return (
      <div className="card-base mx-auto max-w-sm p-5">
        <B className="font-bold" t={{ en: "PIN changed. All sessions have been signed out.", ha: "An canza PIN. An fitar da duk zaman shiga." }} />
        <Link to="/agent" className="btn-primary mt-4 w-full">Sign in / Shiga</Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-extrabold"><B t={{ en: "Reset your PIN", ha: "Sake saita PIN" }} /></h1>
      {q == null ? (
        <form onSubmit={lookup} className="card-base mt-4 space-y-4 p-5">
          <div>
            <label htmlFor="ph" className="mb-1 block text-sm font-semibold"><B t={{ en: "Phone number", ha: "Lambar waya" }} /></label>
            <input id="ph" className="input-base" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <ErrorBox error={error} />
          <button className="btn-primary w-full">Continue / Ci gaba</button>
        </form>
      ) : (
        <form onSubmit={submit} className="card-base mt-4 space-y-4 p-5">
          <p className="rounded-md bg-muted p-3 text-sm font-semibold"><B t={QUESTIONS[q]!} /></p>
          <SecretInput id="ans" label={{ en: "Your answer", ha: "Amsarka" }} value={answer} onChange={setAnswer} />
          <SecretInput id="rp" pin label={{ en: "New 6-digit PIN", ha: "Sabon PIN mai lambobi 6" }} value={pin} onChange={setPin} />
          <SecretInput id="rp2" pin label={{ en: "Type the new PIN again", ha: "Sake rubuta sabon PIN" }} value={pin2} onChange={setPin2} />
          {lockedUntil > Date.now() ? (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <B t={{ en: "Too many wrong answers. Try again in", ha: "Amsa ba daidai ba sau da yawa. Sake gwadawa bayan" }} />{" "}
              <Countdown until={lockedUntil} onDone={() => { setLockedUntil(0); setError(null); }} />
            </div>
          ) : (
            <ErrorBox error={error} />
          )}
          <button className="btn-primary w-full" disabled={lockedUntil > Date.now()}>Reset PIN / Sake saita PIN</button>
        </form>
      )}
      <DemoNote>No email or SMS. 3 wrong answers lock reset for 30 minutes; a third lock in one day locks for 10 hours. Checked in this browser only.</DemoNote>
      <Link to="/agent" className="mt-3 block text-center text-sm font-semibold text-primary">Back to sign in / Koma shiga</Link>
    </div>
  );
}
