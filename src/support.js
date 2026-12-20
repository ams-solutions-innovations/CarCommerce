export function setupSupport(root) {
  const form = root.querySelector('#supportForm');
  if (!form) return;
  const button = form.querySelector('button');
  const status = form.querySelector('[role=status]');
  button.disabled = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'Pošiljamo …';
    try {
      const result = await fetch('/api/support', {
        method: 'POST', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (result.status === 429) {
        status.textContent = 'Preveč poskusov. Poskusite znova čez minuto.';
        return;
      }
      if (result.status === 400) {
        status.textContent = 'Preverite naslov in vnesite vsaj 10 znakov sporočila.';
        return;
      }
      if (result.status !== 201) throw Error();
      const { id } = await result.json();
      if (!id) throw Error();
      form.reset();
      status.textContent = 'Sporočilo je shranjeno. Shranite številko zadeve ' + id;
    } catch {
      status.textContent = 'Prejema ne moremo potrditi. Poskusite pozneje.';
    } finally { button.disabled = false; }
  });
}
