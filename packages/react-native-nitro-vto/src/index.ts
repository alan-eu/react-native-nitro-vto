import { version } from "../package.json";

export const nitroVtoVersion = version;

/**
 * Glasses virtual try-on: a three.js renderer on react-native-webgpu, fed by
 * ARKit (iOS), ARCore (Android) or MediaPipe (Android fallback). See VtoView.
 *
 * Camera permission must be granted before mounting VtoView.
 */
export { VtoView } from "./VtoView";
export type { VtoBackend, VtoViewMethods, VtoViewProps } from "./VtoView";
export type { ArUnavailableReason } from "./types";
export { VtoScene } from "./renderer/VtoScene";
export type { FacePose, FaceTopology } from "./renderer/types";
