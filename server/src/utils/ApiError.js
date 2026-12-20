/**
 * An error with an HTTP status and a stable machine-readable code.
 * errorHandler turns it into { error: { code, message, details } }.
 */
export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static conflict(code, message, details = null) {
    return new ApiError(409, code, message, details);
  }

  static unprocessable(code, message, details = null) {
    return new ApiError(422, code, message, details);
  }
}
