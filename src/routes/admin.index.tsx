import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Send, UserRoundX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/rf/Shell";
import { AError, AField, OnceBox, Section, useMe } from "@/components/rf/admin-ui";
import {
  agentFormError,
  choosableWards,
  logAudit,
  randomPin,
  useAdmin,
  type AgentInput,
} from "@/lib/admin";
import type { Agent } from "@/lib/data";
import { actions, useStore } from "@/lib/store";
import { getPortal, hasLongResetLock, issueTempPin, removeAccount, setPortal, usePortal } from "@/lib/portal";
import { api, getToken, transformBackendAgent } from "@/lib/api";

export const Route = createFileRoute("/admin/")({ component: AgentsPage });

function AgentsPage() {
  const me = useMe()!;
  const s = useAdmin();
  const st = useStore();
  const portal = usePortal();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [once, setOnce] = useState<{ title: string; values: string[] } | null>(null);

  useEffect(() => {
    if (!getToken()) return;
    api.admin.getAgents().then((list) => {
      if (Array.isArray(list)) {
        actions.setAgents(list.map(transformBackendAgent));
      }
    }).catch(() => {});
  }, []);

  const target = (a: Agent) => `${a.name} (${a.code})`;

  const create = async (f: AgentInput, setErr: (e: string | null) => void) => {
    const err = agentFormError(st.agents, f, undefined, s.admins);
    if (err) return setErr(err);
    const now = Date.now();
    const id = "a" + now.toString(36);
    const code = f.code.trim().toUpperCase();

    if (getToken()) {
      try {
        const wards = await api.admin.getWards();
        const matchedWard = wards.find((w) => w.name.toLowerCase() === f.ward.toLowerCase()) || wards[0];
        if (!matchedWard) {
          return setErr("No wards found on the server. Add a ward in Wards & areas (or run seed_locations) first.");
        }
        const res = await api.admin.createAgent({
          name: f.name.trim(),
          phone: f.phone.trim(),
          agent_id: code,
          home_ward: matchedWard.id,
          email: f.email.trim() || undefined,
        });
        const list = await api.admin.getAgents().catch(() => null);
        if (Array.isArray(list)) actions.setAgents(list.map(transformBackendAgent));
        else actions.addAgent(transformBackendAgent(res));
        if (res.temporary_pin) {
          setOnce({ title: `Temporary PIN for ${f.name.trim()}`, values: [res.temporary_pin] });
        }
        setShowForm(false);
        return;
      } catch (backendErr: any) {
        return setErr(backendErr.message || "Could not create agent on the server.");
      }
    }

    actions.addAgent({
      id,
      code,
      name: f.name.trim(),
      phone: f.phone.trim(),
      ...(f.email.trim() ? { email: f.email.trim() } : {}),
      ward: f.ward,
      status: "active",
      joined: new Date(now).toISOString().slice(0, 10),
    });
    const pin = randomPin();
    setPortal(issueTempPin(getPortal(), id, pin));
    logAudit(me.username, "Agent created", `${f.name.trim()} (${code})`);
    setOnce({ title: `Temporary PIN for ${f.name.trim()}`, values: [pin] });
    setShowForm(false);
  };

  const save = (id: string, before: Agent) => async (f: AgentInput, setErr: (e: string | null) => void) => {
    const err = agentFormError(st.agents, f, id, s.admins);
    if (err) return setErr(err);
    if (getToken()) {
      try {
        const wards = await api.admin.getWards().catch(() => []);
        const matchedWard = wards.find((w) => w.name.toLowerCase() === f.ward.toLowerCase());
        await api.admin.updateAgent(id, {
          name: f.name.trim(),
          ...(matchedWard ? { home_ward: matchedWard.id } : {}),
          email: f.email.trim() || null,
        });
      } catch (backendErr: any) {
        return setErr(backendErr.message || "Could not update agent on the server.");
      }
    }
    actions.updateAgent(id, {
      name: f.name.trim(),
      phone: f.phone.trim(),
      code: f.code.trim().toUpperCase(),
      ...(f.email.trim() ? { email: f.email.trim() } : {}),
      ward: f.ward,
    });
    logAudit(me.username, "Agent details changed", `${f.name.trim()} (${f.code.trim().toUpperCase()})`);
    toast.success("Agent updated");
    setEditing(null);
    void before;
  };

  const issue = async (a: Agent) => {
    if (getToken()) {
      try {
        const res = await api.admin.reissueCredential(a.id);
        setOnce({ title: `Temporary PIN for ${a.name}`, values: [res.temporary_pin] });
        return;
      } catch (err: any) {
        toast.error(err.message || "Could not issue temporary PIN");
        return;
      }
    }
    const pin = randomPin();
    // A replacement PIN deletes the saved security question and ends all sessions.
    setPortal(issueTempPin(getPortal(), a.id, pin));
    logAudit(me.username, "Temporary PIN issued", target(a));
    setOnce({ title: `Temporary PIN for ${a.name}`, values: [pin] });
  };

  const setStatus = async (a: Agent, status: Agent["status"]) => {
    if (getToken()) {
      try {
        if (status === "suspended") await api.admin.suspendAgent(a.id);
        else await api.admin.reinstateAgent(a.id);
      } catch (err: any) {
        toast.error(err.message || "Could not update agent status");
        return;
      }
    }
    actions.setAgentStatus(a.id, status);
    logAudit(me.username, status === "suspended" ? "Agent suspended" : "Agent reinstated", target(a));
    toast.success(status === "suspended" ? "Agent suspended" : "Agent reinstated");
  };

  const remove = async (a: Agent) => {
    if (getToken()) {
      try {
        await api.admin.removeAgent(a.id);
      } catch (err: any) {
        toast.error(err.message || "Could not remove agent");
        return;
      }
    }
    // Removing an agent also deletes all of that agent's listings.
    actions.removeAgent(a.id);
    setPortal(removeAccount(getPortal(), a.id));
    logAudit(me.username, "Agent removed", target(a));
    toast.success("Agent removed");
  };

  return (
    <>
      <Section
        title="Agents"
        action={
          !showForm && (
            <button className="btn-primary text-sm" onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4" /> Add agent
            </button>
          )
        }
      >
        {showForm && (
          <div className="card-base mb-4">
            <AgentForm
              s={s}
              initial={{ name: "", phone: "", code: nextCode(st.agents), email: "", ward: choosableWards(s)[0] ?? "" }}
              submitLabel="Create agent"
              onSubmit={create}
              onCancel={() => setShowForm(false)}
            />
          </div>
        )}
        {st.agents.map((a) => {
          const acc = portal.accounts[a.id];
          if (editing === a.id)
            return (
              <div key={a.id} className="card-base mb-3">
                <AgentForm
                  s={s}
                  initial={{ name: a.name, phone: a.phone, code: a.code, email: a.email ?? "", ward: a.ward }}
                  submitLabel="Save changes"
                  onSubmit={save(a.id, a)}
                  onCancel={() => setEditing(null)}
                />
              </div>
            );
          return (
            <div key={a.id} className="card-base mb-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">
                    {a.name} <span className="text-sm font-normal text-muted-foreground">· {a.code}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {a.email ? `${a.email} · ` : ""}{a.ward} · joined {a.joined} ·{" "}
                    {st.listings.filter((l) => l.agentId === a.id).length} listings
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {a.status === "suspended" && <Badge kind="warn">Suspended</Badge>}
                  {acc?.mustChangePin && <Badge>Setup pending</Badge>}
                  {hasLongResetLock(portal, a.id, Date.now()) && <Badge kind="bad">PIN reset locked (10 h)</Badge>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-outline text-xs" onClick={() => setEditing(a.id)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                {a.status === "active" ? (
                  <ConfirmAction
                    className="btn-outline text-xs"
                    trigger={
                      <>
                        <UserRoundX className="h-3.5 w-3.5" /> Suspend
                      </>
                    }
                    title={`Suspend ${a.name}?`}
                    text="A suspended agent cannot sign in. Their first-login setup is left untouched."
                    confirmLabel="Suspend"
                    onConfirm={() => setStatus(a, "suspended")}
                  />
                ) : (
                  <button className="btn-outline text-xs" onClick={() => setStatus(a, "active")}>
                    Reinstate
                  </button>
                )}
                <ConfirmAction
                  className="btn-outline text-xs"
                  trigger={
                    <>
                      <Send className="h-3.5 w-3.5" /> New temp PIN
                    </>
                  }
                  title={`Issue a new temporary PIN for ${a.name}?`}
                  text="The current PIN stops working, the saved security question is deleted and every session ends. The new PIN is shown once."
                  confirmLabel="Issue PIN"
                  onConfirm={() => issue(a)}
                />
                <ConfirmAction
                  className="btn-outline text-destructive text-xs"
                  trigger={
                    <>
                      <X className="h-3.5 w-3.5" /> Remove
                    </>
                  }
                  title={`Remove ${a.name}?`}
                  text="This also deletes all of that agent's listings. This cannot be undone."
                  confirmLabel="Remove agent"
                  onConfirm={() => remove(a)}
                />
              </div>
            </div>
          );
        })}
        {once && <OnceBox title={once.title} values={once.values} onClose={() => setOnce(null)} />}
      </Section>
    </>
  );
}

function Badge({ kind, children }: { kind?: "warn" | "bad"; children: React.ReactNode }) {
  const cls =
    kind === "bad"
      ? "bg-destructive/10 text-destructive"
      : kind === "warn"
        ? "bg-warning-soft text-warning"
        : "bg-muted text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function nextCode(agents: Agent[]) {
  const used = new Set(agents.map((a) => a.code));
  for (let i = 1; i < 1000; i++) {
    const c = `RF-${String(i).padStart(3, "0")}`;
    if (!used.has(c)) return c;
  }
  return `RF-${Date.now() % 10000}`;
}

function AgentForm({
  s,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  s: ReturnType<typeof useAdmin>;
  initial: AgentInput;
  submitLabel: string;
  onSubmit: (f: AgentInput, setErr: (e: string | null) => void) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState<AgentInput>(initial);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<AgentInput>) => setF((x) => ({ ...x, ...p }));
  const wards = choosableWards(s, initial.ward || undefined);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(f, setErr);
      }}
      className="space-y-3 p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AField label="Full name">
          <input className="input-base" value={f.name} onChange={(e) => set({ name: e.target.value })} />
        </AField>
        <AField label="Phone number" hint="Required, must be unique.">
          <input className="input-base" inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />
        </AField>
        <AField label="Agent ID">
          <input className="input-base" value={f.code} onChange={(e) => set({ code: e.target.value })} />
        </AField>
        <AField label="Email (optional)">
          <input className="input-base" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />
        </AField>
        <AField label="Ward">
          <select className="input-base" value={f.ward} onChange={(e) => set({ ward: e.target.value })}>
            {wards.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </AField>
      </div>
      <AError error={err} />
      <div className="flex gap-2">
        <button className="btn-primary text-sm">{submitLabel}</button>
        <button type="button" className="btn-outline text-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
