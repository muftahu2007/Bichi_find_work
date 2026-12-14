import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

export interface PublicArea {
  id: number;
  name: string;
}

export interface PublicWard {
  id: number;
  name: string;
  areas: PublicArea[];
}

interface LocationsState {
  wards: PublicWard[];
  loaded: boolean;
}

const initial: LocationsState = { wards: [], loaded: false };
let state: LocationsState = initial;
let inflight: Promise<PublicWard[]> | null = null;
const subs = new Set<() => void>();

function emit(next: LocationsState) {
  state = next;
  subs.forEach((cb) => cb());
}

export async function refreshPublicLocations(): Promise<PublicWard[]> {
  if (typeof window === "undefined") return state.wards;
  if (inflight) return inflight;
  inflight = api.public
    .getLocations()
    .then((wards) => {
      if (Array.isArray(wards)) {
        emit({ wards, loaded: true });
        return wards;
      }
      return state.wards;
    })
    .catch(() => state.wards)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function clearPublicLocationsCache() {
  emit({ wards: [], loaded: false });
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => subs.delete(cb);
};

export function usePublicLocations(): LocationsState {
  const snap = useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
  useEffect(() => {
    if (!snap.loaded) {
      void refreshPublicLocations();
    }
  }, [snap.loaded]);
  return snap;
}
