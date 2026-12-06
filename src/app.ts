import express, { Application } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { env } from './config/environment';
import { requestLogger } from './middleware/logger';
import { notFoundHandler } from './middleware/notFoundHandler';
import { errorHandler } from './middleware/errorHandler';
import { licenseMiddleware } from './middleware/licenseMiddleware';
import { prisma } from './config/prisma';
import apiRoutes from './routes';

const app: Application = express();

// Auto-seed initial admin and sync navigation menus on boot
let isDbInitialized = false;
app.use(async (_req, _res, next) => {
  if (!isDbInitialized) {
    try {
      const rolesMenu = await prisma.navigationMenu.findUnique({
        where: { key: 'settings-roles' },
      });
      const rolesPerm = await prisma.permission.findUnique({
        where: { key: 'settings.roles.view' },
      });
      const userCount = await prisma.user.count();

      if (userCount === 0 || !rolesMenu || !rolesPerm) {
        console.log('🌱 Syncing navigation menus, CRUD permissions, and database seeds...');
        const { seedDatabase } = await import('./scripts/seedDatabase');
        await seedDatabase();
      }
      isDbInitialized = true;
    } catch (err) {
      console.warn('DB initialization check error:', err);
    }
  }
  next();
});

// Security and CORS middleware
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, or server-to-server)
      if (!origin) return callback(null, true);

      const normalizedOrigin = origin.replace(/\/+$/, '');
      const allowedOrigins = [
        (env.frontendUrl || '').replace(/\/+$/, ''),
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:5000',
        'http://127.0.0.1:5000',
      ];
      if (
        allowedOrigins.includes(normalizedOrigin) ||
        normalizedOrigin.endsWith('.vercel.app') ||
        normalizedOrigin.startsWith('http://localhost:') ||
        normalizedOrigin.startsWith('http://127.0.0.1:') ||
        normalizedOrigin.startsWith('app://') ||
        normalizedOrigin.startsWith('file://') ||
        env.nodeEnv === 'development'
      ) {
        return callback(null, true);
      }
      return callback(new Error('Blocked by CORS policy'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Request parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Request logging middleware
app.use(requestLogger);

// License suspension validation & API route registration
app.use('/api/v1', licenseMiddleware, apiRoutes);
app.use('/api', licenseMiddleware, apiRoutes);

// Static frontend serving for Desktop standalone mode (if frontend/dist exists)
const frontendDistPath = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
} else {
  // Standalone API server fallback (handles requests if proxy or VITE_API_BASE_URL omits /api/v1)
  app.use('/', licenseMiddleware, apiRoutes);
}

// 404 fallback handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;
