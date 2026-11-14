import { useState } from "react";

// Placeholder page — real content will replace this block.
// Served data endpoint: GET http://localhost:5001/Login
function Login() {
    const [email, setEmail] = useState("");

    return (
        <section className="w-full max-w-2xl text-left">
            <h1 className="text-3xl font-medium text-[var(--text-h)]">Login</h1>
            <p className="mt-2 text-[var(--text)]">
                Placeholder page for <code>client/src/pages/Login.jsx</code>.
                The matching Express route is <code>GET /Login</code>.
            </p>
            <div className="mt-4 flex flex-col gap-2">
                <label htmlFor="login-email" className="text-sm text-[var(--text-h)]">Cardiff email (test input)</label>
                <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@cardiff.ac.uk"
                    autoComplete="email"
                    className="min-h-9 w-full max-w-sm rounded-sm border border-[var(--border-strong)] bg-[var(--code-bg)] px-3 text-sm text-[var(--text-h)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                />
            </div>
            <p
                role="status"
                className="mt-3 inline-flex items-center gap-2 rounded-sm border border-[var(--border)] bg-[var(--code-bg)] px-3 py-2 text-sm text-[var(--text-h)]"
            >
                <span aria-hidden="true">✓</span>
                {email ? `Typed: ${email} — paste and autofill work.` : "This page is a placeholder — no authentication yet."}
            </p>
        </section>
    );
}

export default Login;
