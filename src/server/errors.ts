/** Something the person can put right. The message is shown to them as it is. */
export class UserError extends Error {
  constructor(
    message: string,
    /** Messages for single fields of the form, by field name. */
    readonly fields?: Record<string, string>,
    /** Lets a form offer a way forward, such as saving a duplicate on purpose. */
    readonly code?: "duplicate",
  ) {
    super(message);
    this.name = "UserError";
  }
}

export const NOT_FOUND = "That is not in your register. It may have been deleted.";
