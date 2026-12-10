export function createGalleryPhotoTransition(image) {
    let request = 0;
    let fade;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    return async (src, alt = image.alt) => {
        const latest = ++request;
        if (image.getAttribute('src') === src) return;

        if (!image.hasAttribute('src') || reducedMotion.matches) {
            fade?.cancel();
            image.src = src;
            image.alt = alt;
            return;
        }

        const next = new Image();
        next.src = src;
        try {
            await next.decode();
        } catch {
            return;
        }
        if (latest !== request || !image.isConnected) return;

        fade?.cancel();
        const previous = image.cloneNode();
        previous.removeAttribute('id');
        previous.removeAttribute('style');
        previous.alt = '';
        previous.classList.add('gallery-photo-outgoing');
        image.after(previous);
        image.src = src;
        image.alt = alt;

        fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 360,
            easing: 'ease-in-out',
        });
        fade.onfinish = fade.oncancel = () => previous.remove();
    };
}
