// A choice or a question over the screen, as handoff 4's part 3 draws them (F25 « Trier les offres »,
// F27 « Décliner cette offre ? »; its style.css `.modalpanel`, `.sheetbody`, `.handle`,
// `.modalshade`): the screen under it shaded in ink at 20 % and out of reach, the sheet on the
// surface with its control-coloured edge, rounded 20 points on top, its handle, its title and what it holds.
// It is the platform's own modal window (LIRE-MOI, B09: « une feuille native »): Android's Back closes
// it (`onRequestClose`), a screen reader stays inside it, and a press on the shade closes it too.
// When it closes, the focus goes back to what opened it (`returnTo`): as it closes, and on iOS once
// more when the window is gone (`onDismiss`, iOS only), since iOS keeps it shown until then.
//
// In the Lab it opens with no animation, and carries the state's ready mark itself
// (app/lab/[state].tsx, `LabMark`): Maestro reads only the window on top, as it did with Android's
// own dialogs (docs/LIMITATIONS.md, 2026-12-07), so the mark under the sheet would never be seen.
import { useContext, useRef, type ReactNode } from "react";
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { InView, useFocusOnClose } from "./a11y.ts";
import { InLab, LabMark } from "./Screen.tsx";
import { color } from "./theme.ts";
import { Txt } from "./Txt.tsx";

export function Sheet({
  open,
  title,
  onClose,
  children,
  returnTo,
  testID,
}: {
  open: boolean;
  title: string;
  /** Back, or a press on the shade: what the sheet's own way out does (« Fermer », « Garder cette
   * offre »). */
  onClose: () => void;
  children: ReactNode;
  /** What opened it, for the focus to come back to. */
  returnTo?: { current: Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0] | null } | undefined;
  testID?: string | undefined;
}) {
  const none = useRef(null);
  useFocusOnClose(open, returnTo ?? none);
  const lab = useContext(InLab) !== null;
  const mark = useContext(LabMark);
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={open}
      transparent
      animationType={lab ? "none" : "fade"}
      onRequestClose={onClose}
      onDismiss={() => {
        if (returnTo?.current) AccessibilityInfo.sendAccessibilityEvent(returnTo.current, "focus");
      }}
      statusBarTranslucent
      navigationBarTranslucent
      testID={testID === undefined ? undefined : `${testID}-window`}
    >
      <View style={styles.shade}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
        />
        <View testID={mark} collapsable={false} style={styles.holder}>
          <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]} testID={testID}>
            <View style={styles.handle} />
            {/* Bounded by the sheet (at most 90 % of the window), so at large text what it holds
                scrolls rather than running off the screen. */}
            <ScrollView style={styles.scroll} contentContainerStyle={styles.body} bounces={false}>
              <Txt variant="section" accessibilityRole="header">
                {title}
              </Txt>
              {/* A field refused here never moves the page under the sheet. */}
              <InView.Provider value={null}>{children}</InView.Provider>
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: `${color.ink}33` },
  holder: { maxHeight: "90%", flexShrink: 1 },
  sheet: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: color.control,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 12,
    paddingHorizontal: 16,
    gap: 8,
    flexShrink: 1,
    // The frames' shadow above the sheet (0 −5 20, ink at 10 %).
    shadowColor: color.ink,
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -5 },
    elevation: 8,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 99,
    marginBottom: 8,
    backgroundColor: color.control,
  },
  scroll: { flexShrink: 1 },
  body: { gap: 8 },
});
