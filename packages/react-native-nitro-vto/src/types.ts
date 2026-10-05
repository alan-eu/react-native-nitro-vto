// Why the platform AR framework (ARKit / ARCore) can't be used.
export type ArUnavailableReason =
  | "device-not-capable"
  | "arcore-not-installed"
  | "arcore-outdated"
  | "arcore-unavailable"
  | "face-tracking-unsupported";
