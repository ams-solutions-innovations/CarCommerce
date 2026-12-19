import { supabase } from '../lib/supabase.js';

export async function staffReady(user) {
  const mfa = supabase.auth.mfa;
  const { data, error } = await mfa.getAuthenticatorAssuranceLevel();
  if (!error && data?.currentLevel === 'aal2') return true;
  if (location.pathname.split('/').pop() !== 'admin' || window.__currentUser?.id !== user.id) return false;
  const root = document.getElementById('app-container');
  root.innerHTML = `<section style="max-width:440px;margin:6rem auto;padding:24px;line-height:1.6">
    <h1>Dvostopenjska prijava</h1>
    <p>Za skrbniški dostop potrebujete aplikacijo za enkratne kode (TOTP).</p>
    <button class="adm-btn" type="button">Nadaljuj</button>
    <form hidden>
      <img hidden width="220" height="220" alt="Koda QR za vpis v aplikacijo">
      <p hidden>Pred potrditvijo dodajte isto kodo QR še na svojo varno rezervno napravo. Kode QR ne delite.</p>
      <label>Šestmestna koda <input required inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code"></label>
      <button class="adm-btn">Potrdi</button>
    </form>
    <p role="alert"></p>
    <p>Ob izgubi obeh naprav mora lastnik projekta po preverjanju identitete odstraniti izgubljeni faktor v Supabase Auth. Nato se znova prijavite in vpišite nov faktor.</p>
  </section>`;
  const start = root.querySelector('button'), form = root.querySelector('form');
  const message = root.querySelector('[role=alert]');
  let factorId;
  start.onclick = async () => {
    start.disabled = true;
    try {
      const factors = await mfa.listFactors();
      if (factors.error) throw factors.error;
      factorId = factors.data.totp.find(f => f.status === 'verified')?.id;
      if (!factorId) {
        for (const f of factors.data.all.filter(f => f.status === 'unverified' && f.friendly_name === 'Portal TOTP')) {
          const result = await mfa.unenroll({factorId:f.id});
          if (result.error) throw result.error;
        }
        const {data:factor,error} = await mfa.enroll({factorType:'totp',friendlyName:'Portal TOTP',issuer:'CarCommerce'});
        if (error) throw error;
        factorId = factor.id;
        const qr = form.querySelector('img');
        qr.src = factor.totp.qr_code;
        qr.hidden = form.querySelector('p').hidden = false;
      }
      start.hidden = true;
      message.textContent = '';
      form.hidden = false;
      form.querySelector('input').focus();
    } catch {
      message.textContent = 'Dostop ni uspel. Preverite sejo in poskusite znova.';
      start.disabled = false;
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const {error} = await mfa.challengeAndVerify({factorId,code:form.querySelector('input').value});
      if (error) throw error;
      location.reload();
    } catch {
      message.textContent = 'Potrditev ni uspela. Preverite čas naprave in novo kodo.';
      button.disabled = false;
    }
  };
  return false;
}
