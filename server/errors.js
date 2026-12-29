/** An error whose message is safe and useful to show to the person using the site. */
export class UserError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const notFound = what => new UserError(404, `${what} no longer exists.`);
