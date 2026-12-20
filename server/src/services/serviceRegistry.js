import { Service } from '../models/Service.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Throws 422 UNKNOWN_SERVICE unless a service with this name is registered.
 * Deploys and alerts both need it: data for an unregistered service would never
 * show up in correlation.
 */
export async function assertServiceExists(name) {
  if (await Service.exists({ name })) return;
  throw ApiError.unprocessable('UNKNOWN_SERVICE', `Unknown service "${name}"`, {
    fieldErrors: { service: [`No service named "${name}" is registered`] },
    formErrors: [],
  });
}
