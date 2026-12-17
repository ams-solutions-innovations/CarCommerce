// Reserve a slot just before signing. Other browsers on the same connection
// may consume part of this budget, so the server's 429 still takes priority.
export function createPresignGate(now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const starts = [];
  return async () => {
    while (true) {
      const current = now();
      while (starts.length && starts[0] + 60250 <= current) starts.shift();
      if (starts.length < 15) {
        starts.push(current);
        return;
      }
      await sleep(starts[0] + 60250 - current);
    }
  };
}

// Share the presign budget between exterior, interior and business photos.
export function createUploadQueue(upload, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const pending = [];
  const cache = new WeakMap();
  let active = 0;

  async function run(file, options) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await upload(file, options);
      } catch (error) {
        if (error.status !== 429 || attempt >= 4) throw error;
        const seconds = Number(error.retryAfter);
        await wait((seconds > 0 && seconds <= 65 ? seconds : 60) * 1000 + 250);
      }
    }
  }

  function next() {
    if (active >= 3 || !pending.length) return;
    active++;
    const { file, options, resolve, reject } = pending.shift();
    run(file, options).then(resolve, reject).finally(() => {
      active--;
      next();
    });
  }

  return (file, options) => {
    const key = [options.scope, options.ownerId, options.kind, options.requestId].join('/');
    const previous = cache.get(file);
    if (previous?.key === key && previous.expires > Date.now()) return previous.promise;
    const entry = { key, expires: Infinity };
    entry.promise = new Promise((resolve, reject) => {
      pending.push({ file, options, resolve, reject });
      next();
    }).then(url => {
      entry.expires = Date.now() + 10 * 60_000;
      return url;
    }, error => {
      if (cache.get(file) === entry) cache.delete(file);
      throw error;
    });
    cache.set(file, entry);
    return entry.promise;
  };
}
