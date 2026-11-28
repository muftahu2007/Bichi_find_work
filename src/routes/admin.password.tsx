import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AError, PwInput, Section, useMe } from "@/components/rf/admin-ui";
import { changePassword, getAdmin, passwordError, setAdmin } from "@/lib/admin";
import { api, getToken } from "@/lib/api";

export const Route = createFileRoute("/admin/password")({ component: PasswordPage });

function PasswordPage() {
  const me = useMe()!;
  const [cur, setCur] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      if (!cur) return setErr("Current password is required");
      const pe = passwordError(p1, p2, me.username);
      if (pe) return setErr(pe);
      if (p1 === cur) return setErr("New password must be different");
      try {
        await api.admin.changePassword({
          current_password: cur,
          new_password: p1,
          confirm_password: p2,
        });
        setErr(null);
        setCur("");
        setP1("");
        setP2("");
        toast.success("Password changed");
      } catch (apiErr: any) {
        setErr(apiErr.message || "Current password not correct");
      }
      return;
    }
    const r = changePassword(getAdmin(), me.id, cur, p1, p2, Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    setErr(null);
    setCur("");
    setP1("");
    setP2("");
    toast.success("Password changed");
  };

  return (
    <Section title="My password">
      <form onSubmit={submit} className="card-base max-w-sm space-y-3 p-4">
        <PwInput label="Current password" value={cur} onChange={setCur} />
        <PwInput label="New password" value={p1} onChange={setP1} autoComplete="new-password" />
        <PwInput label="New password again" value={p2} onChange={setP2} autoComplete="new-password" />
        <p className="text-xs text-muted-foreground">
          At least 8 characters, not common or obvious, and must not contain your username.
        </p>
        <AError error={err} />
        <button className="btn-primary w-full text-sm">Save new password</button>
      </form>
    </Section>
  );
}
