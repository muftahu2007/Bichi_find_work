import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { useState } from "react";
import { B, Countdown, ErrorBox, SecretInput } from "@/components/rf/portal-ui";
import type { Bi } from "@/lib/portal";
import { useT } from "@/lib/i18n";
import { api } from "@/lib/api";

export const Route = createFileRoute("/agent/")({ component: Login });

function Login() {
  const navigate = useNavigate();
  const t = useT();
  const [id, setId] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<Bi | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const res = await api.auth.agentLogin(id, pin);
      navigate({ to: res.must_change_pin ? "/agent/setup" : "/agent/listings" });
      return;
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      if (apiErr.status === 403 && apiErr.message?.toLowerCase().includes("suspend")) {
        setError({
          en: "Account not active, contact administrator.",
          ha: "Asusun ba ya aiki, tuntuɓi shugaba.",
        });
        return;
      }
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 15 * 60_000);
        setError({
          en: "Too many wrong PINs. Try again in 15 minutes",
          ha: "PIN ba daidai ba sau da yawa. Sake gwadawa bayan minti 15",
        });
        return;
      }
      setError({
        en: apiErr.message || "Phone or PIN not correct",
        ha:
          apiErr.status === 0
            ? "Ba a iya haɗawa da uwar garke ba."
            : "Lamba ko PIN ba daidai ba ne",
      });
      if (apiErr.status && apiErr.status > 0) setPin("");
    }
  };

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-extrabold">
        <B t={{ en: "Agent sign in", ha: "Shiga a matsayin wakili" }} />
      </h1>
      <form onSubmit={submit} className="card-base mt-4 space-y-4 p-5">
        <div>
          <label htmlFor="ident" className="mb-1 block text-sm font-semibold">
            <B t={{ en: "Phone number or email", ha: "Lambar waya ko imel" }} />
          </label>
          <input
            id="ident"
            className="input-base"
            inputMode="tel"
            autoComplete="username"
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="0800 000 0001"
          />
        </div>
        <SecretInput
          id="pin"
          pin
          label={{ en: "6-digit PIN", ha: "PIN mai lambobi 6" }}
          value={pin}
          onChange={setPin}
        />
        {lockedUntil > Date.now() ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <B
              t={{
                en: "Too many wrong PINs. Try again in",
                ha: "PIN ba daidai ba sau da yawa. Sake gwadawa bayan",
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
          <LogIn className="h-4 w-4" /> {t("Sign in")}
        </button>
        <Link to="/agent/forgot" className="block text-center text-sm font-semibold text-primary">
          {t("Forgot PIN?")}
        </Link>
      </form>
    </div>
  );
}
