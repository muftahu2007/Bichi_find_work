import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Search, Send, UserRoundX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/rf/Shell";
import { AError, AField, OnceBox, Section, useMe } from "@/components/rf/admin-ui";
import {
  agentFormError,
  choosableWards,
  getAdmin,
  setAdmin,
  useAdmin,
  type AgentInput,
} from "@/lib/admin";
import type { Agent } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { actions, useStore } from "@/lib/store";
import { api, getToken, transformBackendAgent, transformBackendListing } from "@/lib/api";

export const Route = createFileRoute("/admin/")({ component: AgentsPage });

function AgentsPage() {
  const me = useMe()!;
  const s = useAdmin();
  const st = useStore();
  const t = useT();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [once, setOnce] = useState<{ title: string; values: string[] } | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!getToken()) return;
    api.admin
      .getAgents()
      .then((list) => {
        if (Array.isArray(list)) {
          actions.setAgents(list.map(transformBackendAgent));
        }
      })
      .catch(() => {});
    api.admin
      .getListings()
      .then((list) => {
        if (Array.isArray(list)) {
          actions.setAllListings(list.map(transformBackendListing));
        }
      })
      .catch(() => {});
    Promise.all([api.admin.getWards(), api.admin.getAreas()])
      .then(([wards, areas]) => {
        const mapped = wards.map((w) => ({
          id: String(w.id),
          name: w.name,
          active: w.is_active,
          areas: areas
            .filter((a) => a.ward === w.id)
            .map((a) => ({ id: String(a.id), name: a.name, active: a.is_active })),
        }));
        setAdmin({ ...getAdmin(), wards: mapped, unassigned: [] });
      })
      .catch(() => {});
  }, []);

  const create = async (f: AgentInput, setErr: (e: string | null) => void) => {
    const err = agentFormError(st.agents, f, undefined, s.admins);
    if (err) return setErr(err);
    const code = f.code.trim().toUpperCase();

    try {
      const wards = await api.admin.getWards();
      const matchedWard =
        wards.find((w) => w.name.toLowerCase() === f.ward.toLowerCase()) || wards[0];
      if (!matchedWard) {
        return setErr(
          "No wards found on the server. Add a ward in Wards & areas (or run seed_locations) first.",
        );
      }
      const res = await api.admin.createAgent({
        name: f.name.trim(),
        phone: f.phone.trim(),
        agent_id: code,
        home_ward: matchedWard.id,
        ...(f.email.trim() ? { email: f.email.trim() } : {}),
      });
      const list = await api.admin.getAgents().catch(() => null);
      if (Array.isArray(list)) actions.setAgents(list.map(transformBackendAgent));
      else actions.addAgent(transformBackendAgent(res));
      if (res.temporary_pin) {
        setOnce({ title: `Temporary PIN for ${f.name.trim()}`, values: [res.temporary_pin] });
      }
      setShowForm(false);
    } catch (raw_backendErr: unknown) {
      const backendErr = (raw_backendErr ?? {}) as {
        status?: number;
        message?: string;
        detail?: string;
      };
      setErr(backendErr.message || "Could not create agent on the server.");
    }
  };

  const save =
    (id: string, before: Agent) => async (f: AgentInput, setErr: (e: string | null) => void) => {
      const err = agentFormError(st.agents, f, id, s.admins);
      if (err) return setErr(err);
      try {
        const wards = await api.admin.getWards().catch(() => []);
        const matchedWard = wards.find((w) => w.name.toLowerCase() === f.ward.toLowerCase());
        await api.admin.updateAgent(id, {
          name: f.name.trim(),
          ...(matchedWard ? { home_ward: matchedWard.id } : {}),
          email: f.email.trim() || null,
        });
        actions.updateAgent(id, {
          name: f.name.trim(),
          phone: f.phone.trim(),
          code: f.code.trim().toUpperCase(),
          ...(f.email.trim() ? { email: f.email.trim() } : {}),
          ward: f.ward,
        });
        toast.success("Agent updated");
        setEditing(null);
        void before;
      } catch (raw_backendErr: unknown) {
        const backendErr = (raw_backendErr ?? {}) as {
          status?: number;
          message?: string;
          detail?: string;
        };
        setErr(backendErr.message || "Could not update agent on the server.");
      }
    };

  const issue = async (a: Agent) => {
    try {
      const res = await api.admin.reissueCredential(a.id);
      setOnce({ title: `Temporary PIN for ${a.name}`, values: [res.temporary_pin] });
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      toast.error(err.message || "Could not issue temporary PIN");
    }
  };

  const setStatus = async (a: Agent, status: Agent["status"]) => {
    try {
      if (status === "suspended") await api.admin.suspendAgent(a.id);
      else await api.admin.reinstateAgent(a.id);
      actions.setAgentStatus(a.id, status);
      toast.success(status === "suspended" ? "Agent suspended" : "Agent reinstated");
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      toast.error(err.message || "Could not update agent status");
    }
  };

  const remove = async (a: Agent) => {
    try {
      await api.admin.removeAgent(a.id);
      actions.removeAgent(a.id);
      toast.success("Agent removed");
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      toast.error(err.message || "Could not remove agent");
    }
  };

  const needle = q.trim().toLowerCase();
  const filteredAgents = st.agents.filter(
    (a) =>
      a.id === editing ||
      !needle ||
      a.name.toLowerCase().includes(needle) ||
      a.code.toLowerCase().includes(needle),
  );

  return (
    <>
      <Section
        title={t("Agents")}
        action={
          !showForm && (
            <button className="btn-primary text-sm" onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4" /> {t("Add agent")}
            </button>
          )
        }
      >
        <label className="mb-4 flex items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            aria-label={t("Search by agent name or ID (e.g. RF-001)")}
            className="w-full bg-transparent text-sm outline-none"
            placeholder={t("Search by agent name or ID (e.g. RF-001)")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              aria-label={t("Clear search")}
              onClick={() => setQ("")}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        {showForm && (
          <div className="card-base mb-4">
            <AgentForm
              s={s}
              initial={{
                name: "",
                phone: "",
                code: nextCode(st.agents),
                email: "",
                ward: choosableWards(s)[0] ?? "",
              }}
              submitLabel={t("Create agent")}
              onSubmit={create}
              onCancel={() => setShowForm(false)}
            />
          </div>
        )}
        {filteredAgents.length === 0 && needle && (
          <p className="text-sm text-muted-foreground">
            {t('No agents match "{q}".', { q: q.trim() })}
          </p>
        )}
        {filteredAgents.map((a) => {
          if (editing === a.id)
            return (
              <div key={a.id} className="card-base mb-3">
                <AgentForm
                  s={s}
                  initial={{
                    name: a.name,
                    phone: a.phone,
                    code: a.code,
                    email: a.email ?? "",
                    ward: a.ward,
                  }}
                  submitLabel={t("Save changes")}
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
                    {a.name}{" "}
                    <span className="text-sm font-normal text-muted-foreground">· {a.code}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {a.email ? `${a.email} · ` : ""}
                    {a.ward} · joined {a.joined} ·{" "}
                    {st.listings.filter((l) => l.agentId === a.id || l.agentId === a.code).length}{" "}
                    listings
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {a.status === "suspended" && <Badge kind="warn">{t("Suspended")}</Badge>}
                  {a.mustChangePin && <Badge>{t("Setup pending")}</Badge>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-outline text-xs" onClick={() => setEditing(a.id)}>
                  <Pencil className="h-3.5 w-3.5" /> {t("Edit")}
                </button>
                {a.status === "active" ? (
                  <ConfirmAction
                    className="btn-outline text-xs"
                    trigger={
                      <>
                        <UserRoundX className="h-3.5 w-3.5" /> {t("Suspend")}
                      </>
                    }
                    title={`Suspend ${a.name}?`}
                    text="A suspended agent cannot sign in. Their first-login setup is left untouched."
                    confirmLabel={t("Suspend")}
                    onConfirm={() => setStatus(a, "suspended")}
                  />
                ) : (
                  <button className="btn-outline text-xs" onClick={() => setStatus(a, "active")}>
                    {t("Reinstate")}
                  </button>
                )}
                <ConfirmAction
                  className="btn-outline text-xs"
                  trigger={
                    <>
                      <Send className="h-3.5 w-3.5" /> {t("New temp PIN")}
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
                      <X className="h-3.5 w-3.5" /> {t("Remove")}
                    </>
                  }
                  title={`Remove ${a.name}?`}
                  text="This also deletes all of that agent's listings. This cannot be undone."
                  confirmLabel={t("Remove")}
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
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>
  );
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
  const t = useT();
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
        <AField label={t("Full name")}>
          <input
            className="input-base"
            value={f.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </AField>
        <AField label={t("Phone number")} hint={t("Required, must be unique.")}>
          <input
            className="input-base"
            inputMode="tel"
            value={f.phone}
            onChange={(e) => set({ phone: e.target.value })}
          />
        </AField>
        <AField label={t("Agent ID")}>
          <input
            className="input-base"
            value={f.code}
            onChange={(e) => set({ code: e.target.value })}
          />
        </AField>
        <AField label={t("Email (optional)")}>
          <input
            className="input-base"
            type="email"
            value={f.email}
            onChange={(e) => set({ email: e.target.value })}
          />
        </AField>
        <AField label={t("Ward")}>
          <select
            className="input-base"
            value={f.ward}
            onChange={(e) => set({ ward: e.target.value })}
          >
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
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
