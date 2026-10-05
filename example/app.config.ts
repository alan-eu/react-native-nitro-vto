import "tsx/cjs";

import { ConfigContext, ExpoConfig } from "expo/config";
import withNitroVto from "@alaneu/react-native-nitro-vto/app.plugin";

export default ({ config }: ConfigContext): ExpoConfig => {
  let newConfig: ExpoConfig = {
    ...config,
    name: "vto-demo",
    slug: "vto-demo",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/images/icon.png",
    scheme: "vtodemo",
    userInterfaceStyle: "automatic",
    ios: {
      bundleIdentifier: "eu.alan.vto.demo",
      appleTeamId: "D8AW7MT9DB",
      supportsTablet: true,
      infoPlist: {
        NSCameraUsageDescription:
          "This app uses the camera for AR glasses try-on",
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: "eu.alan.vto.demo",
      adaptiveIcon: {
        backgroundColor: "#E6F4FE",
        foregroundImage: "./assets/images/android-icon-foreground.png",
        backgroundImage: "./assets/images/android-icon-background.png",
        monochromeImage: "./assets/images/android-icon-monochrome.png",
      },
      predictiveBackGestureEnabled: false,
      permissions: ["android.permission.CAMERA"],
    },
    plugins: [
      "expo-router",
      [
        "expo-splash-screen",
        {
          image: "./assets/images/splash-icon.png",
          imageWidth: 200,
          resizeMode: "contain",
          backgroundColor: "#ffffff",
          dark: {
            backgroundColor: "#000000",
          },
        },
      ],
      [
        "expo-build-properties",
        {
          // react-native-webgpu: AHardwareBuffer (API 26), iOS 17.
          android: { minSdkVersion: 26 },
          ios: { deploymentTarget: "17.0" },
        },
      ],
      [
        "expo-dev-client",
        {
          launchMode: "most-recent",
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
      reactCompiler: true,
    },
  };
  newConfig = withNitroVto(newConfig);
  return newConfig;
};
