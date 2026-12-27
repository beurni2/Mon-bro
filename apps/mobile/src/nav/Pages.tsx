// Every page of the app, in its stack. When a signed-in session ends (signed out, or ended by the server),
// they all close with it, the one on the screen, those under it and those of the other tabs: what the person
// typed or read there isn't for the phone's next person (T13, T21). The pages go in the render that says the
// session is over, before the phone's copy is deleted, so none of them is drawn or touched once more, and the
// router forgets a stack that's taken down. Once nothing is left of the session, the app opens again where it
// was, or as near as a guest may be (src/nav/reopen.ts).
import { router, Stack, usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useSession } from "../session/SessionProvider.tsx";
import { color } from "../ui/theme.ts";
import { reopenAt } from "./reopen.ts";

export function Pages() {
  const { ended, closing } = useSession();
  const path = usePathname();
  /** The stack shown: after how many ended sessions, and the page that was on the screen at the last one's end. */
  const [opened, setOpened] = useState<{ after: number; from: string | null }>({ after: ended, from: null });
  useEffect(() => {
    if (opened.from === null) return;
    const to = reopenAt(opened.from);
    router.replace(to.tab);
    if ("page" in to) router.push(to.page);
    if ("signIn" in to) router.push({ pathname: "/connexion", params: { next: to.signIn } });
  }, [opened]);
  if (opened.after !== ended)
    return (
      <Closed
        at={path}
        waiting={closing}
        onClosed={(from) => {
          setOpened({ after: ended, from });
        }}
      />
    );
  return <Stack screenOptions={OPTIONS} />;
}

/** In the stack's place while it's taken down and the session cleared: says so once both are done, with the
 * page it was on. */
function Closed({ at, waiting, onClosed }: { at: string; waiting: boolean; onClosed: (from: string) => void }) {
  const [from] = useState(at);
  useEffect(() => {
    if (!waiting) onClosed(from);
  }, [waiting, from, onClosed]);
  return <View style={styles.closed} />;
}

const styles = StyleSheet.create({
  closed: { flex: 1, backgroundColor: color.cream },
  page: { backgroundColor: color.cream },
});
/** The same at each render: this one runs again at every change of page. */
const OPTIONS = { headerShown: false, contentStyle: styles.page };
