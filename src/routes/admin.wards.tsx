import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/rf/Shell";
import { AError, AField, Section, useMe } from "@/components/rf/admin-ui";
import {
  addArea,
  addWard,
  assignArea,
  getAdmin,
  renameArea,
  renameWard,
  setAdmin,
  setAreaActive,
  setWardActive,
  useAdmin,
  type Ward,
} from "@/lib/admin";
import { actions } from "@/lib/store";
import { api, getToken } from "@/lib/api";

export const Route = createFileRoute("/admin/wards")({ component: WardsPage });

function WardsPage() {
  const me = useMe()!;
  const s = useAdmin();
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (getToken()) {
      try {
        await api.admin.createWard(name.trim());
      } catch (err: any) {
        if (err.message) return setErr(err.message);
      }
    }
    const r = addWard(getAdmin(), me, name, Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    setErr(null);
    setName("");
    toast.success("Ward added");
  };

  return (
    <Section title="Wards & areas">
      <form onSubmit={add} className="card-base mb-4 flex flex-wrap items-end gap-3 p-4">
        <AField label="New ward" hint='Duplicates are refused even with different capitals or hyphens ("Sabon Gari" = "Sabon-Gari").'>
          <input className="input-base w-64" value={name} onChange={(e) => setName(e.target.value)} />
        </AField>
        <button className="btn-primary text-sm">
          <Plus className="h-4 w-4" /> Add ward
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
  const me = useMe()!;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(w.name);
  const [areaName, setAreaName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const rename = (e: React.FormEvent) => {
    e.preventDefault();
    const r = renameWard(getAdmin(), me, w.id, name, Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    // Keep agents' wards and listings in step with the new name.
    actions.renamePlace("ward", r.oldName ?? w.name, name.trim());
    setErr(null);
    setEditing(false);
    toast.success("Ward renamed");
  };

  const toggle = (active: boolean) => {
    const r = setWardActive(getAdmin(), me, w.id, active, Date.now());
    setAdmin(r.state);
    toast.success(active ? "Ward reactivated" : "Ward deactivated");
  };

  const submitNewArea = (e: React.FormEvent) => {
    e.preventDefault();
    const r = addArea(getAdmin(), me, w.id, areaName, Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    setErr(null);
    setAreaName("");
    toast.success("Area added");
  };

  const renameAreaOf = (areaId: string, current: string, newName: string) => {
    const r = renameArea(getAdmin(), me, w.id, areaId, newName, Date.now());
    setAdmin(r.state);
    if (r.error) return setErr(r.error);
    actions.renamePlace("area", r.oldName ?? current, newName.trim(), w.name);
    setErr(null);
    toast.success("Area renamed");
  };

  const toggleArea = (areaId: string, active: boolean) => {
    const r = setAreaActive(getAdmin(), me, w.id, areaId, active, Date.now());
    setAdmin(r.state);
    toast.success(active ? "Area reactivated" : "Area deactivated");
  };

  return (
    <div className={`card-base mb-3 p-4 ${w.active ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {editing ? (
          <form onSubmit={rename} className="flex items-center gap-2">
            <input className="input-base w-56" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn-primary text-xs">Save</button>
            <button
              type="button"
              className="btn-outline text-xs"
              onClick={() => {
                setEditing(false);
                setName(w.name);
                setErr(null);
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <p className="font-bold">
            {w.name}{" "}
            {!w.active && (
              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                Deactivated
              </span>
            )}
            <span className="ml-2 text-sm font-normal text-muted-foreground">{w.areas.length} areas</span>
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
              <Pencil className="h-3.5 w-3.5" /> Rename
            </button>
            <ConfirmAction
              className="btn-outline text-xs"
              trigger={w.active ? "Deactivate" : "Reactivate"}
              title={w.active ? `Deactivate ${w.name}?` : `Reactivate ${w.name}?`}
              text={
                w.active
                  ? "A deactivated ward cannot be chosen for new listings. Existing listings keep it."
                  : "Agents and admins will be able to choose this ward again."
              }
              confirmLabel={w.active ? "Deactivate" : "Reactivate"}
              onConfirm={() => toggle(!w.active)}
            />
          </div>
        )}
      </div>
      <AError error={err} />
      <ul className="mt-3 space-y-1.5">
        {w.areas.map((a) => (
          <AreaRow key={a.id} name={a.name} active={a.active} onRename={(n) => renameAreaOf(a.id, a.name, n)} onToggle={() => toggleArea(a.id, !a.active)} />
        ))}
        {w.areas.length === 0 && <li className="text-sm text-muted-foreground">No areas yet.</li>}
      </ul>
      <form onSubmit={submitNewArea} className="mt-3 flex items-center gap-2">
        <input
          className="input-base w-56 text-sm"
          placeholder="Add an area in this ward"
          value={areaName}
          onChange={(e) => setAreaName(e.target.value)}
        />
        <button className="btn-outline text-xs">
          <Plus className="h-3.5 w-3.5" /> Add area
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
  const [value, setValue] = useState(name);
  if (editing)
    return (
      <li className="flex items-center gap-2">
        <input className="input-base w-56 text-sm" value={value} onChange={(e) => setValue(e.target.value)} />
        <button
          className="btn-primary text-xs"
          onClick={(e) => {
            e.preventDefault();
            onRename(value);
            setEditing(false);
          }}
        >
          Save
        </button>
        <button type="button" className="btn-outline text-xs" onClick={() => { setEditing(false); setValue(name); }}>
          <X className="h-3.5 w-3.5" />
        </button>
      </li>
    );
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className={active ? "" : "text-muted-foreground line-through"}>{name}</span>
      {!active && <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">Deactivated</span>}
      <button
        type="button"
        className="flex items-center gap-1 text-xs font-semibold text-primary"
        onClick={() => {
          setValue(name);
          setEditing(true);
        }}
      >
        <Pencil className="h-3 w-3" /> Rename
      </button>
      <button type="button" className="flex items-center gap-1 text-xs font-semibold text-primary" onClick={onToggle}>
        <RotateCcw className="h-3 w-3" /> {active ? "Deactivate" : "Reactivate"}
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
        Unassigned areas <span className="ml-2 text-sm font-normal text-muted-foreground">{list.length} areas</span>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">Pick a ward for each area. An area cannot be chosen on a listing until it has a ward.</p>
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
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <button type="button" className="btn-outline text-xs" disabled={!pick[a.id]} onClick={() => assign(a.id)}>
              Assign
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
