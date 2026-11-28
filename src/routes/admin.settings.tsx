import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AError, AField, OnceBox, PwInput, Section, SuperOnly, useMe } from "@/components/rf/admin-ui";
import {
  changeEmail,
  getAdmin,
  handover,
  randomCodes,
  regenerateCodes,
  setAdmin,
  setAssociation,
  useAdmin,
  type AdminState,
} from "@/lib/admin";
import { api, getAuthUser, getToken, setAuthUser, setToken } from "@/lib/api";

export const Route = createFileRoute("/admin/settings")({
  component: () => (
    <SuperOnly>
      <SettingsPage />
    </SuperOnly>
  ),
});

function SettingsPage() {
  const me = useMe()!;
  const s = useAdmin();
  const [once, setOnce] = useState<{ title: string; values: string[] } | null>(null);
  const [unusedCodesCount, setUnusedCodesCount] = useState<number | null>(null);

  // ----- association number -----
  const [call, setCall] = useState(s.association?.call ?? "");
  const [wa, setWa] = useState(s.association?.whatsapp ?? "");
  const [assocErr, setAssocErr] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken() || me.role !== "super") return;
    api.admin.getSettings().then((res) => {
      const num = res.association_contact_number?.trim() || "";
      if (num) {
        setCall((prev) => prev || num);
        setWa((prev) => prev || num);
        const current = getAdmin();
        setAdmin({ ...current, association: { call: num, whatsapp: current.association?.whatsapp || num } });
      }
    }).catch(() => {});
    api.admin.getRecoveryCodesStatus().then((res) => {
      setUnusedCodesCount(res.unused_recovery_codes_count);
    }).catch(() => {});
    api.admin.getAdministrators().then((list) => {
      const current = getAdmin();
      const mapped = list.map((a) => ({
        id: String(a.id),
        name: a.name,
        username: a.username,
        email: a.email,
        ...(a.phone ? { phone: a.phone } : {}),
        role: (a.role === "super_admin" ? "super" : "admin") as "super" | "admin",
        active: a.status === "active",
        pwHash: "live_session",
        mustChangePw: a.must_change_pin,
        sessionVersion: 1,
      }));
      setAdmin({ ...current, admins: mapped });
    }).catch(() => {});
  }, [me.role]);

  const saveAssoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      const number = (call || wa).trim();
      if (!number) return setAssocErr("Contact number is required.");
      try {
        await api.admin.setAssociationNumber(number);
        const current = getAdmin();
        setAdmin({
          ...current,
          association: { call: call.trim() || number, whatsapp: wa.trim() || number },
        });
        setAssocErr(null);
        toast.success("Association number saved");
      } catch (err: any) {
        setAssocErr(err.message || "Could not save association number");
      }
      return;
    }
    const r = setAssociation(getAdmin(), me, call, wa, Date.now());
    setAdmin(r.state);
    setAssocErr(r.error);
    if (!r.error) toast.success("Association number saved");
  };

  // ----- change own email -----
  const [curPw, setCurPw] = useState("");
  const [email, setEmail] = useState(me.email);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      try {
        const res = await api.admin.changeOwnEmail({
          current_password: curPw,
          new_email: email.trim(),
        });
        const current = getAdmin();
        setAdmin({
          ...current,
          admins: current.admins.map((a) => (a.id === me.id ? { ...a, email: res.email } : a)),
        });
        const authUser = getAuthUser();
        if (authUser) setAuthUser({ ...authUser, email: res.email });
        setEmailErr(null);
        setCurPw("");
        toast.success("Email changed");
      } catch (err: any) {
        setEmailErr(err.message || "Could not change email");
      }
      return;
    }
    const r = changeEmail(getAdmin(), me, curPw, email, Date.now());
    setAdmin(r.state);
    if (r.error) {
      setEmailErr(r.error);
      return;
    }
    setEmailErr(null);
    setCurPw("");
    toast.success("Email changed");
  };

  // ----- recovery codes -----
  const [regenPw, setRegenPw] = useState("");
  const [regenErr, setRegenErr] = useState<string | null>(null);
  const regen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      try {
        const res = await api.admin.regenerateRecoveryCodes(regenPw);
        setRegenErr(null);
        setRegenPw("");
        setUnusedCodesCount(res.recovery_codes.length);
        setOnce({ title: "Your new recovery codes", values: res.recovery_codes });
      } catch (err: any) {
        setRegenErr(err.message || "Current password incorrect");
      }
      return;
    }
    const codes = randomCodes();
    const r = regenerateCodes(getAdmin(), me, regenPw, codes, Date.now());
    setAdmin(r.state);
    if (r.error) return setRegenErr(r.error);
    setRegenErr(null);
    setRegenPw("");
    setOnce({ title: "Your new recovery codes", values: codes });
  };

  // ----- handover -----
  const [hu, setHu] = useState("");
  const [hp, setHp] = useState("");
  const [target, setTarget] = useState("");
  const [handErr, setHandErr] = useState<string | null>(null);
  const [pending, setPending] = useState<{ state: AdminState; codes: string[] } | null>(null);
  const [pendingLiveLogout, setPendingLiveLogout] = useState(false);

  const doHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      if (!target) return setHandErr("Choose an active administrator");
      try {
        const res = await api.admin.handover({
          username: hu.trim(),
          password: hp,
          target_admin_id: Number(target),
        });
        setHandErr(null);
        setPendingLiveLogout(true);
        setOnce({ title: "Recovery codes for the new Super Admin", values: res.recovery_codes });
      } catch (err: any) {
        setHandErr(err.message || "Could not complete handover");
      }
      return;
    }
    const codes = randomCodes();
    const r = handover(getAdmin(), me, hu, hp, target, codes, Date.now());
    if (r.error) return setHandErr(r.error);
    // Show the new codes first; the handover is applied (and this session ends) once they are written down.
    setHandErr(null);
    setPending({ state: r.state, codes });
    setOnce({ title: "Recovery codes for the new Super Admin", values: codes });
  };

  const displayedUnusedCodes = unusedCodesCount !== null ? unusedCodesCount : s.recovery.length;

  return (
    <>
      <Section title="Super Admin settings">
        <form onSubmit={saveAssoc} className="card-base mb-4 space-y-3 p-4">
          <p className="font-bold">Association contact number</p>
          <p className="text-sm text-muted-foreground">
            Shown to visitors on listing and agent pages. {s.association ? "Currently set." : "Not set yet."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <AField label="Call number">
              <input className="input-base" inputMode="tel" value={call} onChange={(e) => setCall(e.target.value)} />
            </AField>
            <AField label="WhatsApp number">
              <input className="input-base" inputMode="tel" value={wa} onChange={(e) => setWa(e.target.value)} />
            </AField>
          </div>
          <AError error={assocErr} />
          <button className="btn-primary text-sm">Save number</button>
        </form>

        <form onSubmit={saveEmail} className="card-base mb-4 space-y-3 p-4">
          <p className="font-bold">Change your email</p>
          <PwInput label="Current password" value={curPw} onChange={setCurPw} />
          <AField label="New email">
            <input className="input-base" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </AField>
          <AError error={emailErr} />
          <button className="btn-primary text-sm">Change email</button>
        </form>

        <form onSubmit={regen} className="card-base mb-4 space-y-3 p-4">
          <p className="font-bold">Recovery codes</p>
          <p className="text-sm text-muted-foreground">
            Unused codes: <strong>{displayedUnusedCodes}</strong> of 5. Each code works once. Regenerating deletes the old codes.
          </p>
          <PwInput label="Current password" value={regenPw} onChange={setRegenPw} />
          <AError error={regenErr} />
          <button className="btn-primary text-sm">Generate 5 new codes</button>
        </form>

        <form onSubmit={doHandover} className="card-base space-y-3 p-4">
          <p className="font-bold">Hand over the Super Admin role</p>
          <p className="text-sm text-muted-foreground">
            You pick an active administrator. Your account is deactivated, the new Super Admin gets 5 fresh recovery codes,
            and you are signed out.
          </p>
          <AField label="Your username">
            <input className="input-base" autoComplete="username" value={hu} onChange={(e) => setHu(e.target.value)} />
          </AField>
          <PwInput label="Your password" value={hp} onChange={setHp} />
          <AField label="New Super Admin">
            <select className="input-base" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">— Choose an active administrator —</option>
              {s.admins
                .filter((a) => a.active && a.role !== "super")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.username})
                  </option>
                ))}
            </select>
          </AField>
          <AError error={handErr} />
          <button className="btn-primary text-sm">Hand over role</button>
        </form>
      </Section>
      {once && (
        <OnceBox
          title={once.title}
          values={once.values}
          onClose={() => {
            setOnce(null);
            if (pendingLiveLogout) {
              setPendingLiveLogout(false);
              setToken(null);
              setAdmin({ ...getAdmin(), session: null });
              toast.success("Super Admin role handed over");
            } else if (pending) {
              setAdmin(pending.state);
              setPending(null);
              toast.success("Super Admin role handed over");
            }
          }}
        />
      )}
    </>
  );
}
