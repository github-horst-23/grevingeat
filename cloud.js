import {supabaseConfig} from './supabase-config.js';

export function connectCloud(onRecipes) {
  const panel = document.querySelector('#cloudPanel');
  const form = panel.querySelector('form');
  const status = panel.querySelector('[role=status]');
  const logout = panel.querySelector('#cloudLogout');
  const reload = panel.querySelector('#cloudReload');
  const endpoint = '/rest/v1/grevingeat_recipes';
  let session = null;
  let busy = false;

  async function request(path, {method = 'GET', token, body, prefer} = {}) {
    const response = await fetch(supabaseConfig.url + path, {
      method, cache: 'no-store', headers: {
        apikey: supabaseConfig.publishableKey, 'Content-Type': 'application/json',
        ...(token ? {Authorization: 'Bearer ' + token} : {}),
        ...(prefer ? {Prefer: prefer} : {}),
      }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const messages = {
        400: 'Anfrage abgelehnt. Prüfe deine Eingaben.',
        401: 'Anmeldung fehlgeschlagen oder Sitzung abgelaufen.',
        403: 'Kein Zugriff. Prüfe die GrevingEat-Freischaltung.',
        404: 'Das GrevingEat-SQL-Setup fehlt oder die Verbindung ist falsch konfiguriert.',
      };
      let details;
      if (path.startsWith('/functions/')) details = await response.json().catch(() => null);
      throw new Error(details?.error ?? messages[response.status] ?? 'Supabase-Anfrage fehlgeschlagen (' + response.status + ').');
    }
    const content = await response.text();
    return content ? JSON.parse(content) : null;
  }

  function setSession(next) {
    session = next ? {...next, expiresAt: Date.now() + next.expires_in * 1000} : null;
    form.hidden = !!session;
    reload.hidden = logout.hidden = !session;
  }

  async function access() {
    if (!session) throw new Error('Bitte zuerst unter Settings anmelden, um Rezepte online zu importieren.');
    if (Date.now() < session.expiresAt - 30000) return session.access_token;
    setSession(await request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: {refresh_token: session.refresh_token},
    }));
    return session.access_token;
  }

  async function list(token) {
    const memberships = await request('/rest/v1/grevingeat_members?select=user_id&limit=1', {token});
    if (!memberships.length) throw new Error('Dieses Konto ist für GrevingEat noch nicht freigeschaltet.');
    const results = [];
    for (let offset = 0; ; offset += 100) {
      const rows = await request(endpoint + '?select=id,recipe&order=created_at.desc,id.asc&limit=100&offset=' + offset, {token});
      results.push(...rows.map(row => ({...row.recipe, id: row.id})));
      if (rows.length < 100) return results;
    }
  }

  async function action(callback, fallback) {
    if (busy) return;
    busy = true;
    try { await callback(); }
    catch (error) { status.textContent = error.message || fallback; }
    finally { busy = false; }
  }

  form.onsubmit = event => {
    event.preventDefault();
    action(async () => {
      status.textContent = 'Anmeldung läuft …';
      let next;
      try {
        next = await request('/auth/v1/token?grant_type=password', {
          method: 'POST', body: {email: form.elements.email.value.trim(), password: form.elements.password.value},
        });
        const recipes = await list(next.access_token);
        setSession(next);
        onRecipes(recipes);
        status.textContent = 'Verbunden. Alle freigeschalteten Konten teilen diese Rezeptsammlung und ihre Favoriten.';
      } catch (error) {
        if (next) await request('/auth/v1/logout?scope=local', {method: 'POST', token: next.access_token}).catch(() => {});
        throw error;
      } finally { form.reset(); }
    }, 'Anmeldung fehlgeschlagen.');
  };

  reload.onclick = () => action(async () => {
    onRecipes(await list(await access()));
    status.textContent = 'Gemeinsame Sammlung aktualisiert.';
  }, 'Synchronisierung fehlgeschlagen.');

  logout.onclick = () => action(async () => {
    try { await request('/auth/v1/logout?scope=local', {method: 'POST', token: await access()}); }
    finally {
      setSession(null);
      onRecipes(null);
      status.textContent = 'Abgemeldet. Die lokale Sammlung ist geöffnet.';
    }
  }, 'Abmeldung fehlgeschlagen.');

  return {
    get active() { return session !== null; },
    async importRecipe(payload) {
      return await request('/functions/v1/grevingeat-import', {
        method: 'POST', token: await access(), body: payload,
      });
    },
    async save(previous, next) {
      if (busy) throw new Error('Bitte warte, bis die laufende Aktion abgeschlossen ist.');
      busy = true;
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
      } finally { busy = false; }
    },
  };
}
