// SPRINT 4 - My Profile Settings page.
// Combines the personal profile components into one settings page.
// Manages profile form state, validation and unsaved changes.
// Retrieves and saves personal profile information through the backend API.

import { useEffect, useState } from 'react'
import { getProfile, importGithubProfile, saveProfile, changeEmail } from '../api/profile'
import { fetchMe, getSession, clearSession } from '../api/auth'
import { saveUserProfile, getSessionIdentity } from '../utils/preferences'

import ProfilePicture from '../components/profile/ProfilePicture'
import PersonalInformation from '../components/profile/PersonalInformation'
import ContactInformation from '../components/profile/ContactInformation'
import AccountInformation from '../components/profile/AccountInformation'
// SPRINT 5 - Independent password change form.
import PasswordSecurity from '../components/profile/PasswordSecurity'

import '../styles/MyProfile.css'

// Prepare editable profile information.
function createProfileDraft(profile) {
  return {
    name: profile?.name || '',
    handle: profile?.handle || '',
    bio: profile?.bio || '',
    picture: profile?.picture || '',
    newEmail: '',
    currentPassword: '',
  }
}

// SPRINT 4 - Synchronise the saved database profile with
// the shared profile system used by the Header and sidebar.
function syncSharedProfile(savedProfile) {
  const identity = getSessionIdentity()

  // Prevent a previous account's response from updating
  // the currently signed-in user's profile.
  if (
    !identity?.id ||
    String(identity.id) !== String(savedProfile?.id)
  ) {
    return
  }

  saveUserProfile({
    name: savedProfile.name,
    handle: savedProfile.handle || '',
    bio: savedProfile.bio || '',
    picture: savedProfile.picture || '',
  })
}

function MyProfile() {
  // Store the original profile retrieved from MongoDB.
  const [profile, setProfile] = useState(null)

  const [draft, setDraft] = useState(() =>
    createProfileDraft(null)
  )

  // SPRINT 6 - Keep one settings section visible at a time.
  const [activeSection, setActiveSection] = useState('profile')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [importingGithub, setImportingGithub] = useState(false)

  const [feedback, setFeedback] = useState('')
  const [feedbackType, setFeedbackType] = useState('info')
  const [fieldErrors, setFieldErrors] = useState({})
  const canImportGithub = Boolean(getSession()?.user?.githubConnected)

  // Retrieve the saved profile when the page opens.
  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      try {
        const savedProfile = await getProfile()

        if (cancelled) return

        setProfile(savedProfile)
        setDraft(createProfileDraft(savedProfile))

        // SPRINT 4 - Synchronise the saved account information
        // with the shared profile when the page opens.
        syncSharedProfile(savedProfile)
      } catch (error) {
        if (cancelled) return

        setFeedbackType('error')
        setFeedback(
          error.message || 'Unable to load your profile.'
        )
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadProfile()

    return () => {
      cancelled = true
    }
  }, [])

  const original = createProfileDraft(profile)

  // Check whether the user has made any changes.
  const hasChanges = Object.keys(original).some(
    (key) => draft[key] !== original[key]
  )

  // Reveal the section containing an invalid field before focusing it.
  const focusField = (section, id) => {
    setActiveSection(section)
    requestAnimationFrame(() => document.getElementById(id)?.focus())
  }

  // Update an individual profile field.
  const handleChange = (field, value) => {
    if (saving || loading || !profile) return

    setDraft((previous) => ({
      ...previous,
      [field]: value,
    }))

    setFieldErrors((previous) => (previous[field] ? { ...previous, [field]: '' } : previous))
    setFeedback('')
  }

  // Restore the original saved profile information.
  const handleCancel = () => {
    setDraft(createProfileDraft(profile))
    setFieldErrors({})
    setFeedback('')
  }

  const handleImportGithub = async () => {
    if (importingGithub || saving || loading) return
    setImportingGithub(true)
    setFeedback('')
    try {
      const savedProfile = await importGithubProfile()
      setProfile(savedProfile)
      setDraft(createProfileDraft(savedProfile))
      syncSharedProfile(savedProfile)
      try {
        await fetchMe({})
      } catch {
        // Non-fatal if session refresh fails.
      }
      setFeedbackType('success')
      setFeedback('Imported your GitHub username and profile picture.')
    } catch (error) {
      setFeedbackType('error')
      setFeedback(error.message || 'Unable to import from GitHub.')
    } finally {
      setImportingGithub(false)
    }
  }

  // SPRINT 5 - Clear the local session after the backend changes the password.
  const handlePasswordChanged = () => {
    window.alert('Your password has been changed successfully. Please sign in again using your new password.')
    clearSession()
    window.location.hash = '#login'
  }

  // Validate and save the profile to MongoDB.
  const handleSave = async (event) => {
    event.preventDefault()

    if (saving || loading || !profile || !hasChanges) {
      return
    }

    const name = draft.name.trim()
    const handle = draft.handle.trim()
    const bio = draft.bio.trim()
    setFieldErrors({})

    // Validate the user's full name.
    if (name.length < 2 || name.length > 60) {
      const msg = 'Your name must be between 2 and 60 characters.'
      setFieldErrors({ name: msg })
      setFeedbackType('error')
      setFeedback(msg)
      focusField('profile', 'myprofile-name')
      return
    }

    // Validate the username — one simple rule, same as sign-up:
    // 3-20 characters, letters/numbers/dots/underscores/hyphens.
    // A leading '@' is decoration and stripped before validating/storing.
    const cleanHandle = handle.replace(/^@+/, '')
    if (!/^[A-Za-z0-9._-]{3,20}$/.test(cleanHandle)) {
      const msg =
        'Choose a username of 3 to 20 characters using letters, numbers, dots, underscores, or hyphens.'
      setFieldErrors({ handle: msg })
      setFeedbackType('error')
      setFeedback(msg)
      focusField('profile', 'myprofile-handle')
      return
    }

    // Validate the biography.
    if (bio.length > 250) {
      const msg = 'Your biography must not exceed 250 characters.'
      setFieldErrors({ bio: msg })
      setFeedbackType('error')
      setFeedback(msg)
      focusField('profile', 'myprofile-bio')
      return
    }

    // SPRINT 4 - Validate an email change. The current password
    // is required and is checked again by the backend.
    const newEmail = draft.newEmail.trim().toLowerCase()
    const wantsEmailChange = Boolean(newEmail)

    if (wantsEmailChange) {
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) ||
        newEmail.length > 254
      ) {
        const msg = 'Please enter a valid new email address.'
        setFieldErrors({ newEmail: msg })
        setFeedbackType('error')
        setFeedback(msg)
        focusField('account', 'myprofile-new-email')
        return
      }

      if (newEmail === (profile.email || '').toLowerCase()) {
        const msg = 'That is already your email address.'
        setFieldErrors({ newEmail: msg })
        setFeedbackType('error')
        setFeedback(msg)
        focusField('account', 'myprofile-new-email')
        return
      }

      if (!draft.currentPassword) {
        const msg = 'Enter your current password to change your email address.'
        setFieldErrors({ currentPassword: msg })
        setFeedbackType('error')
        setFeedback(msg)
        focusField('account', 'myprofile-email-password')
        return
      }
    }

    // Prepare the permitted profile fields.
    const values = {
      name,
      handle: cleanHandle,
      bio,
      picture: draft.picture,
    }

    // Only send fields that have actually changed.
    const updates = Object.fromEntries(
      Object.entries(values).filter(
        ([field, value]) => value !== original[field]
      )
    )

    if (Object.keys(updates).length === 0 && !wantsEmailChange) {
      setDraft(createProfileDraft(profile))
      return
    }

    setSaving(true)
    setFeedback('')

    try {
      let savedProfile = profile

      // Send the updated personal information to the backend.
      if (Object.keys(updates).length > 0) {
        savedProfile = await saveProfile(updates)

        // Refresh the page state using the saved database response.
        setProfile(savedProfile)

        // SPRINT 4 - Notify the shared profile system after
        // MongoDB confirms that the changes have been saved.
        // This includes updated names, usernames and pictures.
        syncSharedProfile(savedProfile)
      }

      // SPRINT 4 - Change the email address after the profile is saved.
      if (wantsEmailChange) {
        savedProfile = await changeEmail({
          newEmail,
          currentPassword: draft.currentPassword,
        })

        setProfile(savedProfile)
        syncSharedProfile(savedProfile)

        // Refresh the stored session so the sidebar and header
        // show the new email address.
        try {
          await fetchMe({})
        } catch {
          // The new email is shown after the next page refresh.
        }

        window.dispatchEvent(new Event('sessionchange'))
      }

      setDraft(createProfileDraft(savedProfile))

      setFeedbackType('success')
      setFeedback(
        wantsEmailChange
          ? 'Your email address has been updated. Use it the next time you sign in.'
          : 'Your profile has been updated successfully.'
      )
    } catch (error) {
      // Keep unsaved changes if the request fails.
      setFeedbackType('error')
      setFeedback(
        error.message || 'Unable to save your profile.'
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="myprofile-page">
      {/* Personal profile page heading. */}
      <div className="myprofile-page-heading">
        <div>
          <h1>My Profile</h1>

          <p>
            Manage your personal information, profile picture
            and account details.
          </p>
        </div>
      </div>

      {/* Display a loading message while retrieving account details. */}
      {loading ? (
        <div className="myprofile-card" role="status">
          Loading your profile...
        </div>
      ) : !profile ? (
        <div
          className="myprofile-feedback myprofile-feedback-error"
          role="alert"
        >
          {feedback || 'Unable to load your profile.'}

          <button
            type="button"
            className="myprofile-button myprofile-button-secondary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="myprofile-content">
          {/* SPRINT 6 - Settings navigation. Keep forms mounted so drafts are not lost. */}
          <nav className="myprofile-section-nav" aria-label="Profile settings">
            {[
              ['profile', 'Profile'],
              ['account', 'Account'],
              ['security', 'Security'],
            ].map(([section, label]) => (
              <button
                key={section}
                type="button"
                className={`myprofile-section-button ${activeSection === section ? 'myprofile-section-active' : ''}`}
                aria-pressed={activeSection === section}
                aria-controls={`myprofile-panel-${section}`}
                onClick={() => setActiveSection(section)}
              >
                {label}
              </button>
            ))}
          </nav>
          {/* Main personal profile settings form. */}
          <form
            className="myprofile-content"
            id="myprofile-settings-form"
            onSubmit={handleSave}
            noValidate
            aria-busy={saving}
            hidden={activeSection === 'security'}
          >
            <div id="myprofile-panel-profile" className="myprofile-content" hidden={activeSection !== 'profile'}>
              <ProfilePicture
                picture={draft.picture}
                name={draft.name}
                verified={Boolean(profile?.emailVerified ?? getSession()?.user?.emailVerified)}
                onChange={(value) =>
                  handleChange('picture', value)
                }
                canImportGithub={canImportGithub}
                importingGithub={importingGithub}
                onImportGithub={handleImportGithub}
              />

              <PersonalInformation
                profile={draft}
                errors={fieldErrors}
                onChange={handleChange}
              />

            </div>
            <div id="myprofile-panel-account" className="myprofile-content" hidden={activeSection !== 'account'}>
              <ContactInformation
                email={profile.email}
                newEmail={draft.newEmail}
                errors={fieldErrors}
                onEmailChange={(value) =>
                  handleChange('newEmail', value)
                }
                currentPassword={draft.currentPassword}
                onPasswordChange={(value) =>
                  handleChange('currentPassword', value)
                }
              />
              <AccountInformation account={profile} />
            </div>

            {feedback && (
              <div
                className={`myprofile-feedback myprofile-feedback-${feedbackType}`}
                role={feedbackType === 'error' ? 'alert' : 'status'}
              >
                {feedback}
              </div>
            )}

            {/* SPRINT 6 - Keep profile save controls close to the editable fields. */}
            <div className={`myprofile-form-actions ${hasChanges || saving ? 'myprofile-form-actions-sticky' : ''}`}>
              <span className="myprofile-unsaved" role="status">
                {saving
                  ? 'Saving your changes...'
                  : hasChanges
                    ? 'You have unsaved changes.'
                    : 'No unsaved changes.'}
              </span>

              <div className="myprofile-action-buttons">
                <button
                  type="button"
                  className="myprofile-button myprofile-button-secondary"
                  onClick={handleCancel}
                  disabled={!hasChanges || saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="myprofile-button myprofile-button-primary"
                  disabled={!hasChanges || saving}
                >
                  {saving ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          </form>

          {/* SPRINT 5 - Keep the password form outside the profile form. */}
          <div id="myprofile-panel-security" hidden={activeSection !== 'security'}>
            {hasChanges && (
              <p className="myprofile-help">You have unsaved profile or account changes. Save them before changing your password if you want to keep them.</p>
            )}
            <PasswordSecurity onPasswordChanged={handlePasswordChanged} />
          </div>
        </div>
      )}
    </div>
  )
}

export default MyProfile