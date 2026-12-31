import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/rf/Shell";
import { AError, AField, Section, useMe } from "@/components/rf/admin-ui";
import { assignArea, getAdmin, setAdmin, useAdmin, type Ward } from "@/lib/admin";
import { clearPublicLocationsCache } from "@/lib/locations";
import { useT } from "@/lib/i18n";
import { actions } from "@/lib/store";
import { api, getToken } from "@/lib/api";

export const Route = createFileRoute("/admin/wards")({ component: WardsPage });

async function syncBackendWards() {
  const [wards, areas] = await Promise.all([api.admin.getWards(), api.admin.getAreas()]);
  const mapped: Ward[] = wards.map((w) => ({
    id: String(w.id),
    name: w.name,
    active: w.is_active,
    areas: areas
      .filter((a) => a.ward === w.id)
      .map((a) => ({ id: String(a.id), name: a.name, active: a.is_active })),
  }));
  const current = getAdmin();
  setAdmin({ ...current, wards: mapped, unassigned: [] });
  clearPublicLocationsCache();
}

function WardsPage() {
  const s = useAdmin();
  const t = useT();
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) return;
    syncBackendWards().catch(() => {});
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createWard(name.trim());
      await syncBackendWards();
      setErr(null);
      setName("");
      toast.success(t("Ward added"));
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      setErr(apiErr?.message || t("Could not add ward"));
    }
  };

  return (
    <Section title={t("Wards & areas")}>
      <form onSubmit={add} className="card-base mb-4 flex flex-wrap items-end gap-3 p-4">
        <AField
          label={t("Ward name")}
          hint='Duplicates are refused even with different capitals or hyphens ("Sabon Gari" = "Sabon-Gari").'
        >
          <input
            className="input-base w-64"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </AField>
        <button className="btn-primary text-sm">
          <Plus className="h-4 w-4" /> {t("Add ward")}
        </button>
      </form>
      <AError error={err} />
      <UnassignedBox />
      {s.wards.map((w) => (
        <WardCard key={w.id} w={w} />
      ))}
    </Section>
  );
}

function WardCard({ w }: { w: Ward }) {
  const [editing, setEditing] = useState(false);
  const t = useT();
  const [name, setName] = useState(w.name);
  const [areaName, setAreaName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.updateWard(Number(w.id), { name: name.trim() });
      await syncBackendWards();
      actions.renamePlace("ward", w.name, name.trim());
      setErr(null);
      setEditing(false);
      toast.success(t("Ward renamed"));
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      setErr(apiErr?.message || t("Could not rename ward"));
    }
  };

  const toggle = async (active: boolean) => {
    try {
      await api.admin.updateWard(Number(w.id), { is_active: active });
      await syncBackendWards();
      toast.success(active ? t("Ward reactivated") : t("Ward deactivated"));
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      toast.error(apiErr?.message || t("Could not update ward"));
    }
  };

  const submitNewArea = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createArea({ ward: Number(w.id), name: areaName.trim() });
      await syncBackendWards();
      setErr(null);
      setAreaName("");
      toast.success(t("Area added"));
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      setErr(apiErr?.message || t("Could not add area"));
    }
  };

  const renameAreaOf = async (areaId: string, current: string, newName: string) => {
    try {
      await api.admin.updateArea(Number(areaId), { name: newName.trim() });
      await syncBackendWards();
      actions.renamePlace("area", current, newName.trim(), w.name);
      setErr(null);
      toast.success(t("Area renamed"));
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      setErr(apiErr?.message || t("Could not rename area"));
    }
  };

  const toggleArea = async (areaId: string, active: boolean) => {
    try {
      await api.admin.updateArea(Number(areaId), { is_active: active });
      await syncBackendWards();
      toast.success(active ? t("Area reactivated") : t("Area deactivated"));
    } catch (raw_apiErr: unknown) {
      const apiErr = (raw_apiErr ?? {}) as { status?: number; message?: string; detail?: string };
      toast.error(apiErr?.message || t("Could not update area"));
    }
  };

  return (
    <div className={`card-base mb-3 p-4 ${w.active ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {editing ? (
          <form onSubmit={rename} className="flex items-center gap-2">
            <input
              className="input-base w-56"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn-primary text-xs">{t("Save")}</button>
            <button
              type="button"
              className="btn-outline text-xs"
              onClick={() => {
                setEditing(false);
                setName(w.name);
                setErr(null);
              }}
            >
              {t("Cancel")}
            </button>
          </form>
        ) : (
          <p className="font-bold">
            {w.name}{" "}
            {!w.active && (
              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                {t("Deactivated")}
              </span>
            )}
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {w.areas.length} areas
            </span>
          </p>
        )}
        {!editing && (
          <div className="flex gap-2">
            <button
              className="btn-outline text-xs"
              onClick={() => {
                setEditing(true);
                setName(w.name);
              }}
            >
              <Pencil className="h-3.5 w-3.5" /> {t("Rename")}
            </button>
            <ConfirmAction
              className="btn-outline text-xs"
              trigger={w.active ? t("Deactivate") : t("Reactivate")}
              title={
                w.active
                  ? t("Deactivate {name}?", { name: w.name })
                  : t("Reactivate {name}?", { name: w.name })
              }
              text={
                w.active
                  ? t(
                      "A deactivated ward cannot be chosen for new listings. Existing listings keep it.",
                    )
                  : t("Agents and admins will be able to choose this ward again.")
              }
              confirmLabel={w.active ? t("Deactivate") : t("Reactivate")}
              onConfirm={() => toggle(!w.active)}
            />
          </div>
        )}
      </div>
      <AError error={err} />
      <ul className="mt-3 space-y-1.5">
        {w.areas.map((a) => (
          <AreaRow
            key={a.id}
            name={a.name}
            active={a.active}
            onRename={(n) => renameAreaOf(a.id, a.name, n)}
            onToggle={() => toggleArea(a.id, !a.active)}
          />
        ))}
        {w.areas.length === 0 && <li className="text-sm text-muted-foreground">{t("No areas yet.")}</li>}
      </ul>
      <form onSubmit={submitNewArea} className="mt-3 flex items-center gap-2">
        <input
          className="input-base w-56 text-sm"
          placeholder={t("Add an area in this ward")}
          value={areaName}
          onChange={(e) => setAreaName(e.target.value)}
        />
        <button className="btn-outline text-xs">
          <Plus className="h-3.5 w-3.5" /> {t("Add area")}
        </button>
      </form>
    </div>
  );
}

function AreaRow({
  name,
  active,
  onRename,
  onToggle,
}: {
  name: string;
  active: boolean;
  onRename: (newName: string) => void;
  onToggle: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const t = useT();
  const [value, setValue] = useState(name);
  if (editing)
    return (
      <li className="flex items-center gap-2">
        <input
          className="input-base w-56 text-sm"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          className="btn-primary text-xs"
          onClick={(e) => {
            e.preventDefault();
            onRename(value);
            setEditing(false);
          }}
        >
          {t("Save")}
        </button>
        <button
          type="button"
          className="btn-outline text-xs"
          onClick={() => {
            setEditing(false);
            setValue(name);
          }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </li>
    );
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className={active ? "" : "text-muted-foreground line-through"}>{name}</span>
      {!active && (
        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
          {t("Deactivated")}
        </span>
      )}
      <button
        type="button"
        className="flex items-center gap-1 text-xs font-semibold text-primary"
        onClick={() => {
          setValue(name);
          setEditing(true);
        }}
      >
        <Pencil className="h-3 w-3" /> {t("Rename")}
      </button>
      <button
        type="button"
        className="flex items-center gap-1 text-xs font-semibold text-primary"
        onClick={onToggle}
      >
        <RotateCcw className="h-3 w-3" /> {active ? t("Deactivate") : t("Reactivate")}
      </button>
    </li>
  );
}

/** Areas loaded without a ward. They cannot be chosen anywhere until an admin assigns a ward. */
function UnassignedBox() {
  const me = useMe()!;
  const s = useAdmin();
  const [pick, setPick] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const list = s.unassigned ?? [];
  if (list.length === 0) return null;

  const assign = (areaId: string) => {
    const r = assignArea(getAdmin(), me, areaId, pick[areaId] ?? "", Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    setErr(null);
    toast.success("Area assigned");
  };

  return (
    <div className="card-base mb-4 border-warning p-4">
      <p className="font-bold">
        Unassigned areas{" "}
        <span className="ml-2 text-sm font-normal text-muted-foreground">{list.length} areas</span>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        Pick a ward for each area. An area cannot be chosen on a listing until it has a ward.
      </p>
      <AError error={err} />
      <ul className="mt-3 space-y-2">
        {list.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-36 font-semibold">{a.name}</span>
            <select
              className="input-base w-48 text-sm"
              aria-label={`Ward for ${a.name}`}
              value={pick[a.id] ?? ""}
              onChange={(e) => setPick((p) => ({ ...p, [a.id]: e.target.value }))}
            >
              <option value="">Select ward…</option>
              {s.wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-outline text-xs"
              disabled={!pick[a.id]}
              onClick={() => assign(a.id)}
            >
              Assign
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
