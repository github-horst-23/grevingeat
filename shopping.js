const shopCategories = ['Obst & Gemüse', 'Kühlregal', 'Brot & Backwaren', 'Vorrat', 'Getränke', 'Haushalt', 'Sonstiges'];
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const numberFormat = new Intl.NumberFormat('de-DE', {maximumSignificantDigits: 7, maximumFractionDigits: 4});

export function ingredientQuantity(row, portions, baseServings) {
  if (!Number.isFinite(portions) || portions <= 0 || !Number.isFinite(baseServings) || baseServings <= 0) throw new Error('Bitte eine gültige Portionszahl einstellen.');
  let amount;
  if (row.amount === null || row.amount === undefined) amount = row.note || '';
  else {
    if (!Number.isFinite(row.amount) || row.amount < 0) throw new Error('Eine Zutat hat eine ungültige Menge. Bitte das Rezept prüfen.');
    amount = numberFormat.format(row.amount * portions / baseServings);
  }
  return [amount, row.unit].filter(value => value !== '' && value !== undefined && value !== null).join(' ') || 'nach Bedarf';
}

export function buildShoppingItems(recipe, portions, selectedIndices, uuid = () => crypto.randomUUID()) {
  const indices = [...new Set(selectedIndices)].sort((a, b) => a - b);
  if (!indices.length) throw new Error('Bitte mindestens eine Zutat auswählen.');
  if (indices.length > 200) throw new Error('Bitte höchstens 200 Zutaten auf einmal übertragen.');
  return indices.map(index => {
    if (!Number.isInteger(index) || !recipe.ingredients[index]) throw new Error('Die Zutatenauswahl ist ungültig.');
    const ingredient = recipe.ingredients[index];
    const fullName = String(ingredient.name || '').trim();
    if (!fullName) throw new Error('Eine ausgewählte Zutat hat keinen Namen.');
    const fullQuantity = ingredientQuantity(ingredient, portions, recipe.servings);
    const note = [
      `GrevingEat: ${recipe.title} · ${portions} Portion${portions === 1 ? '' : 'en'}`,
      ...(fullName.length > 150 ? [fullName] : []),
      ...(fullQuantity.length > 60 ? ['Menge: ' + fullQuantity] : []),
    ].join('\n');
    if (note.length > 1000) throw new Error('Eine Zutat ist zu lang für GrevingShop. Bitte ihre Bezeichnung oder Mengenangabe im Rezept kürzen.');
    return {id: uuid(), name: fullName.length > 150 ? fullName.slice(0, 149) + '…' : fullName,
      quantity: fullQuantity.length > 60 ? 'Menge siehe Notiz' : fullQuantity, note,
      category: suggestProductCategory(fullName), category_mode: 'auto', checked: false};
  });
}

export function createShoppingClient({request}) {
  async function lists() {
    const result = [];
    let select = 'id,name,visibility';
    for (let offset = 0; ; offset += 100) {
      let rows;
      const path = () => '/rest/v1/shopping_lists?select=' + select + '&archived=eq.false&order=name.asc,id.asc&limit=100&offset=' + offset;
      try { rows = await request(path()); }
      catch (error) {
        // The original GrevingShop schema predates private lists.
        if (offset !== 0 || ![400, 404].includes(error.status)) throw error;
        select = 'id,name'; rows = await request(path());
      }
      if (!Array.isArray(rows)) throw new Error('Die Einkaufslisten konnten nicht gelesen werden.');
      result.push(...rows.filter(row => uuidPattern.test(row.id) && typeof row.name === 'string').map(row => ({
        id: row.id, name: row.name, visibility: row.visibility === 'private' ? 'private' : 'shared',
      })));
      if (rows.length < 100) return result;
    }
  }
  async function addItems(listId, items) {
    if (!uuidPattern.test(listId)) throw new Error('Bitte eine gültige Einkaufsliste wählen.');
    if (!Array.isArray(items) || !items.length || items.length > 200) throw new Error('Bitte zwischen einer und 200 Zutaten auswählen.');
    if (new Set(items.map(item => item.id)).size !== items.length) throw new Error('Die Übertragung enthält doppelte Artikel-IDs.');
    const payload = items.map(item => {
      if (!uuidPattern.test(item.id) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 150
          || typeof item.quantity !== 'string' || item.quantity.length > 60 || typeof item.note !== 'string' || item.note.length > 1000
          || !shopCategories.includes(item.category)) throw new Error('Die ausgewählten Zutaten passen nicht in das GrevingShop-Format.');
      // Identity comes from auth.uid()/the existing Shop triggers, never the client.
      return {id: item.id, list_id: listId, name: item.name, quantity: item.quantity, note: item.note,
        category: item.category, category_mode: 'auto', checked: false};
    });
    let targets;
    try { targets = await request('/rest/v1/shopping_lists?select=id,name&id=eq.' + listId + '&archived=eq.false&limit=1'); }
    catch (error) { error.safeToChange = true; throw error; }
    const target = Array.isArray(targets) && targets.find(row => row.id === listId);
    if (!target) throw Object.assign(new Error('Diese Einkaufsliste ist archiviert oder nicht mehr für dich zugänglich. Bitte die Listen neu laden.'), {safeToChange: true});
    try {
      // Keep these IDs for retries: an interrupted response must not add duplicates.
      await request('/rest/v1/shopping_items?on_conflict=id', {method: 'POST', body: payload,
        prefer: 'resolution=ignore-duplicates,return=minimal'});
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      // The server may have committed before the connection failed.
      let complete = true;
      try {
        for (let offset = 0; offset < payload.length; offset += 40) {
          const ids = payload.slice(offset, offset + 40).map(item => item.id);
          const rows = await request('/rest/v1/shopping_items?select=id&list_id=eq.' + listId + '&id=in.(' + ids.join(',') + ')');
          if (!Array.isArray(rows) || ids.some(id => !rows.some(row => row.id === id))) { complete = false; break; }
        }
      } catch { complete = false; }
      if (!complete) throw error;
    }
    return {count: payload.length, listName: target.name};
  }
  return {lists, addItems};
}

export function setupShoppingTransfer({cloud, document = globalThis.document}) {
  const dialog = document.querySelector('#shoppingDialog');
  const form = document.querySelector('#shoppingForm');
  const list = document.querySelector('#shoppingTarget');
  const ingredients = document.querySelector('#shoppingIngredients');
  const description = document.querySelector('#shoppingDescription');
  const status = document.querySelector('#shoppingStatus');
  const submit = document.querySelector('#shoppingSubmit');
  const selectAll = document.querySelector('#shoppingSelectAll');
  const refresh = document.querySelector('#shoppingRefresh');
  const cancel = document.querySelector('#shoppingCancel');
  let recipe, portions, loading = false, busy = false, locked = false, done = false, generation = 0;
  let selected = new Set(), checks = [], batch = null;
  function controls() {
    list.disabled = loading || busy || locked;
    refresh.disabled = loading || busy || locked;
    selectAll.disabled = busy || locked;
    for (const checkbox of checks) checkbox.disabled = busy || locked;
    submit.disabled = loading || busy || !selected.size || !list.value || done;
    submit.hidden = done;
    submit.textContent = busy ? 'Wird übertragen …' : (locked ? 'Erneut versuchen' : `Übertragen${selected.size ? ' (' + selected.size + ')' : ''}`);
    cancel.disabled = busy;
    cancel.textContent = done ? 'Fertig' : 'Schließen';
    selectAll.textContent = selected.size === checks.length ? 'Auswahl aufheben' : 'Alle auswählen';
  }
  async function loadLists() {
    const version = generation, previous = list.value;
    loading = true; status.textContent = 'Einkaufslisten werden geladen …'; controls();
    try {
      const lists = await cloud.shoppingLists();
      if (version !== generation || !dialog.open) return;
      list.replaceChildren(new Option('Einkaufsliste wählen …', ''));
      for (const target of lists) list.add(new Option(target.name + (target.visibility === 'private' ? ' · privat' : ' · gemeinsam'), target.id));
      if (lists.some(target => target.id === previous)) list.value = previous;
      status.textContent = lists.length ? 'Wähle die benötigten Zutaten und eine Einkaufsliste.' : 'Keine aktive Einkaufsliste verfügbar. Lege zuerst in GrevingShop eine Liste an und lade die Listen hier neu.';
    } catch (error) {
      if (version === generation && dialog.open) status.textContent = error.message;
    } finally { if (version === generation) { loading = false; controls(); } }
  }
  selectAll.onclick = () => {
    if (locked || busy) return;
    const all = selected.size !== checks.length;
    selected = new Set(all ? checks.map((_, index) => index) : []);
    checks.forEach((checkbox, index) => { checkbox.checked = selected.has(index); });
    controls();
  };
  refresh.onclick = loadLists;
  list.onchange = controls;
  cancel.onclick = () => { if (!busy) dialog.close(); };
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { generation++; });
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || loading || done || !selected.size || !list.value) return;
    try {
      if (!batch) batch = buildShoppingItems(recipe, portions, selected);
      busy = true; locked = true; status.textContent = 'Zutaten werden in GrevingShop eingetragen …'; controls();
      const result = await cloud.addShoppingItems(list.value, batch);
      done = true;
      status.textContent = `${result.count} Zutat${result.count === 1 ? '' : 'en'} auf „${result.listName}“ übertragen. Öffne GrevingShop und aktualisiere die Liste bei Bedarf.`;
      document.querySelector('#globalStatus').textContent = status.textContent;
    } catch (error) {
      if (error.safeToChange || (error.status >= 400 && error.status < 500)) { locked = false; batch = null; }
      status.textContent = error.message + (batch ? ' Du kannst diese Übertragung mit „Erneut versuchen“ wiederholen.' : '');
    }
    finally { busy = false; controls(); }
  };
  return {
    get busy() { return busy; }, get open() { return dialog.open; },
    openRecipe(value, servings) {
      if (!cloud.active) {
        document.querySelector('#globalStatus').textContent = 'Bitte zuerst über das Kontokästchen in GrevingEat anmelden, um Zutaten nach GrevingShop zu übertragen.';
        return;
      }
      if (busy) return;
      recipe = structuredClone(value); portions = servings; generation++;
      selected = new Set(); checks = []; batch = null; locked = done = false;
      list.replaceChildren(new Option('Einkaufsliste wählen …', ''));
      ingredients.replaceChildren();
      description.textContent = `Wähle, was du für ${portions} Portion${portions === 1 ? '' : 'en'} von „${recipe.title}“ einkaufen möchtest. Die Mengen entsprechen deiner Portionsauswahl. Vorhandene Listeneinträge bleiben bestehen.`;
      recipe.ingredients.forEach((row, index) => {
        const line = document.createElement('li'), label = document.createElement('label'), checkbox = document.createElement('input');
        const text = document.createElement('span'), name = document.createElement('strong'), quantity = document.createElement('small');
        checkbox.type = 'checkbox'; checkbox.onchange = () => {
          if (checkbox.checked) selected.add(index); else selected.delete(index); controls();
        };
        checks.push(checkbox); name.textContent = row.name;
        quantity.textContent = ingredientQuantity(row, portions, recipe.servings);
        text.append(name, quantity); label.append(checkbox, text); line.append(label); ingredients.append(line);
      });
      controls(); dialog.showModal(); loadLists();
    },
  };
}

// Same product-category rules as the existing GrevingShop app.
export function suggestProductCategory(name){const n=String(name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim();const rules=[
 ['Haushalt',/(?:^| )(?:spulmittel|spulmaschinen|geschirrspul|waschmittel|weichspuler|putzmittel|reiniger|seife|handseife|duschgel|shampoo|zahnpasta|zahnburste|toilettenpapier|klopapier|kuchenrolle|mullbeutel|windel|tampon|binden|katzenfutter|hundefutter|batterie|alufolie|backpapier)/],
 ['Vorrat',/(?:^| )(?:tomatenmark|tomatensauce|tomatensosse|passierte tomaten|gehackte tomaten|dosentomaten|kokosmilch|h milch|brotaufstrich|erdnussbutter|apfelmus|kartoffelpuree|kartoffelchips|zwiebelpulver|knoblauchpulver|paprikapulver|kakaopulver|gemusebruhe|orangemarmelade|orangenmarmelade|erdbeermarmelade|fruchtaufstrich)/],
 ['Getränke',/(?:^| )(?:mineralwasser|wasser|sprudel|saft|apfelsaft|orangensaft|multivitaminsaft|bier|wein|rotwein|weisswein|sekt|cola|limonade|limo|eistee|energy drink|tonic|schorle)/],
 ['Obst & Gemüse',/(?:^| )(?:apfel|apfel|banan|birne|orang|mandarin|clementin|zitrone|limette|beere|erdbeer|himbeer|blaubeer|heidelbeer|traube|melone|ananas|mango|kiwi|avocado|tomat|gurke|paprika|karott|mohre|kartoffel|zwiebel|knoblauch|salat|eisbergsalat|romanasalat|spinat|brokkoli|blumenkohl|kohl|zucchini|aubergin|pilz|champignon|lauch|porree|sellerie|radieschen|spargel|fenchel|susskartoffel|rucola|rosenkohl|wirsing|rote bete|kurbis|ingwer|basilikum|petersilie)/],
 ['Brot & Backwaren',/(?:^| )(?:brot|brotchen|broetchen|vollkornbrot|weissbrot|roggenbrot|toast|baguette|ciabatta|croissant|brezel|laugen|kuchen|muffin|berliner|donut)/],
 ['Kühlregal',/(?:^| )(?:milch|hafermilch|mandelmilch|sojamilch|butter|margarine|joghurt|jogurt|quark|skyr|sahne|schmand|creme fraiche|kase|frischkase|mozzarella|feta|gouda|emmentaler|parmesan|ei |eier|wurst|bratwurst|schinken|salami|fleisch|hackfleisch|rind|hahnchen|huhn|puten|schnitzel|steak|fisch|lachs|thunfischsteak|tofu|tempeh|hummus|gnocchi|tortellini|pommes|fischstabchen|gefroren|tiefkuhl|tk |eis |eiscreme)/],
 ['Vorrat',/(?:^| )(?:nudel|spaghetti|pasta|penne|fusilli|reis|mehl|zucker|salz|pfeffer|gewurz|curry|olivenol|sonnenblumenol|rapsol|ol |essig|kaffee|tee|kakao|musli|haferflocken|cornflakes|nutella|marmelade|honig|schokolade|keks|chips|nuss|nusse|mandel|linsen|kichererbsen|bohnen|mais|erbsen|konserve|dose|backpulver|hefe|ketchup|senf|mayonnaise|pesto|sauce|sosse|pizza)/]
 ];if(n==='ei'||n==='eis')return 'Kühlregal';if(n==='ol')return 'Vorrat';for(const [category,pattern] of rules)if(pattern.test(n))return category;return 'Sonstiges'}
