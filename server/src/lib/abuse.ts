import { createHmac, randomUUID } from 'node:crypto';
import { redis } from './redis.js';
import { env } from '../config/env.js';

export function fingerprint(value: string) {
  return createHmac('sha256',env.GATEWAY_SECRET ?? env.UPSTASH_REDIS_REST_TOKEN).update(value).digest('hex');
}
const prefix = 'security:' + new URL(env.SUPABASE_URL).hostname + ':';
const events = prefix + 'recent';
export async function alertBlock(reason: string, subject: string, seconds: number) {
  const item = { reason, subject:fingerprint(subject).slice(0,16), until:Date.now()+seconds*1000 };
  await redis.zadd(events,{score:item.until,member:JSON.stringify(item)});
  await redis.zremrangebyscore(events,0,Date.now());
  await redis.zremrangebyrank(events,0,-201);
  await redis.expire(events,86400);
}
export function activeBlocks() {
  return redis.zrange(events,Date.now(),'+inf',{byScore:true,rev:false});
}

// Reserve a slot atomically. A successful login releases just its own reservation.
const reserveScript = `
local t=redis.call('TIME')
local now=t[1]*1000+math.floor(t[2]/1000)
local window=tonumber(ARGV[1])
for _,key in ipairs(KEYS) do
 redis.call('ZREMRANGEBYSCORE',key,0,now-window)
 if redis.call('ZCARD',key)>=tonumber(ARGV[2]) then
   return math.ceil((redis.call('ZRANGE',key,0,0,'WITHSCORES')[2]+window-now)/1000)
 end
end
for _,key in ipairs(KEYS) do
 redis.call('ZADD',key,now,ARGV[3])
 redis.call('PEXPIRE',key,window)
end
return 0`;
export const quotaStore = {
  run: (keys:string[],args:(string|number)[])=>redis.eval(reserveScript,keys,args),
  remove: (key:string,nonce:string)=>redis.zrem(key,nonce)
};
export async function reserve(action:string, subjects:string[], max:number, seconds:number) {
  const keys=subjects.map(s=>prefix+action+':'+fingerprint(s));
  const nonce=randomUUID();
  const wait=Number(await quotaStore.run(keys,[seconds*1000,max,nonce]));
  if (!Number.isFinite(wait)) throw Error('Rate limit unavailable');
  if (wait>0) {
    await alertBlock(action,subjects.join('|'),wait).catch(()=>{});
    throw Object.assign(Error('Preveč zahtevkov. Poskusite pozneje.'),{statusCode:429,retryAfter:wait});
  }
  return () => Promise.all(keys.map(key=>quotaStore.remove(key,nonce)));
}
