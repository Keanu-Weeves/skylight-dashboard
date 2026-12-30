import { useState } from 'react';
import { AISLES, groceriesByAisle, newGroceries, sortNewItems, splitItems } from '../lib/kitchen';
import { useSave } from '../lib/useSave';
import CheckRow from './CheckRow';
import Dialog from './Dialog';
import Icon from './Icon';

/** The grocery list by aisle. The cart keeps its own place at the bottom, so a long list can't hide it. */
export default function Groceries({ lists, say }) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(null);
  const { aisles, cart } = groceriesByAisle(lists.groceries);
  const left = lists.groceries.length - cart.length;
  const ready = lists.loaded.groceries;

  const handleAdd = async (e) => {
    e.preventDefault();
    const names = splitItems(text);
    setText('');
    if (names.length === 0) return;
    const { add, back, already } = sortNewItems(names, lists.groceries);
    const rows = newGroceries(add);
    const count = rows.length + back.length;
    if (count === 0) {
      say(true, already.length === 1 ? `${already[0].item_name} is already on the list` : 'Those are already on the list');
      return;
    }
    const all = (work) => Promise.all(work).then((saved) => saved.every(Boolean));
    const message = count > 1 ? `${count} items added` : rows.length ? `${rows[0].item_name} added to ${rows[0].category}` : `${back[0].item_name} is back on the list`;
    const work = [];
    if (rows.length) work.push(lists.add('groceries', rows));
    if (back.length) work.push(lists.change('groceries', back, { is_checked: false }));
    const saved = await say(all(work), message, () => {
      const undo = [];
      if (rows.length) undo.push(lists.remove('groceries', rows));
      if (back.length) undo.push(lists.change('groceries', back, { is_checked: true }));
      say(all(undo));
    });
    if (!saved) setText((now) => now || text); // nobody should have to type it all again
  };

  const remove = (rows, message) => {
    setEditing(null);
    say(lists.remove('groceries', rows), message, () => say(lists.add('groceries', rows)));
  };

  const row = (item) => (
    <CheckRow key={item.id} label={item.item_name} done={Boolean(item.is_checked)} onToggle={() => say(lists.change('groceries', [item], { is_checked: !item.is_checked }))} onEdit={() => setEditing(item)} />
  );

  return (
    <section className="shop" aria-label="Groceries">
      <header><h2>Groceries</h2><p>{!ready ? (lists.status === 'failed' ? "Couldn't load" : 'Loading…') : left ? `${left} to buy` : 'Nothing to buy'}</p></header>
      <form className="quick-add" onSubmit={handleAdd}>
        <input type="text" className="input" aria-label="Add groceries" placeholder="Add milk, apples, dish soap" autoComplete="off" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="round" aria-label="Add to the list"><Icon name="plus" /></button>
      </form>
      <div className="aisles">
        <div className="aisle-columns">
          {aisles.map(({ name, items }) => <section key={name}><h3>{name}</h3>{items.map(row)}</section>)}
        </div>
      </div>
      {cart.length > 0 && (
        <section className="cart" aria-label="In the cart">
          <header><h3>{cart.length} in the cart</h3><button onClick={() => remove(cart, `${cart.length} cleared`)}>Clear</button></header>
          <div>{cart.map(row)}</div>
        </section>
      )}
      {editing && <GroceryForm item={editing} lists={lists} onDelete={() => remove([editing], `${editing.item_name} removed`)} onClose={() => setEditing(null)} />}
    </section>
  );
}

function GroceryForm({ item, lists, onDelete, onClose }) {
  const [form, setForm] = useState({ item_name: item.item_name, category: item.category || 'Other' });
  const { problem, saving, save, clear } = useSave(lists.whyNotSaved);
  const change = (values) => { setForm((was) => ({ ...was, ...values })); clear(); };

  const handleSubmit = (e) => {
    e.preventDefault();
    const item_name = form.item_name.trim();
    save(item_name ? null : 'The item needs a name.', async () => {
      const saved = await lists.change('groceries', [item], { item_name, category: form.category });
      if (saved) onClose();
      return saved;
    });
  };

  return (
    <Dialog label="Change item" sticky onClose={saving ? undefined : onClose}>
      <h2>Change item</h2>
      <form onSubmit={handleSubmit} noValidate>
        <label className="field"><span className="field-label">What</span>
          <input type="text" maxLength={100} autoComplete="off" value={form.item_name} onChange={(e) => change({ item_name: e.target.value })} />
        </label>
        <label className="field"><span className="field-label">Aisle</span>
          <select value={form.category} onChange={(e) => change({ category: e.target.value })}>
            {[...new Set([...AISLES, form.category])].map((aisle) => <option key={aisle}>{aisle}</option>)}
          </select>
        </label>
        {problem && <p className="notice" role="alert">{problem}</p>}
        <footer>
          <button type="button" className="quiet delete" disabled={saving} onClick={onDelete}>Remove</button>
          <button type="button" className="quiet" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </footer>
      </form>
    </Dialog>
  );
}
