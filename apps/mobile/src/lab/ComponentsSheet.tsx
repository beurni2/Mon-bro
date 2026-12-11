// The Lab's component specimens, set out like handoff 0's sheets (02a to 02c buttons, 10b number
// and code, 11 navigation, 12 status feedback) so the `app` workflow puts each beside its sheet,
// with no scroll bar, as at rest (docs/LIMITATIONS.md, 2026-12-10).
// Every specimen is the app's own component with the fixtures; nothing here is drawn for the Lab.
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { tb } from "../copy/index.ts";
import { buyerTabs, proTabs } from "../nav/tabs.ts";
import { ProHeader } from "../screens/Pro.tsx";
import { Button } from "../ui/Button.tsx";
import { Notice, StatusCard } from "../ui/Card.tsx";
import { CodeField } from "../ui/CodeField.tsx";
import { PhoneField } from "../ui/PhoneField.tsx";
import { TabBarView } from "../ui/TabBar.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { fixtures } from "../../fixtures/lab.ts";
import { tl } from "./copy.ts";

const noop = () => undefined;

function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.specimen}>
      <Txt variant="fine" tone="forest" style={styles.lab}>
        {label}
      </Txt>
      {children}
    </View>
  );
}

const phoneProps = {
  label: tb("signin.numberLabel"),
  country: tb("signin.country"),
  countryLabel: tb("signin.countryLabel"),
  onChange: noop,
};
const codeProps = {
  label: tb("signin.codeLabel"),
  onChange: noop,
  progressLabel: (count: number) => tb("signin.codeDigits", { count }),
};

export function ComponentsSheet({ part }: { part: "buttons" | "fields" | "navigation" | "feedback" }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[styles.root, { paddingTop: insets.top }]}
      contentContainerStyle={styles.body}
      showsVerticalScrollIndicator={false}
    >
      {part === "buttons" ? (
        <>
          <Txt variant="title">{tl("components.buttons")}</Txt>
          <Specimen label={tl("components.primary")}>
            <Button label={tb("signin.numberSubmit")} onPress={noop} />
            <Button label={tb("signin.codeSubmit")} busy busyLabel={tb("signin.busy")} />
          </Specimen>
          <Specimen label={tl("components.secondary")}>
            <Button kind="secondary" label={tb("signin.resend")} onPress={noop} />
            <Button kind="secondary" icon="clock" disabled label={tb("signin.resendIn", { time: "00:42" })} />
          </Specimen>
          <Specimen label={tl("components.text")}>
            <Button kind="text" label={tb("welcome.browse")} onPress={noop} />
            <Button kind="text" disabled label={tb("welcome.resume")} />
          </Specimen>
          <Specimen label={tl("components.disabled")}>
            <Button disabled label={tb("signin.lostSubmit")} />
          </Specimen>
        </>
      ) : null}
      {part === "fields" ? (
        <>
          <Txt variant="title">{tl("components.fields")}</Txt>
          <Specimen label={tb("signin.numberLabel")}>
            <PhoneField {...phoneProps} value="" hint={tb("signin.numberHint")} />
            <PhoneField {...phoneProps} value={fixtures.phone} />
            <PhoneField {...phoneProps} value="0000" error={tb("signin.numberInvalid")} />
          </Specimen>
          <Specimen label={tb("signin.codeLabel")}>
            <CodeField {...codeProps} value="" hint={tb("signin.codePaste")} />
            <CodeField {...codeProps} value={fixtures.code} />
            <CodeField {...codeProps} value="" error={tb("signin.codeInvalid")} />
          </Specimen>
        </>
      ) : null}
      {part === "navigation" ? (
        <>
          <Txt variant="title">{tl("components.navigation")}</Txt>
          {buyerTabs().map((tab) => (
            <Specimen key={tab.name} label={tab.label}>
              <TabBarView items={buyerTabs()} active={tab.name} onSelect={noop} />
            </Specimen>
          ))}
          <Specimen label={tb("me.proTitle")}>
            <ProHeader />
            <ProHeader business={fixtures.pro.business} branch={fixtures.pro.branch} />
          </Specimen>
          {proTabs().map((tab) => (
            <Specimen key={`pro-${tab.name}`} label={tab.label}>
              <TabBarView items={proTabs()} active={tab.name} onSelect={noop} />
            </Specimen>
          ))}
        </>
      ) : null}
      {part === "feedback" ? (
        <>
          <Txt variant="title">{tl("components.feedback")}</Txt>
          <Specimen label={tb("signin.interruptedPanel")}>
            <StatusCard icon="clock" title={tb("signin.interruptedPanel")}>
              <Txt>{tb("signin.interruptedBody")}</Txt>
            </StatusCard>
            <StatusCard icon="check" title={tb("welcome.returningTitle")}>
              <Txt>{tb("welcome.returningBody")}</Txt>
            </StatusCard>
            <Notice>{tb("signin.lostNotice")}</Notice>
          </Specimen>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.cream },
  body: { padding: 16, gap: 16 },
  specimen: { gap: 8 },
  lab: { alignSelf: "flex-start", borderBottomWidth: 2, borderBottomColor: color.forest, paddingBottom: 4 },
});
