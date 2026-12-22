// bookingService.js — Customer bookings and the vehicles they book for.
import { key as lsKey } from '../config/storageKeys.js';

// ── ID generator ──────────────────────────────────────────────
function generateId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const formatPrice = amount => amount.toLocaleString('sl-SI', { useGrouping: 'always', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }) + ' €';
export const priceLabel = service => service.price == null ? 'Po ogledu' : `${service.from ? 'od ' : ''}${formatPrice(service.price)}`;

/** Lines and sum of the chosen services of one business. */
export function calculateTotal(services, selectedIds) {
    const chosen = services.filter(service => selectedIds.includes(service.id));
    return {
        lineItems: chosen.map(service => ({ label: service.name, priceLabel: priceLabel(service), isQuote: service.price == null })),
        total: Math.round(chosen.reduce((sum, service) => sum + (service.price || 0), 0) * 100) / 100,
        hasQuoteItems: chosen.some(service => service.price == null),
    };
}

/** Opening time of a day, read from free text such as "08:00 - 17:00" or "Zaprto". */
export function openingHours(workingHours, day) {
    const key = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][day];
    const text = String(workingHours?.[key] || '').trim();
    if (/zapr|closed/i.test(text)) return null;
    const range = text.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|do)\s*(\d{1,2})(?:[:.](\d{2}))?/i);
    if (range) return { from: `${range[1].padStart(2, '0')}:${range[2] || '00'}`, to: `${range[3].padStart(2, '0')}:${range[4] || '00'}` };
    return day === 0 && !text ? null : { from: '00:00', to: '24:00' };
}

/** Taken times of a business as day → set of times, or 'all' for a full day. */
export async function loadBusySlots(businessId, from, to) {
    const { data, error } = await supabase.rpc('business_busy_slots', { p_business: businessId, p_from: from, p_to: to });
    if (error) throw error;
    const busy = new Map();
    for (const { day, slot } of Array.isArray(data) ? data : []) {
        if (!slot) busy.set(day, 'all');
        else if (busy.get(day) !== 'all') busy.set(day, (busy.get(day) || new Set()).add(slot));
    }
    return busy;
}

// ── Vehicle persistence ───────────────────────────────────────
export function getVehiclesForUser(userId) {
    try {
        const vehicles = JSON.parse(localStorage.getItem(lsKey('vehicles', userId)) || '[]');
        return Array.isArray(vehicles) ? vehicles : [];
    } catch { return []; }
}

/**
 * Saves a new vehicle to localStorage. Returns saved vehicle with id.
 * @param {string} userId
 * @param {{ brand: string, model: string, year: number, licensePlate: string }} vehicleData
 * @returns {Object}
 */
export function saveVehicle(userId, vehicleData) {
    const vehicle = { ...vehicleData, id: generateId('v'), userId };
    try {
        const existing = getVehiclesForUser(userId).filter(v => v.userId === userId);
        const updated = [...existing, vehicle];
        localStorage.setItem(lsKey('vehicles', userId), JSON.stringify(updated));
    } catch {
        console.warn('[BookingService] Could not save vehicle to localStorage');
    }
    return vehicle;
}

import { supabase } from '../lib/supabase.js';
import { bookingFromRow } from './b2bService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ── Booking persistence ───────────────────────────────────────
/**
 * Returns all bookings for a user (flat objects, same shape the provider sees).
 * Only confirmed database reads belong in the user dashboard.
 * @param {string} userId
 * @returns {Promise<Object[]>}
 */
export async function getBookingsForUser(userId,{strict=false}={}) {
    if (!userId || userId === 'mock-user') {
        return [];
    }
    try {
        const { data, error } = await supabase
            .from('bookings')
            .select('*')
            .eq('customer_id', userId)
            .neq('status', 'blocked')
            .order('date', { ascending: false });
        if (error) throw error;
        return (data || []).map(bookingFromRow);
    } catch (err) {
        console.error('[BookingService] Failed to fetch bookings from Supabase', err);
        if(strict)throw err;
        return [];
    }
}


/**
 * Saves a booking to Supabase. Returns the saved booking (flat object).
 * Columns: provider_id, customer_id, date, time, status, total_price, notes.
 * Everything else (services, vehicle, proposed slots, …) goes into `data`.
 * @param {Object} bookingData
 * @returns {Promise<Object>}
 */
export async function saveBooking(bookingData) {
    const userId = bookingData.userId || 'mock-user';
    const { businessId, date, time, notes, totalPrice, ...rest } = bookingData;
    if (!UUID_RE.test(userId) || !UUID_RE.test(String(businessId || ''))) {
        throw new Error('Spletno naročanje pri izbranem podjetju trenutno ni na voljo.');
    }
    // Identity / column fields are stored in real columns, not in the data blob.
    delete rest.userId;
    delete rest.total_price;

    const booking = {
        ...rest,
        id: generateId('bk'),
        businessId,
        userId,
        status: 'pending',
        date: date || null,
        time: time || null,
        notes: notes || '',
        totalPrice: totalPrice ?? null,
        customerId: userId,
        providerId: businessId,
        createdAt: new Date().toISOString(),
    };

    {
        const { data: business, error: businessError } = await supabase.from('businesses')
            .select('owner_id').eq('id', businessId).maybeSingle();
        if (businessError) throw businessError;
        if (!business?.owner_id) throw new Error('Spletno naročanje pri izbranem podjetju trenutno ni na voljo.');
        const { data: row, error } = await supabase.from('bookings').insert({
            provider_id: business.owner_id,
            customer_id: userId,
            date: date || null,
            time: time || null,
            status: 'pending',
            total_price: totalPrice ?? null,
            notes: notes || null,
            data: { ...rest, businessId, customerName: rest.customerName || '' },
        }).select('id').single();
        if (error) {
            console.error('[BookingService] Failed to save booking to Supabase', error);
            throw new Error(error.code === '23514' ? error.message : 'Rezervacije ni bilo mogoče oddati. Poskusite znova.');
        }
        booking.id = row.id;
        booking.providerId = business.owner_id;
        return booking;
    }
}

/**
 * Cancels a booking by id for a user.
 * @param {string} userId
 * @param {string} bookingId
 * @returns {Promise<boolean>} success
 */
export async function cancelBooking(userId, bookingId) {
    if (userId === 'mock-user') return false;
    try {
        const { data, error } = await supabase
            .from('bookings')
            .update({ status: 'cancelled' })
            .eq('id', bookingId)
            .eq('customer_id', userId)
            .select('id');
        if (error) throw error;
        return (data || []).length > 0;
    } catch (err) {
        console.error('[BookingService] Failed to cancel booking', err);
        return false;
    }
}

// ── Format booking date for display ──────────────────────────
/**
 * Formats ISO date string to Slovenian readable format.
 * @param {string} dateStr — 'YYYY-MM-DD'
 * @returns {string} e.g. '15. april 2026'
 */
export function formatBookingDate(dateStr) {
    if (!dateStr) return '';
    const months = ['januar', 'februar', 'marec', 'april', 'maj', 'junij',
        'julij', 'avgust', 'september', 'oktober', 'november', 'december'];
    const [year, month, day] = dateStr.split('-').map(Number);
    return `${day}. ${months[month - 1]} ${year}`;
}

/**
 * Returns status label in Slovenian.
 * @param {string} status
 * @returns {{ label: string, cls: string }}
 */
export function getStatusInfo(status) {
    return {
        pending:   { label: 'Čaka potrditve', cls: 'status-pending' },
        confirmed: { label: 'Potrjeno',       cls: 'status-confirmed' },
        completed: { label: 'Zaključeno',      cls: 'status-completed' },
        cancelled: { label: 'Preklicano',      cls: 'status-cancelled' },
    }[status] || { label: status, cls: '' };
}
