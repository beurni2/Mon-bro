import { Text, View } from "react-native";

export default function Home() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FAF8F2" }}>
      <Text style={{ fontSize: 28, fontWeight: "700", color: "#1F5C3A" }}>Mon Bro</Text>
      <Text style={{ fontSize: 16, color: "#1F5C3A", marginTop: 8 }}>Aperçu de la branche de vérification</Text>
    </View>
  );
}
