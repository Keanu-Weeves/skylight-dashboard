import { useState, useEffect, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { isDone } from '../lib/routines';
import Dialog from './Dialog';
import Face from './Face';
import Icon from './Icon';
import './TaskView.css';

const FREQUENCIES = [['one-off', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
const PLATE = '🍽️'; // the stand-in older versions saved when no emoji was picked

const NOT_SAVED = "That change didn't save, so it was undone. Check your connection and try again.";

/** The Tasks screen, or the Kitchen screen with its meals and groceries. */
export default function TaskView({ section, hubData, hubMembers = [], currentTime, timeZone }) {
  const [activeTab, setActiveTab] = useState('meals'); // the part of Kitchen that's showing
  
  // --- REAL-TIME DATA STATES ---
  const [tasks, setTasks] = useState([]);
  const [meals, setMeals] = useState([]);
  const [groceries, setGroceries] = useState([]);
  
  // --- UI & FILTER STATES ---
  const [selectedAssignee, setSelectedAssignee] = useState('all');
  const [activeModal, setActiveModal] = useState(null); // 'task', 'meal', 'grocery', or null
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState(null); // { section, text } of a change that didn't save
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0); // going up loads the lists again
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice

  // --- FORM STATES ---
  const [newTask, setNewTask] = useState({ title: '', frequency: 'one-off', assigned_to: null });
  const [newMeal, setNewMeal] = useState({ title: '', day_of_week: 'Mon', emoji: '' });
  const [newGrocery, setNewGrocery] = useState({ item_name: '', category: 'Produce' });

  const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const GROCERY_CATEGORIES = ['Produce', 'Dairy & Fridge', 'Meat', 'Pantry', 'Household', 'Other'];

  // --- MASTER FETCH & REAL-TIME SUBSCRIPTION ---
  useEffect(() => {
    if (!hubData?.id) return;

    const fetchAllData = async () => {
      const [tasksRes, mealsRes, groceriesRes] = await Promise.all([
        supabase.from('tasks').select('*').eq('hub_id', hubData.id).order('created_at', { ascending: false }),
        supabase.from('meals').select('*').eq('hub_id', hubData.id),
        supabase.from('groceries').select('*').eq('hub_id', hubData.id).order('created_at', { ascending: false })
      ]);
      
      if (tasksRes.data) setTasks(tasksRes.data);
      if (mealsRes.data) setMeals(mealsRes.data);
      if (groceriesRes.data) setGroceries(groceriesRes.data);
      setLoadFailed(Boolean(tasksRes.error || mealsRes.error || groceriesRes.error));
    };

    fetchAllData();

    // Subscribe to all changes in the hub. Supabase can't filter DELETE events, so those
    // arrive for every hub this user can see and are matched by id.
    const hubChannel = supabase
      .channel('hub_updates')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks', filter: `hub_id=eq.${hubData.id}` }, (payload) => setTasks(p => [payload.new, ...p]))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `hub_id=eq.${hubData.id}` }, (payload) => setTasks(p => p.map(t => t.id === payload.new.id ? payload.new : t)))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'tasks' }, (payload) => setTasks(p => p.filter(t => t.id !== payload.old.id)))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'meals', filter: `hub_id=eq.${hubData.id}` }, (payload) => setMeals(p => [...p, payload.new]))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'meals', filter: `hub_id=eq.${hubData.id}` }, (payload) => setMeals(p => p.map(m => m.id === payload.new.id ? payload.new : m)))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'meals' }, (payload) => setMeals(p => p.filter(m => m.id !== payload.old.id)))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'groceries', filter: `hub_id=eq.${hubData.id}` }, (payload) => setGroceries(p => [payload.new, ...p]))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groceries', filter: `hub_id=eq.${hubData.id}` }, (payload) => setGroceries(p => p.map(g => g.id === payload.new.id ? payload.new : g)))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'groceries' }, (payload) => setGroceries(p => p.filter(g => g.id !== payload.old.id)))
      .subscribe();

    return () => supabase.removeChannel(hubChannel);
  }, [hubData, attempt]);

  // --- UNIVERSAL CRUD HANDLERS ---
  const toggleStatus = async (table, id, currentStatus, stateSetter) => {
    const column = table === 'tasks' ? 'is_completed' : 'is_checked';
    const show = (status) => stateSetter(prev => prev.map(item => item.id === id
      // The database records the real time; this one is for the screen until that arrives
      ? { ...item, [column]: status, ...(table === 'tasks' && { completed_at: status ? new Date().toISOString() : null }) }
      : item));
    setNotice(null);
    show(!currentStatus); // Optimistic UI
    const { error } = await supabase.from(table).update({ [column]: !currentStatus }).eq('id', id);
    if (error) {
      show(currentStatus);
      setNotice({ section, text: NOT_SAVED });
    }
  };

  // Puts items back after a failed delete, skipping any that are already on screen
  const restoreItems = (stateSetter, removed) =>
    stateSetter(prev => [...prev, ...removed.filter(r => !prev.some(item => item.id === r.id))]);

  const deleteItem = async (table, item, stateSetter) => {
    setNotice(null);
    stateSetter(prev => prev.filter(i => i.id !== item.id));
    const { error } = await supabase.from(table).delete().eq('id', item.id);
    if (error) {
      restoreItems(stateSetter, [item]);
      setNotice({ section, text: NOT_SAVED });
    }
  };

  const clearCheckedGroceries = async () => {
    const checked = groceries.filter(g => g.is_checked);
    if (checked.length === 0) return;
    const checkedIds = checked.map(g => g.id);
    setNotice(null);
    setGroceries(prev => prev.filter(g => !checkedIds.includes(g.id)));
    const { error } = await supabase.from('groceries').delete().in('id', checkedIds);
    if (error) {
      restoreItems(setGroceries, checked);
      setNotice({ section, text: NOT_SAVED });
    }
  };

  const openTab = (name) => {
    setNotice(null);
    setActiveTab(name);
  };

  // --- CREATION SUBMIT HANDLERS ---
  const openModal = (name) => {
    setSaveError('');
    setActiveModal(name);
  };

  // Returns true once the row is saved. On failure the form stays open with what was typed.
  const saveRow = async (table, row) => {
    if (savingRef.current) return false;
    setSaveError('');
    if (!hubData?.id) {
      setSaveError('Your family hub is still loading. Try again in a moment.');
      return false;
    }
    savingRef.current = true;
    setSaving(true);
    const { error } = await supabase.from(table).insert([{ ...row, hub_id: hubData.id }]);
    savingRef.current = false;
    setSaving(false);
    if (error) {
      console.error(`Supabase Error (${table}):`, error.message, error.details);
      setSaveError("That didn't save. Check your connection and try again.");
      return false;
    }
    return true;
  };

  const submitTask = async (e) => {
    e.preventDefault();
    if (!newTask.title.trim()) return;
    if (!(await saveRow('tasks', newTask))) return;
    setNewTask({ title: '', frequency: 'one-off', assigned_to: null });
    setActiveModal(null);
  };

  const submitMeal = async (e) => {
    e.preventDefault();
    if (!newMeal.title.trim()) return;
    if (!(await saveRow('meals', newMeal))) return;
    setNewMeal({ title: '', day_of_week: 'Mon', emoji: '' });
    setActiveModal(null);
  };

  const submitGrocery = async (e) => {
    e.preventDefault();
    if (!newGrocery.item_name.trim()) return;
    if (!(await saveRow('groceries', newGrocery))) return;
    setNewGrocery({ item_name: '', category: 'Produce' });
    setActiveModal(null);
  };

  // --- DATA PROCESSING ---
  // Tasks Filtering
  const visibleTasks = tasks.filter(t => selectedAssignee === 'all' || t.assigned_to === selectedAssignee);
  const tasksByFreq = {
    'one-off': visibleTasks.filter(t => t.frequency === 'one-off'),
    'daily': visibleTasks.filter(t => t.frequency === 'daily'),
    'weekly': visibleTasks.filter(t => t.frequency === 'weekly'),
    'monthly': visibleTasks.filter(t => t.frequency === 'monthly'),
  };

  // Groceries Grouping
  const groceriesByCategory = groceries.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});

  // --- RENDER HELPERS ---
  const renderTaskList = (title, taskList, emptyMsg) => (
    <section className="panel">
      <h3>{title}</h3>
      {taskList.length === 0 && <p className="empty">{emptyMsg}</p>}
      {taskList.map(task => {
        const assignee = hubMembers.find(m => m.id === task.assigned_to);
        const done = isDone(task, currentTime, timeZone);
        return (
          <CheckRow key={task.id} label={task.title} done={done} onToggle={() => toggleStatus('tasks', task.id, done, setTasks)} onDelete={() => deleteItem('tasks', task, setTasks)}>
            {assignee && <Face person={assignee} />}
          </CheckRow>
        );
      })}
    </section>
  );

  const renderTasks = () => (
    <>
      <header className="screen-header">
        <h1>Tasks</h1>
        <button className="solid" onClick={() => openModal('task')}>Add a task</button>
      </header>
      <div className="task-filter" role="group" aria-label="Whose tasks">
        <button aria-pressed={selectedAssignee === 'all'} onClick={() => setSelectedAssignee('all')}><Face />Everyone</button>
        {hubMembers.map(member => (
          <button key={member.id} aria-pressed={selectedAssignee === member.id} onClick={() => setSelectedAssignee(member.id)}><Face person={member} />{member.name}</button>
        ))}
      </div>
      <div className="panels two">
        {renderTaskList('To do once', tasksByFreq['one-off'], 'Nothing to do right now')}
        {renderTaskList('Every day', tasksByFreq['daily'], 'No daily routines yet')}
        {renderTaskList('Every week', tasksByFreq['weekly'], 'No weekly chores yet')}
        {renderTaskList('Every month', tasksByFreq['monthly'], 'No monthly tasks yet')}
      </div>
    </>
  );

  const renderKitchen = () => (
    <>
      <header className="screen-header">
        <h1>Kitchen</h1>
        <div className="segment" role="group" aria-label="Show">
          <button aria-pressed={activeTab === 'meals'} onClick={() => openTab('meals')}>Meals</button>
          <button aria-pressed={activeTab === 'groceries'} onClick={() => openTab('groceries')}>Groceries</button>
        </div>
        {activeTab === 'groceries' && groceries.some(g => g.is_checked) && <button className="quiet" onClick={clearCheckedGroceries}>Clear checked</button>}
        {activeTab === 'meals'
          ? <button className="solid" onClick={() => openModal('meal')}>Plan a meal</button>
          : <button className="solid" onClick={() => openModal('grocery')}>Add an item</button>}
      </header>
      {activeTab === 'meals' ? (
        <div className="week-menu">
          {DAYS_OF_WEEK.map(day => {
            const dayMeals = meals.filter(m => m.day_of_week === day);
            return (
              <section key={day} className="panel">
                <h3>{day}</h3>
                {dayMeals.length === 0 && <p className="empty">Nothing planned</p>}
                {dayMeals.map(meal => (
                  <div key={meal.id} className="meal">
                    <span>{meal.title}</span>
                    {meal.emoji && meal.emoji !== PLATE && <span aria-hidden="true">{meal.emoji}</span>}
                    <button className="round remove" aria-label={`Remove ${meal.title}`} onClick={() => deleteItem('meals', meal, setMeals)}><Icon name="close" /></button>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="panels">
          {groceries.length === 0 && <p className="empty">Your grocery list is empty</p>}
          {Object.entries(groceriesByCategory).map(([category, items]) => (
            <section key={category} className="panel">
              <h3>{category}</h3>
              {items.map(item => (
                <CheckRow key={item.id} label={item.item_name} done={item.is_checked} onToggle={() => toggleStatus('groceries', item.id, item.is_checked, setGroceries)} onDelete={() => deleteItem('groceries', item, setGroceries)} />
              ))}
            </section>
          ))}
        </div>
      )}
    </>
  );

  const renderFormEnd = (label) => (
    <>
      {saveError && <p className="notice" role="alert">{saveError}</p>}
      <footer>
        <button type="button" className="quiet" onClick={() => setActiveModal(null)}>Cancel</button>
        <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : label}</button>
      </footer>
    </>
  );

  return (
    <div key={section} className="lists-screen">
      {loadFailed && (
        <p className="notice" role="alert">
          Some of your lists couldn't load. <button onClick={() => setAttempt(n => n + 1)}>Try again</button>
        </p>
      )}
      {notice?.section === section && <p className="notice" role="alert">{notice.text}</p>}
      {section === 'kitchen' ? renderKitchen() : renderTasks()}

      {activeModal === 'task' && (
        <Dialog label="Add a task" onClose={() => setActiveModal(null)}>
          <h2>Add a task</h2>
          <form onSubmit={submitTask}>
            <label className="field"><span className="field-label">What</span>
              <input type="text" value={newTask.title} onChange={e => setNewTask({ ...newTask, title: e.target.value })} autoFocus autoComplete="off" />
            </label>
            <fieldset>
              <legend className="field-label">How often</legend>
              <div className="segment">
                {FREQUENCIES.map(([id, label]) => (
                  <button type="button" key={id} aria-pressed={newTask.frequency === id} onClick={() => setNewTask({ ...newTask, frequency: id })}>{label}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="field-label">Who</legend>
              <div className="people">
                {hubMembers.map(member => (
                  <button type="button" key={member.id} aria-pressed={newTask.assigned_to === member.id} aria-label={member.name} onClick={() => setNewTask({ ...newTask, assigned_to: member.id })}><Face person={member} /></button>
                ))}
                <button type="button" aria-pressed={newTask.assigned_to === null} aria-label="Anyone" onClick={() => setNewTask({ ...newTask, assigned_to: null })}><Face /></button>
              </div>
              {hubMembers.length === 0 && <p className="hint">Add your family in Settings to assign tasks.</p>}
            </fieldset>
            {renderFormEnd('Save task')}
          </form>
        </Dialog>
      )}

      {activeModal === 'meal' && (
        <Dialog label="Plan a meal" onClose={() => setActiveModal(null)}>
          <h2>Plan a meal</h2>
          <form onSubmit={submitMeal}>
            <label className="field"><span className="field-label">What</span>
              <input type="text" value={newMeal.title} onChange={e => setNewMeal({ ...newMeal, title: e.target.value })} autoFocus autoComplete="off" />
            </label>
            <div className="field-row">
              <label className="field"><span className="field-label">Day</span>
                <select value={newMeal.day_of_week} onChange={e => setNewMeal({ ...newMeal, day_of_week: e.target.value })}>
                  {DAYS_OF_WEEK.map(day => <option key={day} value={day}>{day}</option>)}
                </select>
              </label>
              <label className="field"><span className="field-label">Emoji (optional)</span>
                <input type="text" value={newMeal.emoji} onChange={e => setNewMeal({ ...newMeal, emoji: e.target.value })} />
              </label>
            </div>
            {renderFormEnd('Save meal')}
          </form>
        </Dialog>
      )}

      {activeModal === 'grocery' && (
        <Dialog label="Add to groceries" onClose={() => setActiveModal(null)}>
          <h2>Add to groceries</h2>
          <form onSubmit={submitGrocery}>
            <label className="field"><span className="field-label">What</span>
              <input type="text" value={newGrocery.item_name} onChange={e => setNewGrocery({ ...newGrocery, item_name: e.target.value })} autoFocus autoComplete="off" />
            </label>
            <label className="field"><span className="field-label">Category</span>
              <select value={newGrocery.category} onChange={e => setNewGrocery({ ...newGrocery, category: e.target.value })}>
                {GROCERY_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </label>
            {renderFormEnd('Add item')}
          </form>
        </Dialog>
      )}
    </div>
  );
}

function CheckRow({ label, done, onToggle, onDelete, children }) {
  return (
    <div className="check-row">
      <button className="check" role="checkbox" aria-checked={Boolean(done)} onClick={onToggle}>
        <i><Icon name="check" /></i><span>{label}</span>
      </button>
      {children}
      <button className="round remove" aria-label={`Remove ${label}`} onClick={onDelete}><Icon name="close" /></button>
    </div>
  );
}
