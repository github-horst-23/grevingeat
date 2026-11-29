export const schemeNames = ['energy', 'lavender', 'lagoon', 'apricot', 'verdelia', 'noctara', 'iriselle', 'marea', 'rosavelle'];
const valid = value => schemeNames.includes(value);

// Only the scheme is shared, and only within the same account. Pending offline
// choices stay in that account's local cache until a successful cloud write.
export function createSchemeSync({storage, request, apply, status = () => {}, guestScheme = 'energy'}) {
  let account = null, generation = 0, running = null;
  let guest = valid(guestScheme) ? guestScheme : 'energy';
  const key = id => 'grevingeat.scheme.v1:' + id;
  function read(id) {
    try { const row = JSON.parse(storage.getItem(key(id))); return valid(row?.scheme) ? row : null; }
    catch { return null; }
  }
  const write = (id, row) => storage.setItem(key(id), JSON.stringify(row));
  function setAccount(id) {
    if (id === account) return;
    account = id; generation++;
    apply(id ? read(id)?.scheme || 'energy' : guest);
  }
  async function sync() {
    if (!account) return;
    if (running) { await running; return await sync(); }
    const id = account, epoch = generation;
    const current = () => account === id && generation === epoch;
    const task = (async () => {
      try {
        const pending = read(id);
        if (pending?.pending) {
          const result = await request(pending.scheme);
          if (!current()) return;
          // A newer local/tab choice must not be acknowledged by an older write.
          if (read(id)?.revision !== pending.revision) return;
          if (result !== pending.scheme) throw new Error('Farbschema wurde nicht bestätigt.');
          write(id, {...pending, pending: false});
          apply(pending.scheme);
          status('Farbschema für dieses Konto synchronisiert.');
        } else {
          const remote = await request();
          if (!current() || read(id)?.pending) return;
          if (valid(remote)) {
            write(id, {scheme: remote, pending: false});
            apply(remote);
          }
        }
      } catch {
        if (current()) status('Farbschema lokal verfügbar. Cloud-Synchronisierung wird erneut versucht.');
      }
    })();
    running = task;
    try { await task; } finally { if (running === task) running = null; }
  }
  async function save(scheme) {
    if (!valid(scheme)) return;
    if (!account) { guest = scheme; apply(scheme); return; }
    try {
      write(account, {scheme, pending: true, revision: crypto.randomUUID()});
      apply(scheme);
    } catch { status('Farbschema konnte auf diesem Gerät nicht gespeichert werden.'); return; }
    await sync();
  }
  return {setAccount, save, sync};
}
