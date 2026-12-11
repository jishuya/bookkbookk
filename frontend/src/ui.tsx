import { useId, type ButtonHTMLAttributes, type ComponentPropsWithRef, type TextareaHTMLAttributes, type SelectHTMLAttributes, type ReactNode } from "react";

export function Spinner() {
  return <span className="bk-spinner" aria-hidden="true">
    <span className="bk-spinner-book" />
  </span>;
}

export function Button({ variant = "primary", loading = false, children, disabled, className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "text";
  loading?: boolean;
}) {
  return <button {...props} type={type} disabled={disabled || loading} aria-busy={loading || props["aria-busy"]}
    className={`action-button action-${variant} ${className}`}>
    {loading ? <><Spinner /> 처리 중…</> : children}
  </button>;
}

export function BackButton({ onClick, disabled }: Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled">) {
  return <button type="button" className="bk-back-button" aria-label="뒤로" onClick={onClick} disabled={disabled}>
    <span className="bk-back-arrow" aria-hidden="true" />
  </button>;
}

const inputClass = "control block w-full border border-line bg-surface px-3 py-2 text-ink aria-invalid:border-danger";

export function Input({ className = "", ...attributes }: ComponentPropsWithRef<"input">) {
  return <input {...attributes} className={`${inputClass} ${className}`} />;
}

export function Textarea({ className = "", ...attributes }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...attributes} className={`${inputClass} ${className}`} />;
}

export function Select({ className = "", children, ...attributes }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className="relative block">
    <select {...attributes} className={`${inputClass} appearance-none pe-9 ${className}`}>{children}</select>
    <span aria-hidden="true" className="pointer-events-none absolute inset-e-4 top-1/2 size-2 -translate-y-2/3 rotate-45 border-e-2 border-b-2 border-ink" />
  </span>;
}

export function Check({ label, toggle = false, ...attributes }: Omit<ComponentPropsWithRef<"input">, "type"> & { label: string; toggle?: boolean }) {
  return <label className="flex min-h-11 items-center gap-3">
    <input {...attributes} type="checkbox" role={toggle ? "switch" : undefined}
      className={toggle ? "peer sr-only" : "size-5 accent-accent"} />
    {toggle && <span aria-hidden="true" className="flex h-6 w-11 items-center rounded-full bg-line p-1 peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-checked:[&>span]:translate-x-5">
      <span className="size-4 rounded-full bg-surface transition-transform" />
    </span>}
    {label}
  </label>;
}

type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  children: (attributes: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
};

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block">{label}</label>
      {children({ id, "aria-describedby": describedBy || undefined, "aria-invalid": error ? true : undefined })}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-danger">{error}</p>}
    </div>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="panel space-y-4 p-6">{children}</section>;
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-block rounded-full bg-subtle px-3 py-1 text-sm">{children}</span>;
}

export function Divider() {
  return <hr className="border-line" />;
}
