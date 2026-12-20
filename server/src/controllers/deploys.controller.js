import { Deploy } from '../models/Deploy.js';
import { Service } from '../models/Service.js';
import { ApiError } from '../utils/ApiError.js';

const LIST_LIMIT = 100;

/** POST /api/deploys. The service must exist, or 422, so a typo can't silently miss correlation. */
export async function createDeploy(req, res) {
  const body = req.validated.body;
  if (!(await Service.exists({ name: body.service }))) {
    throw ApiError.unprocessable('UNKNOWN_SERVICE', `Unknown service "${body.service}"`, {
      fieldErrors: { service: [`No service named "${body.service}" is registered`] },
      formErrors: [],
    });
  }
  const deploy = await Deploy.create(body);
  res.status(201).json({ deploy });
}

/** GET /api/deploys?service=: newest first, at most 100. */
export async function listDeploys(req, res) {
  const { service } = req.validated.query;
  const filter = service ? { service } : {};
  const deploys = await Deploy.find(filter).sort({ deployedAt: -1, _id: -1 }).limit(LIST_LIMIT).lean();
  res.json({ deploys });
}
