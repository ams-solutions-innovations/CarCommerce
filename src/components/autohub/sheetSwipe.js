// Dismiss mobile sheets from their handle/header; scrolling their content stays native.
export function initSheetSwipe() {
    let start = null;
    document.addEventListener('touchstart', event => {
        start = null;
        if (!matchMedia('(max-width: 767px)').matches || event.touches.length !== 1) return;
        const handle = event.target.closest('.ah-bottom-sheet-handle, .ah-bottom-sheet-heading, .ah-category-sheet-handle, .ah-category-sheet-heading, .mobile-sheet-handle, .mobile-sheet-header');
        const sheet = handle?.closest('dialog[open], .mobile-sort-sheet.sheet-open, .oglasi-sidebar.sheet-open');
        if (!sheet) return;
        start = { sheet, x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    document.addEventListener('touchend', event => {
        if (!start || !event.changedTouches.length) return;
        const { sheet, x, y } = start;
        start = null;
        const dx = event.changedTouches[0].clientX - x;
        const dy = event.changedTouches[0].clientY - y;
        if (dy <= 75 || dy <= Math.abs(dx) * 1.3) return;
        const close = sheet.querySelector('.mobile-sheet-close, .ah-bottom-sheet-heading button, .ah-category-sheet-heading button');
        if (close) close.click();
        else if (sheet instanceof HTMLDialogElement && sheet.open) sheet.close();
    }, { passive: true });
    document.addEventListener('touchcancel', () => { start = null; }, { passive: true });
}
