// "3D ogled" on a listing: the button appears once the page is already shown and
// only when the seller added a 3D view. Its images load when the button is used.
import { getCurrentLang } from '../../core/i18n.js';
import { supabase } from '../../lib/supabase.js';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const WORDS = {
    sl: {
        open: '3D ogled', exterior: 'Zunanjost', interior: 'Notranjost', close: 'Zapri', loading: 'Nalagam 3D ogled',
        spin: 'Vrtenje vozila', look: 'Pogled po notranjosti', spinHint: 'Povlecite levo ali desno', lookHint: 'Povlecite za pogled naokoli',
        failed: '3D ogleda ni bilo mogoče naložiti.', retry: 'Poskusi znova',
    },
    en: {
        open: '3D view', exterior: 'Exterior', interior: 'Interior', close: 'Close', loading: 'Loading the 3D view',
        spin: 'Turn the vehicle', look: 'Look around the interior', spinHint: 'Drag left or right', lookHint: 'Drag to look around',
        failed: 'The 3D view could not be loaded.', retry: 'Try again',
    },
    es: {
        open: 'Vista 3D', exterior: 'Exterior', interior: 'Interior', close: 'Cerrar', loading: 'Cargando la vista 3D',
        spin: 'Girar el vehículo', look: 'Ver el interior', spinHint: 'Arrastre a izquierda o derecha', lookHint: 'Arrastre para mirar alrededor',
        failed: 'No se pudo cargar la vista 3D.', retry: 'Reintentar',
    },
};

/** What the page can show of a stored row; null when there is nothing. */
export function usable3d(row) {
    const address = value => typeof value === 'string' && value.startsWith('https://');
    const frames = Array.isArray(row?.exterior?.frames) ? row.exterior.frames.filter(address) : [];
    const { url, lowest, highest } = row?.interior || {};
    const view = {
        exterior: frames.length > 1 ? frames : null,
        interior: address(url) ? { url, lowest: Number(lowest ?? -90), highest: Number(highest ?? 90) } : null,
    };
    return view.exterior || view.interior ? view : null;
}

export async function add3dButton(page, listingId, title) {
    const gallery = page.querySelector('.lp-gallery-main');
    if (!gallery || !UUID.test(listingId || '')) return;
    // The listing is complete without a 3D view, so a failed read only leaves the button out.
    const { data } = await supabase.from('listing_3d').select('exterior,interior').eq('listing_id', listingId).maybeSingle();
    const view = usable3d(data);
    if (!view || !gallery.isConnected || gallery.querySelector('.lp-3d-btn')) return;
    const words = WORDS[getCurrentLang()] || WORDS.sl;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lp-3d-btn';
    button.innerHTML = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>';
    button.append(words.open);
    button.addEventListener('click', async () => {
        const { open3dView } = await import('./view3d.js');
        open3dView(view, words, title);
    });
    gallery.append(button);
}
