// A page that has no reason to be any more goes back to the one it was opened from, once: a page put in its place
// would stand there twice.
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback } from "react";

export function ToHome({ home }: { home: Href }) {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      router.dismissTo(home);
    }, [router, home]),
  );
  return null;
}
