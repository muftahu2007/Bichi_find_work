import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { B, Countdown, ErrorBox, SecretInput } from "@/components/rf/portal-ui";
import { QUESTIONS, type Bi } from "@/lib/portal";
import { isValidPhone } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { api } from "@/lib/api";

export const Route = createFileRoute("/agent/forgot")({ component: Forgot });

function Forgot() {
  const t = useT();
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
    if (!isValidPhone(phone))
      return setError({ en: "Enter a valid phone number", ha: "Shigar da lambar waya daidai" });
    setError(null);

    try {
      const res = await api.auth.agentForgotPinQuestion(phone);
      if (res && res.question_id) {
        setQ(res.question_id);
        return;
      }
      setError({
        en: "No security question set for this phone",
        ha: "Babu tambayar tsaro da aka saita don wannan lambar waya",
      });
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 30 * 60_000);
        setError({
          en: "Too many wrong attempts. Try again in 30 minutes",
          ha: "An gwada ba daidai ba sau da yawa. Sake gwadawa bayan minti 30",
        });
        return;
      }
      setError({
        en: apiErr.message || "No security question set for this phone",
        ha:
          apiErr.status === 0
            ? "Ba a iya haɗawa da uwar garke ba."
            : "Babu tambayar tsaro da aka saita don wannan lambar waya",
      });
    }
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
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 30 * 60_000);
        setError({
          en: "Too many wrong answers. Try again in 30 minutes",
          ha: "Amsa ba daidai ba sau da yawa. Sake gwadawa bayan minti 30",
        });
        return;
      }
      setError({
        en: apiErr.message || "Answer or details not correct",
        ha:
          apiErr.status === 0
            ? "Ba a iya haɗawa da uwar garke ba."
            : "Amsa ko bayanai ba daidai ba ne",
      });
    }
  };

  if (done)
    return (
      <div className="card-base mx-auto max-w-sm p-5">
        <B
          className="font-bold"
          t={{
            en: "PIN changed. All sessions have been signed out.",
            ha: "An canza PIN. An fitar da duk zaman shiga.",
          }}
        />
        <Link to="/agent" className="btn-primary mt-4 w-full">
          {t("Sign in")}
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-extrabold">
        <B t={{ en: "Reset your PIN", ha: "Sake saita PIN" }} />
      </h1>
      {q == null ? (
        <form onSubmit={lookup} className="card-base mt-4 space-y-4 p-5">
          <div>
            <label htmlFor="ph" className="mb-1 block text-sm font-semibold">
              <B t={{ en: "Phone number", ha: "Lambar waya" }} />
            </label>
            <input
              id="ph"
              className="input-base"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <ErrorBox error={error} />
          <button className="btn-primary w-full">{t("Continue")}</button>
        </form>
      ) : (
        <form onSubmit={submit} className="card-base mt-4 space-y-4 p-5">
          <p className="rounded-md bg-muted p-3 text-sm font-semibold">
            <B t={QUESTIONS[q]!} />
          </p>
          <SecretInput
            id="ans"
            label={{ en: "Your answer", ha: "Amsarka" }}
            value={answer}
            onChange={setAnswer}
          />
          <SecretInput
            id="rp"
            pin
            label={{ en: "New 6-digit PIN", ha: "Sabon PIN mai lambobi 6" }}
            value={pin}
            onChange={setPin}
          />
          <SecretInput
            id="rp2"
            pin
            label={{ en: "Type the new PIN again", ha: "Sake rubuta sabon PIN" }}
            value={pin2}
            onChange={setPin2}
          />
          {lockedUntil > Date.now() ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <B
                t={{
                  en: "Too many wrong answers. Try again in",
                  ha: "Amsa ba daidai ba sau da yawa. Sake gwadawa bayan",
                }}
              />{" "}
              <Countdown
                until={lockedUntil}
                onDone={() => {
                  setLockedUntil(0);
                  setError(null);
                }}
              />
            </div>
          ) : (
            <ErrorBox error={error} />
          )}
          <button className="btn-primary w-full" disabled={lockedUntil > Date.now()}>
            {t("Reset PIN")}
          </button>
        </form>
      )}
      <Link to="/agent" className="mt-3 block text-center text-sm font-semibold text-primary">
        {t("Back to sign in")}
      </Link>
    </div>
  );
}
