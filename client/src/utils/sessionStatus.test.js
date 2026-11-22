// Unit tests for the session-mode indicator copy (Task 4: 30-day vs browser-session login).
import { test } from "node:test";
import assert from "node:assert/strict";
import { describeSessionMode } from "./sessionStatus.js";

test("signed out has no session label", () => {
    assert.equal(describeSessionMode({ signedIn: false, remembered: true }), null);
    assert.equal(describeSessionMode({ signedIn: false, remembered: false }), null);
});

test("remembered session shows the 30-day copy", () => {
    assert.equal(
        describeSessionMode({ signedIn: true, remembered: true }),
        "Signed in for 30 days (stays signed in after closing this browser)"
    );
});

test("session-only login shows the tab-close copy", () => {
    assert.equal(
        describeSessionMode({ signedIn: true, remembered: false }),
        "Signed in for this browser session only (ends when this tab closes)"
    );
});
