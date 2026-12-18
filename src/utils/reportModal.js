import { supabase } from '../lib/supabase.js';
import { currentUser } from '../lib/currentUser.js';
import { showAuthGate } from './authGate.js';
import { t } from '../core/i18n.js';

const REPORT_REASONS = [
  { value: 'spam', key: 'report_reason_spam', fallback: 'Spam ali prevara' },
  { value: 'napacna_cena', key: 'report_reason_wrong_data', fallback: 'Napačna cena ali podatki' },
  { value: 'ze_prodano', key: 'report_reason_sold', fallback: 'Vozilo / plovilo je že prodano' },
  { value: 'neprimerno', key: 'report_reason_inappropriate', fallback: 'Neprimerna vsebina' },
  { value: 'ostalo', key: 'report_reason_other', fallback: 'Drugo' },
];

const SELLER_REASONS = [
  { value: 'scam', key: 'report_scam', fallback: 'Sum prevare ali zahteva za plačilo' },
  { value: 'impersonation', key: 'report_fake', fallback: 'Lažna identiteta' },
  { value: 'harassment', key: 'report_abuse', fallback: 'Nadlegovanje' },
  REPORT_REASONS.at(-1),
];

/**
 * Opens the DSA "Prijavi oglas" modal and inserts a verified report into
 * `public.reports(reporter_id, target_type, target_id, reason, status)`.
 */
export function showReportModal(targetId, { targetType = 'listing' } = {}) {
  document.getElementById('reportModalOverlay')?.remove();
  const opener = document.activeElement;
  const seller = targetType === 'user';

  const overlay = document.createElement('div');
  overlay.id = 'reportModalOverlay';
  overlay.setAttribute('aria-labelledby', 'reportTitle');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText =
    'position:fixed;inset:0;background:rgba(15,23,42,0.55);backdrop-filter:blur(6px);z-index:10050;display:flex;align-items:center;justify-content:center;padding:1.5rem;';

  overlay.innerHTML = `
    <div style="background:#fff;border-radius:1.5rem;padding:2rem;max-width:440px;max-height:90dvh;overflow:auto;width:100%;box-shadow:0 24px 64px rgba(0,0,0,0.18);">
      <h3 id="reportTitle" style="margin:0 0 0.25rem;font-size:1.05rem;font-weight:800;color:#0f172a;">${t('report_title','Prijava nepravilnosti')}</h3>
      <select id="reportTarget" aria-label="${t('report_title','Prijava nepravilnosti')}" style="width:100%;margin:12px 0;padding:10px;border:1px solid #94a3b8;border-radius:10px;color:#0f172a;background:white">
        <option value="listing">${t('report_listing','Prijavi oglas')}</option>
        <option value="user" ${seller?'selected':''}>${t('report_user','Prijavi prodajalca')}</option>
      </select>
      <p style="margin:0 0 1.25rem;font-size:0.82rem;color:#64748b;">${t('report_choose_reason', 'Izberite razlog za prijavo:')}</p>
      <div style="display:flex;flex-direction:column;gap:0.5rem;margin-bottom:1.25rem;">
        ${(seller ? SELLER_REASONS : REPORT_REASONS).map(
          (r) => `
          <label style="display:flex;align-items:center;gap:0.6rem;cursor:pointer;font-size:0.88rem;color:#334155;padding:0.5rem 0.75rem;border-radius:0.75rem;border:1.5px solid #e2e8f0;transition:border-color 0.15s;">
            <input type="radio" name="reportReason" value="${r.value}" style="accent-color:#f97316;">
            ${t(r.key, r.fallback)}
          </label>`,
        ).join('')}
      </div>
      <label style="font-size:.84rem;color:#334155">${t('report_note','Opis (neobvezno, 10–500 znakov). Izpustite osebne in plačilne podatke.')}
        <textarea id="reportNote" maxlength="500" rows="3" style="width:100%;padding:8px;border:1px solid #94a3b8;border-radius:10px;color:#0f172a;background:white"></textarea>
      </label>
      <div role="alert" id="reportFeedback"  style="min-height:1.2rem;font-size:0.82rem;color:#dc2626;margin-bottom:0.75rem;"></div>
      <div style="display:flex;gap:0.5rem;">
        <button type="button" id="reportSubmitBtn" style="flex:1;padding:0.7rem;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;border:none;border-radius:0.9rem;font-weight:700;font-size:0.9rem;cursor:pointer;font-family:inherit;">${t('report_send', 'Pošlji')}</button>
        <button type="button" id="reportCancelBtn" style="padding:0.7rem 1rem;background:#f1f5f9;color:#475569;border:none;border-radius:0.9rem;font-weight:600;font-size:0.9rem;cursor:pointer;font-family:inherit;">${t('cancel', 'Prekliči')}</button>
      </div>
    </div>`;

  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); opener?.focus(); };
  const target = overlay.querySelector('#reportTarget');
  target.focus();
  overlay.onkeydown = e => { if (e.key === 'Escape') close(); };
  target.onchange = () => {
    close();
    showReportModal(targetId, { targetType: target.value });
  };
  overlay.querySelector('#reportCancelBtn').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  overlay.querySelector('#reportSubmitBtn').addEventListener('click', async () => {
    const selected = overlay.querySelector('input[name="reportReason"]:checked');
    const feedback = overlay.querySelector('#reportFeedback');
    if (!selected) {
      feedback.textContent = t('report_err_pick_reason', 'Prosimo, izberite razlog.');
      return;
    }

    const note = overlay.querySelector('#reportNote').value.trim();
    if (note && note.length < 10) {
      feedback.textContent = t('report_short','Opis naj vsebuje vsaj 10 znakov.');
      return;
    }
    let user = currentUser();
    if (!user) {
      overlay.hidden = true;
      overlay.style.display = 'none';
      try {
        user = await showAuthGate({
          icon: '🚩',
          title: t('report_auth_title', 'Prijava za prijavo oglasa'),
          message: t('report_auth_msg', 'Za oddajo prijave neprimernega oglasa se najprej prijavite.'),
        });
      } catch {
        return;
      } finally {
        overlay.hidden = false;
        overlay.style.display = 'flex';
      }
      if (!user) return;
    }

    const btn = overlay.querySelector('#reportSubmitBtn');
    btn.disabled = target.disabled = true;
    btn.textContent = t('report_sending', 'Pošiljam...');
    feedback.textContent = '';

    try {
      const { error } = await supabase.from('reports').insert({
        target_type: targetType,
        note: note || null,
        target_id: String(targetId),
        reporter_id: user.id,
        reason: selected.value,
        status: 'open',
      });
      if (error) throw error;

      overlay.querySelector('div').innerHTML = `
        <div style="text-align:center;padding:1rem 0;">
          <div style="font-size:2rem;margin-bottom:0.5rem;">✅</div>
          <p style="font-weight:700;color:#0f172a;margin:0 0 0.25rem;">${t('report_thanks', 'Hvala za prijavo!')}</p>
          <p style="font-size:0.82rem;color:#64748b;margin:0 0 1.25rem;">${t('report_review_soon', 'Preverili jo bomo čim prej.')}</p>
          <button type="button" id="reportDoneBtn" style="padding:0.6rem 1.5rem;background:#f1f5f9;color:#475569;border:none;border-radius:0.9rem;font-weight:600;cursor:pointer;font-family:inherit;">${t('close', 'Zapri')}</button>
        </div>`;
      overlay.querySelector('#reportDoneBtn').addEventListener('click', close);
    } catch (error) {
      feedback.textContent = error.code === '23505' ? t('report_duplicate','Prijavo že obravnavamo.')
        : error.code === 'PT429' ? t('report_limit','Največ pet prijav na uro. Poskusite pozneje.')
        : error.code === '42501' ? t('report_denied','Prijavite lahko le aktiven oglas drugega prodajalca.')
        : t('report_err_failed', 'Napaka pri pošiljanju. Poskusite znova.');
      btn.disabled = target.disabled = false;
      btn.textContent = t('report_send', 'Pošlji');
    }
  });
}
