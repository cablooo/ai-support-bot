/** An error that maps directly to an HTTP response. `code` is a stable key the client translates. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'AppError';
  }
}
