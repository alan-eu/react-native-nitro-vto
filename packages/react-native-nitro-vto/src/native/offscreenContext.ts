// A GPUCanvasContext stand-in for three's WebGPURenderer without an onscreen
// canvas (adapted from react-native-skia's makeOffscreenTarget): instead of a
// swapchain, getCurrentTexture() returns whatever texture `current()` picks,
// e.g. a lower-resolution target scaled onto the canvas afterwards.
export const makeOffscreenContext = (
  device: GPUDevice,
  width: number,
  height: number,
  format: GPUTextureFormat,
  current: () => GPUTexture
): GPUCanvasContext => {
  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC;
  const canvas = { width, height } as unknown as HTMLCanvasElement;
  return {
    __brand: 'GPUCanvasContext',
    canvas,
    configure: () => undefined,
    unconfigure: () => undefined,
    getConfiguration: () => ({
      device,
      format,
      usage,
      viewFormats: [],
      colorSpace: 'srgb',
      toneMapping: { mode: 'standard' },
      alphaMode: 'opaque',
    }),
    getCurrentTexture: current,
  } as unknown as GPUCanvasContext;
};
