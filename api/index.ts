import express from 'express';
import { createApiRouter } from '../server/routes.ts';
import { ensureLocalDirectories } from '../server/db.ts';

ensureLocalDirectories();

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

app.use('/api', createApiRouter());

export default app;
