/**
 * The dashboard greeting: an eyebrow label, "{greeting}, {userName}" and a one-line
 * status. `children` fills the top-right slot (the invitations pill). `greeting`
 * defaults to "Welcome back"; MainContent passes "Welcome" for a first-time user.
 */
export default function WelcomeStrip({ userName, statusLine, children, greeting = 'Welcome back' }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-6 px-[clamp(20px,4vw,56px)] pt-10 pb-8">
      <div>
        <p className="m-0 mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.6px] text-[var(--accent)]">
          User dashboard
        </p>
        <h1 className="m-0 text-[clamp(24px,5vw,34px)] font-medium tracking-[-0.3px] text-[var(--text-h)]">
          {greeting}, {userName}
        </h1>
        <p className="m-0 mt-1.5 text-sm text-[var(--text)]">{statusLine}</p>
      </div>
      {children}
    </div>
  );
}