"use client";

import { useEffect, useRef, type ChangeEvent, type ReactNode } from "react";

/** Time zone picker. With `detect`, it switches to the browser's zone after load, for people who haven't picked one yet. */
export function TimeZoneSelect({ zones, value, detect, disabled, className }: {
  readonly zones: readonly string[];
  readonly value: string;
  readonly detect: boolean;
  readonly disabled: boolean;
  readonly className: string;
}): ReactNode {
  const ref = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detect && ref.current && zones.includes(browserZone)) ref.current.value = browserZone;
  }, [detect, zones]);
  return (
    <select ref={ref} name="timeZone" defaultValue={value} disabled={disabled} className={className}>
      {zones.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replaceAll("_", " ")}
        </option>
      ))}
    </select>
  );
}

/** A header checkbox that checks or clears every target box in its form. */
export function CheckAll({ disabled }: { readonly disabled: boolean }): ReactNode {
  const toggle = (event: ChangeEvent<HTMLInputElement>): void => {
    const { checked, form } = event.currentTarget;
    const boxes = [...(form?.querySelectorAll<HTMLInputElement>('input[name="targetId"]:not(:disabled)') ?? [])];
    boxes.filter((box) => box.checked !== checked).forEach((box) => box.click());
  };
  return <input type="checkbox" onChange={toggle} disabled={disabled} aria-label="Check all targets" className="size-4" />;
}
