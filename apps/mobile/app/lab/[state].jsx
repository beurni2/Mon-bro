// A Lab state, opened at monbro://lab/<id>; the `app` workflow waits for `lab-ready-<id>`.
import { useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

export default function LabState() {
  const { state } = useLocalSearchParams();
  return (
    <View testID={`lab-ready-${state}`} style={{ flex: 1, padding: 24, paddingTop: 64, backgroundColor: "#FAF8F2" }}>
      <Text style={{ fontSize: 28, fontWeight: "700", color: "#1F5C3A" }}>Mon Bro</Text>
      <Text style={{ fontSize: 18, color: "#1F5C3A", marginTop: 12 }}>État du Lab : {state}</Text>
      <Text style={{ fontSize: 16, color: "#3A3A3A", marginTop: 12 }}>
        Un texte assez long pour voir le retour à la ligne à 320 points et à 200 % de texte.
      </Text>
    </View>
  );
}
