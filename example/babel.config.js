module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      // The worklets plugin is added below with Bundle Mode enabled, so the
      // preset must not add its own copy.
      ["babel-preset-expo", { worklets: false, reanimated: false }],
    ],
    plugins: [
      // three.js ships untranspiled static class blocks.
      "@babel/plugin-transform-class-static-block",
      // Bundle Mode: worklet runtimes import whole modules (three.js, the VTO
      // renderer). importForwarding re-requires the package's relative
      // imports in the target runtime, so the renderer keeps its state there.
      [
        "react-native-worklets/plugin",
        { bundleMode: true, importForwarding: { relativePaths: ["react-native-nitro-vto/src"] } },
      ],
    ],
  };
};
