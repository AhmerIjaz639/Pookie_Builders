import 'dotenv/config';
import path from 'node:path';
import express, { type Request } from 'express';
import cookieParser from 'cookie-parser';
import { DemoService } from './src/server/services/demo/demoService.ts';
import { apiRouter } from './src/server/routes/index.ts';
import { apiErrorHandler } from './src/server/middleware/errorHandler.ts';

async function startServer() {
  // Initialize SQLite schema & exact ShifaCare demo seed data
  DemoService.initializeDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(cookieParser());
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Mount versionless REST API under /api
  app.use('/api', apiRouter);
  app.use('/api', apiErrorHandler);

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShifaCare Clinic Booking Assistant listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ShifaCare server:', err);
  process.exit(1);
});
