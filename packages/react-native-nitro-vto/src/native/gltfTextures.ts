import * as THREE from "three/webgpu";

// GLTFLoader decodes embedded images through Blob URLs + ImageBitmap / <img>,
// none of which exist in a worklet runtime. This plugin decodes them with
// react-native-webgpu's createImageBitmap (encoded bytes in, ImageBitmap out,
// uploaded by three through copyExternalImageToTexture).
type CreateImageBitmap = (data: ArrayBuffer | ArrayBufferView, options?: { premultiplyAlpha?: "none" | "premultiply" | "default" }) => Promise<ImageBitmap>;

const WRAP: Record<number, THREE.Wrapping> = {
  33071: THREE.ClampToEdgeWrapping,
  33648: THREE.MirroredRepeatWrapping,
  10497: THREE.RepeatWrapping,
};
const FILTER: Record<number, THREE.TextureFilter> = {
  9728: THREE.NearestFilter,
  9729: THREE.LinearFilter,
  9984: THREE.NearestMipmapNearestFilter,
  9985: THREE.LinearMipmapNearestFilter,
  9986: THREE.NearestMipmapLinearFilter,
  9987: THREE.LinearMipmapLinearFilter,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const imageBitmapTexturePlugin = (createImageBitmap: CreateImageBitmap) => (parser: any) => ({
  name: "RNWEBGPU_embedded_textures",
  // Must return null synchronously (not a Promise of null) to fall back to
  // the default loader: GLTFLoader takes the first non-null plugin result.
  loadTexture(textureIndex: number): Promise<THREE.Texture> | null {
    const json = parser.json;
    const def = json.textures[textureIndex];
    const source = json.images[def.source];
    const uri = String(source.uri ?? "");
    const embedded = source.bufferView !== undefined || uri.startsWith("data:");
    if (!embedded) return null; // external file: default loader
    return (async () => {
      const bytes =
        source.bufferView !== undefined
          ? new Uint8Array(await parser.getDependency("bufferView", source.bufferView))
          : base64ToBytes(uri.slice(uri.indexOf(",") + 1));
      const image = await createImageBitmap(bytes, { premultiplyAlpha: "none" });
      const texture = new THREE.Texture(image as unknown as HTMLImageElement);
      texture.flipY = false;
      texture.name = def.name || source.name || "";
      const sampler = json.samplers?.[def.sampler] ?? {};
      texture.magFilter = (FILTER[sampler.magFilter] ?? THREE.LinearFilter) as THREE.MagnificationTextureFilter;
      texture.minFilter = FILTER[sampler.minFilter] ?? THREE.LinearMipmapLinearFilter;
      texture.wrapS = WRAP[sampler.wrapS] ?? THREE.RepeatWrapping;
      texture.wrapT = WRAP[sampler.wrapT] ?? THREE.RepeatWrapping;
      texture.needsUpdate = true;
      parser.associations.set(texture, { textures: textureIndex });
      return texture;
    })();
  },
});

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_LOOKUP = new Uint8Array(128);
for (let i = 0; i < B64.length; i++) B64_LOOKUP[B64.charCodeAt(i)] = i;

// atob() isn't available in worklet runtimes.
function base64ToBytes(b64: string) {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)]!;
    const b = B64_LOOKUP[clean.charCodeAt(i + 1)]!;
    const c = B64_LOOKUP[clean.charCodeAt(i + 2)] ?? 0;
    const d = B64_LOOKUP[clean.charCodeAt(i + 3)] ?? 0;
    out[o++] = (a << 2) | (b >> 4);
    if (i + 2 < clean.length) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (i + 3 < clean.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
}
