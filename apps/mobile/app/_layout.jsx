// The check branch's minimal app (slice 7): it exists only to prove the `app` and `app-preview`
// workflows, and never merges. The real app arrives with the app lane's slice 9.
import { Stack } from "expo-router";

export default function Layout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
