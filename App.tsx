import { View } from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  useFonts,
  AveriaSerifLibre_400Regular,
  AveriaSerifLibre_700Bold,
} from "@expo-google-fonts/averia-serif-libre";
import { Archivo_400Regular, Archivo_600SemiBold } from "@expo-google-fonts/archivo";
import RootNavigator from "./src/navigation/RootNavigator";

export default function App() {
  // Load the design-system fonts once for the whole app (Onboarding,
  // Profile, …) instead of per screen.
  const [fontsLoaded] = useFonts({
    AveriaSerifLibre_400Regular,
    AveriaSerifLibre_700Bold,
    Archivo_400Regular,
    Archivo_600SemiBold,
  });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: "#FFFDF8" }} />;

  return (
    <>
      <RootNavigator />
      <StatusBar style="auto" />
    </>
  );
}
