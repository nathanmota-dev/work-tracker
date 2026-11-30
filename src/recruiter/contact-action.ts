/** LinkedIn's limit for the note of a connection request. */
export const CONNECTION_NOTE_LIMIT = 300;

/** A refused send from Contacts, with the HTTP status that explains it. */
export class ContactActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
