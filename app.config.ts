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
    bundleIdentifier: "com.hyoungminchoi.groove",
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
  // is a literal string. It must match what 'appVersion' policy resolved to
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
    // iOS home-screen widget: latest snap from someone you follow.
    // Layout: src/widgets/FriendSnapWidget.tsx, data: src/lib/widget.ts.
    // Needs a dev build (not Expo Go). App + widget share the App Group
    // `group.com.hyoungminchoi.groove` for the downloaded photo.
    [
      "expo-widgets",
      {
        groupIdentifier: "group.com.hyoungminchoi.groove",
        widgets: [
          {
            name: "FriendSnapV2",
            displayName: "Groove",
            description: "Your friends' latest snaps",
            ios: {
              supportedFamilies: ["systemSmall", "systemLarge"],
              contentMarginsDisabled: true,
              initialLayout: "./src/widgets/FriendSnapWidget.tsx",
            },
            android: null,
          },
        ],
      },
    ],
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
