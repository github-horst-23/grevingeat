export async function setupUpdates({beforeUpdate = () => true, serviceWorker = navigator.serviceWorker,
  document = globalThis.document, reload = () => location.reload(), schedule = setInterval} = {}) {
  if (!serviceWorker) return;
  const dialog = document.querySelector('#updateDialog');
  const updateButton = document.querySelector('#updateApp');
  const apply = document.querySelector('#applyUpdate');
  const defer = document.querySelector('#deferUpdate');
  const status = document.querySelector('#updateStatus');
  const hadController = !!serviceWorker.controller;
  const announced = new WeakSet();
  let waiting = null, applying = false, reloaded = false, activationTimer = null;
  function show() { if (!dialog.open) dialog.showModal(); }
  function offer(worker) {
    if (!serviceWorker.controller || !worker) return;
    waiting = worker;
    updateButton.hidden = false;
    if (!announced.has(worker)) { announced.add(worker); show(); }
  }
  function reloadOnce() {
    if (reloaded) return;
    reloaded = true;
    clearTimeout(activationTimer);
    reload();
  }
  updateButton.onclick = show;
  defer.onclick = () => dialog.close();
  apply.onclick = async () => {
    if (applying || !await beforeUpdate()) return;
    applying = true;
    apply.disabled = defer.disabled = true;
    status.textContent = 'Die neue Version wird geladen …';
    if (waiting && waiting.state !== 'redundant') {
      activationTimer = setTimeout(() => {
        applying = false;
        apply.disabled = defer.disabled = false;
        status.textContent = 'Die Aktualisierung dauert länger. Bitte erneut versuchen.';
      }, 15_000);
      waiting.postMessage({type: 'SKIP_WAITING'});
    } else reloadOnce();
  };
  dialog.addEventListener('cancel', event => { if (applying) event.preventDefault(); });
  serviceWorker.addEventListener('controllerchange', () => {
    if (applying) reloadOnce();
    else if (hadController) {
      // Another tab activated the update. This tab still asks before reloading.
      waiting = null;
      updateButton.hidden = false;
      show();
    }
  });
  try {
    const registration = await serviceWorker.register('./sw.js', {updateViaCache: 'none'});
    offer(registration.waiting);
    const watch = worker => {
      if (!worker) return;
      const changed = () => {
        if (worker.state === 'installed') offer(registration.waiting || worker);
      };
      worker.addEventListener('statechange', changed);
      changed();
    };
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    let lastCheck = 0;
    const check = () => {
      if (document.visibilityState === 'hidden' || Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      registration.update().catch(() => {});
      offer(registration.waiting);
    };
    document.addEventListener('visibilitychange', check);
    check();
    schedule(check, 60 * 60 * 1000);
    return registration;
  } catch { /* The app remains usable when service workers are unavailable. */ }
}
