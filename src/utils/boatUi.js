import { getCurrentLang, t } from '../core/i18n.js';

const locale = () => (getCurrentLang() === 'sl' ? 'sl-SI' : 'en-GB');

/** 10.35 -> "10,35 m" (Slovenian decimal comma). */
export function formatMetres(value) {
    const number = Number(value);
    return number > 0 ? `${number.toLocaleString(locale(), { maximumFractionDigits: 2 })} m` : '';
}

/** Whole number with thousands separators. */
export function formatCount(value) {
    return Math.round(Number(value)).toLocaleString(getCurrentLang() === 'sl' ? 'sl-SI' : 'en-GB', { useGrouping: 'always' });
}

/** New listings store engineHoursUsed, older rows engineHours. Null = not stated. */
export function engineHoursOf(listing) {
    const value = listing?.engineHours ?? listing?.engineHoursUsed;
    return value === null || value === undefined || value === '' || Number.isNaN(Number(value)) ? null : Number(value);
}

/** "2 kabini / 4 ležišča" from whichever values the seller entered. */
export function cabinsAndBerths(cabins, berths) {
    const sl = getCurrentLang() === 'sl';
    const count = (n, slForms, en) => {
        const value = Number(n);
        if (!(value > 0)) return '';
        if (!sl) return `${value} ${value === 1 ? en : `${en}s`}`;
        const rest = value % 100;
        return `${value} ${slForms[rest === 1 ? 0 : rest === 2 ? 1 : rest === 3 || rest === 4 ? 2 : 3]}`;
    };
    return [
        count(cabins, ['kabina', 'kabini', 'kabine', 'kabin'], 'cabin'),
        count(berths, ['ležišče', 'ležišči', 'ležišča', 'ležišč'], 'berth'),
    ].filter(Boolean).join(' / ') || t('navtika_no_data', 'Ni podatka');
}
