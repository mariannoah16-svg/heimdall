import mongoose from 'mongoose';
import { z } from 'zod';
import { isProduction } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/** Groups zod issues by dotted path; issues with an empty path become formErrors. */
function zodDetails(err) {
  const fieldErrors = {};
  const formErrors = [];
  for (const issue of err.issues) {
    if (issue.path.length === 0) {
      formErrors.push(issue.message);
    } else {
      const key = issue.path.join('.');
      (fieldErrors[key] ??= []).push(issue.message);
    }
  }
  return { fieldErrors, formErrors };
}

function mongooseValidationDetails(err) {
  const fieldErrors = {};
  for (const [path, e] of Object.entries(err.errors)) {
    fieldErrors[path] = [e.message];
  }
  return { fieldErrors, formErrors: [] };
}

/** Maps any thrown value to an ApiError. */
function toApiError(err) {
  if (err instanceof ApiError) return err;

  if (err instanceof z.ZodError) {
    return new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', zodDetails(err));
  }

  if (err instanceof mongoose.Error.CastError) {
    const code = err.kind === 'ObjectId' ? 'INVALID_ID' : 'VALIDATION_ERROR';
    return new ApiError(400, code, `Invalid value for ${err.path}`, { path: err.path, value: err.value });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return new ApiError(400, 'VALIDATION_ERROR', 'Validation failed', mongooseValidationDetails(err));
  }

  if (err?.code === 11000) {
    return new ApiError(409, 'DUPLICATE', 'A record with these values already exists', {
      keyValue: err.keyValue ?? null,
    });
  }

  // Errors raised by express.json() (malformed JSON, body too large) carry a
  // 4xx status and expose: true.
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 && err.expose) {
    const code = err.type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
    return new ApiError(err.status, code, err.message);
  }

  return null;
}

// Express recognises error middleware by its four parameters, so `_next` must stay.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const apiError = toApiError(err);

  if (apiError) {
    return res.status(apiError.status).json({
      error: { code: apiError.code, message: apiError.message, details: apiError.details ?? null },
    });
  }

  console.error(err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: isProduction ? 'Internal server error' : (err?.message ?? 'Internal server error'),
      details: isProduction ? null : { stack: err?.stack ?? null },
    },
  });
}
