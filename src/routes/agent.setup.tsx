import { logAudit } from "@/lib/admin";
import { getState } from "@/lib/store";
const who = (id: string) => { const a = getState().agents.find((x) => x.id === id); return a ? `${a.name} (${a.code})` : id; };
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { B, DemoNote, ErrorBox, QuestionSelect, SecretInput, useGuardedAction } from "@/components/rf/portal-ui";
import { answerError, completeSetup, demoTempCheck, getPortal, newPinError, setPortal, type Bi } from "@/lib/portal";
import { api, getAuthUser, getToken, setAuthUser } from "@/lib/api";

export const Route = createFileRoute("/agent/setup")({ component: Setup });

function Setup() {
  const navigate = useNavigate();
  const guard = useGuardedAction();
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
    const err = newPinError(pin, pin2) ?? (getToken() ? null : demoTempCheck(getPortal(), id, pin));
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
      if (getToken()) {
        await api.auth.firstLoginSetup({
          new_pin: pin,
          confirm_pin: pin2,
          security_question_id: q ?? undefined,
          security_answer: a1,
          confirm_security_answer: a2,
        });
        const user = getAuthUser();
        if (user) setAuthUser({ ...user, mustChangePin: false });
        toast.success("Setup complete / An gama saiti");
        navigate({ to: "/agent/listings" });
        return;
      }
    } catch (apiErr: any) {
      setError({ en: apiErr.message || "Setup failed", ha: apiErr.message || "Saiti bai yi nasara ba" });
      return;
    }

    const { state, error: err } = completeSetup(getPortal(), id, pin, pin2, q, a1, a2);
    if (err) return setError(err);
    setPortal(state);
    logAudit(who(id), "Agent set new PIN and security question (first sign-in)", who(id));
    toast.success("Setup complete / An gama saiti");
    navigate({ to: "/agent/listings" });
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-extrabold"><B t={{ en: "Set up your account", ha: "Saita asusunka" }} /></h1>
      <p className="mt-1 text-sm text-muted-foreground">Step {step} of 2 / Mataki {step} cikin 2</p>
      {step === 1 ? (
        <form onSubmit={next} className="card-base mt-4 space-y-4 p-5">
          <SecretInput id="np" pin label={{ en: "New 6-digit PIN", ha: "Sabon PIN mai lambobi 6" }} value={pin} onChange={setPin} />
          <SecretInput id="np2" pin label={{ en: "Type the new PIN again", ha: "Sake rubuta sabon PIN" }} value={pin2} onChange={setPin2} />
          <ErrorBox error={error} />
          <button className="btn-primary w-full">Next / Gaba</button>
        </form>
      ) : (
        <form onSubmit={finish} className="card-base mt-4 space-y-4 p-5">
          <QuestionSelect id="sq" value={q} onChange={setQ} />
          <SecretInput id="a1" label={{ en: "Answer", ha: "Amsa" }} value={a1} onChange={setA1} />
          <SecretInput id="a2" label={{ en: "Type the answer again", ha: "Sake rubuta amsar" }} value={a2} onChange={setA2} />
          <ErrorBox error={error} />
          <div className="flex gap-2">
            <button type="button" className="btn-outline flex-1" onClick={() => { setError(null); setStep(1); }}>Back / Baya</button>
            <button className="btn-primary flex-1">Finish / Gama</button>
          </div>
        </form>
      )}
      <DemoNote>Nothing is saved until you press Finish. If you leave now, setup is required again next time.</DemoNote>
    </div>
  );
}
