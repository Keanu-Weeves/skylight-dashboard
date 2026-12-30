const people = (members) => {
  const names = new Map(members.map(({ id, name }) => [id, name]));
  return (id) => names.get(id) ?? null;
};

/** A family's lists as one file: people by name instead of by number, and nothing about the account. */
export function exportFile({ hub, members, tasks, task_history, meals, saved_meals, groceries }, now) {
  const nameOf = people(members);
  const data = {
    app: 'HearthOS',
    exported_at: now.toISOString(),
    family: { name: hub.family_name, town: hub.weather_location || null, week_starts_on: hub.week_starts_on === 1 ? 'Monday' : 'Sunday' },
    people: members.map(({ name }) => name),
    tasks: tasks.map((t) => ({ title: t.title, person: nameOf(t.assigned_to), repeats: t.frequency, on_days: t.repeat_days ?? null, due_on: t.due_on ?? null, done: Boolean(t.is_completed), last_done_at: t.completed_at ?? null })),
    finished_tasks: task_history.map((t) => ({ title: t.title, person: nameOf(t.assigned_to), done_at: t.completed_at })),
    meals: meals.map((m) => ({ title: m.title, date: m.planned_on ?? null, cook: nameOf(m.cook_id), ingredients: m.ingredients ?? [] })),
    favorite_meals: saved_meals.map((m) => ({ title: m.title, ingredients: m.ingredients ?? [] })),
    groceries: groceries.map((g) => ({ item: g.item_name, aisle: g.category ?? null, in_cart: Boolean(g.is_checked) })),
  };
  const family = (hub.family_name ?? '').normalize('NFKD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').toLowerCase();
  return { name: `${['hearthos', family, now.toISOString().slice(0, 10)].filter(Boolean).join('-')}.json`, text: `${JSON.stringify(data, null, 2)}\n` };
}
