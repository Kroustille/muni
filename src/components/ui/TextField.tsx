import { useId, type InputHTMLAttributes } from "react";
import { fieldClasses, fieldLabelClasses } from "./field-styles";

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  error?: string;
};

export function TextField({ label, error, className = "", ...rest }: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={fieldLabelClasses()}>
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={fieldClasses({ invalid: Boolean(error), className })}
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
