import type { FastifyPluginAsync } from 'fastify';
import { supabaseAdmin } from '../lib/supabase.js';
import { processAccountCleanup, queueAccountCleanup } from '../lib/accountCleanup.js';
import { decodeJwt } from 'jose';

export const accountRoutes: FastifyPluginAsync = async (app) => {
  app.delete('/account', { preHandler: app.requireAuth }, async (req, reply) => {
    // Revalidate with Auth even when the API normally verifies JWTs locally.
    const token = req.accessToken!;
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user || data.user.id !== req.user!.id) return reply.code(401).send({ error: 'Ponovno se prijavite.' });
    const sessionId = decodeJwt(token).session_id;
    if (typeof sessionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) {
      return reply.code(401).send({ error: 'Pred izbrisom se odjavite in ponovno prijavite.' });
    }
    const { data: recentSession, error: sessionError } = await supabaseAdmin.rpc('carcommerce_recent_session', { p_user_id: data.user.id, p_session_id: sessionId });
    if (sessionError) throw sessionError;
    if (!recentSession) return reply.code(401).send({ error: 'Pred izbrisom se odjavite in ponovno prijavite.' });
    const uid = data.user.id;
    const { data: listings, error: listingError } = await supabaseAdmin.from('listings').select('id,platform').eq('owner_id', uid);
    if (listingError) throw listingError;
    if (listings?.some(row => row.platform !== 'avto')) return reply.code(409).send({ error: 'Za izbris računa se obrnite na podporo.' });
    const { data: businesses, error: businessError } = await supabaseAdmin.from('businesses').select('id,platform').eq('owner_id', uid);
    if (businessError) throw businessError;
    if (businesses?.some(row => row.platform !== 'avto')) return reply.code(409).send({ error: 'Za izbris računa se obrnite na podporo.' });
    const prefixes = [`listings/${uid}/`, `avatars/${uid}/`, ...(listings ?? []).map(row => `listings/${row.id}/`), ...(businesses ?? []).map(row => `businesss/${row.id}/`)];
    await queueAccountCleanup({ uid, prefixes, listingIds: (listings ?? []).map(row => row.id), createdAt: Date.now() });
    const result = await supabaseAdmin.rpc('carcommerce_delete_account', { p_user_id: uid, p_session_id: sessionId });
    if (result.error) throw result.error;
    if (result.data === 'session') return reply.code(401).send({ error: 'Pred izbrisom se odjavite in ponovno prijavite.' });
    if (result.data === 'other_platform') return reply.code(409).send({ error: 'Za izbris računa se obrnite na podporo.' });
    if (result.data === 'transactions') return reply.code(409).send({ error: 'Račun ima povezane dražbe ali finančne obveznosti. Za izbris se obrnite na podporo.' });
    if (result.data === 'storage') return reply.code(409).send({ error: 'Račun ima povezane datoteke. Za izbris se obrnite na podporo.' });
    if (result.data !== 'deleted') throw new Error('Unexpected account deletion result');
    try { await processAccountCleanup(uid); }
    catch (cleanupError) { req.log.error({ err: cleanupError }, 'Account cleanup queued for retry'); }
    return reply.code(204).send();
  });
};
