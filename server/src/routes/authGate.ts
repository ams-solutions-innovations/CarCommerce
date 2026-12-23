import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { reserve } from '../lib/abuse.js';
import { displayNameField, emailField, loginPasswordField, signupPasswordField } from '../lib/validation.js';
import { corsOrigins, env } from '../config/env.js';

// [per IP, per e-mail, seconds]. Offices and mobile networks share an address, so
// its cap is higher. Every action also requires a captcha in production.
const policy = { token:[30,5,900], signup:[20,5,3600], recover:[15,3,3600], resend:[15,3,3600], otp:[15,3,3600] } as const;
const actionSchema = z.enum(['token','signup','recover','resend','otp']);
const fields = z.object({
  email: emailField, password:z.string().optional(), data:z.record(z.string(),z.unknown()).optional(),
  gotrue_meta_security:z.object({captcha_token:z.string().max(2048).optional()}).optional(),
  code_challenge:z.string().max(256).nullable().optional(),
  code_challenge_method:z.string().max(16).nullable().optional(),
});
// Supabase's client only reads the error code (wrong password, unconfirmed
// address, leaked password) from a reply that names this API version.
const API_VERSION_HEADER='X-Supabase-Api-Version', API_VERSION='2024-01-01';
export const authGate: FastifyPluginAsync = async app => {
  app.post('/auth/:action',{bodyLimit:16384},async (req,reply)=>{
    reply.header('Cache-Control','no-store');
    reply.header(API_VERSION_HEADER,API_VERSION);
    const {action}=z.object({action:actionSchema}).parse(req.params);
    const input=fields.parse(req.body);
    const target=new URL('/auth/v1/'+action,env.SUPABASE_URL);
    if(action==='token') {
      target.searchParams.set('grant_type','password');
      loginPasswordField.parse(input.password);
    } else {
      const {redirect_to}=z.object({redirect_to:z.string().url().optional()}).parse(req.query);
      if(redirect_to) {
        const redirect=new URL(redirect_to);
        if(!corsOrigins.includes(redirect.origin)||redirect.username||redirect.password) return reply.code(400).send({error:'Invalid redirect'});
        target.searchParams.set('redirect_to',redirect.href);
      }
    }
    if(action==='signup') {
      signupPasswordField.parse(input.password);
      if(input.data?.display_name!==undefined) displayNameField.parse(input.data.display_name);
    }
    if(action!=='signup' && action!=='token') delete input.password;
    if(action!=='signup') delete input.data;
    if (env.APP_ENV === 'production' && !input.gotrue_meta_security?.captcha_token)
      return reply.code(403).send({code:'captcha_failed',message:'Preverjanje ni uspelo.'});
    const [perIp,perEmail,window]=policy[action];
    const release=await reserve(action,['ip:'+req.ip,'email:'+input.email],[perIp,perEmail],window);
    const body = {...input,...(action==='otp'?{create_user:false}:{}),...(action==='resend'?{type:'signup'}:{})};
    const upstream=await fetch(target,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json',apikey:env.SUPABASE_ANON_KEY,[API_VERSION_HEADER]:API_VERSION},
      body:JSON.stringify(body)
    });
    if(action==='token' && upstream.ok) await release().catch(()=>{});
    const retry=upstream.headers.get('retry-after');
    if(retry) reply.header('Retry-After',retry);
    return reply.code(upstream.status).type('application/json').send(await upstream.text());
  });
};
