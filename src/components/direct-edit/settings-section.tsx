import { Children, Fragment, isValidElement, useId, type ReactNode } from "react";

import { Card } from "@/components/ui/Card";
import { t } from "@/i18n";

/** How many lines `children` holds: a line without a value isn't shown. */
function countLines(children: ReactNode): number {
  return Children.toArray(children).reduce<number>((count, child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return count;
    if (child.type === Fragment) return count + countLines(child.props.children);
    return count + (child.type === SettingsLine && isEmpty(child.props.children) ? 0 : 1);
  }, 0);
}
const isEmpty = (value: ReactNode): boolean => Children.toArray(value).length === 0;

/**
 * « Rangement » (028 FR-041): the settings that have a value, under the owner's words. The page
 * gives a line only for a value that is set or being chosen; without one, nothing shows.
 */
export function SettingsSection({ children }: { children: ReactNode }): ReactNode {
  const titleId = useId();
  if (countLines(children) === 0) return null;
  return (
    <Card
      as="section"
      aria-labelledby={titleId}
      className="flex flex-col gap-1"
      data-testid="edit-settings"
    >
      <h2 id={titleId} className="text-base">
        {t("edit.settings")}
      </h2>
      <dl className="@container flex flex-col">{children}</dl>
    </Card>
  );
}

/** « Tags » then its chips; a field being edited takes the whole width under its label. */
export function SettingsLine({
  field,
  label,
  children,
}: {
  field: string;
  label: string;
  children: ReactNode;
}): ReactNode {
  if (isEmpty(children)) return null;
  return (
    <div
      className="grid min-h-11 grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] items-center gap-x-4 text-[0.9375rem] has-data-open:grid-cols-1 has-data-open:py-2 @max-[12rem]:grid-cols-1"
      data-testid="edit-setting"
      data-field={field}
    >
      <dt className="text-sourdine">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
