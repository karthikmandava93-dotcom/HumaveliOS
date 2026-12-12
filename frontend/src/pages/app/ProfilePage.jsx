import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Edit3,
  Mail,
  MapPin,
  Phone,
  Save,
  Shield,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Avatar } from '../../components/workspace/Avatar';
import { ProfilePhotoModal } from '../../components/workspace/ProfilePhotoModal';
import {
  AlertBanner,
  LoadingPanel,
  PageHeader,
  StatusBadge,
} from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

function parseSkills(skillsStr) {
  if (!skillsStr) return [];
  return String(skillsStr)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function ProfilePage({ editMode = false }) {
  const { user, updateUserPatch } = useAuth();
  const navigate = useNavigate();
  const { userId, employeeId } = useParams();

  const isOtherUser = Boolean(userId || employeeId);
  const isEditing = editMode && !isOtherUser;

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [photoModalOpen, setPhotoModalOpen] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    designation: '',
    department: '',
    phone: '',
    location: '',
    bio: '',
    skills: '',
  });
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const endpoint = employeeId
        ? `/profile/employees/${employeeId}`
        : userId
          ? `/profile/users/${userId}`
          : '/profile/me';
      const data = await apiRequest(endpoint);
      setProfile(data);
      setForm({
        full_name: data.full_name || '',
        designation: data.designation || '',
        department: data.department || '',
        phone: data.phone || '',
        location: data.location || '',
        bio: data.bio || '',
        skills: data.skills || '',
      });
    } catch (err) {
      setError(err.message || 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }, [employeeId, userId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const editableSet = useMemo(
    () => new Set(profile?.editable_fields || []),
    [profile?.editable_fields]
  );

  const isOwnProfile = useMemo(() => {
    if (!profile || !user) return !isOtherUser;
    return Number(profile.user_id) === Number(user.id || user.sub);
  }, [isOtherUser, profile, user]);

  const canEditPhoto = isOwnProfile && editableSet.has('photo');
  const canEditAnyField = isOwnProfile && (profile?.editable_fields?.length || 0) > 0;

  const handlePhotoUpdated = (updated) => {
    setProfile(updated);
    if (isOwnProfile) {
      updateUserPatch({
        photo_url: updated.photo_url || null,
        full_name: updated.full_name,
        designation: updated.designation,
      });
    }
    setNotice(updated.photo_url ? 'Profile photograph updated.' : 'Profile photograph removed.');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {};
      if (editableSet.has('full_name')) payload.full_name = form.full_name;
      if (editableSet.has('designation')) payload.designation = form.designation;
      if (editableSet.has('department')) payload.department = form.department;
      if (editableSet.has('phone')) payload.phone = form.phone;
      if (editableSet.has('location')) payload.location = form.location;
      if (editableSet.has('bio')) payload.bio = form.bio;
      if (editableSet.has('skills')) payload.skills = form.skills;

      const updated = await apiRequest('/profile/me', {
        method: 'PUT',
        body: payload,
      });
      setProfile(updated);
      updateUserPatch({
        full_name: updated.full_name,
        designation: updated.designation,
        department: updated.department,
        photo_url: updated.photo_url || null,
      });
      setNotice('Profile saved successfully.');
      if (isEditing) {
        navigate('/app/profile', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingPanel message="Loading professional profile..." />;
  }

  if (error && !profile) {
    return (
      <>
        <AlertBanner tone="error" message={error} />
        <div>
          <Link to="/app" className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} />
            <span>Back to Workspace</span>
          </Link>
        </div>
      </>
    );
  }

  if (!profile) return null;

  const skillTags = parseSkills(profile.skills);

  if (isEditing) {
    return (
      <>
        <PageHeader
          title="Edit Profile"
          subtitle="Update your HumaveliOS identity, contact information, biography and expertise."
          actions={
            <Link to="/app/profile" className="btn btn-secondary btn-sm">
              <ArrowLeft size={14} />
              <span>Back to Profile</span>
            </Link>
          }
        />

        <AlertBanner tone="error" message={error} />
        <AlertBanner tone="success" message={notice} />

        <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: '1.15rem', maxWidth: 920 }}>
          {/* 1. Profile Photo */}
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <Avatar src={profile.photo_url} name={profile.full_name} email={profile.email} size="lg" ring />
              <div>
                <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>1. Profile Photo</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                  JPG, PNG, or WEBP up to 5 MB. Crop, zoom and reposition before saving.
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPhotoModalOpen(true)}>
              <Camera size={14} />
              <span>{profile.photo_url ? 'Change / Remove Photo' : 'Upload Photo'}</span>
            </button>
          </section>

          {/* 2. Personal Information */}
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.9rem' }}>
            <div>
              <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>2. Personal Information</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                {editableSet.has('full_name')
                  ? 'Your primary display name across HumaveliOS.'
                  : 'Legal name and work identity are managed by HR.'}
              </p>
            </div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Full Name</label>
                <input
                  className="form-input"
                  value={form.full_name}
                  disabled={!editableSet.has('full_name')}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Role</label>
                <input className="form-input" value={profile.role.toUpperCase()} disabled />
              </div>
            </div>
          </section>

          {/* 3. Professional Information */}
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.9rem' }}>
            <div>
              <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>3. Professional Information</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                {editableSet.has('designation')
                  ? 'Role title, department and organizational placement.'
                  : 'Job title, department, reporting manager and joining date are read-only for employees.'}
              </p>
            </div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Job Title / Designation</label>
                <input
                  className="form-input"
                  value={form.designation}
                  disabled={!editableSet.has('designation')}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Department</label>
                <input
                  className="form-input"
                  value={form.department}
                  disabled={!editableSet.has('department')}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Employee ID</label>
                <input className="form-input" value={profile.employee_id || 'N/A'} disabled />
              </div>
              <div className="form-field">
                <label className="form-label">Reporting Manager</label>
                <input className="form-input" value={profile.manager || 'Not assigned'} disabled />
              </div>
            </div>
          </section>

          {/* 4. Contact Information */}
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.9rem' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>4. Contact Information</h2>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="form-label">Work Email</label>
                <input className="form-input" value={profile.email} disabled />
              </div>
              <div className="form-field">
                <label className="form-label">Phone Number</label>
                <input
                  className="form-input"
                  placeholder="+91 98765 43210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Location</label>
                <input
                  className="form-input"
                  placeholder="Bengaluru, India"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>
            </div>
          </section>

          {/* 5. About Me */}
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>5. About Me</h2>
            <div className="form-field">
              <label className="form-label">Professional Bio</label>
              <textarea
                rows={4}
                className="form-textarea"
                placeholder="Share a concise summary of your role, focus areas and current initiatives..."
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
              />
            </div>
          </section>

          {/* 6. Skills and Expertise */}
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>6. Skills and Expertise</h2>
            <div className="form-field">
              <label className="form-label">Comma-separated skills</label>
              <input
                className="form-input"
                placeholder="People Operations, Talent Strategy, React, FastAPI"
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
              />
            </div>
          </section>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
            <Link to="/app/profile" className="btn btn-secondary">
              Cancel
            </Link>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={14} />
              <span>{saving ? 'Saving changes...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>

        <ProfilePhotoModal
          open={photoModalOpen}
          onClose={() => setPhotoModalOpen(false)}
          currentPhotoUrl={profile.photo_url}
          onUpdated={handlePhotoUpdated}
        />
      </>
    );
  }

  return (
    <>
      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

      <div className="hv-profile-hero">
        <div className="hv-profile-cover" />
        <div className="hv-profile-header-body">
          <div className="hv-profile-identity">
            {canEditPhoto ? (
              <button
                type="button"
                className="hv-profile-avatar-btn"
                onClick={() => setPhotoModalOpen(true)}
                title="Update profile photograph"
                aria-label="Update profile photograph"
              >
                <Avatar src={profile.photo_url} name={profile.full_name} email={profile.email} size="xl" ring />
                <span className="hv-profile-camera-badge" aria-hidden="true">
                  <Camera size={14} />
                </span>
              </button>
            ) : (
              <Avatar src={profile.photo_url} name={profile.full_name} email={profile.email} size="xl" ring />
            )}

            <div style={{ paddingBottom: '0.2rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: 'clamp(1.45rem, 2.5vw, 1.9rem)', fontWeight: 700 }}>
                  {profile.full_name}
                </h1>
                <StatusBadge label={profile.role.toUpperCase()} tone="info" dot={false} />
                {profile.status && (
                  <StatusBadge
                    label={profile.status}
                    tone={profile.is_active ? 'active' : 'neutral'}
                  />
                )}
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginTop: '0.22rem' }}>
                {profile.designation || 'Team Member'}
                {profile.department ? ` · ${profile.department}` : ''}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.9rem', marginTop: '0.45rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {profile.location && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <MapPin size={13} />
                    <span>{profile.location}</span>
                  </span>
                )}
                {profile.employee_id && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <BadgeCheck size={13} color="var(--signal-amber)" />
                    <span>{profile.employee_id}</span>
                  </span>
                )}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Mail size={13} />
                  <span>{profile.email}</span>
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isOtherUser && (
              <Link to="/app/employees" className="btn btn-secondary btn-sm">
                <ArrowLeft size={14} />
                <span>Directory</span>
              </Link>
            )}
            {canEditPhoto && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPhotoModalOpen(true)}
              >
                <Camera size={14} />
                <span>{profile.photo_url ? 'Change Photo' : 'Add Photo'}</span>
              </button>
            )}
            {canEditAnyField && (
              <Link to="/app/profile/edit" className="btn btn-primary btn-sm">
                <Edit3 size={14} />
                <span>Edit Profile</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="hv-profile-grid">
        <div style={{ display: 'grid', gap: '1rem' }}>
          <section className="surface-card" style={{ padding: '1.3rem 1.4rem', display: 'grid', gap: '0.65rem' }}>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>About</h2>
            <p style={{ fontSize: '0.89rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
              {profile.bio ||
                (isOwnProfile
                  ? 'Add a short professional biography to introduce your role, focus areas, and collaboration preferences across HumaveliOS.'
                  : 'No professional bio added yet.')}
            </p>
          </section>

          <section className="surface-card" style={{ padding: '1.3rem 1.4rem', display: 'grid', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Sparkles size={15} color="var(--signal-amber)" />
              <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Skills &amp; Areas of Expertise</h2>
            </div>
            {skillTags.length === 0 ? (
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                No skills listed yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {skillTags.map((tag) => (
                  <span key={tag} className="hv-skill-tag">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside style={{ display: 'grid', gap: '1rem' }}>
          <section className="surface-card" style={{ padding: '1.3rem 1.4rem', display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Professional Details</h2>
            <div style={{ display: 'grid', gap: '0.75rem', fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Briefcase size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Designation</div>
                  <div style={{ fontWeight: 600 }}>{profile.designation || '—'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Building2 size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Department</div>
                  <div style={{ fontWeight: 600 }}>{profile.department || '—'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <UserCheck size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Reporting Manager</div>
                  <div style={{ fontWeight: 600 }}>{profile.manager || '—'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Calendar size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Joining Date</div>
                  <div style={{ fontWeight: 600 }}>
                    {profile.date_of_joining ? String(profile.date_of_joining).slice(0, 10) : '—'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Shield size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Employment Type &amp; Role</div>
                  <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>
                    {profile.employment_type ? `${profile.employment_type} · ` : ''}
                    {profile.role}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="surface-card" style={{ padding: '1.3rem 1.4rem', display: 'grid', gap: '0.8rem' }}>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Contact</h2>
            <div style={{ display: 'grid', gap: '0.7rem', fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Mail size={15} color="var(--text-muted)" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Work Email</div>
                  <div style={{ fontWeight: 500, wordBreak: 'break-all' }}>{profile.email}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Phone size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Phone</div>
                  <div style={{ fontWeight: 500 }}>{profile.phone || 'Not provided'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <MapPin size={15} color="var(--text-muted)" />
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Location</div>
                  <div style={{ fontWeight: 500 }}>{profile.location || 'Not provided'}</div>
                </div>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <ProfilePhotoModal
        open={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        currentPhotoUrl={profile.photo_url}
        onUpdated={handlePhotoUpdated}
      />
    </>
  );
}
