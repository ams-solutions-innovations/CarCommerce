import { t } from '../core/i18n.js';
import { icon } from '../components/autohub/icons.js';

/** Wire every "show password" eye button inside `root`. */
export function initPasswordToggles(root = document) {
    root.querySelectorAll('.toggle-pw').forEach(button => {
        const label = shown => button.setAttribute('aria-label', shown ? t('hide_password', 'Skrij geslo') : t('show_password', 'Pokaži geslo'));
        label(false);
        button.addEventListener('click', () => {
            const input = button.closest('.password-wrapper').querySelector('input');
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.setAttribute('aria-pressed', String(show));
            label(show);
            button.innerHTML = icon(show ? 'eyeOff' : 'eye', 'ico');
        });
    });
}
