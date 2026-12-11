import "dotenv/config";
import type { ExpoConfig } from "expo/config";

// app.config.ts (instead of app.json) so we can read .env at build time and
// pass Supabase's URL/key through to the app via `extra` — see src/lib/supabase.ts.
const config: ExpoConfig = {
  name: "Groove",
  slug: "groove",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  scheme: "groove",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.groove.app",
    infoPlist: {
      NSCameraUsageDescription:
        "Groove needs your camera to snap a photo when you log a habit.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: "com.groove.app",
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    permissions: ["CAMERA"],
  },
  web: {
    favicon: "./assets/favicon.png",
  },
  updates: {
    url: "https://u.expo.dev/c89f132d-f967-4e79-b2c5-f715d4d95d9a",
  },
  // eas update (bare workflow) can't resolve a policy client-side, so this
  // is a literal string. It must match what '''appVersion''' policy resolved to
  // at native-build time (the app's version above), or installed builds
  // won't accept the OTA update.
  runtimeVersion: "1.0.0",
  plugins: [
    [
      "expo-image-picker",
      {
        cameraPermission:
          "Groove needs your camera to snap a photo when you log a habit.",
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission:
          "Groove needs your camera to snap a photo when you log a habit.",
        microphonePermission: false,
        recordAudioAndroid: false,
        barcodeScannerEnabled: false,
      },
    ],
    "expo-font",
    // NOTE: the "expo-widgets" native config plugin is temporarily removed.
    // The widget needs the App Groups entitlement, which Apple only allows
    // for a paid Apple Developer Program account -- even for a local Xcode
    // build signed with a free personal-team Apple ID on your own device.
    // With the Apple Developer Program enrollment still pending, this plugin
    // entry blocks a plain personal-team build from installing at all.
    // Removing it only skips generating the native widget extension target
    // (expo prebuild/EAS build); the JS code in src/lib/widget.ts and
    // src/widgets/FriendSnapWidget.tsx is untouched and already no-ops
    // safely whenever the native widget module isn't present. Once the
    // Apple Developer Program is approved, re-add the plugin block below to
    // restore the widget (see git history / README for the exact config).
  ],
  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    eas: {
      projectId: "c89f132d-f967-4e79-b2c5-f715d4d95d9a",
    },
  },
};

export default config;
