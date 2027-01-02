// E-mail alerts for new listings (CarCommerce): the API keeps the saved filters
// and sends the mail.
import { api } from '../lib/apiClient.js';
import { PLATFORM } from '../config/platform.js';

let available;

/** Whether this portal and its server offer alerts. A request that failed is asked again. */
export async function searchAlertsEnabled() {
    if (PLATFORM.id !== 'avto') return false;
    if (available === undefined) {
        try {
            available = (await api.get('/api/search-alerts/config', { auth: false }))?.enabled === true;
        } catch {
            return false;
        }
    }
    return available;
}

const one = id => `/api/search-alerts/${encodeURIComponent(id)}`;

export const listSearchAlerts = () => api.get('/api/search-alerts');
export const createSearchAlert = (name, query) => api.post('/api/search-alerts', { name, query });
export const updateSearchAlert = (id, change) => api.put(one(id), change);
export const deleteSearchAlert = id => api.del(one(id));
/** The unsubscribe link of a mail; no sign-in needed. */
export const stopSearchAlert = token => api.post('/api/search-alerts/unsubscribe', { token }, { auth: false });
