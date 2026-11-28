import { createFileRoute, Link, notFound, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "sonner";
import { Page } from "@/components/rf/Shell";
import { bi, LogoutButton } from "@/components/rf/portal-ui";
import { MSG, getActiveAgentSession, portalLogout, usePortal, usePortalReady } from "@/lib/portal";
import { api, setToken } from "@/lib/api";
import { useStore, useStoreReady } from "@/lib/store";
import { isSurfaceEnabled } from "@/lib/surface";

export const Route = createFileRoute("/agent")({
  beforeLoad: () => {
    if (!isSurfaceEnabled("agent")) throw notFound();
  },
  head: () => ({
    meta: [
      { title: "Agent Portal — BichiFind" },
      { name: "description", content: "Private portal for registered BichiFind agents." },
      { property: "og:title", content: "Agent Portal — BichiFind" },
      { property: "og:description", content: "Private portal for registered BichiFind agents." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AgentLayout,
});

const PUBLIC = ["/agent", "/agent/forgot"];
const norm = (p: string) => (p.length > 1 ? p.replace(/\/$/, "") : p);

/** Where the current visitor must go, or null if this path is allowed. */
function redirectFor(path: string, signedIn: boolean, mustChange: boolean): string | null {
  if (!signedIn) return PUBLIC.includes(path) ? null : "/agent";
  if (mustChange) return path === "/agent/setup" ? null : "/agent/setup";
  if (PUBLIC.includes(path) || path === "/agent/setup") return "/agent/listings";
  return null;
}

function AgentLayout() {
  const portal = usePortal();
  const { agents } = useStore();
  const portalReady = usePortalReady();
  const storeReady = useStoreReady();
  const ready = portalReady && storeReady;
  const path = norm(useLocation({ select: (l) => l.pathname }));
  const navigate = useNavigate();
  const v = getActiveAgentSession(portal, agents);
  const suspended = v?.agent.status === "suspended";
  const target = ready ? redirectFor(path, !!v && !suspended, !!v?.acc.mustChangePin) : null;

  useEffect(() => {
    if (!ready) return;
    if (suspended) {
      api.auth.logout().catch(() => {});
      setToken(null);
      portalLogout();
      toast.error(bi(MSG.suspended));
    } else if (portal.session && !v) {
      portalLogout();
    }
    if (target) navigate({ to: target, replace: true });
  }, [ready, suspended, target, portal.session, v, navigate]);

  if (!ready || target) return <Page><p className="text-muted-foreground">Loading… / Ana lodawa…</p></Page>;

  const inPortal = v && !v.acc.mustChangePin;
  const tab = "rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted";
  const active = { className: "rounded-md px-3 py-2 text-sm font-semibold bg-primary-soft text-primary" };
  return (
    <Page>
      {v && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-bold">{v.agent.name} <span className="text-sm font-normal text-muted-foreground">· {v.agent.code}</span></p>
          <LogoutButton />
        </div>
      )}
      {inPortal && (
        <nav className="mb-5 flex flex-wrap gap-1 border-b pb-3" aria-label="Agent portal">
          <Link to="/agent/listings" className={tab} activeProps={active}>My listings / Kadarorina</Link>
          <Link to="/agent/enquiries" className={tab} activeProps={active}>Enquiries / Tambayoyi</Link>
          <Link to="/agent/security" className={tab} activeProps={active}>Security / Tsaro</Link>
        </nav>
      )}
      <Outlet />
    </Page>
  );
}
