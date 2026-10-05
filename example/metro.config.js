const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { getBundleModeMetroConfig } = require("react-native-worklets/bundleMode");

const config = getDefaultConfig(__dirname);
// three doesn't export its package.json: locate it from its main entry (build/).
const threeDir = path.resolve(path.dirname(require.resolve("three", { paths: [__dirname] })), "..");

// three: always the WebGPU build so `three` and `three/webgpu` share one
// module instance; `three/addons/*` maps to examples/jsm.
function resolveThree(moduleName) {
  if (moduleName === "three" || moduleName === "three/webgpu") return path.join(threeDir, "build/three.webgpu.js");
  if (moduleName === "three/tsl") return path.join(threeDir, "build/three.tsl.js");
  if (moduleName.startsWith("three/addons/")) {
    return path.join(threeDir, "examples/jsm", moduleName.slice("three/addons/".length).replace(/(\.js)?$/, ".js"));
  }
  return null;
}

const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const three = resolveThree(moduleName);
  if (three) return { type: "sourceFile", filePath: three };
  return (upstreamResolve ?? context.resolveRequest)(context, moduleName, platform);
};
config.resolver.unstable_enablePackageExports = true;
// Web: onnxruntime-web (transformers.js) has an `import(variable)` Metro
// can't resolve statically; only its unused worker-proxy path reaches it.
config.transformer.dynamicDepsInPackages = "throwAtRuntime";

module.exports = getBundleModeMetroConfig(config);
