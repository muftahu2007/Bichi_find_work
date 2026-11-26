import { createFileRoute } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/rf/Shell";
import { AError, AField, OnceBox, Section, SuperOnly, useMe } from "@/components/rf/admin-ui";
import { createAdmin, getAdmin, randomPassword, setAdmin, setAdminActive, useAdmin } from "@/lib/admin";
import { api, getToken } from "@/lib/api";

export const Route = createFileRoute("/admin/administrators")({
  component: () => (
    <SuperOnly>
      <AdminsPage />
    </SuperOnly>
  ),
});

function AdminsPage() {
  const me = useMe()!;
  const s = useAdmin();
  const [showForm, setShowForm] = useState(false);
  const [once, setOnce] = useState<{ title: string; values: string[] } | null>(null);

  const toggle = (id: string, active: boolean) => {
    const r = setAdminActive(getAdmin(), me, id, active, Date.now());
    setAdmin(r.state);
    if (r.error) {
      toast.error(r.error);
      return;
    }
    toast.success(active ? "Administrator reactivated" : "Administrator deactivated");
  };

  return (
    <Section
      title="Administrators"
      action={
        !showForm && (
          <button className="btn-primary text-sm" onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" /> Add administrator
          </button>
        )
      }
    >
      {showForm && <NewAdminForm onDone={() => setShowForm(false)} onOnce={setOnce} />}
      {s.admins.map((a) => (
        <div key={a.id} className="card-base mb-3 flex flex-wrap items-start justify-between gap-3 p-4">
          <div>
            <p className="font-bold">
              {a.name}{" "}
              {a.role === "super" && (
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                  Super Admin
                </span>
              )}
              {!a.active && (
                <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                  Deactivated
                </span>
              )}
              {a.mustChangePw && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                  Temporary password in use
                </span>
              )}
            </p>
            <p className="text-sm text-muted-foreground">
              {a.username} · {a.email}
              {a.phone ? ` · ${a.phone}` : ""}
            </p>
          </div>
          {a.id !== me.id && a.role !== "super" &&
            (a.active ? (
              <ConfirmAction
                className="btn-outline text-xs"
                trigger="Deactivate"
                title={`Deactivate ${a.name}?`}
                text="A deactivated administrator cannot sign in and all their sessions end immediately."
                confirmLabel="Deactivate"
                onConfirm={() => toggle(a.id, false)}
              />
            ) : (
              <button className="btn-outline text-xs" onClick={() => toggle(a.id, true)}>
                Reactivate
              </button>
            ))}
        </div>
      ))}
      {once && <OnceBox title={once.title} values={once.values} onClose={() => setOnce(null)} />}
    </Section>
  );
}

function NewAdminForm({ onDone, onOnce }: { onDone: () => void; onOnce: (o: { title: string; values: string[] }) => void }) {
  const me = useMe()!;
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      try {
        const res = await api.admin.createAdministrator({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
        });
        if (res.temporary_password) {
          onOnce({
            title: `Temporary password for ${username.trim().toLowerCase()}`,
            values: [res.temporary_password],
          });
          onDone();
          return;
        }
      } catch (err: any) {
        if (err.message) return setErr(err.message);
      }
    }
    const tempPw = randomPassword();
    const r = createAdmin(getAdmin(), me, { name, username, email, phone }, tempPw, Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    onOnce({ title: `Temporary password for ${username.trim().toLowerCase()}`, values: [tempPw] });
    onDone();
  };

  return (
    <form onSubmit={submit} className="card-base mb-4 space-y-3 p-4">
      <div className="flex items-center justify-between">
        <p className="font-bold">New administrator</p>
        <button type="button" aria-label="Cancel" onClick={onDone}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <AField label="Full name">
          <input className="input-base" value={name} onChange={(e) => setName(e.target.value)} />
        </AField>
        <AField label="Username" hint="3–30 letters, numbers, dots or underscores.">
          <input className="input-base" value={username} onChange={(e) => setUsername(e.target.value)} />
        </AField>
        <AField label="Email">
          <input className="input-base" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </AField>
        <AField label="Phone (optional)">
          <input className="input-base" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </AField>
      </div>
      <AError error={err} />
      <button className="btn-primary text-sm">Create administrator</button>
    </form>
  );
}
