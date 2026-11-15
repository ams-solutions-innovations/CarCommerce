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

/**
 * Opens the DSA "Prijavi oglas" modal and inserts a verified report into
 * `public.reports(reporter_id, target_type, target_id, reason, status)`.
 */
export function showReportModal(targetId, { targetType = 'listing' } = {}) {
  document.getElementById('reportModalOverlay')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'reportModalOverlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText =
    'position:fixed;inset:0;background:rgba(15,23,42,0.55);backdrop-filter:blur(6px);z-index:9000;display:flex;align-items:center;justify-content:center;padding:1.5rem;';

  overlay.innerHTML = `
    <div style="background:#fff;border-radius:1.5rem;padding:2rem;max-width:380px;width:100%;box-shadow:0 24px 64px rgba(0,0,0,0.18);">
      <h3 style="margin:0 0 0.25rem;font-size:1.05rem;font-weight:800;color:#0f172a;">${t('report_listing', 'Prijavi oglas')}</h3>
      <p style="margin:0 0 1.25rem;font-size:0.82rem;color:#64748b;">${t('report_choose_reason', 'Izberite razlog za prijavo:')}</p>
      <div style="display:flex;flex-direction:column;gap:0.5rem;margin-bottom:1.25rem;">
        ${REPORT_REASONS.map(
          (r) => `
          <label style="display:flex;align-items:center;gap:0.6rem;cursor:pointer;font-size:0.88rem;color:#334155;padding:0.5rem 0.75rem;border-radius:0.75rem;border:1.5px solid #e2e8f0;transition:border-color 0.15s;">
            <input type="radio" name="reportReason" value="${r.value}" style="accent-color:#f97316;">
            ${t(r.key, r.fallback)}
          </label>`,
        ).join('')}
      </div>
      <div id="reportFeedback" style="min-height:1.2rem;font-size:0.82rem;color:#dc2626;margin-bottom:0.75rem;"></div>
      <div style="display:flex;gap:0.5rem;">
        <button type="button" id="reportSubmitBtn" style="flex:1;padding:0.7rem;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;border:none;border-radius:0.9rem;font-weight:700;font-size:0.9rem;cursor:pointer;font-family:inherit;">${t('report_send', 'Pošlji')}</button>
        <button type="button" id="reportCancelBtn" style="padding:0.7rem 1rem;background:#f1f5f9;color:#475569;border:none;border-radius:0.9rem;font-weight:600;font-size:0.9rem;cursor:pointer;font-family:inherit;">${t('cancel', 'Prekliči')}</button>
      </div>
    </div>`;

  document.body.appendChild(overlay);
  const close = () => overlay.remove();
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

    let user = currentUser();
    if (!user) {
      try {
        user = await showAuthGate({
          icon: '🚩',
          title: t('report_auth_title', 'Prijava za prijavo oglasa'),
          message: t('report_auth_msg', 'Za oddajo prijave neprimernega oglasa se najprej prijavite.'),
        });
      } catch {
        return;
      }
      if (!user) return;
    }

    const btn = overlay.querySelector('#reportSubmitBtn');
    btn.disabled = true;
    btn.textContent = t('report_sending', 'Pošiljam...');
    feedback.textContent = '';

    try {
      const { error } = await supabase.from('reports').insert({
        target_type: targetType,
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
    } catch {
      feedback.textContent = t('report_err_failed', 'Napaka pri pošiljanju. Poskusite znova.');
      btn.disabled = false;
      btn.textContent = t('report_send', 'Pošlji');
    }
  });
}
