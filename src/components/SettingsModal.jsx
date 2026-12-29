import { useState, useEffect, useRef } from 'react';
import { PERSON_COLORS, unusedTone } from '../lib/look';
import { newId } from '../lib/newId';
import { fetchHub, saveHub } from '../services/hubService';
import { signOut } from '../services/googleAuth';
import Dialog from './Dialog';
import Face from './Face';
import Icon from './Icon';
import './SettingsModal.css';

// The id is chosen here so that saving twice can't add someone twice
const newMember = (tone) => ({ id: newId(), name: '', avatar: '👤', tone, is_new: true });

export default function SettingsModal({ session, isOnboarding, onClose, onComplete }) {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false); // set at once, so a double tap can't save twice
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0); // going up loads the settings again
    const [saveError, setSaveError] = useState('');
    const [removedIds, setRemovedIds] = useState([]);
    const [coloringId, setColoringId] = useState(null); // whose color is being chosen

    //Form state
    const [familyName, setFamilyName] = useState('');
    const [location, setLocation] = useState('Atlanta, GA');
    const [members, setMembers] = useState(() => [newMember(0)]);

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
        setMembers([...members, newMember(unusedTone(members))]);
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

    const close = isOnboarding ? undefined : onClose;

    if (loading) return <Dialog label="Settings" onClose={close}><p>Loading settings…</p></Dialog>;

    if (loadFailed) return (
        <Dialog label="Settings" onClose={close}>
            <div role="alert">
                <h2>Can't load your settings</h2>
                <p className="hint">Nothing was changed. Check your connection and try again.</p>
            </div>
            <footer className="settings-end">
                {!isOnboarding && <button className="quiet" onClick={onClose}>Close</button>}
                <button className="solid" onClick={retryLoad}>Try again</button>
            </footer>
        </Dialog>
    );

    return (
        <Dialog label={isOnboarding ? 'Welcome to HearthOS' : 'Settings'} onClose={close} sticky>
            <h2>{isOnboarding ? 'Welcome to HearthOS' : 'Settings'}</h2>
            {isOnboarding && <p className="hint">Let's set up your family hub.</p>}

            <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
                <label className="field"><span className="field-label">Family name</span>
                    <input type="text" value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="Smith" autoComplete="off" />
                </label>
                <label className="field"><span className="field-label">Where you live, for the weather</span>
                    <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City or zip code" autoComplete="off" />
                </label>

                <fieldset>
                    <legend className="field-label">People</legend>
                    {members.map((member) => (
                        <div key={member.id} className="member">
                            <button
                                type="button"
                                className="member-face"
                                aria-expanded={coloringId === member.id}
                                aria-label={`Change ${member.name || 'this person'}'s color`}
                                onClick={() => setColoringId(coloringId === member.id ? null : member.id)}
                            >
                                <Face person={member} />
                            </button>
                            <input type="text" className="input" aria-label="Name" value={member.name} onChange={(e) => updateMember(member.id, 'name', e.target.value)} placeholder="Name" autoComplete="off" />
                            <button type="button" className="round" aria-label={`Remove ${member.name || 'person'}`} onClick={() => handleRemoveMember(member.id)}><Icon name="close" /></button>
                            {coloringId === member.id && (
                                <div className="swatches" role="group" aria-label="Color">
                                    {PERSON_COLORS.map(({ name }, tone) => (
                                        <button key={name} type="button" aria-label={name} aria-pressed={member.tone === tone} style={{ background: `var(--person-${tone})` }} onClick={() => updateMember(member.id, 'tone', tone)}></button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                    <button type="button" className="quiet add-member" onClick={handleAddMember}><Icon name="plus" />Add a person</button>
                </fieldset>

                {saveError && <p className="notice" role="alert">{saveError}</p>}
                <footer className="settings-end">
                    {!isOnboarding && <button type="button" className="quiet sign-out" onClick={signOut}>Sign out</button>}
                    {!isOnboarding && <button type="button" className="quiet" onClick={onClose}>Cancel</button>}
                    <button type="submit" className="solid" disabled={!familyName.trim() || saving}>{saving ? 'Saving…' : isOnboarding ? 'Start using HearthOS' : 'Save'}</button>
                </footer>
            </form>
        </Dialog>
    );
}
