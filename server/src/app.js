import express from 'express';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import apiRoutes from './routes/index.js';

/** The Express app. No listen and no DB connect; server.js does both. */
export const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.use('/api', apiRoutes);
// Unknown /api routes get a JSON 404. This must stay registered before the SPA
// fallback (added for production in task 5.1) so API typos never return index.html.
app.use('/api', notFound);

app.use(notFound);
app.use(errorHandler);

export default app;
