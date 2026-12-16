// Supabase needs the full portal path, including the repository on GitHub Pages.
export function authRedirect(path = '/', base = import.meta.env.BASE_URL, origin = window.location.origin) {
  const root = new URL(base, origin);
  const target = new URL(path.replace(/^\/+/, ''), root);
  if (target.origin !== origin || !target.pathname.startsWith(root.pathname)) {
    throw new Error('Neveljavna povratna povezava.');
  }
  return target.href;
}
