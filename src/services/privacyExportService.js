// Self-service GDPR Art. 15 / Art. 20 personal data JSON export.
import { supabase } from '../lib/supabase.js';
import { allRows } from '../lib/allRows.js';
import { PLATFORM } from '../config/platform.js';
import { getConsent } from '../lib/consent.js';
import { recentVehicles, readVehicleComparison } from './vehicleWorkspaceService.js';

export function incompleteExportMessage(failedRecords) {
  const labels = {
    profile: 'profil', listings: 'oglasi', businesses: 'podjetja', leads: 'povpraševanja',
    bookings: 'rezervacije', reviews: 'ocene', tireOrders: 'naročila gum',
    services: 'storitve', inventory: 'zaloga', tireStorage: 'hramba pnevmatik', views3d: '3D ogledi',
    otherData: 'dražbe, kontakti oglasov, servisni vnosi, prijave in ocene prodajalcev',
  };
  return `Izvoz je nepopoln. Podatkov za naslednje sklope ni bilo mogoče pridobiti: ${failedRecords.map(name => labels[name] || name).join(', ')}. Poskusite znova.`;
}

/** Collects the signed-in user's records and downloads JSON. What the account cannot read directly comes from my_data_export(). */
export async function downloadMyGdprExport(user) {
  const uid = user?.id || user?.uid;
  if (!uid) throw new Error('Prijava je obvezna za izvoz podatkov.');

  const failedRecords = [];
  const collect = async (name, records) => {
    try {
      return await records();
    } catch {
      failedRecords.push(name);
      return null;
    }
  };
  const single = async query => {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  };
  const own = (table, narrow) => () => allRows(() => narrow(supabase.from(table).select('*')).order('id'));

  const [profile, listings, businesses, leads, bookings, reviews, tireOrders, services, inventory, tireStorage, otherData] = await Promise.all([
    collect('profile', () => single(supabase.from('profiles').select('*').eq('id', uid).maybeSingle())),
    collect('listings', own('listings', query => query.eq('owner_id', uid))),
    collect('businesses', own('businesses', query => query.eq('owner_id', uid))),
    collect('leads', own('leads', query => query.or(`from_user.eq.${uid},provider_id.eq.${uid}`))),
    collect('bookings', own('bookings', query => query.or(`customer_id.eq.${uid},provider_id.eq.${uid}`))),
    collect('reviews', own('reviews', query => query.eq('author_id', uid))),
    collect('tireOrders', own('tire_orders', query => query.or(`buyer_id.eq.${uid},vulcanizer_id.eq.${uid}`))),
    collect('services', own('services', query => query.eq('provider_id', uid))),
    collect('inventory', own('inventory', query => query.eq('provider_id', uid))),
    collect('tireStorage', own('tire_storage', query => query.eq('provider_id', uid))),
    collect('otherData', () => single(supabase.rpc('my_data_export'))),
  ]);
  // Only cars have a 3D view.
  const views3d = PLATFORM.id === 'avto' ? await collect('views3d', () => allRows(() => supabase.from('listing_3d')
    .select('listing_id,exterior,interior,updated_at,listings!inner()').eq('listings.owner_id', uid).order('listing_id'))) : undefined;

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
      services,
      inventory,
      tireStorage,
      views3d,
      ...otherData,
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
