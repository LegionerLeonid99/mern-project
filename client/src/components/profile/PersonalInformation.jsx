// SPRINT 4 - Personal information settings.
// Displays editable personal information for the signed-in user.

function PersonalInformation({ profile, errors = {}, onChange }) {
  return (
    <section className="myprofile-card">
      <div className="myprofile-section-heading">
        <h2>Personal information</h2>
        <p>Manage how your profile appears within Kardex.</p>
      </div>

      <div className="myprofile-form-grid">
        <div className="myprofile-field">
          <label htmlFor="myprofile-name">
            Full name
          </label>

          <input
            id="myprofile-name"
            type="text"
            value={profile.name}
            onChange={(event) =>
              onChange('name', event.target.value)
            }
            placeholder="Enter your full name"
            autoComplete="name"
            maxLength={100}
            required
            aria-invalid={errors.name ? 'true' : undefined}
            aria-describedby={errors.name ? 'myprofile-name-error myprofile-name-help' : 'myprofile-name-help'}
          />

          <p id="myprofile-name-help" className="myprofile-help">
            Your display name within the workspace.
          </p>
          {errors.name && (
            <p id="myprofile-name-error" role="alert" className="mt-1 text-xs font-medium text-[var(--danger)]">
              {errors.name}
            </p>
          )}
        </div>

        <div className="myprofile-field">
          <label htmlFor="myprofile-handle">
            Username
          </label>

          <input
            id="myprofile-handle"
            type="text"
            value={profile.handle}
            onChange={(event) =>
              onChange('handle', event.target.value)
            }
            placeholder="Enter your username"
            autoComplete="username"
            maxLength={20}
            aria-invalid={errors.handle ? 'true' : undefined}
            aria-describedby={errors.handle ? 'myprofile-handle-error myprofile-handle-help' : 'myprofile-handle-help'}
          />

          <p id="myprofile-handle-help" className="myprofile-help">
            3 to 20 characters using letters, numbers, dots, underscores, or hyphens.
          </p>
          {errors.handle && (
            <p id="myprofile-handle-error" role="alert" className="mt-1 text-xs font-medium text-[var(--danger)]">
              {errors.handle}
            </p>
          )}
        </div>

        <div className="myprofile-field myprofile-field-full">
          <label htmlFor="myprofile-bio">
            Biography
          </label>

          <textarea
            id="myprofile-bio"
            value={profile.bio}
            onChange={(event) =>
              onChange('bio', event.target.value)
            }
            placeholder="Tell your teammates a little about yourself..."
            maxLength={250}
            rows={4}
            aria-invalid={errors.bio ? 'true' : undefined}
            aria-describedby={errors.bio ? 'myprofile-bio-error myprofile-bio-help' : 'myprofile-bio-help'}
          />

          <div className="myprofile-field-footer">
            <p id="myprofile-bio-help" className="myprofile-help">
              A short introduction about yourself.
            </p>

            <span className="myprofile-help">
              {profile.bio.length}/250
            </span>
          </div>
          {errors.bio && (
            <p id="myprofile-bio-error" role="alert" className="mt-1 text-xs font-medium text-[var(--danger)]">
              {errors.bio}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

export default PersonalInformation