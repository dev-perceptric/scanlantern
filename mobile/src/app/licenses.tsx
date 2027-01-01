import { Fragment, type ReactNode } from "react";
import { Screen } from "@/components/Screen";
import { SectionTitle, Txt } from "@/components/ui";
import { FONT_LICENSES } from "@/lib/font-licenses";

export default function Licenses(): ReactNode {
  return (
    <Screen>
      {FONT_LICENSES.map(({ font, text }) => (
        <Fragment key={font}>
          <SectionTitle>{font}</SectionTitle>
          <Txt kind="small">{text}</Txt>
        </Fragment>
      ))}
    </Screen>
  );
}
