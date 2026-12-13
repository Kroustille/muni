import { useId, type TextareaHTMLAttributes } from "react";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";

export type MultilineFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & {
  label: string;
  error?: string;
};

export function MultilineField({ label, error, className = "", ...rest }: MultilineFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={fieldLabelClasses()}>
        {label}
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={fieldClasses({
          invalid: Boolean(error),
          className: `min-h-24 py-2 ${className}`,
        })}
        {...rest}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-erreur">
          {error}
        </p>
      ) : null}
    </div>
  );
}
