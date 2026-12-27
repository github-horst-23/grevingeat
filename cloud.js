import {supabaseConfig} from './supabase-config.js';
import {createShoppingClient} from './shopping.js';

export function userFirstName(user) {
  if (!user) return '';
  const metadata = user.user_metadata || {};
  const name = user.grevingeat_first_name || metadata.first_name || metadata.given_name
    || metadata.full_name || metadata.name || metadata.display_name || '';
  if (typeof name !== 'string' || name.includes('@')) return '';
  // Support both "Vorname Nachname" and "Nachname, Vorname" metadata.
  return (name.includes(',') ? name.split(',').at(-1) : name).trim().split(/\s+/)[0] || '';
}

export function userInitials(user) {
  if (!user) return '?';
  return [...userFirstName(user)][0]?.toLocaleUpperCase('de') || '…';
}

export function connectCloud(onRecipes, {onSignIn = () => {}, beforeSync = () => true, onAccountChange = () => {}, onSync = async () => {}} = {}) {
  const panel = document.querySelector('#cloudPanel');
  const form = panel.querySelector('form');
  const status = panel.querySelector('[role=status]');
  const logout = panel.querySelector('#cloudLogout');
  const reload = panel.querySelector('#cloudReload');
  const syncButton = document.querySelector('#syncBtn');
  const profile = document.querySelector('#profileMark');
  const check = document.querySelector('#cloudCheck');
  const globalStatus = document.querySelector('#globalStatus');
  const nameForm = panel.querySelector('#profileNameForm');
  const endpoint = '/rest/v1/grevingeat_recipes';
  const sessionKey = 'grevingeat.session.v1';
  const rememberDuration = 30 * 24 * 60 * 60 * 1000;
  let session = null;
  let busy = false;
  let ready = false;
  let lastSync=null,lastError='';
  let refreshing = null;
  let sessionStored = true;

  function setStatus(message) {
    status.textContent = message;
    globalStatus.textContent = message;
  }
  function paintAccount() {
    profile.textContent = userInitials(session?.user);
    const firstName = userFirstName(session?.user);
    const label = session ? 'Angemeldet: ' + (firstName || 'Vorname noch nicht hinterlegt') : 'Nicht angemeldet · Einstellungen öffnen';
    profile.title = label;
    profile.setAttribute('aria-label', label);
    syncButton.title = session ? 'Gemeinsame Sammlung synchronisieren' : 'Anmelden und synchronisieren';
    syncButton.setAttribute('aria-label', syncButton.title);
    syncButton.classList.toggle('sync-connected', !!session && ready);
    syncButton.classList.toggle('syncing', busy);
    syncButton.setAttribute('aria-busy', String(busy));
    check.hidden = !session || !ready || busy;
    for (const control of [reload, logout, syncButton, form.querySelector('button')]) control.disabled = busy;
    if (nameForm) {
      nameForm.hidden = !session;
      nameForm.querySelector('button').disabled = busy;
      if (document.activeElement !== nameForm.elements.firstName) nameForm.elements.firstName.value = firstName;
    }
  }
  function setBusy(value) { busy = value; paintAccount(); }

  async function request(path, {method = 'GET', token, body, prefer, timeout = 20_000} = {}) {
    let response;
    try { response = await fetch(supabaseConfig.url + path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(path.startsWith('/functions/') ? 110_000 : timeout), headers: {
        apikey: supabaseConfig.publishableKey, 'Content-Type': 'application/json',
        ...(token ? {Authorization: 'Bearer ' + token} : {}),
        ...(prefer ? {Prefer: prefer} : {}),
      }, body: body === undefined ? undefined : JSON.stringify(body),
    }); } catch { throw new Error(navigator.onLine ? 'Keine Verbindung zum Server. Bitte später erneut versuchen.' : 'Keine Internetverbindung.'); }
    if (!response.ok) {
      const messages = {
        400: 'Anfrage abgelehnt. Prüfe deine Eingaben.',
        401: 'Anmeldung fehlgeschlagen oder Sitzung abgelaufen.',
        403: 'Kein Zugriff. Prüfe die GrevingEat-Freischaltung.',
        404: 'Das GrevingEat-SQL-Setup fehlt oder die Verbindung ist falsch konfiguriert.',
      };
      if (path.startsWith('/rest/v1/shopping_')) {
        messages[403] = 'Dieses Konto hat keinen Zugriff auf die gewählte GrevingShop-Liste.';
        messages[404] = 'Die benötigten GrevingShop-Tabellen sind noch nicht verfügbar.';
        messages[400] = 'GrevingShop konnte die Einkaufsdaten nicht übernehmen. Bitte die ausgewählten Zutaten prüfen.';
      }
      let details;
      if (path.startsWith('/functions/')) details = await response.json().catch(() => null);
      throw Object.assign(new Error(details?.error ?? messages[response.status] ?? 'Supabase-Anfrage fehlgeschlagen (' + response.status + ').'), {status: response.status});
    }
    const content = await response.text();
    return content ? JSON.parse(content) : null;
  }

  async function resolveProfile(user, token) {
    const nameKey = 'grevingeat.firstName.v1:' + user.id;
    let name = '';
    try { name = localStorage.getItem(nameKey) || ''; } catch { /* Optional local override. */ }
    if (!name) {
      const metadata = user.user_metadata || {};
      name = metadata.first_name || metadata.given_name || '';
      if (!name) {
        try {
          const rows = await request('/rest/v1/fitness_profiles?select=display_name&user_id=eq.' + encodeURIComponent(user.id) + '&limit=1', {token, timeout: 5000});
          name = Array.isArray(rows) ? rows[0]?.display_name || '' : '';
        } catch { /* A missing Fit profile must not block GrevingEat login. */ }
      }
    }
    return {...user, grevingeat_first_name: userFirstName({...user, grevingeat_first_name: name})};
  }

  function setSession(next) {
    const previousId = session?.user?.id ?? null;
    session = next ? {...next, expiresAt: next.expiresAt ?? Date.now() + next.expires_in * 1000,
      rememberUntil: next.rememberUntil ?? Date.now() + rememberDuration} : null;
    try {
      if (session) localStorage.setItem(sessionKey, JSON.stringify({access_token: session.access_token,
        refresh_token: session.refresh_token, expiresAt: session.expiresAt, rememberUntil: session.rememberUntil, user: session.user}));
      else localStorage.removeItem(sessionKey);
      sessionStored = true;
    } catch { sessionStored = false; }
    if (previousId !== (session?.user?.id ?? null)) onAccountChange(session?.user?.id ?? null);
    form.hidden = !!session;
    reload.hidden = logout.hidden = !session;
    paintAccount();
  }

  function report(error, fallback) {
    lastError=error.message||fallback;
    if ([401, 403].includes(error.status)) {
      ready = false;
      setSession(null);
      onRecipes(null);
    }
    setStatus(error.message || fallback);
  }

  async function access() {
    if (!session) throw new Error('Bitte zuerst unter Einstellungen anmelden, um Rezepte online zu importieren.');
    if (Date.now() >= session.rememberUntil) throw Object.assign(new Error('Die 30 Tage sind abgelaufen. Bitte erneut anmelden.'), {status: 401});
    if (Date.now() < session.expiresAt - 30000) return session.access_token;
    if (!refreshing) {
      const previous = session;
      refreshing = (async () => {
        let next;
        try {
          next = await request('/auth/v1/token?grant_type=refresh_token', {
            method: 'POST', body: {refresh_token: previous.refresh_token},
          });
        } catch (error) { if (error.status === 400) error.status = 401; throw error; }
        if (session !== previous) throw new Error('Das aktive Konto hat sich geändert.');
        setSession({...next, user: {...(next.user ?? previous.user), grevingeat_first_name: previous.user?.grevingeat_first_name}, rememberUntil: previous.rememberUntil});
        return session.access_token;
      })().finally(() => { refreshing = null; });
    }
    return await refreshing;
  }

  async function list(token) {
    const memberships = await request('/rest/v1/grevingeat_members?select=user_id&limit=1', {token});
    if (!memberships.length) throw Object.assign(new Error('Dieses Konto ist für GrevingEat noch nicht freigeschaltet.'), {status: 403});
    const results = [];
    for (let offset = 0; ; offset += 100) {
      const rows = await request(endpoint + '?select=id,recipe&order=created_at.desc,id.asc&limit=100&offset=' + offset, {token});
      results.push(...rows.map(row => ({...row.recipe, id: row.id})));
      if (rows.length < 100) return results;
    }
  }

  const shopping = createShoppingClient({request: async (path, options = {}) => {
    const userId = session?.user?.id;
    try {
      const result = await request(path, {...options, token: await access()});
      if (session?.user?.id !== userId) throw new Error('Das aktive Konto hat sich geändert. Bitte die Einkaufsauswahl erneut öffnen.');
      return result;
    } catch (error) {
      // Shop permissions can differ from Eat membership. A Shop 403 is not logout.
      if (error.status === 401) report(error, 'Bitte erneut anmelden.');
      throw error;
    }
  }});

  async function action(callback, fallback) {
    if (busy) return false;
    setBusy(true);
    try { await callback(); return true; }
    catch (error) { report(error, fallback); return false; }
    finally { setBusy(false); }
  }

  form.onsubmit = event => {
    event.preventDefault();
    return action(async () => {
      setStatus('Anmeldung läuft …');
      let next;
      try {
        next = await request('/auth/v1/token?grant_type=password', {
          method: 'POST', body: {email: form.elements.email.value.trim(), password: form.elements.password.value},
        });
        const recipes = await list(next.access_token);
        next.user = await resolveProfile(next.user, next.access_token);
        setSession(next);
        ready = true; lastSync=Date.now();lastError='';
        onRecipes(recipes);
        await onSync();
        setStatus('Verbunden. Alle freigeschalteten Konten teilen diese Rezeptsammlung und ihre Favoriten.'
          + (sessionStored ? '' : ' Die Anmeldung konnte auf diesem Gerät nicht dauerhaft gespeichert werden.'));
      } catch (error) {
        if (next) await request('/auth/v1/logout?scope=local', {method: 'POST', token: next.access_token}).catch(() => {});
        throw error;
      } finally { form.reset(); }
    }, 'Anmeldung fehlgeschlagen.');
  };

  const synchronize = () => {
    if (!session) { onSignIn(); return Promise.resolve(false); }
    if (busy || !beforeSync()) return Promise.resolve(false);
    return action(async () => {
      setStatus('Gemeinsame Sammlung wird synchronisiert …');
      const token = await access();
      const recipes = await list(token);
      setSession({...session, user: await resolveProfile(session.user, token)});
      onRecipes(recipes);
      ready = true; lastSync=Date.now();lastError='';
      await onSync();
      setStatus('Gemeinsame Sammlung aktualisiert.');
    }, 'Synchronisierung fehlgeschlagen.');
  };
  reload.onclick = syncButton.onclick = synchronize;
  profile.onclick = onSignIn;
  if (nameForm) nameForm.onsubmit = event => {
    event.preventDefault();
    if (!session || busy) return;
    const firstName = userFirstName({grevingeat_first_name: nameForm.elements.firstName.value});
    if (!firstName) { setStatus('Bitte deinen Vornamen eingeben.'); return; }
    try {
      localStorage.setItem('grevingeat.firstName.v1:' + session.user.id, firstName);
      setSession({...session, user: {...session.user, grevingeat_first_name: firstName}});
      setStatus('Vorname für dieses Konto auf diesem Gerät gespeichert.');
    } catch { setStatus('Der Vorname konnte auf diesem Gerät nicht gespeichert werden.'); }
  };
  document.addEventListener('visibilitychange', () => {
    if (session && Date.now() >= session.rememberUntil) {
      report(Object.assign(new Error('Die 30 Tage sind abgelaufen. Bitte erneut anmelden.'), {status: 401}));
    }
  });

  logout.onclick = () => action(async () => {
    try { await request('/auth/v1/logout?scope=local', {method: 'POST', token: await access()}); }
    finally {
      ready = false;
      setSession(null);
      onRecipes(null);
      setStatus('Abgemeldet. Die lokale Sammlung ist geöffnet.');
    }
  }, 'Abmeldung fehlgeschlagen.');

  paintAccount();
  return {
    get active() { return session !== null; },
    get account() { return session?.user ?? null; },
    get config() { return supabaseConfig; },
    get ready() { return ready; },
    get lastSync() { return lastSync; },
    get lastError() { return lastError; },
    accessToken: access,
    sync: synchronize,
    get busy() { return busy; },
    async schemePreference(scheme) {
      const userId = session?.user?.id;
      const token = await access();
      const user = await request('/auth/v1/user', scheme === undefined ? {token} : {
        method: 'PUT', token, body: {data: {grevingapps_scheme: scheme}},
      });
      if (!userId || session?.user?.id !== userId || user.id !== userId)
        throw new Error('Das aktive Konto hat sich geändert.');
      return user.user_metadata?.grevingapps_scheme || user.user_metadata?.grevingeat_scheme;
    },
    async shoppingLists() {
      if (busy) throw new Error('Bitte warte, bis die laufende Synchronisierung abgeschlossen ist, und lade die Einkaufslisten erneut.');
      return await shopping.lists();
    },
    async addShoppingItems(listId, items) {
      if (busy) throw new Error('Bitte warte, bis die laufende Aktion abgeschlossen ist.');
      if (!session) throw new Error('Bitte zuerst in GrevingEat anmelden.');
      setBusy(true);
      try { return await shopping.addItems(listId, items); }
      finally { setBusy(false); }
    },
    async start() {
      if (session || busy) return;
      let saved;
      try { saved = JSON.parse(localStorage.getItem(sessionKey)); } catch { return; }
      if (!saved || typeof saved.access_token !== 'string' || typeof saved.refresh_token !== 'string'
          || !Number.isFinite(saved.expiresAt) || !saved.user?.id) return;
      if (!Number.isFinite(saved.rememberUntil) || Date.now() >= saved.rememberUntil) {
        setSession(null);
        setStatus('Die gespeicherte Anmeldung ist abgelaufen. Bitte erneut anmelden.');
        return;
      }
      setSession(saved);
      // Keep guest recipes separate even when the saved session is offline.
      onRecipes([]);
      return await action(async () => {
        setStatus('Anmeldung wird wiederhergestellt und Sammlung synchronisiert …');
        const token = await access();
        const user = await request('/auth/v1/user', {token});
        const recipes = await list(token);
        setSession({...session, user: await resolveProfile(user, token)});
        onRecipes(recipes);
        ready = true; lastSync=Date.now();lastError='';
        await onSync();
        setStatus('Gemeinsame Sammlung beim Start aktualisiert.');
      }, 'Automatische Synchronisierung fehlgeschlagen.');
    },
    async importRecipe(payload) {
      try {
        return await request('/functions/v1/grevingeat-import', {
          method: 'POST', token: await access(), body: payload,
        });
      } catch (error) { report(error, 'Import fehlgeschlagen.'); throw error; }
    },
    async save(previous, next) {
      if (busy) throw new Error('Bitte warte, bis die laufende Aktion abgeschlossen ist.');
      if (!ready) throw new Error('Bitte zuerst die gemeinsame Sammlung synchronisieren.');
      setBusy(true);
      try {
        const token = await access();
        const old = new Map(previous.map(item => [item.id, item]));
        const changed = next.filter(item => old.get(item.id) !== item);
        const removed = previous.filter(item => !next.some(recipe => recipe.id === item.id));
        if (changed.length + removed.length !== 1) throw new Error('Es kann jeweils ein Rezept geändert werden.');
        const row = removed[0] ?? changed[0];
        const {id, ...recipe} = row;
        if (!old.has(id)) {
          await request(endpoint, {method: 'POST', token, body: {id, recipe}, prefer: 'return=minimal'});
          return;
        }
        const path = endpoint + '?id=eq.' + encodeURIComponent(id) + '&select=id';
        const response = removed.length
          ? await request(path, {method: 'DELETE', token, prefer: 'return=representation'})
          : await request(path, {method: 'PATCH', token, body: {recipe}, prefer: 'return=representation'});
        if (!response.length) throw new Error('Das Rezept ist nicht mehr zugänglich. Bitte synchronisiere die Sammlung.');
      } catch (error) { report(error, 'Speichern fehlgeschlagen.'); throw error; }
      finally { setBusy(false); }
    },
  };
}
