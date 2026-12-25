// Shared by the MojaNavtika result pages (boats and equipment).
import { t } from '../core/i18n.js';
import { openDialogFocus } from './dialogFocus.js';

/** On phones and tablets the filter sidebar opens as a bottom sheet. */
export function initFilterSheet() {
    const sheet = document.querySelector('.oglasi-sidebar');
    const toggle = document.getElementById('mobileFilterToggle');
    const backdrop = document.getElementById('filterSheetBackdrop');
    if (!sheet || !toggle || !backdrop) return;
    let release = null;
    const close = () => {
        sheet.classList.remove('sheet-open');
        backdrop.classList.remove('active');
        document.body.classList.remove('mobile-sheet-lock');
        ['role', 'aria-modal', 'aria-label'].forEach(name => sheet.removeAttribute(name));
        release?.();
        release = null;
    };
    toggle.addEventListener('click', () => {
        sheet.classList.add('sheet-open');
        backdrop.classList.add('active');
        document.body.classList.add('mobile-sheet-lock');
        release = openDialogFocus(sheet, { onClose: close, label: t('sidebar_filters_title', 'Filtri'), initial: document.getElementById('filterSheetClose') });
    });
    backdrop.addEventListener('click', close);
    document.getElementById('filterSheetClose')?.addEventListener('click', close);
    document.getElementById('filterSheetApply')?.addEventListener('click', close);
    document.addEventListener('beforeRouteChange', close, { once: true });
}

/** A chosen filter with a button that removes it. */
export function filterPill(label, onRemove) {
    const pill = document.createElement('span');
    pill.className = 'sidebar-active-pill';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'sidebar-pill-remove';
    remove.setAttribute('aria-label', `${t('remove', 'Odstrani')}: ${label}`);
    remove.textContent = '×';
    remove.addEventListener('click', onRemove);
    pill.append(`${label} `, remove);
    return pill;
}
