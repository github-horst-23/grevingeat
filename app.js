import {createSchemeSync} from './scheme.js';
import {connectCloud} from './cloud.js';
import {categories, groupRecipes} from './collection.js';
import {setupUpdates} from './updates.js';
import {setupShoppingTransfer} from './shopping.js';

const $ = selector => document.querySelector(selector);
const key = 'grevingeat.recipes.v1';
const read = (name, fallback) => {
  try { return JSON.parse(localStorage.getItem(name)) ?? fallback; }
  catch { return fallback; }
};
let localRecipes = read(key, []);
let recipes = localRecipes;
const cloud = connectCloud(items => {
  recipes = items ?? localRecipes;
  if (page === 'detail' || page === 'editor') go('all');
  else if (page === 'all' || page === 'favorites') renderList();
}, {
  onAccountChange: id => { schemeSync.setAccount(id); paintAppearance(); },
  onSync: () => schemeSync.sync(),
  onSignIn: () => { go('settings'); if (!cloud.active) $('#cloudPanel input[name=email]').focus(); },
  beforeSync: () => !window.GrevingUX || window.GrevingUX.confirmLeave(),
});
let page = 'all';
let listPage = 'all';
let current = null;
let portions = 1;
let cooking = false;
let wakeLock = null;
let wakePending = false;
let editId = null;
let source = '';
let editorVersion = 0;
let checked = new Set();
let importing = 0;
const shopping = setupShoppingTransfer({cloud});

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function button(text, action, className) {
  const element = node('button', text, className);
  element.type = 'button';
  element.addEventListener('click', action);
  return element;
}
async function persist(next, status = $('#globalStatus')) {
  if (cloud.active) {
    try {
      await cloud.save(recipes, next);
      recipes = next;
      window.GrevingUX?.clean($('#recipeForm'));
      status.textContent = '';
      return true;
    } catch (error) {
      status.textContent = error.message;
      return false;
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(next));
    localRecipes = next;
    recipes = next;
    window.GrevingUX?.clean($('#recipeForm'));
    status.textContent = '';
    return true;
  } catch {
    status.textContent = 'Das Rezept konnte auf diesem Gerät nicht gespeichert werden.';
    return false;
  }
}
let categoryFilter = '';
for (const category of ['', ...categories]) {
  const chip = button(category || 'Alle', () => {
    categoryFilter = category;
    for (const other of $('#filter').children) other.setAttribute('aria-pressed', String(other === chip));
    renderList();
  });
  chip.setAttribute('aria-pressed', String(!category));
  $('#filter').append(chip);
  $('#recipeForm').elements.category.add(new Option(category, category));
}
function go(next) {
  if (page === 'editor' && next !== 'editor' && window.GrevingUX && !window.GrevingUX.confirmLeave()) return;
  editorVersion++;
  page = next;
  if (page === 'all' || page === 'favorites') listPage = page;
  for (const id of ['collection', 'settings', 'detail', 'editor']) {
    $('#' + id).hidden = id !== (['all', 'favorites'].includes(page) ? 'collection' : page);
  }
  for (const tab of document.querySelectorAll('[data-page]')) {
    if (tab.dataset.page === page) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (page !== 'detail') {
    cooking = false;
    stopWake();
  }
  $('#globalStatus').textContent = '';
  setMenu(false);
  if (page === 'all' || page === 'favorites') renderList();
  window.scrollTo(0, 0);
}
async function toggleFavorite(recipe, control) {
  const next = {...recipe, favorite: !recipe.favorite};
  if (!await persist(recipes.map(item => item.id === recipe.id ? next : item))) return;
  if (page === 'favorites') renderList();
  else {
    if (current?.id === recipe.id) current = next;
    paintFavorite(control, next);
  }
}
function paintFavorite(control, recipe) {
  control.textContent = recipe.favorite ? '★' : '☆';
  control.setAttribute('aria-pressed', String(recipe.favorite));
  control.setAttribute('aria-label', 'Favorit · ' + recipe.title);
}
function favoriteButton(recipe) {
  const control = button('', () => toggleFavorite(recipes.find(item => item.id === recipe.id), control), 'favorite');
  paintFavorite(control, recipe);
  return control;
}
const categoryIcons = {
  Backen: '<path d="M4 12h16v8H4zM4 16c3 2 5-2 8 0s5-2 8 0M12 12V7M12 4v.01"/>',
  Vorspeise: '<path d="M4 12h16a8 8 0 0 1-16 0ZM8 20h8M9 8c0-2 2-2 2-4M14 8c0-2 2-2 2-4"/>',
  Suppe: '<path d="M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM3 10h18M9 3v3M15 3v3"/>',
  Dessert: '<path d="M7 11h10l-5 10zM6 11a6 6 0 0 1 12 0"/>',
  Snack: '<path d="M12 7c-4-3-8 0-7 6 1 5 4 8 7 6 3 2 6-1 7-6 1-6-3-9-7-6Zm0 0c0-2 1-4 3-4"/>',
};
function categoryIcon(category) {
  const icon = node('span', undefined, 'recipe-icon');
  icon.dataset.category = category;
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<svg viewBox="0 0 24 24">' + (categoryIcons[category] || '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 1-4 5-4 9h4"/>') + '</svg>';
  return icon;
}
function renderList() {
  $('#heading').textContent = page === 'favorites'
    ? (cloud.active ? 'Gemeinsame Favoriten' : 'Favoriten')
    : (cloud.active ? 'Gemeinsame Rezepte' : 'Rezepte');
  const query = $('#search').value.trim().toLocaleLowerCase('de');
  const category = categoryFilter;
  const matches = recipes.filter(item => (!category || item.category === category)
    && (page !== 'favorites' || item.favorite)
    && [item.title, ...item.ingredients.map(row => row.name)].some(text => text.toLocaleLowerCase('de').includes(query)));
  const cards = $('#cards');
  cards.replaceChildren();
  for (const {category, items} of groupRecipes(matches)) {
    const group = node('section', undefined, 'recipe-group');
    group.setAttribute('aria-label', category);
    const heading = node('div', undefined, 'category-heading');
    heading.append(node('h2', category), node('span', String(items.length), 'category-count'));
    group.append(heading);
    for (const recipe of items) {
      const card = node('article', undefined, 'card');
      const title = node('h3');
      title.append(button(recipe.title, () => openRecipe(recipe.id), 'open'));
      const info = node('div');
      const count = recipe.ingredients.length;
      info.append(title, node('small', recipe.servings + (recipe.servings === 1 ? ' Portion · ' : ' Portionen · ') + count + (count === 1 ? ' Zutat' : ' Zutaten')));
      card.append(categoryIcon(category), info, favoriteButton(recipe));
      group.append(card);
    }
    cards.append(group);
  }
  if (!matches.length) cards.append(node('p', emptyListText(), 'panel muted'));
}
function emptyListText() {
  if (recipes.length) return 'Keine passenden Rezepte.';
  if (!cloud.active || cloud.ready) return 'Deine Rezeptsammlung ist noch leer.';
  return cloud.lastError ? 'Die gemeinsamen Rezepte konnten nicht geladen werden. Sie erscheinen, sobald wieder eine Verbindung besteht.'
    : 'Gemeinsame Rezepte werden geladen …';
}
function refreshEmptyList() {
  if (!recipes.length && (page === 'all' || page === 'favorites')) renderList();
}
function parseAmount(input) {
  const text = input.trim().replaceAll(',', '.');
  const mixed = text.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (mixed && +mixed[3]) return +(mixed[1] || 0) + +mixed[2] / +mixed[3];
  return /^\d*\.?\d+$/.test(text) && Number.isFinite(+text) ? +text : null;
}
function openRecipe(id) {
  current = recipes.find(item => item.id === id);
  portions = current.servings;
  checked = new Set();
  go('detail');
  cooking = $('#defaultWake').checked;
  renderDetail();
  if (cooking) startWake();
}
function renderDetail() {
  const recipe = current;
  const box = $('#detail');
  const toolbar = node('div', undefined, 'actions recipe-toolbar');
  toolbar.append(button('← Rezepte', () => go('all')), favoriteButton(recipe), button('Bearbeiten', () => edit(recipe)), button('Löschen', async () => {
    if (confirm('„' + recipe.title + '“ löschen?') && await persist(recipes.filter(item => item.id !== recipe.id))) go('all');
  }, 'danger'));
  const panel = node('div', undefined, 'panel');
  const amounts = node('ul', undefined, 'ingredient-list');
  const output = node('output');
  output.setAttribute('aria-live', 'polite');
  const minus = button('−', () => changePortions(-1));
  const plus = button('+', () => changePortions(1));
  minus.setAttribute('aria-label', 'Eine Portion weniger');
  plus.setAttribute('aria-label', 'Eine Portion mehr');
  function changePortions(delta) {
    portions += delta;
    minus.disabled = portions === 1;
    plus.disabled = portions === 999;
    output.textContent = portions + (portions === 1 ? ' Portion' : ' Portionen');
    recipe.ingredients.forEach((row, index) => {
      const quantity = row.amount === null ? row.note : new Intl.NumberFormat('de-DE', {maximumSignificantDigits: 7, maximumFractionDigits: 4}).format(row.amount * portions / recipe.servings);
      amounts.children[index].querySelector('span').textContent = [quantity, row.unit, row.name].filter(Boolean).join(' ');
    });
  }
  recipe.ingredients.forEach((row, index) => {
    const line = node('li');
    const label = node('label', undefined, 'toggle');
    const tick = node('input');
    tick.type = 'checkbox';
    tick.checked = checked.has(index);
    label.classList.toggle('checked', tick.checked);
    tick.onchange = () => {
      if (tick.checked) checked.add(index);
      else checked.delete(index);
      label.classList.toggle('checked', tick.checked);
    };
    label.append(tick, node('span'));
    line.append(label);
    amounts.append(line);
  });
  changePortions(0);
  const scale = node('div', undefined, 'servings');
  scale.append(minus, output, plus);
  const wake = node('input');
  wake.type = 'checkbox';
  wake.checked = cooking;
  wake.setAttribute('role', 'switch');
  wake.onchange = () => {
    cooking = wake.checked;
    if (cooking) startWake();
    else {
      stopWake();
      $('#wakeStatus').textContent = '';
    }
  };
  const wakeLabel = node('label', undefined, 'toggle');
  wakeLabel.append(wake, node('span', 'Kochmodus · Display anlassen'));
  const wakeStatus = node('p', '', 'muted');
  wakeStatus.id = 'wakeStatus';
  wakeStatus.setAttribute('role', 'status');
  panel.append(wakeLabel, wakeStatus, node('h2', 'Zutaten'), scale, amounts);
  const buy = button('Zutaten nach GrevingShop übertragen', () => {
    try { shopping.openRecipe(current, portions); }
    catch (error) { $('#globalStatus').textContent = error.message; }
  }, 'primary shopping-transfer');
  panel.append(buy);
  const steps = node('div', undefined, 'panel');
  const ordered = node('ol', undefined, 'step-list');
  recipe.steps.forEach(step => ordered.append(node('li', step)));
  steps.append(node('h2', 'Schritte'), ordered);
  box.replaceChildren(toolbar, node('h1', recipe.title), node('p', recipe.category, 'muted'), panel, steps);
  if (/^https?:\/\//i.test(recipe.source)) {
    const link = node('a', 'Rezeptquelle öffnen');
    link.href = recipe.source;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    box.append(link);
  }
}
async function startWake() {
  if (!cooking || page !== 'detail' || document.hidden || wakeLock || wakePending) return;
  const status = $('#wakeStatus');
  if (!navigator.wakeLock) {
    status.textContent = 'Der Browser unterstützt diese Funktion hier nicht.';
    return;
  }
  wakePending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!cooking || page !== 'detail') {
      await lock.release();
      return;
    }
    wakeLock = lock;
    $('#wakeStatus').textContent = 'Das Display bleibt an.';
    lock.addEventListener('release', () => {
      if (wakeLock === lock) {
        wakeLock = null;
        if (cooking && page === 'detail') $('#wakeStatus').textContent = 'Das Display wird derzeit nicht wachgehalten.';
      }
    });
  } catch {
    if (cooking && page === 'detail') $('#wakeStatus').textContent = 'Das Display kann derzeit nicht wachgehalten werden.';
  } finally { wakePending = false; }
}
function stopWake() {
  const lock = wakeLock;
  wakeLock = null;
  lock?.release().catch(() => {});
}
document.addEventListener('visibilitychange', startWake);
$('#defaultWake').checked = read('grevingeat.defaultWake', false);
$('#defaultWake').onchange = event => {
  try { localStorage.setItem('grevingeat.defaultWake', JSON.stringify(event.target.checked)); }
  catch { $('#globalStatus').textContent = 'Die Einstellung konnte nicht gespeichert werden.'; }
};
function addIngredient({amount = null, unit = '', name = '', note = ''} = {}) {
  const row = $('#ingredientRow').content.firstElementChild.cloneNode(true);
  const [quantity, measure, ingredient] = row.querySelectorAll('input');
  quantity.value = amount === null ? note : String(amount).replace('.', ',');
  measure.value = unit;
  ingredient.value = name;
  row.querySelector('button').onclick = () => row.remove();
  $('#ingredients').append(row);
}
const form = $('#recipeForm');
function fill(recipe) {
  form.elements.title.value = recipe.title || '';
  form.elements.category.value = categories.includes(recipe.category) ? recipe.category : '';
  form.elements.servings.value = recipe.servings || '';
  form.elements.steps.value = (recipe.steps || []).join('\n');
  source = recipe.source || '';
  $('#ingredients').replaceChildren();
  if (recipe.ingredients?.length) recipe.ingredients.forEach(addIngredient);
  else addIngredient();
}
function edit(recipe) {
  go('editor');
  editId = recipe?.id ?? null;
  $('#editorHeading').textContent = recipe ? 'Rezept bearbeiten' : 'Rezept hinzufügen';
  $('#imports').hidden = Boolean(recipe);
  $('#importStatus').textContent = '';
  $('#editError').textContent = '';
  $('#linkImport').reset();
  $('#photoImport').reset();
  fill(recipe ?? {category: 'Hauptgang', servings: 4});
}
form.onsubmit = async event => {
  event.preventDefault();
  const title = form.elements.title.value.trim();
  const steps = form.elements.steps.value.split('\n').map(step => step.trim()).filter(Boolean);
  const ingredients = [...$('#ingredients').children].map(row => {
    const [quantity, unit, name] = [...row.querySelectorAll('input')].map(input => input.value.trim());
    return {amount: parseAmount(quantity), note: quantity, unit, name};
  }).filter(row => row.name);
  if (!title || !steps.length || !ingredients.length) {
    $('#editError').textContent = 'Bitte Titel, mindestens eine Zutat und einen Schritt eingeben.';
    return;
  }
  const existing = recipes.find(recipe => recipe.id === editId);
  const recipe = {id: editId ?? crypto.randomUUID(), title, category: form.elements.category.value,
    servings: +form.elements.servings.value, ingredients, steps, source, favorite: existing?.favorite ?? false};
  const updated = existing ? recipes.map(item => item.id === editId ? recipe : item) : [recipe, ...recipes];
  const version = editorVersion;
  if (await persist(updated, $('#editError'))) {
    if (version === editorVersion) openRecipe(recipe.id);
    else if (page === 'all' || page === 'favorites') renderList();
  }
};
async function runImport(event, buildPayload) {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  const status = $('#importStatus');
  const version = ++editorVersion;
  importing++;
  button.disabled = true;
  status.textContent = 'Rezept wird gelesen …';
  try {
    const payload = await buildPayload();
    let data;
    if (['localhost', '127.0.0.1'].includes(location.hostname)) {
      const response = await fetch('./api/import', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
      data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Import fehlgeschlagen.');
    } else {
      data = await cloud.importRecipe(payload);
    }
    if (version === editorVersion) {
      fill(data);
      status.textContent = 'Importiert. Bitte Zutaten, Schritte und Portionszahl vor dem Speichern prüfen.';
    }
  } catch (error) {
    if (version === editorVersion) status.textContent = 'Import fehlgeschlagen. ' + error.message;
  } finally { importing--; button.disabled = false; }
}
$('#linkImport').onsubmit = event => {
  const url = event.currentTarget.elements.url.value;
  runImport(event, () => ({url}));
};
$('#photoImport').onsubmit = event => {
  const files = [...event.currentTarget.elements.images.files];
  runImport(event, async () => {
    if (files.length > 5 || files.reduce((sum, file) => sum + file.size, 0) > 8_000_000) {
      throw new Error('Bitte höchstens fünf Bilder mit insgesamt bis zu 8 MB auswählen.');
    }
    return {images: await Promise.all(files.map(file => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.'));
      reader.readAsDataURL(file);
    })))};
  });
};
document.querySelectorAll('[data-page]').forEach(tab => tab.onclick = () => go(tab.dataset.page));
$('.brand').onclick = event => { event.preventDefault(); go('all'); };
$('#search').oninput = renderList;
$('#new').onclick = () => edit();
$('#cancel').onclick = () => editId ? openRecipe(editId) : go('all');
$('#addIngredient').onclick = () => addIngredient();
const menu = $('#appMenu');
const menuToggle = $('#menuToggle');
function setMenu(open) {
  menu.hidden = !open;
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
}
menuToggle.onclick = () => {
  setMenu(menu.hidden);
  if (!menu.hidden) menu.querySelector('button').focus();
};
document.addEventListener('click', event => {
  if (!menu.hidden && !menu.contains(event.target) && !menuToggle.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !menu.hidden) {
    setMenu(false);
    menuToggle.focus();
  }
});

const schemes = [['energy', 'Energy'], ['lavender', 'Lavender'], ['lagoon', 'Lagoon'],
  ['apricot', 'Apricot'], ['verdelia', 'Verdelia'], ['noctara', 'Noctara'],
  ['iriselle', 'Iriselle'], ['marea', 'Maréa'], ['rosavelle', 'Rosavelle']];
const appearanceKey = 'grevingeat.appearance';
const appearance = $('#appearance');
let preferences = {startPage: 'all', scheme: 'energy', font: 'standard', density: 'comfortable',
  theme: 'light', ...read(appearanceKey, {})};
for (const [key, name] of schemes) appearance.elements.scheme.add(new Option(name, key));
const schemeSync = createSchemeSync({
  storage: localStorage, guestScheme: preferences.scheme,
  request: scheme => cloud.schemePreference(scheme),
  apply: scheme => {
    const previous = preferences.scheme;
    preferences.scheme = scheme;
    document.documentElement.dataset.scheme = scheme;
    // Keep a selection the user is currently editing until they submit it.
    if (appearance.elements.scheme.value === previous || !appearance.elements.scheme.value)
      appearance.elements.scheme.value = scheme;
    $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  },
  status: message => { $('#appearanceStatus').textContent = message; },
});
for (const event of ['online', 'focus', 'storage']) window.addEventListener(event, () => {
  if (!document.hidden) void schemeSync.sync();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) void schemeSync.sync(); });
setInterval(() => { if (!document.hidden) void schemeSync.sync(); }, 30_000);
function paintAppearance() {
  preferences = window.GrevingUX?.display('eat',cloud.account?.id,preferences)||preferences;
  for (const key of ['scheme', 'font', 'density', 'theme']) document.documentElement.dataset[key] = preferences[key];
  for (const key of ['startPage', 'scheme', 'font', 'density']) appearance.elements[key].value = preferences[key];
  $('#theme').textContent = preferences.theme === 'dark' ? '☀️ Helles Design' : '🌙 Dunkles Design';
  const background = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  $('meta[name="theme-color"]').content = background;
}
function saveAppearance(next) {
  window.GrevingUX?.saveDevice('eat',cloud.account?.id,next);
  try {
    // The guest scheme stays local; account schemes have their own cache.
    const local = read(appearanceKey, {});
    localStorage.setItem(appearanceKey, JSON.stringify({...next, scheme: cloud.active ? local.scheme || 'energy' : next.scheme}));
    preferences = next;
    paintAppearance();
    $('#appearanceStatus').textContent = 'Einstellungen gespeichert.';
    window.GrevingUX?.clean(document.querySelector('#appearance'));
    void schemeSync.save(next.scheme);
  } catch {
    $('#appearanceStatus').textContent = 'Die Einstellungen konnten nicht gespeichert werden.';
  }
}
appearance.onsubmit = event => {
  event.preventDefault();
  saveAppearance({...preferences, ...Object.fromEntries(new FormData(appearance))});
};
$('#theme').onclick = () => saveAppearance({...preferences, ...Object.fromEntries(new FormData(appearance)),
  theme: preferences.theme === 'dark' ? 'light' : 'dark'});
paintAppearance();

const install = $('#install');
const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
let installPrompt = null;
if (ios && !standalone) install.hidden = false;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  if (!standalone) install.hidden = false;
});
window.addEventListener('appinstalled', () => { install.hidden = true; });
install.onclick = async () => {
  if (!installPrompt) {
    $('#globalStatus').textContent = 'In Safari auf Teilen und dann auf „Zum Home-Bildschirm“ tippen.';
    return;
  }
  const prompt = installPrompt;
  installPrompt = null;
  install.hidden = true;
  await prompt.prompt();
};
const startPage = () => preferences.startPage === 'favorites' ? 'favorites' : 'all';
// start() restores the account and its display settings before its first request.
const starting = cloud.start();
go(startPage());
starting.then(refreshEmptyList);
window.addEventListener('online', async () => {
  if (!cloud.active || cloud.ready) return;
  await cloud.sync();
  refreshEmptyList();
});
setupUpdates({beforeUpdate: () => {
  if (cloud.busy || importing || shopping.busy) {
    $('#updateStatus').textContent = 'Bitte warte, bis Speichern, Import oder Synchronisierung abgeschlossen ist.';
    return false;
  }
  if (shopping.open && !confirm('Jetzt aktualisieren? Deine aktuelle Einkaufsauswahl wird dabei geschlossen.')) return false;
  return page !== 'editor' || confirm('Jetzt aktualisieren? Ungespeicherte Eingaben im Rezeptformular gehen dabei verloren.');
}});

const grevingInterface=window.GrevingUX?.mount({app:'eat',name:'GrevingEat',version:'UX 3',url:cloud.config.url,key:cloud.config.publishableKey,
 profile:'#profileMark',brand:'a.brand',menu:'#appMenu',toggle:'#menuToggle',sync:'#syncBtn',install:'#install',update:'#updateApp',settings:'#settings',account:()=>cloud.account,token:()=>cloud.accessToken(),
 level:()=>{const list=listPage===startPage()?0:1;return page==='settings'?1:page==='detail'?list+1:page==='editor'?list+(editId?2:1):list;},
 back:()=>{if(page==='editor'&&editId)$('#cancel').click();else go(page==='detail'||page==='editor'?listPage:startPage());},
 home:()=>go('all'),state:()=>({busy:cloud.busy,ready:cloud.ready,error:cloud.lastError,time:cloud.lastSync}),defaults:()=>preferences,
 applyScheme:scheme=>{preferences.scheme=scheme;document.documentElement.dataset.scheme=scheme;},offline:'Ohne Anmeldung bleibt die lokale Rezeptsammlung auf diesem Gerät. Änderungen an der gemeinsamen Sammlung benötigen Internet.'});
