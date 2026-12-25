"use client";

import { useRouter } from "next/navigation";
import {
  createContext, useContext, useEffect, useId, useRef, useState, useTransition,
  type ComponentProps, type FormEvent, type ReactNode,
} from "react";
import type { ActionState } from "@/lib/action-state";
import { Dialog } from "./dialog";
import { useToast } from "./toast";

export type Action = (input: FormData) => Promise<ActionState>;

interface FormStatus {
  pending: boolean;
  state: ActionState | null;
}

const FormContext = createContext<FormStatus>({ pending: false, state: null });

export const useFormState = () => useContext(FormContext);

interface ActionFormProps extends Omit<ComponentProps<"form">, "action" | "onSubmit"> {
  action: Action;
  onDone?: (state: ActionState) => void;
  /** Leave the general message to the caller, for example to show it in another place. */
  quiet?: boolean;
}

/**
 * Sends a form to a server action and shows what came back. What was typed stays in place
 * when something is wrong, and the first field with a problem gets the focus.
 */
export function ActionForm({ action, onDone, quiet, children, className = "form", ...rest }: ActionFormProps) {
  const [state, setState] = useState<ActionState | null>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const toast = useToast();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    start(async () => {
      const result = await action(data);
      setState(result);
      if (!result.ok) return;
      if (result.message) toast(result.message);
      onDone?.(result);
      if (result.goTo) router.push(result.goTo);
    });
  }

  useEffect(() => {
    if (state && !state.ok) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state]);

  return (
    <FormContext value={{ pending, state }}>
      <form ref={form} className={className} noValidate onSubmit={submit} {...rest}>
        {children}
        {!quiet && state && !state.ok && <Problem>{state.error}</Problem>}
      </form>
    </FormContext>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p className="note problem" role="alert">
      {children}
    </p>
  );
}

export function SubmitButton({ children, className = "primary", disabled, ...rest }: ComponentProps<"button">) {
  const { pending } = useFormState();
  return (
    <button type="submit" className={`button ${className}`} disabled={pending || disabled} aria-busy={pending} {...rest}>
      {pending ? "Saving…" : children}
    </button>
  );
}

interface FieldFrameProps {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
  className?: string;
  children: (props: { id: string; name: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}

/** Label, control, hint and problem, tied together for screen readers. */
export function Field({ label, name, hint, className = "", children }: FieldFrameProps) {
  const id = useId();
  const { state } = useFormState();
  const problem = state && !state.ok ? state.fields?.[name] : undefined;
  const describedBy = problem ? `${id}-problem` : hint ? `${id}-hint` : undefined;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, name, "aria-invalid": problem ? true : undefined, "aria-describedby": describedBy })}
      {problem ? (
        <span className="problem" id={`${id}-problem`}>{problem}</span>
      ) : (
        hint && <span className="hint" id={`${id}-hint`}>{hint}</span>
      )}
    </div>
  );
}

type TextFieldProps = Omit<ComponentProps<"input">, "name" | "id"> & {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
  /** Shown inside the box in front of what is typed, such as Rs. */
  unit?: string;
  suggestions?: readonly string[];
  fieldClass?: string;
};

export function TextField({ label, name, hint, unit, suggestions, fieldClass, className = "", ...input }: TextFieldProps) {
  const listId = useId();
  return (
    <Field label={label} name={name} hint={hint} className={fieldClass}>
      {(props) => {
        const control = (
          <input
            className={`input ${className}`}
            list={suggestions ? listId : undefined}
            style={unit ? { paddingLeft: `${unit.length * 0.62 + 1.25}em` } : undefined}
            {...input}
            {...props}
          />
        );
        return (
          <>
            {unit ? <div className="with-unit"><span>{unit}</span>{control}</div> : control}
            {suggestions && (
              <datalist id={listId}>
                {suggestions.map((value) => <option key={value} value={value} />)}
              </datalist>
            )}
          </>
        );
      }}
    </Field>
  );
}

export function SelectField({
  label, name, hint, options, fieldClass, className = "", ...select
}: Omit<ComponentProps<"select">, "name" | "id"> & {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
  options: readonly (readonly [value: string, label: string])[];
  fieldClass?: string;
}) {
  return (
    <Field label={label} name={name} hint={hint} className={fieldClass}>
      {(props) => (
        <select className={`input ${className}`} {...select} {...props}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      )}
    </Field>
  );
}

export function TextArea({
  label, name, hint, fieldClass, ...area
}: Omit<ComponentProps<"textarea">, "name" | "id"> & { label: ReactNode; name: string; hint?: ReactNode; fieldClass?: string }) {
  return (
    <Field label={label} name={name} hint={hint} className={fieldClass}>
      {(props) => <textarea className="input" {...area} {...props} />}
    </Field>
  );
}

export function Tick({ children, ...input }: ComponentProps<"input">) {
  return (
    <label className="check">
      <input type="checkbox" {...input} />
      <span>{children}</span>
    </label>
  );
}

/** Appears when a cheque looks like one that is already there. */
export function DuplicateTick() {
  const { state } = useFormState();
  if (state?.code !== "duplicate") return null;
  return <Tick name="allowDuplicate">It is a different cheque. Save it anyway.</Tick>;
}

/** A single button that runs an action. For things that need nothing filled in. */
export function ActionButton({
  action, values = {}, children, className = "button", confirm, onDone,
}: {
  action: Action;
  values?: Record<string, string | number>;
  children: ReactNode;
  className?: string;
  /** Asked first when the step cannot be taken back. */
  confirm?: { title: string; text: string; yes: string };
  onDone?: (state: ActionState) => void;
}) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  const toast = useToast();

  function run() {
    setAsking(false);
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, String(value));
    start(async () => {
      const result = await action(data);
      const words = result.ok ? result.message : result.error;
      if (words) toast(words);
      if (result.ok) onDone?.(result);
      if (result.goTo) router.push(result.goTo);
    });
  }

  return (
    <>
      <button type="button" className={className} disabled={pending} aria-busy={pending} onClick={confirm ? () => setAsking(true) : run}>
        {children}
      </button>
      {confirm && (
        <Dialog open={asking} onClose={() => setAsking(false)} title={confirm.title}>
          <div className="form">
            <p>{confirm.text}</p>
            <div className="form-actions">
              <button type="button" className="button danger" onClick={run}>{confirm.yes}</button>
              <button type="button" className="text-button" onClick={() => setAsking(false)}>Keep it</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
