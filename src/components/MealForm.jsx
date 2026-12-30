import { useState } from 'react';
import { splitItems } from '../lib/kitchen';
import { newId } from '../lib/newId';
import { useSave } from '../lib/useSave';
import Dialog from './Dialog';
import PeoplePicker from './PeoplePicker';

/** Plans a dinner for a day, or changes one. */
export default function MealForm({ day, meal, members, lists, onDelete, onAnother, onClose }) {
  const favoriteNamed = (title) => lists.saved_meals.find((saved) => saved.title.toLowerCase() === title.trim().toLowerCase());
  const [form, setForm] = useState(() => ({
    title: meal?.title ?? '',
    ingredients: (meal?.ingredients ?? []).join(', '),
    cook_id: meal?.cook_id ?? null,
    favorite: null, // follows the title until someone sets the switch
    editedIngredients: false,
  }));
  const [ids] = useState(() => ({ meal: newId(), favorite: newId() }));
  const { problem, saving, save, clear } = useSave(lists.whyNotSaved);
  const isFavorite = form.favorite ?? Boolean(favoriteNamed(form.title));
  const change = (values) => { setForm((was) => ({ ...was, ...values })); clear(); };

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = form.title.trim();
    save(title ? null : 'Type a dinner or pick a favorite.', async () => {
      const ingredients = splitItems(form.ingredients);
      const favorite = favoriteNamed(title);
      const same = (list) => JSON.stringify(list ?? []) === JSON.stringify(ingredients);
      let saved = true;
      if (isFavorite && !favorite) saved = await lists.add('saved_meals', [{ id: ids.favorite, title, ingredients }]);
      else if (isFavorite && form.editedIngredients && !same(favorite.ingredients)) saved = await lists.change('saved_meals', [favorite], { ingredients });
      else if (!isFavorite && favorite) saved = await lists.remove('saved_meals', [favorite]);
      if (!saved) return false;

      const row = { title, ingredients, cook_id: form.cook_id, planned_on: day.key, day_of_week: day.weekday };
      saved = await (meal
        ? lists.change('meals', [meal], { ...row, on_list: Boolean(meal.on_list) && same(meal.ingredients) })
        : lists.add('meals', [{ id: ids.meal, emoji: '', on_list: false, ...row }]));
      if (saved) onClose();
      return saved;
    });
  };

  return (
    <Dialog label={`Dinner for ${day.name}`} sticky onClose={saving ? undefined : onClose}>
      <h2>{day.name}</h2>
      {meal && <button className="another" onClick={onAnother}>Plan another meal for this day</button>}
      <form onSubmit={handleSubmit} noValidate>
        <label className="field"><span className="field-label">Dinner</span>
          <input type="text" maxLength={80} autoFocus={!meal && lists.saved_meals.length === 0} autoComplete="off" value={form.title} onChange={(e) => change({ title: e.target.value })} />
        </label>
        {lists.saved_meals.length > 0 && (
          <fieldset>
            <legend className="field-label">Family favorites</legend>
            <div className="favorites">
              {lists.saved_meals.map((saved) => (
                <button type="button" key={saved.id} aria-pressed={favoriteNamed(form.title) === saved} onClick={() => change({ title: saved.title, ingredients: (saved.ingredients ?? []).join(', '), favorite: null, editedIngredients: false })}>{saved.title}</button>
              ))}
            </div>
          </fieldset>
        )}
        <label className="field"><span className="field-label">Ingredients, with commas between them (optional)</span>
          <textarea rows={3} value={form.ingredients} onChange={(e) => change({ ingredients: e.target.value, editedIngredients: true })} />
        </label>
        <PeoplePicker label="Who's cooking" none="Not decided" mark="?" members={members} value={form.cook_id} onChange={(cook_id) => change({ cook_id })} />
        <label className="switch">Keep as a family favorite
          <input type="checkbox" role="switch" checked={isFavorite} onChange={(e) => change({ favorite: e.target.checked })} />
        </label>
        {problem && <p className="notice" role="alert">{problem}</p>}
        <footer>
          {meal && <button type="button" className="quiet delete" disabled={saving} onClick={() => onDelete(meal)}>Remove</button>}
          <button type="button" className="quiet" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </footer>
      </form>
    </Dialog>
  );
}
