import { createFileRoute } from "@tanstack/react-router";
import { useAdmin } from "@/lib/admin";
import { Section } from "@/components/rf/admin-ui";

export const Route = createFileRoute("/admin/audit")({ component: AuditPage });

function AuditPage() {
  const s = useAdmin();
  return (
    <Section title={`Audit log (${s.audit.length})`}>
      <p className="mb-4 text-sm text-muted-foreground">
        Newest first. PINs, passwords, answers and codes are never recorded.
      </p>
      {s.audit.map((e) => (
        <div key={e.id} className="card-base mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3 text-sm">
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{new Date(e.at).toLocaleString()}</span>
          <span className="font-semibold">{e.actor}</span>
          <span>{e.action}</span>
          <span className="text-muted-foreground">— {e.target}</span>
        </div>
      ))}
      {s.audit.length === 0 && <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>}
    </Section>
  );
}
