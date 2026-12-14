import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Search, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { useEffect, useState } from "react";
import { Page } from "@/components/rf/Shell";
import { useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { findAgentForCheck } from "@/lib/verify";
import { useAdmin } from "@/lib/admin";
import { publicContact } from "@/lib/agentContact";
import { AssociationContact } from "@/components/rf/AssociationContact";
import { api } from "@/lib/api";

export const Route = createFileRoute("/verify")({
  validateSearch: (s: Record<string, unknown>): { code?: string } =>
    s["code"] ? { code: String(s["code"]) } : {},
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Check an Agent ID — BichiFind" },
      {
        name: "description",
        content:
          "Confirm that an agent is listed with BichiFind before you pay or inspect a property.",
      },
      { property: "og:title", content: "Check an Agent ID — BichiFind" },
      { property: "og:description", content: "Verify a BichiFind agent ID in seconds." },
    ],
  }),
  component: VerifyPage,
});

function VerifyPage() {
  const { code } = Route.useSearch();
  const navigate = useNavigate({ from: "/verify" });
  const store = useStore();
  const t = useT();
  const { association } = useAdmin();
  const [value, setValue] = useState(code ?? "");
  const [remoteAgent, setRemoteAgent] = useState<{
    id: string;
    code: string;
    name: string;
    phone: string;
    ward: string;
    status: "active" | "suspended";
    joined: string;
  } | null>(null);
  useEffect(() => setValue(code ?? ""), [code]);
  const needle = (code ?? "").trim();
  const localAgent = needle ? findAgentForCheck(store.agents, needle) : undefined;

  useEffect(() => {
    let active = true;
    if (needle && !localAgent) {
      api.public
        .lookupAgent(needle)
        .then((res) => {
          if (active && res) {
            setRemoteAgent({
              id: res.agent_id,
              code: res.agent_id,
              name: res.name,
              phone: "",
              ward: res.home_ward || "",
              status: res.is_suspended ? "suspended" : "active",
              joined: "",
            });
          }
        })
        .catch(() => {
          if (active) setRemoteAgent(null);
        });
    } else {
      setRemoteAgent(null);
    }
    return () => {
      active = false;
    };
  }, [needle, localAgent]);

  const agent = localAgent || remoteAgent;

  return (
    <Page>
      <div className="mx-auto max-w-lg">
        <h1 className="text-2xl font-extrabold">{t("Check an agent")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Enter the agent's ID (for example RF-001) or their phone number.")}
        </p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ search: value.trim() ? { code: value.trim() } : {} });
          }}
        >
          <input
            className="input-base flex-1"
            placeholder={t("Agent ID or phone number")}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={t("Agent ID or phone number")}
          />
          <button className="btn-primary">
            <Search className="h-4 w-4" /> {t("Check")}
          </button>
        </form>

        {needle && (
          <div className="card-base mt-4 p-4" role="status">
            {!agent ? (
              <div className="flex gap-3">
                <ShieldX className="h-8 w-8 shrink-0 text-destructive" />
                <p className="font-bold">
                  {t(
                    "We could not verify this agent. Please be careful and contact the Association Office.",
                  )}
                </p>
              </div>
            ) : agent.status === "suspended" ? (
              <div className="flex gap-3">
                <ShieldAlert className="h-8 w-8 shrink-0 text-warning" />
                <div className="flex-1">
                  <p className="font-bold">{agent.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {t("Agent ID")}: <strong className="text-foreground">{agent.code}</strong>
                  </p>
                  <p className="mt-1 font-bold text-warning">
                    {t("This agent is currently suspended, contact the admin.")}
                  </p>
                  <div className="mt-3">
                    <AssociationContact c={publicContact(agent, association)} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex gap-3">
                <ShieldCheck className="h-8 w-8 shrink-0 text-primary" />
                <div>
                  <p className="font-bold">{agent.name}</p>
                  <p className="flex items-center gap-1 text-sm font-semibold text-primary">
                    <BadgeCheck className="h-4 w-4" /> {t("Verified Agent")}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("Ward")}: {agent.ward} · {t("Bichi Agents Association")}
                  </p>
                  <Link
                    to="/search"
                    className="mt-2 inline-block text-sm font-semibold text-primary"
                  >
                    {t("Browse listings")}
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Page>
  );
}
