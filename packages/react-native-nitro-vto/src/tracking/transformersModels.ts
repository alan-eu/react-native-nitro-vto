import type * as Transformers from "@huggingface/transformers";
import type { FaceModels, SampledInput } from "./faceTracker";

// Runs MediaPipe's face detector / face mesh ONNX graphs through
// transformers.js (onnxruntime-web, WebGPU or WASM). There is no MediaPipe
// architecture in transformers.js, but PreTrainedModel loads any ONNX graph
// from a repo holding a config.json and onnx/model.onnx, and forwards named
// feeds straight to the session.
export interface TransformersFaceModelsOptions {
  // The transformers.js module (loaded at runtime on web, see webVto.ts).
  transformers: typeof Transformers;
  detectorId?: string;
  landmarksId?: string;
  device?: "webgpu" | "wasm";
}

export async function loadTransformersFaceModels({
  transformers,
  detectorId = "mediapipe-face_detector",
  landmarksId = "mediapipe-face_landmarks",
  device = "webgpu",
}: TransformersFaceModelsOptions): Promise<FaceModels & { device: string }> {
  const { PreTrainedModel, Tensor } = transformers;
  const toTensor = (input: SampledInput, dims: number[]) => {
    if (!(input instanceof Float32Array)) throw new Error("web backend expects CPU crops");
    return new Tensor("float32", input, dims);
  };
  const opts = { device, dtype: "fp32" } as const;
  const [detector, landmarker] = await Promise.all([
    PreTrainedModel.from_pretrained(detectorId, opts),
    PreTrainedModel.from_pretrained(landmarksId, opts),
  ]);
  return {
    device,
    async detect(input) {
      const out = await detector({ input: toTensor(input, [1, 128, 128, 3]) });
      return {
        regressors: out.regressors.data as Float32Array,
        scores: out.classificators.data as Float32Array,
      };
    },
    async landmarks(input) {
      const out = await landmarker({ input_12: toTensor(input, [1, 256, 256, 3]) });
      return {
        landmarks: out.Identity.data as Float32Array,
        presence: (out.Identity_1.data as Float32Array)[0]!,
      };
    },
  };
}
