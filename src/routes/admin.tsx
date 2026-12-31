import { createFileRoute, Link, notFound, Outlet } from "@tanstack/react-router";
import { AlertTriangle, LogIn, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Page } from "@/components/rf/Shell";
import { Countdown } from "@/components/rf/portal-ui";
import { AError, AField, PwInput, useMe } from "@/components/rf/admin-ui";
import {
  getAdmin,
  MSG_FORGOT,
  passwordError,
  setAdmin,
  useAdmin,
  useAdminReady,
} from "@/lib/admin";
import { api, getToken, setToken } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { isSurfaceEnabled } from "@/lib/surface";

export const Route = createFileRoute("/admin")({
  beforeLoad: () => {
    if (!isSurfaceEnabled("admin")) throw notFound();
  },
  head: () => ({
    meta: [
      { title: "Association Admin — BichiFind" },
      {
        name: "description",
        content: "Private dashboard for BichiFind association administrators.",
      },
      { property: "og:title", content: "Association Admin — BichiFind" },
      {
        property: "og:description",
        content: "Private dashboard for BichiFind association administrators.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminLayout,
});

function logout() {
  api.auth.logout().catch(() => {});
  setToken(null);
}

function AdminLayout() {
  const ready = useAdminReady();
  const s = useAdmin();
  const me = useMe();
  const t = useT();

  useEffect(() => {
    if (!ready || !me || me.mustChangePw || !getToken()) return;
    api.admin
      .getSettings()
      .then((res) => {
        const current = getAdmin();
        const num = res.association_contact_number?.trim() || "";
        const nextAssoc = num
          ? { call: num, whatsapp: current.association?.whatsapp || num }
          : null;
        setAdmin({ ...current, association: nextAssoc });
      })
      .catch(() => {});
  }, [ready, me?.id, me?.mustChangePw]);

  if (!ready)
    return (
      <Page>
        <p className="text-muted-foreground">{t("Loading…")}</p>
      </Page>
    );
  if (!me)
    return (
      <Page>
        <AdminLogin />
      </Page>
    );
  if (me.mustChangePw)
    return (
      <Page>
        <TopBar />
        <FirstPassword />
      </Page>
    );

  const tab = "rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted";
  const active = {
    className: "rounded-md px-3 py-2 text-sm font-semibold bg-primary-soft text-primary",
  };
  return (
    <Page>
      <TopBar />
      {!s.association && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm font-semibold text-warning"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {t("The association contact number is not set.")}{" "}
            {me.role === "super" ? (
              <Link to="/admin/settings" className="underline">
                {t("Set it in Super Admin settings.")}
              </Link>
            ) : (
              t("Ask the Super Admin to set it.")
            )}
          </span>
        </div>
      )}
      <nav className="mb-5 flex flex-wrap gap-1 border-b pb-3" aria-label="Admin">
        <Link to="/admin" activeOptions={{ exact: true }} className={tab} activeProps={active}>
          {t("Agents")}
        </Link>
        <Link to="/admin/listings" className={tab} activeProps={active}>
          {t("Listings")}
        </Link>
        <Link to="/admin/wards" className={tab} activeProps={active}>
          {t("Wards & areas")}
        </Link>
        <Link to="/admin/audit" className={tab} activeProps={active}>
          {t("Audit log")}
        </Link>
        <Link to="/admin/password" className={tab} activeProps={active}>
          {t("My password")}
        </Link>
        {me.role === "super" && (
          <Link to="/admin/administrators" className={tab} activeProps={active}>
            {t("Administrators")}
          </Link>
        )}
        {me.role === "super" && (
          <Link to="/admin/settings" className={tab} activeProps={active}>
            {t("Super Admin")}
          </Link>
        )}
      </nav>
      <Outlet />
    </Page>
  );
}

function TopBar() {
  const me = useMe()!;
  const t = useT();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-bold">
          {me.name}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            · {me.username} · {me.role === "super" ? t("Super Admin") : t("Admin")}
          </span>
        </p>
        <button className="btn-outline px-3! py-2! text-sm" onClick={logout}>
          <LogOut className="h-4 w-4" /> {t("Log out")}
        </button>
      </div>
    </>
  );
}

function FirstPassword() {
  const me = useMe()!;
  const t = useT();
  const [cur, setCur] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const pe = passwordError(p1, p2, me.username);
    if (pe) return setError(pe);
    try {
      await api.auth.firstLoginSetup({
        new_password: p1,
        confirm_password: p2,
      });
      toast.success("Password changed");
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setError(err.message || "Could not change password");
    }
  };
  return (
    <form onSubmit={submit} className="card-base mx-auto max-w-sm space-y-4 p-5">
      <h1 className="text-xl font-extrabold">{t("Change your temporary password")}</h1>
      <p className="text-sm text-muted-foreground">
        {t("You must choose a new password before using the dashboard.")}
      </p>
      <PwInput label={t("Temporary password")} value={cur} onChange={setCur} />
      <PwInput label={t("New password")} value={p1} onChange={setP1} autoComplete="new-password" />
      <PwInput
        label={t("New password again")}
        value={p2}
        onChange={setP2}
        autoComplete="new-password"
      />
      <p className="text-xs text-muted-foreground">
        {t("At least 8 characters, not common or obvious, and must not contain your username.")}
      </p>
      <AError error={error} />
      <button className="btn-primary w-full">{t("Save new password")}</button>
    </form>
  );
}

type Mode = "login" | "forgot" | "sent" | "reset" | "recovery" | "recovered";

function AdminLogin() {
  const t = useT();
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [p2, setP2] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setPw("");
    setP2("");
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const resetParam = params.get("reset");
    const emailParam = params.get("email");
    if (resetParam) {
      setToken(resetParam);
      if (emailParam) setEmail(emailParam);
      setMode("reset");
      params.delete("reset");
      params.delete("email");
      const remaining = params.toString();
      const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const res = await api.auth.adminLogin(username, pw);
      const current = getAdmin();
      const uid = String(res.user_id ?? res.username);
      const existing = current.admins.find(
        (a) => a.id === uid || a.username.toLowerCase() === res.username.toLowerCase(),
      );
      const adminObj = {
        id: uid,
        name: res.name || username,
        username: res.username,
        email: res.email || existing?.email || `${res.username}@rentfind.ng`,
        role: (res.role === "super_admin" ? "super" : "admin") as "super" | "admin",
        active: true,
        mustChangePw: res.must_change_pin,
      };
      const admins = existing
        ? current.admins.map((a) => (a === existing ? adminObj : a))
        : [...current.admins, adminObj];
      setAdmin({
        ...current,
        admins,
      });
      return;
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 15 * 60_000);
        setError("Too many wrong password attempts. Try again in 15 minutes");
        return;
      }
      setError(apiErr.message || "Username or password not correct");
      if (apiErr.status && apiErr.status > 0) setPw("");
    }
  };
  const forgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.auth.adminForgotPassword(email);
    } catch {
      // Always show the same message whether the email exists or not (security)
    }
    go("sent");
  };
  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw !== p2) return setError("Passwords do not match");
    try {
      await api.auth.adminResetPassword({
        email,
        token: token ?? "",
        new_password: pw,
        confirm_password: p2,
      });
      toast.success("Password changed. Sign in with the new password.");
      setToken(null);
      go("login");
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setError(err.message || "Invalid or expired reset link");
    }
  };
  const recover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw !== p2) return setError("Passwords do not match");
    if (!username) return setError("Enter your Super Admin username");
    try {
      await api.auth.superAdminRecovery({
        username,
        recovery_code: code.trim().toUpperCase(),
        new_password: pw,
        confirm_password: p2,
      });
      setCode("");
      toast.success("Password reset. Sign in with your new password.");
      go("login");
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      setError(err.message || "Recovery code not correct");
    }
  };

  return (
    <div className="mx-auto max-w-sm">
      {mode === "login" && (
        <form onSubmit={login} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">{t("Admin sign in")}</h1>
          <AField label={t("Username")}>
            <input
              className="input-base"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </AField>
          <PwInput label={t("Password")} value={pw} onChange={setPw} />
          {lockedUntil > Date.now() ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error} <Countdown until={lockedUntil} onDone={() => setLockedUntil(0)} />
            </p>
          ) : (
            <AError error={error} />
          )}
          <button className="btn-primary w-full">
            <LogIn className="h-4 w-4" /> {t("Sign in")}
          </button>
          <div className="flex justify-between text-sm font-semibold text-primary">
            <button type="button" onClick={() => go("forgot")}>
              {t("Forgot password")}
            </button>
            <button type="button" onClick={() => go("recovery")}>
              {t("Use a recovery code")}
            </button>
          </div>
        </form>
      )}
      {mode === "forgot" && (
        <form onSubmit={forgot} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">{t("Forgot password")}</h1>
          <AField label={t("Your admin email")}>
            <input
              className="input-base"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </AField>
          <button className="btn-primary w-full">{t("Send reset link")}</button>
          <button type="button" className="btn-outline w-full" onClick={() => go("login")}>
            {t("Back to sign in")}
          </button>
        </form>
      )}
      {mode === "sent" && (
        <div className="card-base space-y-4 p-5">
          <p role="status" className="font-semibold">
            {MSG_FORGOT}
          </p>
          <button type="button" className="btn-outline w-full" onClick={() => go("login")}>
            {t("Back to sign in")}
          </button>
        </div>
      )}
      {mode === "reset" && (
        <form onSubmit={reset} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">{t("Choose a new password")}</h1>
          <PwInput label={t("New password")} value={pw} onChange={setPw} autoComplete="new-password" />
          <PwInput
            label={t("New password again")}
            value={p2}
            onChange={setP2}
            autoComplete="new-password"
          />
          <AError error={error} />
          <button className="btn-primary w-full">{t("Save new password")}</button>
        </form>
      )}
      {mode === "recovery" && (
        <form onSubmit={recover} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">{t("Use a recovery code")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("For the Super Admin only. Each code works once.")}
          </p>
          <AField label={t("Super Admin username")}>
            <input
              className="input-base"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </AField>
          <AField label={t("Recovery code")}>
            <input
              className="input-base uppercase"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXX-XXXX"
            />
          </AField>
          <PwInput label={t("New password")} value={pw} onChange={setPw} autoComplete="new-password" />
          <PwInput
            label={t("New password again")}
            value={p2}
            onChange={setP2}
            autoComplete="new-password"
          />
          <AError error={error} />
          <button className="btn-primary w-full">{t("Reset Super Admin password")}</button>
          <button type="button" className="btn-outline w-full" onClick={() => go("login")}>
            {t("Back to sign in")}
          </button>
        </form>
      )}
    </div>
  );
}
