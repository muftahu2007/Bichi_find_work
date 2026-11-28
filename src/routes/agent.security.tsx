import { logAudit } from "@/lib/admin";
import { getState } from "@/lib/store";
const who = (id: string) => { const a = getState().agents.find((x) => x.id === id); return a ? `${a.name} (${a.code})` : id; };
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { B, DemoNote, ErrorBox, QuestionSelect, SecretInput, useGuardedAction } from "@/components/rf/portal-ui";
import { answerError, changePin, changeQuestion, getPortal, MSG, newPinError, setPortal, type Bi } from "@/lib/portal";
import { api, getToken } from "@/lib/api";

export const Route = createFileRoute("/agent/security")({ component: Security });

function mapAgentSecurityError(err: any): Bi {
  const msg = String(err?.message || "").trim();
  const low = msg.toLowerCase();
  if (low.includes("current pin is incorrect") || low.includes("current pin not correct")) {
    return MSG.badCurrentPin;
  }
  if (low.includes("do not match")) return MSG.pinMismatch;
  if (low.includes("easy to guess")) return MSG.pinObvious;
  if (low.includes("different from")) return MSG.pinSameOld;
  if (low.includes("6 digits")) return MSG.pinFormat;
  if (low.includes("same answer twice")) return MSG.answerMismatch;
  if (low.includes("at least 2 characters")) return MSG.answerShort;
  if (low.includes("valid security question")) return MSG.noQuestion;
  return { en: msg || "Could not update security settings", ha: msg || "Ba a iya sabunta tsaro ba" };
}

function Security() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <h1 className="text-2xl font-extrabold md:col-span-2"><B t={{ en: "Account security", ha: "Tsaron asusu" }} /></h1>
      <PinForm />
      <QuestionForm />
      <div className="md:col-span-2"><DemoNote>PIN and answer checks run in this browser only.</DemoNote></div>
    </div>
  );
}

function PinForm() {
  const guard = useGuardedAction();
  const [cur, setCur] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [error, setError] = useState<Bi | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = guard();
    if (!id) return;
    if (getToken()) {
      if (!cur) return setError(MSG.badCurrentPin);
      const pe = newPinError(p1, p2);
      if (pe) return setError(pe);
      if (p1 === cur) return setError(MSG.pinSameOld);
      try {
        await api.agent.changePin({ current_pin: cur, new_pin: p1, confirm_pin: p2 });
        setError(null);
        setCur("");
        setP1("");
        setP2("");
        toast.success("PIN changed / An canza PIN");
      } catch (err: any) {
        setError(mapAgentSecurityError(err));
      }
      return;
    }
    const r = changePin(getPortal(), id, cur, p1, p2);
    setError(r.error);
    if (!r.error) { setPortal(r.state); logAudit(who(id), "Agent changed PIN", who(id)); setCur(""); setP1(""); setP2(""); toast.success("PIN changed / An canza PIN"); }
  };
  return (
    <form onSubmit={submit} className="card-base space-y-4 p-5">
      <h2 className="font-bold"><B t={{ en: "Change PIN", ha: "Canza PIN" }} /></h2>
      <SecretInput id="cp" pin label={{ en: "Current PIN", ha: "PIN na yanzu" }} value={cur} onChange={setCur} />
      <SecretInput id="cp1" pin label={{ en: "New PIN", ha: "Sabon PIN" }} value={p1} onChange={setP1} />
      <SecretInput id="cp2" pin label={{ en: "Type the new PIN again", ha: "Sake rubuta sabon PIN" }} value={p2} onChange={setP2} />
      <ErrorBox error={error} />
      <button className="btn-primary w-full">Save / Ajiye</button>
    </form>
  );
}

function QuestionForm() {
  const guard = useGuardedAction();
  const [cur, setCur] = useState("");
  const [q, setQ] = useState<number | null>(null);
  const [a1, setA1] = useState("");
  const [a2, setA2] = useState("");
  const [error, setError] = useState<Bi | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = guard();
    if (!id) return;
    if (getToken()) {
      if (!cur) return setError(MSG.badCurrentPin);
      const ae = answerError(q, a1, a2);
      if (ae) return setError(ae);
      try {
        await api.agent.changeSecurityQuestion({
          current_pin: cur,
          security_question_id: q!,
          security_answer: a1,
          confirm_security_answer: a2,
        });
        setError(null);
        setCur("");
        setQ(null);
        setA1("");
        setA2("");
        toast.success("Question changed / An canza tambaya");
      } catch (err: any) {
        setError(mapAgentSecurityError(err));
      }
      return;
    }
    const r = changeQuestion(getPortal(), id, cur, q, a1, a2);
    setError(r.error);
    if (!r.error) { setPortal(r.state); logAudit(who(id), "Agent changed security question", who(id)); setCur(""); setQ(null); setA1(""); setA2(""); toast.success("Question changed / An canza tambaya"); }
  };
  return (
    <form onSubmit={submit} className="card-base space-y-4 p-5">
      <h2 className="font-bold"><B t={{ en: "Change security question", ha: "Canza tambayar tsaro" }} /></h2>
      <SecretInput id="qp" pin label={{ en: "Current PIN", ha: "PIN na yanzu" }} value={cur} onChange={setCur} />
      <QuestionSelect id="nq" value={q} onChange={setQ} />
      <SecretInput id="qa1" label={{ en: "Answer", ha: "Amsa" }} value={a1} onChange={setA1} />
      <SecretInput id="qa2" label={{ en: "Type the answer again", ha: "Sake rubuta amsar" }} value={a2} onChange={setA2} />
      <ErrorBox error={error} />
      <button className="btn-primary w-full">Save / Ajiye</button>
    </form>
  );
}
