/** What a server action tells the form that called it. */
export interface ActionState {
  ok: boolean;
  /** Shown for a moment after it worked. */
  message?: string;
  error?: string;
  /** Problems with single fields, by field name. */
  fields?: Record<string, string>;
  code?: "duplicate";
  /** Where to go next. */
  goTo?: string;
  /** Something to show once, such as an invite link. */
  value?: string;
  /** Lines of an import that are in the register already, by position. */
  known?: number[];
}
