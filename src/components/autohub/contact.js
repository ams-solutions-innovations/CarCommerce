import { openAutoHubDialog } from './dialog.js';
import { icon } from './icons.js';
import { t } from '../../core/i18n.js';
import { escHtml } from '../../utils/escHtml.js';
import { api } from '../../lib/apiClient.js';
import { getAccessToken } from '../../lib/supabase.js';
import { currentUser } from '../../lib/currentUser.js';
import { withTurnstile } from '../../lib/turnstile.js';
import { showToast } from '../../utils/toast.js';
import './contact.css';

export function openSellerContact(listing, initialMessage = '') {
    if (listing.status && listing.status !== 'active') {
        showToast(t('contact_unavailable', 'Oglas ni več aktiven.'), 'error');
        return;
    }
    const phone = listing.contact?.showPhone === true ? listing.contact.phone || listing.dealerDetails?.phone || listing.phone || '' : '';
    const seller = listing.contact?.name || (typeof listing.seller === 'object' ? listing.seller?.name : listing.seller) || t('private_seller','Zasebni prodajalec');
    const questions = [t('ah_question_available','Ali je še na voljo?'),t('ah_question_viewing','Možen ogled?'),t('ah_question_price','Zadnja cena?'),t('ah_question_exchange','Menjava?')];
    const modal = openAutoHubDialog({
        title: escHtml(seller),
        body: `<p>${escHtml(listing.title || [listing.make,listing.model].filter(Boolean).join(' '))}</p>
        ${phone ? `<div class="ah-contact-phone"><span data-phone-number>${escHtml(String(phone).slice(0,3))} ••• •••</span><button type="button" class="ah-pill" data-reveal-phone>${t('show_phone','Pokaži številko')}</button></div>` : ''}
        <div class="ah-contact-questions">${questions.map((question,index)=>`<button type="button" class="ah-pill" data-question="${index}">${escHtml(question)}</button>`).join('')}</div><label class="ah-form-field">${t('message','Sporočilo')}<textarea name="message" rows="4" maxlength="2000" required>${escHtml(initialMessage)}</textarea></label><div data-contact-turnstile></div>
        ${phone ? `<a class="ah-blue-button" href="tel:${String(phone).replace(/[^\d+]/g,'')}">${icon('phone')}${t('call','Pokliči')}</a>` : ''}
        ${!currentUser() ? `<p>Za pošiljanje sporočila se <a href="/prijava?next=${encodeURIComponent(location.pathname + location.search)}">prijavite</a>.</p>` : ''}`,
        submitLabel: t('ah_send_message','Pošlji sporočilo'),
        onSubmit: async (values, dialog) => {
            const message = String(values.get('message') || '').trim();
            if (!message) throw new Error('Vnesite sporočilo.');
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
    modal.dialog.querySelector('[data-reveal-phone]')?.addEventListener('click',event => {
        modal.dialog.querySelector('[data-phone-number]').textContent = phone;
        event.currentTarget.hidden = true;
    });
    const textarea = modal.dialog.querySelector('textarea');
    modal.dialog.querySelectorAll('[data-question]').forEach(button => button.addEventListener('click',() => {
        textarea.value = questions[Number(button.dataset.question)];
        textarea.focus();
    }));
    return modal;
}
