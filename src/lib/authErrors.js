// Supabase reports password-policy failures without exposing account state.
export function weakPasswordMessage(error) {
  if (error?.code !== 'weak_password' && error?.name !== 'AuthWeakPasswordError') return null;
  if (error.reasons?.includes('pwned')) {
    return 'To geslo je znano kot razkrito ali preveč pogosto. Izberite drugo, edinstveno geslo.';
  }
  return 'Geslo ne ustreza varnostnim zahtevam. Izberite močnejše geslo.';
}
