import { version } from "../package.json";

export const nitroVtoVersion = version;

// Web: the three.js renderer + transformers.js tracking (POC.md). The native
// Filament NitroVtoView doesn't exist on web.
export { VtoView } from "./VtoView.web";
export type { VtoBackend, VtoViewMethods, VtoViewProps } from "./VtoView";
export { VtoScene } from "./renderer/VtoScene";
export type { FacePose, FaceTopology } from "./renderer/types";
export type { ArUnavailableReason } from "./specs/NitroVtoView.nitro";
