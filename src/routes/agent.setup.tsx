import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  B,
  ErrorBox,
  QuestionSelect,
  SecretInput,
  useGuardedAction,
} from "@/components/rf/portal-ui";
import { answerError, newPinError, type Bi } from "@/lib/portal";
import { useT } from "@/lib/i18n";
import { api, getAuthUser, setAuthUser } from "@/lib/api";

export const Route = createFileRoute("/agent/setup")({ component: Setup });

function Setup() {
  const navigate = useNavigate();
  const guard = useGuardedAction();
  const t = useT();
  const [step, setStep] = useState<1 | 2>(1);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [q, setQ] = useState<number | null>(null);
  const [a1, setA1] = useState("");
  const [a2, setA2] = useState("");
  const [error, setError] = useState<Bi | null>(null);

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    const id = guard();
    if (!id) return;
    const err = newPinError(pin, pin2);
    setError(err);
    if (!err) setStep(2);
  };

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = guard();
    if (!id) return;
    const pre = answerError(q, a1, a2);
    if (pre) return setError(pre);

    try {
      await api.auth.firstLoginSetup({
        new_pin: pin,
        confirm_pin: pin2,
        ...(q != null ? { security_question_id: q } : {}),
        security_answer: a1,
        confirm_security_answer: a2,
      });
      const user = getAuthUser();
      if (user) setAuthUser({ ...user, mustChangePin: false });
      toast.success(t("Setup complete"));
      navigate({ to: "/agent/listings" });
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      setError({
        en: apiErr.message || "Setup failed",
        ha: apiErr.message || "Saiti bai yi nasara ba",
      });
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-extrabold">
        <B t={{ en: "Set up your account", ha: "Saita asusunka" }} />
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Step {step} of 2", { step })}
      </p>
      {step === 1 ? (
        <form onSubmit={next} className="card-base mt-4 space-y-4 p-5">
          <SecretInput
            id="np"
            pin
            label={{ en: "New 6-digit PIN", ha: "Sabon PIN mai lambobi 6" }}
            value={pin}
            onChange={setPin}
          />
          <SecretInput
            id="np2"
            pin
            label={{ en: "Type the new PIN again", ha: "Sake rubuta sabon PIN" }}
            value={pin2}
            onChange={setPin2}
          />
          <ErrorBox error={error} />
          <button className="btn-primary w-full">{t("Next")}</button>
        </form>
      ) : (
        <form onSubmit={finish} className="card-base mt-4 space-y-4 p-5">
          <QuestionSelect id="sq" value={q} onChange={setQ} />
          <SecretInput id="a1" label={{ en: "Answer", ha: "Amsa" }} value={a1} onChange={setA1} />
          <SecretInput
            id="a2"
            label={{ en: "Type the answer again", ha: "Sake rubuta amsar" }}
            value={a2}
            onChange={setA2}
          />
          <ErrorBox error={error} />
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-outline flex-1"
              onClick={() => {
                setError(null);
                setStep(1);
              }}
            >
              {t("Back")}
            </button>
            <button className="btn-primary flex-1">{t("Finish")}</button>
          </div>
        </form>
      )}
    </div>
  );
}
