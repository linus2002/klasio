/**
 * Errors whose message is safe to show to the user. Anything else thrown inside
 * an action is logged and replaced with a generic message.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: "BAD_REQUEST" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED" | "UNAVAILABLE" = "BAD_REQUEST",
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const forbidden = (message = "You don't have permission to do that.") => new AppError(message, "FORBIDDEN");
export const notFound = (message = "We couldn't find that.") => new AppError(message, "NOT_FOUND");
export const unauthenticated = () => new AppError("Please sign in to continue.", "UNAUTHENTICATED");
