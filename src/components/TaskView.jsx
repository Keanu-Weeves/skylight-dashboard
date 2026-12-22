import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../supabaseClient';
import './TaskView.css';

// First letter of the name, or the chosen avatar if the name is blank
const badgeText = (member) => member.name?.trim().charAt(0).toUpperCase() || member.avatar;

export default function TaskView({ hubData, hubMembers = [] }) {
  const [activeTab, setActiveTab] = useState('chores');
  
  // --- REAL-TIME DATA STATES ---
  const [tasks, setTasks] = useState([]);
  const [meals, setMeals] = useState([]);
  const [groceries, setGroceries] = useState([]);
  
  // --- UI & FILTER STATES ---
  const [selectedAssignee, setSelectedAssignee] = useState('all');
  const [activeModal, setActiveModal] = useState(null); // 'task', 'meal', 'grocery', or null
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice

  // --- FORM STATES ---
  const [newTask, setNewTask] = useState({ title: '', frequency: 'one-off', assigned_to: null });
  const [newMeal, setNewMeal] = useState({ title: '', day_of_week: 'Mon', emoji: '🍽️' });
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
  }, [hubData]);

  // --- UNIVERSAL CRUD HANDLERS ---
  const toggleStatus = async (table, id, currentStatus, stateSetter) => {
    const column = table === 'tasks' ? 'is_completed' : 'is_checked';
    // Optimistic UI
    stateSetter(prev => prev.map(item => item.id === id ? { ...item, [column]: !currentStatus } : item));
    const { error } = await supabase.from(table).update({ [column]: !currentStatus }).eq('id', id);
    if (error) stateSetter(prev => prev.map(item => item.id === id ? { ...item, [column]: currentStatus } : item));
  };

  // Puts items back after a failed delete, skipping any that are already on screen
  const restoreItems = (stateSetter, removed) =>
    stateSetter(prev => [...prev, ...removed.filter(r => !prev.some(item => item.id === r.id))]);

  const deleteItem = async (table, item, stateSetter) => {
    stateSetter(prev => prev.filter(i => i.id !== item.id));
    const { error } = await supabase.from(table).delete().eq('id', item.id);
    if (error) restoreItems(stateSetter, [item]);
  };

  const clearCheckedGroceries = async () => {
    const checked = groceries.filter(g => g.is_checked);
    if (checked.length === 0) return;
    const checkedIds = checked.map(g => g.id);
    setGroceries(prev => prev.filter(g => !checkedIds.includes(g.id)));
    const { error } = await supabase.from('groceries').delete().in('id', checkedIds);
    if (error) restoreItems(setGroceries, checked);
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
    setNewMeal({ title: '', day_of_week: 'Mon', emoji: '🍽️' });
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

  // --- 5. RENDER HELPERS ---
  const renderTaskList = (taskList, emptyMsg) => {
    if (taskList.length === 0) return <p className="empty-state">{emptyMsg}</p>;
    return taskList.map(task => {
      const assignee = hubMembers.find(m => m.id === task.assigned_to);
      return (
        <label key={task.id} className={`glass-checkbox-item ${task.is_completed ? 'checked' : ''}`}>
          <input type="checkbox" checked={task.is_completed} onChange={() => toggleStatus('tasks', task.id, task.is_completed, setTasks)} />
          <span className="custom-checkbox"></span>
          <span className="task-text">{task.title}</span>
          {assignee && <span className="avatar-badge" style={{ backgroundColor: assignee.color }}>{badgeText(assignee)}</span>}
          <button className="delete-item-btn" onClick={(e) => { e.preventDefault(); deleteItem('tasks', task, setTasks); }}>×</button>
        </label>
      );
    });
  };

  // --- MAIN RENDER ---
  const renderContent = () => {
    switch (activeTab) {
      case 'chores':
        return (
          <div className="glass-tab-content fade-in">
            <div className="glass-header">
              <div className="header-titles">
                <h2>Household Tasks</h2>
                <p>Manage one-offs and routines</p>
              </div>
              <button className="btn-glass" onClick={() => openModal('task')}>+ New Task</button>
            </div>

            <div className="avatar-filter-row">
              <button className={`filter-btn ${selectedAssignee === 'all' ? 'active' : ''}`} onClick={() => setSelectedAssignee('all')}>
                All Family
              </button>
              {hubMembers.map(member => (
                <button key={member.id} className={`filter-btn ${selectedAssignee === member.id ? 'active' : ''}`} onClick={() => setSelectedAssignee(member.id)}>
                  <span className="avatar-badge mini" style={{ backgroundColor: member.color }}>{badgeText(member)}</span>
                  {member.name}
                </button>
              ))}
            </div>
            
            <div className="chores-split-view">
              <div className="task-column">
                <div className="glass-panel" style={{ marginBottom: '2rem' }}>
                  <h3>Action Items</h3>
                  <div className="glass-list">{renderTaskList(tasksByFreq['one-off'], "No action items right now!")}</div>
                </div>
                <div className="glass-panel">
                  <h3>Monthly Maintenance</h3>
                  <div className="glass-list">{renderTaskList(tasksByFreq['monthly'], "No monthly tasks set.")}</div>
                </div>
              </div>

              <div className="task-column">
                <div className="glass-panel" style={{ marginBottom: '2rem' }}>
                  <h3>Daily Routines</h3>
                  <div className="glass-list">{renderTaskList(tasksByFreq['daily'], "No daily routines set.")}</div>
                </div>
                <div className="glass-panel">
                  <h3>Weekly Chores</h3>
                  <div className="glass-list">{renderTaskList(tasksByFreq['weekly'], "No weekly chores set.")}</div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'meals':
        return (
          <div className="glass-tab-content fade-in">
            <div className="glass-header">
              <div className="header-titles">
                <h2>Weekly Menu</h2>
                <p>Swipe to see upcoming meals</p>
              </div>
              <button className="btn-glass" onClick={() => openModal('meal')}>+ Plan Meal</button>
            </div>
            
            <div className="meal-scroller">
              {DAYS_OF_WEEK.map(day => {
                const dayMeals = meals.filter(m => m.day_of_week === day);
                return (
                  <div key={day} className="glass-panel meal-card">
                    <div className="meal-day">{day}</div>
                    {dayMeals.length > 0 ? dayMeals.map(meal => (
                      <div key={meal.id} className="meal-item relative">
                        <div className="meal-icon">{meal.emoji || '🍽️'}</div>
                        <div className="meal-name">{meal.title}</div>
                        <button className="delete-item-btn meal-delete" onClick={() => deleteItem('meals', meal, setMeals)}>×</button>
                      </div>
                    )) : (
                      <div className="meal-empty">
                        <div className="meal-icon" style={{ opacity: 0.2 }}>🍽️</div>
                        <div className="meal-name" style={{ color: '#aaa', fontSize: '0.9rem' }}>Unplanned</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'groceries':
        return (
          <div className="glass-tab-content fade-in">
            <div className="glass-header">
              <div className="header-titles">
                <h2>Grocery List</h2>
                <p>Syncs in real-time to your phone</p>
              </div>
              <div className="header-actions">
                <button className="btn-glass-ghost" onClick={clearCheckedGroceries}>Clear Checked</button>
                <button className="btn-glass" onClick={() => openModal('grocery')}>+ Add Item</button>
              </div>
            </div>
            
            <div className="grocery-layout">
              <div className="grocery-categories">
                {Object.keys(groceriesByCategory).length === 0 ? (
                  <p className="empty-state">Your grocery list is empty. Time to restock!</p>
                ) : (
                  Object.entries(groceriesByCategory).map(([category, items]) => (
                    <div key={category} className="glass-panel category-block">
                      <h3 className="category-title">{category}</h3>
                      <div className="glass-list">
                        {items.map(item => (
                          <label key={item.id} className={`glass-checkbox-item ${item.is_checked ? 'checked' : ''}`}>
                            <input type="checkbox" checked={item.is_checked} onChange={() => toggleStatus('groceries', item.id, item.is_checked, setGroceries)} />
                            <span className="custom-checkbox"></span>
                            <span className="task-text">{item.item_name}</span>
                            <button className="delete-item-btn" onClick={(e) => { e.preventDefault(); deleteItem('groceries', item, setGroceries); }}>×</button>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="grocery-qr-sidebar">
                <div className="glass-panel qr-box">
                  <div className="qr-placeholder">
                    <div className="mock-qr-pattern"></div>
                  </div>
                  <h4>Take it to go</h4>
                  <p>Scan to open this list on your mobile device.</p>
                </div>
              </div>
            </div>
          </div>
        );

      case 'recalls':
        // FDA Feed remains a visual mock until wired to an external API
        return (
          <div className="glass-tab-content fade-in">
            <div className="glass-header">
              <div className="header-titles">
                <h2>Active Recalls</h2>
                <p className="live-status"><span className="pulse-dot"></span> Live FDA Feed</p>
              </div>
            </div>
            
            <div className="recall-feed">
              <div className="glass-panel recall-alert severity-high">
                <div className="alert-icon">⚠️</div>
                <div className="alert-content">
                  <strong>Class I Recall: Organic Romaine Lettuce</strong>
                  <p>Potential E. Coli contamination. Discard immediately.</p>
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="glass-task-container relative">
      <nav className="glass-sidebar">
        <div className="sidebar-logo calligraphy-e">H</div>
        <div className="nav-items">
          <button className={`glass-nav-btn ${activeTab === 'chores' ? 'active' : ''}`} onClick={() => setActiveTab('chores')}>🧹 Tasks</button>
          <button className={`glass-nav-btn ${activeTab === 'meals' ? 'active' : ''}`} onClick={() => setActiveTab('meals')}>🍽️ Meals</button>
          <button className={`glass-nav-btn ${activeTab === 'groceries' ? 'active' : ''}`} onClick={() => setActiveTab('groceries')}>🛒 Groceries</button>
          <button className={`glass-nav-btn ${activeTab === 'recalls' ? 'active' : ''}`} onClick={() => setActiveTab('recalls')}>⚠️ Recalls</button>
        </div>
      </nav>

      <main className="glass-main-area">
        {renderContent()}
      </main>

      {/* --- UNIVERSAL MODAL OVERLAY --- */}
      {activeModal && (
        <div className="glass-modal-overlay fade-in">
          <div className="glass-modal">
            {saveError && <p role="alert" style={{ color: '#b91c1c', marginBottom: '1rem' }}>{saveError}</p>}
            
            {/* TASK FORM */}
            {activeModal === 'task' && (
              <>
                <h3>Create New Task</h3>
                <form onSubmit={submitTask}>
                  <input type="text" className="glass-input" placeholder="What needs to get done?" value={newTask.title} onChange={e => setNewTask({ ...newTask, title: e.target.value })} autoFocus />
                  
                  <div className="modal-section">
                    <label>Frequency</label>
                    <div className="pill-group">
                      {['one-off', 'daily', 'weekly', 'monthly'].map(freq => (
                        <button type="button" key={freq} className={`pill-btn ${newTask.frequency === freq ? 'active' : ''}`} onClick={() => setNewTask({ ...newTask, frequency: freq })}>
                          {freq.charAt(0).toUpperCase() + freq.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="modal-section">
                    <label>Assign To</label>
                    <div className="avatar-options">
                      <div className={`avatar-choice ${newTask.assigned_to === null ? 'selected' : ''}`} onClick={() => setNewTask({ ...newTask, assigned_to: null })} style={{ background: 'rgba(0,0,0,0.1)' }}>🤷</div>
                      {hubMembers.map(member => (
                        <div key={member.id} className={`avatar-choice ${newTask.assigned_to === member.id ? 'selected' : ''}`} onClick={() => setNewTask({ ...newTask, assigned_to: member.id })} style={{ backgroundColor: member.color }}>{badgeText(member)}</div>
                      ))}
                    </div>
                    {hubMembers.length === 0 && <p className="empty-state">Add family members in Settings to assign tasks.</p>}
                  </div>

                  <div className="modal-actions">
                    <button type="button" className="btn-glass-ghost" onClick={() => setActiveModal(null)}>Cancel</button>
                    <button type="submit" className="btn-glass" disabled={saving}>Save Task</button>
                  </div>
                </form>
              </>
            )}

            {/* MEAL FORM */}
            {activeModal === 'meal' && (
              <>
                <h3>Plan a Meal</h3>
                <form onSubmit={submitMeal}>
                  <input type="text" className="glass-input" placeholder="E.g., Taco Night" value={newMeal.title} onChange={e => setNewMeal({ ...newMeal, title: e.target.value })} autoFocus />
                  
                  <div className="modal-section" style={{ display: 'flex', gap: '1rem' }}>
                    <div style={{ flex: 1 }}>
                      <label>Day of Week</label>
                      <select className="glass-input" value={newMeal.day_of_week} onChange={e => setNewMeal({ ...newMeal, day_of_week: e.target.value })}>
                        {DAYS_OF_WEEK.map(day => <option key={day} value={day}>{day}</option>)}
                      </select>
                    </div>
                    <div style={{ width: '80px' }}>
                      <label>Emoji</label>
                      <input type="text" className="glass-input" style={{ textAlign: 'center' }} value={newMeal.emoji} onChange={e => setNewMeal({ ...newMeal, emoji: e.target.value })} />
                    </div>
                  </div>

                  <div className="modal-actions">
                    <button type="button" className="btn-glass-ghost" onClick={() => setActiveModal(null)}>Cancel</button>
                    <button type="submit" className="btn-glass" disabled={saving}>Save Meal</button>
                  </div>
                </form>
              </>
            )}

            {/* GROCERY FORM */}
            {activeModal === 'grocery' && (
              <>
                <h3>Add Grocery Item</h3>
                <form onSubmit={submitGrocery}>
                  <input type="text" className="glass-input" placeholder="E.g., Honeycrisp Apples" value={newGrocery.item_name} onChange={e => setNewGrocery({ ...newGrocery, item_name: e.target.value })} autoFocus />
                  
                  <div className="modal-section">
                    <label>Category</label>
                    <select className="glass-input" value={newGrocery.category} onChange={e => setNewGrocery({ ...newGrocery, category: e.target.value })}>
                      {GROCERY_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                  </div>

                  <div className="modal-actions">
                    <button type="button" className="btn-glass-ghost" onClick={() => setActiveModal(null)}>Cancel</button>
                    <button type="submit" className="btn-glass" disabled={saving}>Add Item</button>
                  </div>
                </form>
              </>
            )}

          </div>
        </div>
      )}
    </div>
  );
}