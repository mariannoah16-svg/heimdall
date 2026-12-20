import { Deploy } from '../models/Deploy.js';
import { assertServiceExists } from '../services/serviceRegistry.js';

const LIST_LIMIT = 100;

/** POST /api/deploys. An unregistered service → 422. */
export async function createDeploy(req, res) {
  const body = req.validated.body;
  await assertServiceExists(body.service);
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
