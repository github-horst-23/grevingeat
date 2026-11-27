export const categories = ['Backen', 'Vorspeise', 'Suppe', 'Hauptgang', 'Dessert', 'Snack'];

export function groupRecipes(recipes) {
  const grouped = new Map([...categories, 'Ohne Kategorie'].map(category => [category, []]));
  for (const recipe of recipes) {
    grouped.get(categories.includes(recipe.category) ? recipe.category : 'Ohne Kategorie').push(recipe);
  }
  return [...grouped].filter(([, items]) => items.length).map(([category, items]) => ({
    category, items: items.sort((a, b) => a.title.localeCompare(b.title, 'de', {sensitivity: 'base', numeric: true})),
  }));
}
