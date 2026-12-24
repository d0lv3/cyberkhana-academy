import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { connectDatabase } from './config/database';
import { logger } from './utils/logger';
import { authenticate } from './middleware/auth';
import { apiLimiter, authLimiter, originGuard } from './middleware/security';
import healthRoutes from './routes/health';
import authRoutes from './routes/auth';
import collabRoutes from './routes/collab';
import contentRoutes from './routes/content';
import progressRoutes from './routes/progress';
import leaderboardRoutes from './routes/leaderboard';
import userRoutes from './routes/users';
import feedbackRoutes from './routes/feedback';
import adminRoutes from './routes/admin';
import spotlightRoutes from './routes/spotlight';
import uploadRoutes from './routes/uploads';
import examRoutes from './routes/exams';
import certificateRoutes from './routes/certificates';
import { startDeletionSweep } from './utils/accountDeletion';
import { startAvatarSweep } from './utils/avatars';
import { restateStaleAccounts } from './utils/xpMigration';
import { objectStorageEnabled } from './utils/objectStorage';
import { sendImage, sendLabFile } from './utils/uploadedFiles';

const app = express();

// TRUST_PROXY is the number of proxy hops in front of this process, so req.ip
// (and every rate limiter) sees the real client. Production is 2: Cloudflare,
// then Coolify's Traefik, which keeps Cloudflare's X-Forwarded-For because its
// entrypoints list Cloudflare's ranges in forwardedHeaders.trustedIPs. Set it
// to 1 and every Cloudflare edge becomes one shared rate-limit bucket.
app.set('trust proxy', env.trustProxy);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.frontendOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  })
);
app.use(cookieParser());
/* One Studio item may be larger than anything else the API takes. Its route
   parses its own body (routes/content.ts), so that limit is only ever offered
   to a signed-in creator. */
const jsonBody = express.json({ limit: '2mb' });
app.use((req, res, next) =>
  req.method === 'PUT' && /^\/api\/content\/[^/]+\/item$/.test(req.path) ? next() : jsonBody(req, res, next)
);
app.use(originGuard);
app.use('/api', apiLimiter);

app.use('/api', healthRoutes);
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/collab', collabRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/users', userRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/spotlight', spotlightRoutes);
app.use('/api/uploads', uploadRoutes);
/* Outside /api/content on purpose: sitting an exam changes no content, so it
   must not drop the XP catalog or restate anyone (routes/content.ts). */
app.use('/api/exams', examRoutes);
app.use('/api/certificates', certificateRoutes);

/* Uploaded files (utils/uploadedFiles.ts). Lab files need a signed-in member;
   images are public, because lessons embed them. The filename is matched
   exactly, so an encoded path cannot reach a lab file through the image route. */
app.get('/uploads/lab-resources/:filename', authenticate, (req, res) => sendLabFile(res, req.params.filename));
app.get('/uploads/avatars/:filename', (req, res, next) => sendImage(req, res, 'avatars/').catch(next));
app.get('/uploads/:filename', (req, res, next) => sendImage(req, res).catch(next));

// 404 — no route matched.
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Central error handler — never leak stack traces or internals.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err.message === 'Not allowed by CORS') {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if ((err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: 'Payload too large' });
    return;
  }
  logger.error('server.unhandled_error', { error: err.message });
  res.status(500).json({ error: 'Internal server error' });
});

connectDatabase().then(async () => {
  /* Accounts still in an older XP formula's units are restated before the
     first request, so no push books the change as XP earned this month. A
     failure is logged and the account is restated on its next push instead. */
  await restateStaleAccounts().catch((err) => logger.error('xp.restate_all_failed', { error: String(err) }));
  // Carries out deletion requests whose 7 days are up.
  startDeletionSweep();
  // Deletes profile pictures no account uses any more.
  startAvatarSweep();
  logger.info('storage.ready', { uploads: objectStorageEnabled() ? 'r2' : 'local disk' });
  app.listen(env.port, () => {
    logger.info('server.started', {
      port: env.port,
      mode: env.nodeEnv,
      devLogin: env.allowDevLogin,
      googleAuth: Boolean(env.googleClientId),
    });
  });
});
