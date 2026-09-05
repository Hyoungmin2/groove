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
  plugins: [
    [
      "expo-image-picker",
      {
        cameraPermission:
          "Groove needs your camera to snap a photo when you log a habit.",
      },
    ],
    // Week 5: add the native widget extension config plugin here
    // (e.g. `react-native-android-widget` / `@bacons/apple-targets` or a
    // custom config plugin) once the widget spec is locked.
  ],
  extra: {
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    eas: {
      projectId: "10ac4de3-a8c7-48ef-896b-f22bd0f8b33d",
    },
  },
};

export default config;
