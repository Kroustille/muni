import { useId, type SelectHTMLAttributes } from "react";
import { fieldClasses, fieldLabelClasses } from "./field-styles";

export type SelectOption = { value: string; label: string };

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "children"> & {
  label: string;
  options: readonly SelectOption[];
};

export function Select({ label, options, className = "", ...rest }: SelectProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={fieldLabelClasses()}>
        {label}
      </label>
      <select
        id={id}
        className={fieldClasses({ className: `cursor-pointer ${className}` })}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
