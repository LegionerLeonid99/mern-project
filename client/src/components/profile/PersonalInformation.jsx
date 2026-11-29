// SPRINT 4 - Personal information settings.
// Displays editable personal information for the signed-in user.

function PersonalInformation({ profile, onChange }) {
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
          />

          <p className="myprofile-help">
            Your display name within the workspace.
          </p>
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
            pattern="[A-Za-z0-9._-]{3,20}"
          />

          <p className="myprofile-help">
            3 to 20 characters using letters, numbers, dots, underscores, or hyphens.
          </p>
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
          />

          <div className="myprofile-field-footer">
            <p className="myprofile-help">
              A short introduction about yourself.
            </p>

            <span className="myprofile-help">
              {profile.bio.length}/250
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

export default PersonalInformation