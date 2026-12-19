import { supabaseAdmin } from './supabase.js';
import { sendEmail } from './resend.js';

export async function reviewDigest() {
  const { data, error } = await supabaseAdmin.rpc('claim_digest');
  if (error) throw error;
  const claim = data?.[0];
  if (!claim) return;
  const result = await sendEmail({
    platform:'avto', to:claim.recipient,
    subject:'CarCommerce in MojaNavtika · pregled',
    html:'<p>V vrsti za pregled so nove prijave, opozorila ali ugovori. Odprite Prijave in tveganja v skrbniškem delu portala.</p>'
  });
  if (result.error || !result.data?.id) throw Error('Delivery failed');
  const ack = await supabaseAdmin.rpc('finish_digest',{ticket:claim.ticket});
  if (ack.error) throw ack.error;
}
