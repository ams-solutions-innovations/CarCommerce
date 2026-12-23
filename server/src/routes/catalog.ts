// Administrator actions for automatic price collection.
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { reserve } from '../lib/abuse.js';
import { audit } from '../lib/audit.js';
import { importEnabled, importer } from '../catalog/run.js';

const params = z.object({ sourceId: z.string().uuid() });

export const catalogRoutes: FastifyPluginAsync = async (app) => {
  const allowed = async (req: FastifyRequest, action: string, perHour: number) => {
    if (!importEnabled()) throw Object.assign(new Error('Samodejni zajem cen je na strežniku izklopljen.'), { statusCode: 409 });
    const { sourceId } = params.parse(req.params);
    await reserve('catalog-' + action, ['admin:' + req.user!.id, 'source:' + sourceId], [30, perHour], 3600);
    return sourceId;
  };

  app.get('/admin/scrape', { preHandler: app.requireAdmin }, async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return { enabled: importEnabled() };
  });

  app.post('/admin/scrape/:sourceId', { preHandler: app.requireAdmin }, async (req, reply) => {
    const sourceId = await allowed(req, 'run', 6);
    const runId = await importer.start(sourceId, req.user!.id);
    await audit({ actorId: req.user!.id, action: 'catalog.run', targetType: 'scraping_source', targetId: sourceId, metadata: { runId } });
    return reply.code(202).send({ runId });
  });

  app.post('/admin/scrape/:sourceId/preview', { preHandler: app.requireAdmin }, async (req) => {
    const sourceId = await allowed(req, 'preview', 12);
    await audit({ actorId: req.user!.id, action: 'catalog.preview', targetType: 'scraping_source', targetId: sourceId });
    return importer.preview(sourceId, AbortSignal.timeout(60_000));
  });
};
