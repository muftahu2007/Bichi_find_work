import { createFileRoute, Link, notFound, Outlet } from "@tanstack/react-router";
import { AlertTriangle, LogIn, LogOut } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, Page } from "@/components/rf/Shell";
import { Countdown, DemoNote } from "@/components/rf/portal-ui";
import { AError, AField, PwInput, useMe } from "@/components/rf/admin-ui";
import {
  adminLogin, changePassword, completeReset, getAdmin, MSG_FORGOT, randomToken, requestReset, setAdmin,
  useAdmin, useAdminReady, useRecoveryCode,
} from "@/lib/admin";
import { api, getToken } from "@/lib/api";
import { isSurfaceEnabled } from "@/lib/surface";

export const Route = createFileRoute("/admin")({
  beforeLoad: () => {
    if (!isSurfaceEnabled("admin")) throw notFound();
  },
  head: () => ({
    meta: [
      { title: "Association Admin — BichiFind" },
      { name: "description", content: "Private dashboard for BichiFind association administrators." },
      { property: "og:title", content: "Association Admin — BichiFind" },
      { property: "og:description", content: "Private dashboard for BichiFind association administrators." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminLayout,
});

function logout() {
  api.auth.logout().catch(() => {});
  setAdmin({ ...getAdmin(), session: null });
}

function AdminLayout() {
  const ready = useAdminReady();
  const s = useAdmin();
  const me = useMe();
  if (!ready) return <Page><p className="text-muted-foreground">Loading…</p></Page>;
  if (!me) return <Page><AdminLogin /></Page>;
  if (me.mustChangePw) return <Page><TopBar /><FirstPassword /></Page>;

  const tab = "rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted";
  const active = { className: "rounded-md px-3 py-2 text-sm font-semibold bg-primary-soft text-primary" };
  return (
    <Page>
      <TopBar />
      {!s.association && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            The association contact number is not set.{" "}
            {me.role === "super" ? (
              <Link to="/admin/settings" className="underline">Set it in Super Admin settings.</Link>
            ) : (
              "Ask the Super Admin to set it."
            )}
          </span>
        </div>
      )}
      <nav className="mb-5 flex flex-wrap gap-1 border-b pb-3" aria-label="Admin">
        <Link to="/admin" activeOptions={{ exact: true }} className={tab} activeProps={active}>Agents</Link>
        <Link to="/admin/listings" className={tab} activeProps={active}>Listings</Link>
        <Link to="/admin/wards" className={tab} activeProps={active}>Wards &amp; areas</Link>
        <Link to="/admin/audit" className={tab} activeProps={active}>Audit log</Link>
        <Link to="/admin/password" className={tab} activeProps={active}>My password</Link>
        {me.role === "super" && <Link to="/admin/administrators" className={tab} activeProps={active}>Administrators</Link>}
        {me.role === "super" && <Link to="/admin/settings" className={tab} activeProps={active}>Super Admin</Link>}
      </nav>
      <Outlet />
    </Page>
  );
}

function TopBar() {
  const me = useMe()!;
  return (
    <>
      <DemoBadge label="Association Dashboard" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="font-bold">{me.name} <span className="text-sm font-normal text-muted-foreground">· {me.username} · {me.role === "super" ? "Super Admin" : "Admin"}</span></p>
        <button className="btn-outline px-3! py-2! text-sm" onClick={logout}><LogOut className="h-4 w-4" /> Log out</button>
      </div>
    </>
  );
}

function FirstPassword() {
  const me = useMe()!;
  const [cur, setCur] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      try {
        await api.auth.firstLoginSetup({
          new_password: p1,
          confirm_password: p2,
        });
      } catch (err: any) {
        if (err.message) return setError(err.message);
      }
    }
    const r = changePassword(getAdmin(), me.id, cur, p1, p2, Date.now());
    setAdmin(r.state);
    setError(r.error);
    if (!r.error) toast.success("Password changed");
  };
  return (
    <form onSubmit={submit} className="card-base mx-auto max-w-sm space-y-4 p-5">
      <h1 className="text-xl font-extrabold">Change your temporary password</h1>
      <p className="text-sm text-muted-foreground">You must choose a new password before using the dashboard.</p>
      <PwInput label="Temporary password" value={cur} onChange={setCur} />
      <PwInput label="New password" value={p1} onChange={setP1} autoComplete="new-password" />
      <PwInput label="New password again" value={p2} onChange={setP2} autoComplete="new-password" />
      <p className="text-xs text-muted-foreground">At least 8 characters, not common or obvious, and must not contain your username.</p>
      <AError error={error} />
      <button className="btn-primary w-full">Save new password</button>
    </form>
  );
}

type Mode = "login" | "forgot" | "sent" | "reset" | "recovery" | "recovered";

function AdminLogin() {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [p2, setP2] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const go = (m: Mode) => { setMode(m); setError(null); setPw(""); setP2(""); };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const res = await api.auth.adminLogin(username, pw);
      const current = getAdmin();
      let adminObj = current.admins.find(
        (a) => a.username.toLowerCase() === username.toLowerCase()
      );
      if (!adminObj) {
        adminObj = {
          id: String(res.username),
          name: res.name || username,
          username: res.username,
          email: `${res.username}@rentfind.ng`,
          role: res.role === "super_admin" ? "super" : "admin",
          active: true,
          pwHash: "live_session",
          mustChangePw: res.must_change_pin,
          sessionVersion: 1,
        };
        current.admins.push(adminObj);
      } else {
        adminObj.mustChangePw = res.must_change_pin;
      }
      setAdmin({
        ...current,
        session: { adminId: adminObj.id, version: 1 },
      });
      return;
    } catch (apiErr: any) {
      if (apiErr.status === 429) {
        setLockedUntil(Date.now() + 15 * 60_000);
        setError("Too many wrong password attempts. Try again in 15 minutes");
        return;
      }
      if (apiErr.status === 400 || apiErr.status === 401) {
        setError(apiErr.message || "Username or password not correct");
        setPw("");
        return;
      }
    }

    const r = adminLogin(getAdmin(), username, pw, Date.now());
    setAdmin(r.state);
    setPw("");
    setError(r.error);
    setLockedUntil(r.lockedUntil ?? 0);
  };
  const forgot = (e: React.FormEvent) => {
    e.preventDefault();
    const r = requestReset(getAdmin(), email, randomToken(), Date.now());
    setAdmin(r.state);
    setToken(r.token);
    go("sent");
  };
  const reset = (e: React.FormEvent) => {
    e.preventDefault();
    const r = completeReset(getAdmin(), token ?? "", pw, p2, Date.now());
    setAdmin(r.state);
    if (r.error) return setError(r.error);
    toast.success("Password changed. Sign in with the new password.");
    setToken(null);
    go("login");
  };
  const recover = (e: React.FormEvent) => {
    e.preventDefault();
    const r = useRecoveryCode(getAdmin(), code, pw, p2, Date.now());
    setAdmin(r.state);
    if (r.error) return setError(r.error);
    setCode("");
    toast.success("Super Admin password reset. That recovery code is now used up.");
    go("login");
  };

  return (
    <div className="mx-auto max-w-sm">
      <DemoBadge label="Association Dashboard" />
      {mode === "login" && (
        <form onSubmit={login} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">Admin sign in</h1>
          <AField label="Username"><input className="input-base" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></AField>
          <PwInput label="Password" value={pw} onChange={setPw} />
          {lockedUntil > Date.now() ? (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error} <Countdown until={lockedUntil} onDone={() => setLockedUntil(0)} /></p>
          ) : <AError error={error} />}
          <button className="btn-primary w-full"><LogIn className="h-4 w-4" /> Sign in</button>
          <div className="flex justify-between text-sm font-semibold text-primary">
            <button type="button" onClick={() => go("forgot")}>Forgot password</button>
            <button type="button" onClick={() => go("recovery")}>Use a recovery code</button>
          </div>
          <DemoNote>Passwords and the 5-try / 15-minute lock run in this browser only.</DemoNote>
        </form>
      )}
      {mode === "forgot" && (
        <form onSubmit={forgot} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">Forgot password</h1>
          <AField label="Your admin email"><input className="input-base" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></AField>
          <button className="btn-primary w-full">Send reset link</button>
          <button type="button" className="btn-outline w-full" onClick={() => go("login")}>Back to sign in</button>
        </form>
      )}
      {mode === "sent" && (
        <div className="card-base space-y-4 p-5">
          <p role="status" className="font-semibold">{MSG_FORGOT}</p>
          <div className="rounded-lg border border-dashed border-warning/50 p-3 text-sm">
            <p className="font-bold text-warning">DEMO: simulated email inbox</p>
            {token ? (
              <>
                <p className="mt-1 text-muted-foreground">No real email is sent. This is the link that email would contain.</p>
                <button className="btn-primary mt-2 w-full" onClick={() => go("reset")}>Open reset link</button>
              </>
            ) : <p className="mt-1 text-muted-foreground">No email was sent (address not registered or not active).</p>}
          </div>
          <button type="button" className="btn-outline w-full" onClick={() => go("login")}>Back to sign in</button>
        </div>
      )}
      {mode === "reset" && (
        <form onSubmit={reset} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">Choose a new password</h1>
          <PwInput label="New password" value={pw} onChange={setPw} autoComplete="new-password" />
          <PwInput label="New password again" value={p2} onChange={setP2} autoComplete="new-password" />
          <AError error={error} />
          <button className="btn-primary w-full">Save new password</button>
        </form>
      )}
      {mode === "recovery" && (
        <form onSubmit={recover} className="card-base space-y-4 p-5">
          <h1 className="text-xl font-extrabold">Use a recovery code</h1>
          <p className="text-sm text-muted-foreground">For the Super Admin only. Each code works once.</p>
          <AField label="Recovery code"><input className="input-base uppercase" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX" /></AField>
          <PwInput label="New password" value={pw} onChange={setPw} autoComplete="new-password" />
          <PwInput label="New password again" value={p2} onChange={setP2} autoComplete="new-password" />
          <AError error={error} />
          <button className="btn-primary w-full">Reset Super Admin password</button>
          <button type="button" className="btn-outline w-full" onClick={() => go("login")}>Back to sign in</button>
        </form>
      )}
    </div>
  );
}
