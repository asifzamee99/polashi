/** Something a player tried that the rules or the room don't allow. The message is shown to them. */
export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
