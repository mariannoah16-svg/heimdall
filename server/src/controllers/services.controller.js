import { Service } from '../models/Service.js';

const LIST_LIMIT = 100;

/** POST /api/services. A duplicate name hits the unique index (11000) and errorHandler answers 409. */
export async function createService(req, res) {
  const service = await Service.create(req.validated.body);
  res.status(201).json({ service });
}

/** GET /api/services: newest first, at most 100. */
export async function listServices(_req, res) {
  // _id breaks ties between services created in the same millisecond.
  const services = await Service.find().sort({ createdAt: -1, _id: -1 }).limit(LIST_LIMIT).lean();
  res.json({ services });
}
