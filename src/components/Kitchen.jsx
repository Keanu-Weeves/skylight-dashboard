import { useState } from 'react';
import { missingItems, newGroceries, weekMenu } from '../lib/kitchen';
import Face from './Face';
import Groceries from './Groceries';
import Icon from './Icon';
import MealForm from './MealForm';

const items = (count) => `${count} ${count === 1 ? 'item' : 'items'}`;

/** Tonight's dinner, the next six days, and the grocery list beside them. */
export default function Kitchen({ lists, members, now, timeZone, say }) {
  const [part, setPart] = useState('meals'); // which half shows where there's only room for one
  const [form, setForm] = useState(null); // { day, meal }

  const week = weekMenu(lists.meals, now, timeZone);
  const [today, ...later] = week;
  const [tonight, ...alsoTonight] = today.meals;
  const ready = lists.loaded.meals;
  const needs = (meals) => missingItems(meals.filter((meal) => !meal.on_list).map((meal) => meal.ingredients), lists.groceries);
  const cookOf = (meal) => members.find((member) => member.id === meal?.cook_id);

  const shopFor = (meals) => {
    const names = needs(meals);
    const rows = newGroceries(names);
    const wanted = meals.filter((meal) => !meal.on_list && meal.ingredients?.length);
    const work = async () => {
      if (!(await lists.add('groceries', rows))) return false;
      await lists.change('meals', wanted, { on_list: true }); // without this they still count as added while they're on the list
      return true;
    };
    say(work(), `${items(rows.length)} added to groceries`, () => {
      say(Promise.all([lists.remove('groceries', rows), lists.change('meals', wanted, { on_list: false })]).then((saved) => saved.every(Boolean)));
    });
  };

  const remove = (meal) => {
    setForm(null);
    say(lists.remove('meals', [meal]), `${meal.title} removed`, () => say(lists.add('meals', [meal])));
  };

  const cook = cookOf(tonight);
  const tonightNeeds = tonight ? needs([tonight]) : [];
  const weekMeals = week.flatMap((day) => day.meals);
  const weekNeeds = needs(weekMeals);
  const mealRow = (day, meal, i) => (
    <button key={meal?.id ?? day.key} className="menu-row" onClick={() => setForm({ day, meal })}>
      <time dateTime={day.key}>{i === 0 && <>{day.weekday}<b>{day.date}</b></>}</time>
      <strong className={meal ? '' : 'open'}>{meal?.title ?? (ready || lists.status === 'loading' ? 'Plan a dinner' : "Couldn't load")}</strong>
      {meal ? cookOf(meal) && <Face person={cookOf(meal)} /> : <Icon name="plus" />}
    </button>
  );

  return (
    <div className="kitchen" data-part={part}>
      <header className="screen-header">
        <h1>Kitchen</h1>
        <div className="segment parts" role="group" aria-label="Show">
          <button aria-pressed={part === 'meals'} onClick={() => setPart('meals')}>Dinners</button>
          <button aria-pressed={part === 'groceries'} onClick={() => setPart('groceries')}>Groceries</button>
        </div>
      </header>
      <div className="dinners">
        <article className="tonight">
          <header><p>Tonight</p><button className="quiet" onClick={() => setForm({ day: today, meal: tonight })}>{tonight ? 'Change' : 'Plan it'}</button></header>
          <div>
            <h2>{tonight?.title ?? (ready ? 'Nothing planned' : lists.status === 'failed' ? "Couldn't load" : 'Loading…')}</h2>
            {ready && <p>{tonight ? cook && `${cook.name} is cooking` : 'Pick a favorite or type something new.'}</p>}
          </div>
          {tonight?.ingredients?.length > 0 && (
            <footer>
              <p>{tonight.ingredients.join(', ')}</p>
              {tonightNeeds.length > 0
                ? <button className="solid" onClick={() => shopFor([tonight])}>Add {tonightNeeds.length} to groceries</button>
                : <p className="ready">{tonight.on_list ? 'Added to groceries' : 'All on your list'}</p>}
            </footer>
          )}
        </article>
        <div className="menu-week">
          {alsoTonight.map((meal) => (
            <button key={meal.id} className="menu-row" onClick={() => setForm({ day: today, meal })}><time>Also tonight</time><strong>{meal.title}</strong>{cookOf(meal) && <Face person={cookOf(meal)} />}</button>
          ))}
          {later.flatMap((day) => (day.meals.length ? day.meals : [undefined]).map((meal, i) => mealRow(day, meal, i)))}
        </div>
        {weekNeeds.length > tonightNeeds.length && (
          <button className="week-shop" onClick={() => shopFor(weekMeals)}><Icon name="plus" />Add {items(weekNeeds.length)} for the week to groceries</button>
        )}
      </div>
      <Groceries lists={lists} say={say} />
      {form && <MealForm key={form.meal?.id ?? 'new'} {...form} members={members} lists={lists} onDelete={remove} onAnother={() => setForm({ day: form.day })} onClose={() => setForm(null)} />}
    </div>
  );
}
