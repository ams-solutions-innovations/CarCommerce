import { t } from '../core/i18n.js';
import { failureText } from '../utils/errorMap.js';

/** What a person can do about a failed sign-in or another change of the account. */
export function signInProblem(error) {
  switch (error?.code) {
    case 'email_not_confirmed': return t('ac_not_confirmed', 'E-pošta še ni potrjena. Preverite povezavo ali zahtevajte novo.');
    case 'invalid_credentials': return t('login_err_invalid', 'Napačen e-poštni naslov ali geslo.');
    case 'captcha_failed': return t('ac_captcha_failed', 'Varnostno preverjanje ni uspelo. Poskusite znova.');
    case 'mfa_verification_failed': return t('ac_mfa_invalid', 'Koda ni pravilna ali je potekla. Vnesite novo.');
    case 'same_password': return t('ac_same_password', 'Novo geslo mora biti drugačno od trenutnega.');
    case 'email_exists':
    case 'email_address_invalid': return t('ac_email_refused', 'Tega e-poštnega naslova ni mogoče uporabiti.');
  }
  if (error?.status === 429) return t('ac_rate_limit', 'Preveč poskusov. Počakajte in poskusite znova.');
  return weakPasswordMessage(error) || failureText(error);
}

// Supabase reports password-policy failures without exposing account state.
export function weakPasswordMessage(error) {
  if (error?.code !== 'weak_password' && error?.name !== 'AuthWeakPasswordError') return null;
  if (error.reasons?.includes('pwned')) {
    return 'To geslo je znano kot razkrito ali preveč pogosto. Izberite drugo, edinstveno geslo.';
  }
  return 'Geslo ne ustreza varnostnim zahtevam. Izberite močnejše geslo.';
}
