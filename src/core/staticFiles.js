// Views and translations by their source path. A build copies them to
// /assets/ under a name with a content hash (see vite.config.js), so a browser
// keeps them until they change. It also avoids the redirect Cloudflare answers
// with for every address ending in .html.
const FILES = typeof __STATIC_FILES__ === 'undefined' ? {} : __STATIC_FILES__;

export async function fetchStatic(path) {
    if (FILES[path]) {
        const response = await fetch(FILES[path]);
        // After a new release a tab that was already open asks for a name that is
        // gone, and the host may answer with the page shell. Use the source then.
        if (response.ok && !response.headers.get('content-type')?.includes('text/html')) return response;
    }
    return fetch(`${path}?v=${Date.now()}`);
}
