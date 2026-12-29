import { useState, useEffect, useRef } from 'react';
import { newId } from '../lib/newId';
import { fetchHub, saveHub } from '../services/hubService';
import { signOut } from '../services/googleAuth';
import './SettingsModal.css';

// The id is chosen here so that saving twice can't add someone twice
const newMember = (color) => ({ id: newId(), name: '', avatar: '👤', color, is_new: true });

export default function SettingsModal({ session, isOnboarding, onClose, onComplete }) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false); // set at once, so a double tap can't save twice
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0); // going up loads the settings again
    const [saveError, setSaveError] = useState('');
    const [removedIds, setRemovedIds] = useState([]);

    //Form state
    const [familyName, setFamilyName] = useState('');
    const [location, setLocation] = useState('Atlanta, GA');
    const [members, setMembers] = useState(() => [newMember('#4a82a6')]);

    useEffect(() => {
        let active = true;
        fetchHub(session.user.id).then(({ hub, members }) => {
            if (!active) return;
            if (hub) {
                setFamilyName(hub.family_name);
                setLocation(hub.weather_location || 'Atlanta, GA');
                setMembers(members);
            }
            setLoading(false);
        }, (error) => {
            console.error('Error loading settings:', error);
            if (!active) return;
            setLoadFailed(true);
            setLoading(false);
        });
        return () => { active = false; };
    }, [session.user.id, attempt]);

    const retryLoad = () => {
        setLoadFailed(false);
        setLoading(true);
        setAttempt(n => n + 1);
    };

    const handleAddMember = () => {
        setMembers([...members, newMember('#cccccc')]);
    };

    const handleRemoveMember = (idToRemove) => {
        setMembers(members.filter(m => m.id !== idToRemove));
        setRemovedIds([...removedIds, idToRemove]);
    };

    const updateMember = (id, field, value) => {
        setMembers(members.map(m => m.id === id ? { ...m, [field]: value } : m));
    };

    const handleSave = async () => {
        if (savingRef.current) return;
        if (members.some(m => !m.name?.trim())) {
            setSaveError('Every person needs a name. Add one, or remove the empty row.');
            return;
        }
        savingRef.current = true;
        setSaving(true);
        setSaveError('');
        try {
            await saveHub({ familyName, location, members, removedIds });
            onComplete();
        } catch (error) {
            console.error('Error saving to hub:', error);
            setSaveError("That didn't save. Check your connection and try again.");
        }
        savingRef.current = false;
        setSaving(false);
    };

    if (loading) return <div className="settings-overlay">Loading settings...</div>;

    if (loadFailed) return (
        <div className="settings-overlay">
            <div className="settings-modal glass-card" role="alert">
                <h2>Can't load your settings</h2>
                <p>Nothing was changed. Check your connection and try again.</p>
                <button className="save-btn" onClick={retryLoad}>Try again</button>
                {!isOnboarding && <button className="add-member-btn settings-back" onClick={onClose}>Close</button>}
            </div>
        </div>
    );

    return (
        <div className="settings-overlay">
            <div className="settings-modal glass-card">
                {!isOnboarding && (
                    <button className="close-btn" onClick={onClose}>✕</button>
                )}

                <h2>{isOnboarding ? 'Welcome to HearthOS' : 'HearthOS Settings'}</h2>
                <p>{isOnboarding ? "Let's set up your family hub." : "Manage your family hub."}</p>

                <div className="settings-section">
                    <label>Family Name (e.g., The Smiths)</label>
                    <input
                    type="text"
                    value={familyName}
                    onChange={(e) => setFamilyName(e.target.value)}
                    placeholder="Family Name"
                    />
                </div>

                <div className="settings-section">
                    <label>Weather Location (City, State, or Zip)</label>
                    <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Atlanta, GA"
                    />
                </div>

                <div className="settings-section members-section">
                    <label>Family Members</label>
                    {members.map((member) => (
                        <div key={member.id} className="member-row">
                            <input
                            type="text"
                            className="member-avatar-input"
                            value={member.avatar}
                            onChange={(e) => updateMember(member.id, 'avatar', e.target.value)}
                            maxLength={2}
                            />
                            <input
                            type="text"
                            className="member-name-input"
                            value={member.name}
                            onChange={(e) => updateMember(member.id, 'name', e.target.value)}
                            placeholder="Name"
                            />
                            <input
                            type="color"
                            className="member-color-input"
                            value={member.color}
                            onChange={(e) => updateMember(member.id, 'color', e.target.value)}
                            />
                            <button className="remove-member-btn" aria-label={`Remove ${member.name || 'person'}`} onClick={() => handleRemoveMember(member.id)}>✕</button>
                        </div>
                    ))}
                    <button type="button" className="add-member-btn" onClick={handleAddMember}>+ Add Member</button>
                </div>

                {saveError && <p className="settings-error" role="alert">{saveError}</p>}
                <button className="save-btn" onClick={handleSave} disabled={!familyName.trim() || saving}>
                    {saving ? 'Saving...' : (isOnboarding ? 'Launch Hub': 'Save Changes')}
                </button>

                {/* Only show the sign out button if user inside app */}
                {!isOnboarding && (
                    <button 
                        onClick={signOut}
                        style={{
                            width: '100%',
                            padding: '12px',
                            background: 'transparent',
                            color: '#ff4d4d',
                            border: '1px solid rgba(255, 77, 77, 0.3)',
                            borderRadius: '12px',
                            fontWeight: 'bold',
                            fontSize: '1rem',
                            cursor: 'pointer',
                            marginTop: '1rem',
                            transition: 'all 0.2s ease'
                        }}
                    >
                        Sign Out
                    </button>
                )}
            </div>
        </div>
    );
}