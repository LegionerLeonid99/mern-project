// SPRINT 4 - Profile picture management.
// Allows users to select, preview and remove their profile picture.

import { useRef, useState } from 'react'
import VerifiedBadge from '../ui/VerifiedBadge'

function ProfilePicture({
  picture,
  name,
  onChange,
  verified = false,
  canImportGithub = false,
  importingGithub = false,
  onImportGithub,
}) {
  const fileInputRef = useRef(null)
  const [error, setError] = useState('')

  const initials = (name || 'User')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')

  const handleFileChange = (event) => {
    const file = event.target.files?.[0]

    if (!file) return

    setError('')

    // Only allow supported image formats.
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ]

    if (!allowedTypes.includes(file.type)) {
      setError('Please select a JPG, PNG or WebP image.')
      event.target.value = ''
      return
    }

    // Limit profile pictures to 2 MB.
    if (file.size > 2 * 1024 * 1024) {
      setError('Your profile picture must be smaller than 2 MB.')
      event.target.value = ''
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      onChange(reader.result)
    }

    reader.onerror = () => {
      setError('Unable to read the selected image.')
    }

    reader.readAsDataURL(file)
    event.target.value = ''
  }

  const handleRemove = () => {
    onChange('')
    setError('')
  }

  return (
    <section className="myprofile-card">
      <div className="myprofile-section-heading">
        <h2>Profile picture</h2>
        <p>Personalise your account with a profile picture.</p>
      </div>

      <div className="myprofile-picture-layout">
        <div className="relative w-fit shrink-0">
          <div className="myprofile-avatar">
            {picture ? (
              <img
                src={picture}
                alt="Your profile"
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          {verified && (
            <VerifiedBadge
              className="absolute -bottom-1 -right-1 h-7 w-7 ring-2 ring-[var(--bg)]"
              label="Your email address is verified"
            />
          )}
        </div>

        <div className="myprofile-picture-details">
          <div className="myprofile-picture-actions">
            <button
              type="button"
              className="myprofile-button myprofile-button-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              Upload picture
            </button>

            <button
              type="button"
              className="myprofile-button myprofile-button-danger"
              onClick={handleRemove}
              disabled={!picture}
            >
              Remove
            </button>

            {canImportGithub && onImportGithub && (
              <button
                type="button"
                className="myprofile-button myprofile-button-secondary"
                onClick={onImportGithub}
                disabled={importingGithub}
              >
                {importingGithub ? 'Importing…' : 'Import from GitHub'}
              </button>
            )}
          </div>

          <p className="myprofile-help">
            JPG, PNG or WebP. Maximum file size: 2 MB.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            hidden
          />

          {error && (
            <p className="myprofile-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

export default ProfilePicture