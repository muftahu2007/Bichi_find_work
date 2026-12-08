export type DeploymentSurface = "all" | "public" | "agent" | "admin";

export function getDeploymentSurface(): DeploymentSurface {
  const raw =
    (typeof import.meta !== "undefined" && import.meta.env?.["VITE_SURFACE"]) ||
    "all";
  const val = String(raw).trim().toLowerCase();
  if (val === "public" || val === "agent" || val === "admin" || val === "all") {
    return val;
  }
  return "all";
}

export function isSurfaceEnabled(target: "agent" | "admin"): boolean {
  const surface = getDeploymentSurface();
  return surface === "all" || surface === target;
}
