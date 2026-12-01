// client/src/components/FavouriteButton.jsx
// The star that marks a project as a favourite (and takes the mark off again).
// It only shows the state it is given. The page (Projects.jsx) saves the choice.
// It is not green: the accent colour is for actions, and a filled star is already clear enough.

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

// showLabel adds the words "Favourite" next to the star (the popup uses it, the list does not).
export default function FavouriteButton({ favourite, name, onToggle, disabled = false, showLabel = false }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={favourite}
      aria-label={favourite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      title={favourite ? 'Remove from favourites' : 'Add to favourites'}
      className={`flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-md hover:text-[var(--text-h)] disabled:opacity-60 ${
        favourite ? 'text-[var(--text-h)]' : 'text-[var(--text)]'
      } ${focusRing}`}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill={favourite ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
      </svg>
      {showLabel && <span className="text-xs">Favourite</span>}
    </button>
  );
}