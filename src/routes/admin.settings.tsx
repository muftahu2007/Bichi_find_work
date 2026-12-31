import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AError,
  AField,
  OnceBox,
  PwInput,
  Section,
  SuperOnly,
  useMe,
} from "@/components/rf/admin-ui";
import { emptyAdmin, getAdmin, setAdmin, useAdmin } from "@/lib/admin";
import { api, getAuthUser, getToken, setAuthUser, setToken } from "@/lib/api";
import { useT } from "@/lib/i18n";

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
  const t = useT();
  const [once, setOnce] = useState<{ title: string; values: string[] } | null>(null);
  const [unusedCodesCount, setUnusedCodesCount] = useState<number | null>(null);

  // ----- association number -----
  const [call, setCall] = useState(s.association?.call ?? "");
  const [wa, setWa] = useState(s.association?.whatsapp ?? "");
  const [assocErr, setAssocErr] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken() || me.role !== "super") return;
    api.admin
      .getSettings()
      .then((res) => {
        const num = res.association_contact_number?.trim() || "";
        if (num) {
          setCall((prev) => prev || num);
          setWa((prev) => prev || num);
          const current = getAdmin();
          setAdmin({
            ...current,
            association: { call: num, whatsapp: current.association?.whatsapp || num },
          });
        }
      })
      .catch(() => {});
    api.admin
      .getRecoveryCodesStatus()
      .then((res) => {
        setUnusedCodesCount(res.unused_recovery_codes_count);
      })
      .catch(() => {});
    api.admin
      .getAdministrators()
      .then((list) => {
        const current = getAdmin();
        const mapped = list.map((a) => ({
          id: String(a.id),
          name: a.name,
          username: a.username,
          email: a.email,
          ...(a.phone ? { phone: a.phone } : {}),
          role: (a.role === "super_admin" ? "super" : "admin") as "super" | "admin",
          active: a.status === "active",
          mustChangePw: a.must_change_pin,
        }));
        setAdmin({ ...current, admins: mapped });
      })
      .catch(() => {});
  }, [me.role]);

  const saveAssoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const number = (call || wa).trim();
    if (!number) return setAssocErr(t("Contact number is required."));
    try {
      await api.admin.setAssociationNumber(number);
      const current = getAdmin();
      setAdmin({
        ...current,
        association: { call: call.trim() || number, whatsapp: wa.trim() || number },
      });
      setAssocErr(null);
      toast.success(t("Association number saved"));
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setAssocErr(err.message || t("Could not save association number"));
    }
  };

  // ----- change own email -----
  const [curPw, setCurPw] = useState("");
  const [email, setEmail] = useState(me.email);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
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
      toast.success(t("Email changed"));
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setEmailErr(err.message || t("Could not change email"));
    }
  };

  // ----- recovery codes -----
  const [regenPw, setRegenPw] = useState("");
  const [regenErr, setRegenErr] = useState<string | null>(null);
  const regen = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.admin.regenerateRecoveryCodes(regenPw);
      setRegenErr(null);
      setRegenPw("");
      setUnusedCodesCount(res.recovery_codes.length);
      setOnce({ title: t("Your new recovery codes"), values: res.recovery_codes });
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setRegenErr(err.message || t("Current password incorrect"));
    }
  };

  // ----- handover -----
  const [hu, setHu] = useState("");
  const [hp, setHp] = useState("");
  const [target, setTarget] = useState("");
  const [handErr, setHandErr] = useState<string | null>(null);
  const [pendingLiveLogout, setPendingLiveLogout] = useState(false);

  const doHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return setHandErr(t("Choose an active administrator"));
    try {
      const res = await api.admin.handover({
        username: hu.trim(),
        password: hp,
        target_admin_id: Number(target),
      });
      setHandErr(null);
      setPendingLiveLogout(true);
      setOnce({ title: t("Recovery codes for the new Super Admin"), values: res.recovery_codes });
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setHandErr(err.message || t("Could not complete handover"));
    }
  };

  const displayedUnusedCodes = unusedCodesCount ?? 0;

  return (
    <>
      <Section title={t("Super Admin settings")}>
        <form onSubmit={saveAssoc} className="card-base mb-4 space-y-3 p-4">
          <p className="font-bold">{t("Association contact number")}</p>
          <p className="text-sm text-muted-foreground">
            {t("Shown to visitors on listing and agent pages.")}{" "}
            {s.association ? t("Currently set.") : t("Not set yet.")}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <AField label={t("Call number")}>
              <input
                className="input-base"
                inputMode="tel"
                value={call}
                onChange={(e) => setCall(e.target.value)}
              />
            </AField>
            <AField label={t("WhatsApp number")}>
              <input
                className="input-base"
                inputMode="tel"
                value={wa}
                onChange={(e) => setWa(e.target.value)}
              />
            </AField>
          </div>
          <AError error={assocErr} />
          <button className="btn-primary text-sm">{t("Save number")}</button>
        </form>

        <form onSubmit={saveEmail} className="card-base mb-4 space-y-3 p-4">
          <p className="font-bold">{t("Change your email")}</p>
          <PwInput label={t("Current password")} value={curPw} onChange={setCurPw} />
          <AField label={t("New email")}>
            <input
              className="input-base"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </AField>
          <AError error={emailErr} />
          <button className="btn-primary text-sm">{t("Change email")}</button>
        </form>

        <form onSubmit={regen} className="card-base mb-4 space-y-3 p-4">
          <p className="font-bold">{t("Recovery codes")}</p>
          <p className="text-sm text-muted-foreground">
            {t("Unused codes:")} <strong>{displayedUnusedCodes}</strong>{" "}
            {t("of 5. Each code works once. Regenerating deletes the old codes.")}
          </p>
          <PwInput label={t("Current password")} value={regenPw} onChange={setRegenPw} />
          <AError error={regenErr} />
          <button className="btn-primary text-sm">{t("Generate 5 new codes")}</button>
        </form>

        <form onSubmit={doHandover} className="card-base space-y-3 p-4">
          <p className="font-bold">{t("Hand over the Super Admin role")}</p>
          <p className="text-sm text-muted-foreground">
            {t(
              "You pick an active administrator. Your account is deactivated, the new Super Admin gets 5 fresh recovery codes, and you are signed out.",
            )}
          </p>
          <AField label={t("Your username")}>
            <input
              className="input-base"
              autoComplete="username"
              value={hu}
              onChange={(e) => setHu(e.target.value)}
            />
          </AField>
          <PwInput label={t("Your password")} value={hp} onChange={setHp} />
          <AField label={t("New Super Admin")}>
            <select
              className="input-base"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">{t("— Choose an active administrator —")}</option>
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
          <button className="btn-primary text-sm">{t("Hand over role")}</button>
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
              setAdmin(emptyAdmin());
              toast.success("Super Admin role handed over");
            }
          }}
        />
      )}
    </>
  );
}
