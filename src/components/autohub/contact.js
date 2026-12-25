import { checkedText } from '../../lib/validation.js';
import { openAutoHubDialog } from './dialog.js';
import { t } from '../../core/i18n.js';
import { escHtml } from '../../utils/escHtml.js';
import { api } from '../../lib/apiClient.js';
import { getAccessToken } from '../../lib/supabase.js';
import { currentUser } from '../../lib/currentUser.js';
import { withTurnstile } from '../../lib/turnstile.js';
import { showToast } from '../../utils/toast.js';
import './contact.css';
import { failureText } from '../../utils/errorMap.js';

export function openSellerContact(listing, initialMessage = '') {
    if (listing.status && listing.status !== 'active') {
        showToast(t('contact_unavailable', 'Oglas ni več aktiven.'), 'alert-circle');
        return;
    }
    const available = listing.contact?.showPhone === true;
    const seller = listing.contact?.name || (typeof listing.seller === 'object' ? listing.seller?.name : listing.seller) || t('private_seller','Zasebni prodajalec');
    const questions = [t('ah_question_available','Ali je še na voljo?'),t('ah_question_viewing','Možen ogled?'),t('ah_question_price','Zadnja cena?'),t('ah_question_exchange','Je možna menjava?')];
    const modal = openAutoHubDialog({
        title: escHtml(seller),
        body: `<p>${escHtml(listing.title || [listing.make,listing.model].filter(Boolean).join(' '))}</p>
        ${available ? `<div class="ah-contact-phone"><span data-phone-number>••• •••</span><button type="button" class="ah-pill" data-reveal-phone>${t('show_phone','Pokaži številko')}</button></div>` : ''}
        <div class="ah-contact-questions">${questions.map((question,index)=>`<button type="button" class="ah-pill" data-question="${index}">${escHtml(question)}</button>`).join('')}</div><label class="ah-form-field">${t('message','Sporočilo')}<textarea name="message" rows="4" minlength="10" maxlength="2000" required>${escHtml(initialMessage)}</textarea><small data-count></small></label><div data-contact-turnstile></div>
        <div data-phone-check></div>
        ${!currentUser() ? `<p>Za pošiljanje sporočila se <a href="/prijava?next=${encodeURIComponent(location.pathname + location.search)}">prijavite</a>.</p>` : ''}`,
        submitLabel: t('ah_send_message','Pošlji sporočilo'),
        onSubmit: async (values, dialog) => {
            const message = String(values.get('message') || '').trim();
            checkedText(message,10,2000,t('message','Sporočilo'));
            if (!await getAccessToken()) throw new Error('Za pošiljanje sporočila se najprej prijavite.');
            try {
                const receipt = await withTurnstile(dialog.querySelector('[data-contact-turnstile]'), 'contact_seller', token => {
                    if (!dialog.isConnected || dialog.classList.contains('is-leaving')) throw new Error('Pošiljanje je bilo preklicano.');
                    return api.post('/api/emails/contact-seller', {
                        listingId: listing.id, message, ...(token ? { turnstileToken: token } : {}),
                    });
                });
                if (!receipt?.id) throw new Error('Pošiljanje sporočila ni potrjeno.');
            } catch (error) {
                if (error.status >= 500) throw new Error('Sporočila ni bilo mogoče poslati. Poskusite znova.');
                throw error;
            }
            showToast('Sporočilo je predano v pošiljanje.');
        },
    });
    modal.dialog.classList.add('ah-contact-dialog');
    const controller = new AbortController();
    document.addEventListener('beforeRouteChange',() => { modal.close(); controller.abort(); },{once:true,signal:controller.signal});
    modal.dialog.addEventListener('close',() => controller.abort(),{once:true});
    modal.dialog.querySelector('[data-reveal-phone]')?.addEventListener('click',async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            if (!await getAccessToken()) throw Error('Za ogled številke se prijavite.');
            const result = await withTurnstile(modal.dialog.querySelector('[data-phone-check]'),'reveal_contact',
                token => api.post('/api/listings/'+listing.id+'/contact',{turnstileToken:token}));
            if (!result?.phone) throw Error('Telefonska številka ni na voljo.');
            const link = document.createElement('a');
            link.textContent = result.phone;
            link.href = 'tel:' + result.phone.replace(/[^\d+]/g,'');
            modal.dialog.querySelector('[data-phone-number]').replaceChildren(link);
            button.hidden = true;
        } catch (error) { showToast(failureText(error),'alert-circle'); }
        finally { button.disabled = false; }
    });
    const textarea = modal.dialog.querySelector('textarea');
    const count = () => { modal.dialog.querySelector('[data-count]').textContent = textarea.value.trim().length + ' / 2000 (min. 10)'; };
    textarea.addEventListener('input', count);
    count();
    modal.dialog.querySelectorAll('[data-question]').forEach(button => button.addEventListener('click',() => {
        textarea.value = questions[Number(button.dataset.question)];
        count();
        textarea.focus();
    }));
    return modal;
}

/** Sends an inquiry to a business through the leads API. */
export function openBusinessContact(business) {
    if (!currentUser()) { location.assign('/prijava?next=' + encodeURIComponent(location.pathname + location.search)); return null; }
    // One key per opened form, so a repeated click cannot send the same inquiry twice.
    let key = crypto.randomUUID();
    const modal = openAutoHubDialog({
        title: escHtml(business.name),
        body: `<label class="ah-form-field">${t('full_name','Ime in priimek')}<input name="name" minlength="2" maxlength="60" autocomplete="name" required value="${escHtml(currentUser().user_metadata?.full_name || '')}"></label>
        <label class="ah-form-field">${t('phone','Telefon')}<input name="phone" type="tel" maxlength="20" autocomplete="tel"></label>
        <label class="ah-form-field">${t('message','Sporočilo')}<textarea name="message" rows="5" minlength="10" maxlength="2000" required></textarea></label>
        <p>${t('business_contact_note','Podjetje bo videlo vaš e-naslov, da vam lahko odgovori.')}</p><div data-contact-turnstile></div>`,
        submitLabel: t('ah_send_message','Pošlji sporočilo'),
        onSubmit: async (values, dialog) => {
            const name = String(values.get('name') || '').trim();
            const contactPhone = String(values.get('phone') || '').trim();
            const message = String(values.get('message') || '').trim();
            checkedText(name,2,60,t('full_name','Ime in priimek'));
            checkedText(message,10,2000,t('message','Sporočilo'));
            try {
                const receipt = await withTurnstile(dialog.querySelector('[data-contact-turnstile]'), 'lead', token =>
                    api.post('/api/leads', { businessId: business.id, name, message, ...(contactPhone && { contactPhone }), ...(token && { turnstileToken: token }) },
                        { headers: { 'Idempotency-Key': key } }));
                if (!receipt?.id) throw new Error('Pošiljanje ni potrjeno.');
            } catch (error) {
                key = crypto.randomUUID();
                if (error.status >= 500) throw new Error('Sporočila ni bilo mogoče poslati. Poskusite znova.');
                throw error;
            }
            showToast('Povpraševanje je poslano.');
        },
    });
    modal.dialog.classList.add('ah-contact-dialog');
    document.addEventListener('beforeRouteChange', () => modal.close(), { once: true });
    return modal;
}
