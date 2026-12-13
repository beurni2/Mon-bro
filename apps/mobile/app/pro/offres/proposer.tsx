// Stage 1's link to M07 / Produit proposé: the proposal now starts from Mes produits (slice 3b).
import { Redirect } from "expo-router";

export default function StageOneProposer() {
  return <Redirect href="/pro/boutique/produits/proposer" />;
}
