// Brings a tool's saved things from its old address to classhelpr.com, once.
// The other half is carry-over.html, on the old address.
//
// Load it in <head>, not deferred, ahead of anything that saves:
//   <script src="…/carry-over-reader.v2.js" data-from="https://old.address" data-prefix="tool" data-ends="2027-02-01T00:00:00-07:00"></script>
// From data-ends on, the old address is gone and is never asked.
// A tool can then use window.ClasshelprCarryOver:
//   settled   a promise: true once saved things are in place, false if they
//             couldn't be fetched. Hold anything that must not run twice for it.
//   mayReload set to a function; return false to skip the reload that shows
//             what arrived (a running timer, say). It shows on the next visit.
//   onFail    set to a function to tell the teacher.
//
// Rules: copy, never move. Never replace something the teacher saved at the new
// address. Marked done only after every item reads back. A miss tries again on
// the next visit.
(() => {
    const NEW_ADDRESS = 'https://classhelpr.com';
    const WAIT_MS = 8000;
    const script = document.currentScript;
    const from = script.dataset.from;
    const prefix = script.dataset.prefix;
    const hasEnded = Date.now() >= Date.parse(script.dataset.ends);
    // Outside the prefix, so it is never mistaken for something saved.
    const stateKey = `classhelpr-carry-over:${prefix}`;

    let settle;
    const api = {
        settled: new Promise((resolve) => { settle = resolve; }),
        mayReload: () => true,
        onFail: () => {}
    };
    window.ClasshelprCarryOver = api;

    function readSaved() {
        const saved = {};
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key.startsWith(prefix)) saved[key] = localStorage.getItem(key);
        }
        return saved;
    }

    // A tool can save its own starting settings just by opening. Those are not
    // the teacher's, so they may be replaced: `defaults` holds what they were,
    // and a key counts as hers only once it differs. It is kept after a miss,
    // or the next visit would take the defaults for her own.
    let defaults = {};
    let savedBefore;
    try {
        const state = localStorage.getItem(stateKey);
        if (hasEnded || location.origin !== NEW_ADDRESS || window.top !== window || state === 'done') {
            settle(true);
            return;
        }
        if (state) defaults = JSON.parse(state).defaults || {};
        savedBefore = readSaved();
    } catch (e) {
        // Storage is blocked here, so there is nowhere to carry anything to.
        settle(true);
        return;
    }

    function isHers(key, now) {
        return key in now && now[key] !== defaults[key];
    }

    // Returns whether anything changed; throws if an item didn't stick.
    function copyIn(items) {
        const now = readSaved();
        let changed = false;
        for (const [key, value] of Object.entries(items)) {
            if (!key.startsWith(prefix) || typeof value !== 'string') continue;
            if (isHers(key, now) || now[key] === value) continue;
            localStorage.setItem(key, value);
            if (localStorage.getItem(key) !== value) throw new Error('not saved');
            changed = true;
        }
        localStorage.setItem(stateKey, 'done');
        return changed;
    }

    function start() {
        const now = readSaved();
        for (const [key, value] of Object.entries(now)) {
            if (!(key in savedBefore)) defaults[key] = value;
        }

        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.title = 'Bringing your saved settings over';
        frame.src = `${from}/carry-over`;
        let finished = false;

        function finish(items) {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            window.removeEventListener('message', hear);
            frame.remove();
            try {
                if (!items) throw new Error('no answer');
                const changed = copyIn(items);
                // Not settled when reloading: whatever waits runs after it, once.
                if (changed && api.mayReload()) location.reload();
                else settle(true);
            } catch (e) {
                try { localStorage.setItem(stateKey, JSON.stringify({ defaults })); } catch (full) { /* nothing more to do */ }
                api.onFail();
                settle(false);
            }
        }

        function hear(event) {
            if (event.origin !== from || event.source !== frame.contentWindow) return;
            const answer = event.data;
            if (!answer || answer.type !== 'classhelpr-carry-over:answer') return;
            finish(answer.ok && answer.items && typeof answer.items === 'object' ? answer.items : null);
        }

        const timeout = setTimeout(() => finish(null), WAIT_MS);
        window.addEventListener('message', hear);
        // The exact address: if anything else loaded in the frame, the browser drops this.
        frame.addEventListener('load', () => frame.contentWindow.postMessage({ type: 'classhelpr-carry-over:ask' }, from));
        document.body.appendChild(frame);
    }

    document.addEventListener('DOMContentLoaded', start);
})();
