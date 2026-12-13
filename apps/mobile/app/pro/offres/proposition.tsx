// Stage 1's link to a proposal: it now opens in Mes produits (slice 3b), with the same id.
import { Redirect, useLocalSearchParams } from "expo-router";

export default function StageOneProposal() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  return <Redirect href={{ pathname: "/pro/boutique/produits/proposition", params: { id } }} />;
}
