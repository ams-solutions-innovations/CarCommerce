import { mutateProfilePrefs, readProfilePrefs } from '../services/profilePrefsService.js';
import { t } from '../core/i18n.js';
import { escHtml } from '../utils/escHtml.js';
import './contactPrivacy.css';

// Both portals use the same profile. Do not initialize unchecked controls on
// a failed read, since saving those defaults could undo an existing opt-out.
export async function mountContactPrivacy(root, uid, onSaved = () => {}) {
    if (!root || !uid) return;
    root.innerHTML = `
        <form class="contact-privacy">
            <fieldset disabled>
                <legend>${escHtml(t('contact_visibility', 'Vidnost kontaktov v oglasih'))}</legend>
                <label><input type="checkbox" name="hidePhone"> ${escHtml(t('contact_hide_phone', 'Skrij telefon na obeh portalih'))}</label>
                <label><input type="checkbox" name="hideEmail"> ${escHtml(t('contact_hide_email', 'Skrij e-pošto na obeh portalih'))}</label>
                <p>${escHtml(t('contact_visibility_hint', 'Nastavitev velja tudi za že objavljene oglase. Če skrivanje izklopite, bodo spet vidni samo podatki, ki ste jih dovolili prikazati v oglasu. Kupci vam lahko še vedno pošljejo vprašanje prek obrazca.'))}</p>
                <button type="submit">${escHtml(t('vp_save_changes', 'Shrani spremembe'))}</button>
            </fieldset>
            <p role="status" aria-live="polite"></p>
        </form>`;
    const form = root.querySelector('form');
    const fields = form.querySelector('fieldset');
    const feedback = form.querySelector('[role="status"]');
    const phone = form.elements.namedItem('hidePhone');
    const email = form.elements.namedItem('hideEmail');
    try {
        const prefs = await readProfilePrefs(uid);
        phone.checked = prefs.hidePhone === true || prefs.hidePhone === 'true';
        email.checked = prefs.hideEmail === true || prefs.hideEmail === 'true';
        fields.disabled = false;
    } catch {
        feedback.textContent = t('contact_load_failed', 'Nastavitev ni mogoče naložiti. Osvežite stran.');
        return;
    }
    form.onchange = () => { feedback.textContent = ''; };
    form.onsubmit = async event => {
        event.preventDefault();
        if (fields.disabled) return;
        const hidePhone = phone.checked;
        const hideEmail = email.checked;
        fields.disabled = true;
        feedback.textContent = '';
        try {
            const prefs = await mutateProfilePrefs(uid, previous => ({ ...previous, hidePhone, hideEmail }));
            if (prefs?.hidePhone !== hidePhone || prefs?.hideEmail !== hideEmail) throw new Error('Unconfirmed preferences');
            onSaved(prefs);
            feedback.textContent = t('contact_saved', 'Vidnost kontaktov je shranjena.');
        } catch {
            feedback.textContent = t('contact_save_failed', 'Shranjevanje ni potrjeno. Poskusite znova.');
        } finally {
            fields.disabled = false;
        }
    };
}
