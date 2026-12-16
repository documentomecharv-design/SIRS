import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { createApiRouter } from './server/routes.ts';
import { ensureLocalDirectories } from './server/db.ts';

async function startServer(): Promise<void> {
  ensureLocalDirectories();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', true);
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  app.use('/api', createApiRouter());

  // Error handler for multer / API errors
  app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    res.status(400).json({ error: err.message || 'Error en la solicitud.' });
  });

  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' || (fs.existsSync(distPath) && process.argv.includes('--prod'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIRS MECHARV S.A. activo en http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error fatal al iniciar SIRS MECHARV S.A.:', err);
  process.exit(1);
});
