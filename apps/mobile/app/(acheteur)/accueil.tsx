import { useRouter } from "expo-router";

import { Home } from "../../src/screens/Home.tsx";

export default function Accueil() {
  const router = useRouter();
  return (
    <Home
      onPlans={(kind) => {
        router.navigate({ pathname: "/bons-plans", params: { kind } });
      }}
    />
  );
}
