// Self-service GDPR Art. 15 / Art. 20 personal data JSON export.
import { supabase } from '../lib/supabase.js';
import { PLATFORM } from '../config/platform.js';
import { getConsent } from '../lib/consent.js';
import { recentVehicles, readVehicleComparison } from './vehicleWorkspaceService.js';

export function incompleteExportMessage(failedRecords) {
  const labels = {
    profile: 'profil', listings: 'oglasi', businesses: 'podjetja', leads: 'povpraševanja',
    bookings: 'rezervacije', reviews: 'ocene', tireOrders: 'naročila gum',
  };
  return `Izvoz je nepopoln. Podatkov za naslednje sklope ni bilo mogoče pridobiti: ${failedRecords.map(name => labels[name] || name).join(', ')}. Poskusite znova.`;
}

/** Collects the signed-in user's accessible records (via RLS) and downloads JSON. */
export async function downloadMyGdprExport(user) {
  const uid = user?.id || user?.uid;
  if (!uid) throw new Error('Prijava je obvezna za izvoz podatkov.');

  const failedRecords = [];
  const safeQuery = async (name, promise, emptyValue = []) => {
    try {
      const { data, error } = await promise;
      if (error) throw error;
      return data ?? emptyValue;
    } catch {
      failedRecords.push(name);
      return null;
    }
  };

  const [profile, listings, businesses, leads, bookings, reviews, tireOrders] = await Promise.all([
    safeQuery('profile', supabase.from('profiles').select('*').eq('id', uid).maybeSingle(), null),
    safeQuery('listings', supabase.from('listings').select('*').eq('owner_id', uid)),
    safeQuery('businesses', supabase.from('businesses').select('*').eq('owner_id', uid)),
    safeQuery('leads', supabase.from('leads').select('*').or(`from_user.eq.${uid},provider_id.eq.${uid}`)),
    safeQuery('bookings', supabase.from('bookings').select('*').or(`customer_id.eq.${uid},provider_id.eq.${uid}`)),
    safeQuery('reviews', supabase.from('reviews').select('*').eq('author_id', uid)),
    safeQuery('tireOrders', supabase.from('tire_orders').select('*').or(`buyer_id.eq.${uid},vulcanizer_id.eq.${uid}`)),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    exportStatus: { complete: failedRecords.length === 0, failedRecords },
    platform: {
      id: PLATFORM.id,
      domain: PLATFORM.domain,
      controller: PLATFORM.company.name,
    },
    account: {
      id: uid,
      email: user.email || null,
      userMetadata: user.user_metadata || {},
      createdAt: user.created_at || null,
    },
    cookieConsent: getConsent(),
    localWorkspace: {
      recentVehicles: recentVehicles(),
      comparison: readVehicleComparison(),
    },
    records: {
      profile,
      listings,
      businesses,
      leads,
      bookings,
      reviews,
      tireOrders,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${PLATFORM.id}-gdpr-izvoz-${dateTag}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return payload;
}
