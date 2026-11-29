# Cosmic 36

Cosmic 36 is a private daily journal built around a **36-day rhythm**. Each day you open one screen, see which day of your pattern it is and what that day asks of you, write one short note, and mark the day as done.

It's designed to be fast (**one screen, one day, one entry**), with optional deeper writing sections when you want them. It runs in the browser, works offline, can be installed to your home screen, and needs no account.

---

## What is Cosmic 36?

Cosmic 36 is a **repetition-based timing cycle**. It's a calm way to practise one intention over 36 days and watch what comes back.

- Your **date of birth** sets a repeating 36-day **cycle** that's the same for you every time.
- Inside that cycle, your own **pattern** begins on one of two clean entry points: **cycle Day 1** or **cycle Day 18**. That day becomes **your Day 1**.
- Every day of the pattern has a role. Some days are for steady repetition, some put pressure on the pattern, and some show you what returned.
- After Day 36 a new pattern begins at Day 1, so the practice can keep going cycle after cycle.

The core idea fits in one line: **repeat, observe, and carry forward only what proves real.**

---

## What it's for

Cosmic 36 helps you turn a vague goal into a structured 36-day experiment with yourself:

- **Consistency:** build a small daily rhythm you can actually keep. One honest sentence is enough.
- **Clarity:** start from a clear declaration on Day 1, then repeat it instead of constantly changing it.
- **Awareness:** notice what repeats, what shifts and what returns across the 36 days.
- **Feedback:** compare what you put in on anchor days with what shows up on their echo days.
- **Reflection:** review your notes by pattern or across all time, close each pattern with what you learned, and export everything as plain text.

It works for any intention you want to hold for five weeks: a habit, a creative project, a change in mindset, a relationship, a decision you're testing.

This app is **not a medical tool** and doesn't replace professional advice. It's a journaling and pattern-tracking tool.

---

## How the 36 days work

A pattern has two halves of 18 days:

| Days | Phase | What you do |
|---|---|---|
| 1–18 | **Phase 1: Sending** | Imprint through repetition. Declare what you want on Day 1, repeat it, and add one clean layer of action on each anchor day. |
| 19–36 | **Phase 2: Receiving** | Keep repeating, and observe what returns. Let life respond instead of chasing outcomes. |

There are three kinds of days:

- **Anchor days (3, 6, 9, 12, 15, 18):** action-pressure days that strengthen the pattern through repetition.
- **Echo days (21, 24, 27, 30, 33, 36):** mirror days that reflect an earlier anchor. Day 21 echoes Day 3, Day 24 echoes Day 6, and so on. They show what came back.
- **Light days (all the others):** do the small repetition and breathe.

Each day also has a short **guidance line**. For example, Day 1 says "Declare what you want, clearly and simply", and Day 36 says "Repeat once more, then choose what you carry forward."

If you miss a day, the pattern doesn't break. You just lose some clarity and momentum in the feedback loop. You can carry on at any time, or wait for the next Day 1 or Day 18 for a clean restart.

---

## Quick start

1. Open **Settings**.
2. Set your **Date of birth** (DOB).
3. Choose your **Day boundary mode** (UTC-safe is recommended).
4. Pick your **Guidance density** and **Experience** (compact or complete).
5. Go back to Today, write your note, and optionally **mark** the day.

On the main screen you'll always see:

- Your **current pattern day** (Day 1–36), with the real **cycle day** as a small chip
- A **guidance line and hint** for the day (depending on density)
- Your daily **note field**
- The **36-day progress grid**, showing which days you've written on or marked
- A **Review notes** dialog where you can search, edit and export

---

## “Day 1” and “Day 18” (Pattern start days)

The app highlights **Day 1** and **Day 18** as pattern start windows:

- **Day 1:** cycle opening — best for making a clear declaration or intention.
- **Day 18:** midpoint reset — best for recommitting or adjusting direction.

These are treated as “start points” because they help you begin with clean structure:

- Day 1 = beginning signal
- Day 18 = mid-cycle reboot

### Your personal pattern

Your own 36-day pattern starts automatically **the first time you write (or mark) on cycle Day 1 or Day 18**. That day becomes **your Day 1**. From then on, everything follows your personal count: the 36-day view, anchor/echo days, phases, guidance and reminders.

- Start on cycle Day 18 → cycle Day 18 shows as **Day 1**, cycle Day 36 as Day 19, and the next cycle's Day 17 as Day 36.
- After your Day 36 a new pattern begins straight away at Day 1.
- If you first write on any other day, the note is saved as a **before pattern** note, and the app shows when your pattern begins.
- If you remove everything you wrote on the day your pattern started (while it is still that day), the start is undone.
- **Settings → Start a new pattern** restarts it on the next start day (today, if today is Day 1 or 18).
- Coming back on a Day 1 or 18 after 3+ days without writing? The app asks whether to **start a fresh pattern today (Day 1)** or **continue** your current count. Ignoring it, tapping Continue, or just writing keeps your count.
- The real cycle day is still shown as a "Cycle day" chip.

### The ⓘ info icon

The ⓘ button explains:

- why Day 1 and Day 18 matter
- what the app is meant to do
- what happens if you skip crucial start days

---

## Daily “Mark” (status)

On the Today card you can mark the day:

- **Swipe right** (mobile): mark
- **Swipe left** (mobile): unmark
- Tap the status button: mark (unmark is swipe-left)

### Gentle continuity (Settings option)

This changes the language only (not your data):

- **On:** unmarked days show as “Not marked” (gentler tone)
- **Off:** unmarked days show as “Not done” (more direct tone)

---

## Review notes

The **Review notes** button opens a dialog where you can:

- Search notes by text
- Switch scope:
  - **This pattern** = only notes from your current 36-day pattern (or your before-pattern notes, if no pattern has started yet)
  - **All time** = notes across all saved patterns
- Click a note to edit it
- Export notes to TXT (depending on which export buttons you’ve enabled)

### Export options (TXT)

Your implementation can support:

- **Export notes** (daily notes)
- **Export close notes** (close-the-cycle fields)
- **Export both** (one file containing both)

Export produces a plain `.txt` file so you can paste it into Notion, Google Docs, email, etc.

---

## Writing modes: Compact vs Complete (Experience)

In **Settings → Experience**:

### Compact

Shows only:

- Today guidance + hint
- One note box

Best for quick daily use.

### Complete

Shows everything Compact shows, plus collapsible sections:

- **Intention (morning)** — what you plan to repeat and observe
- **Reflection (evening)** — what returned and what it meant
- **Close the cycle** — end-of-cycle integration fields

If you choose “Complete” and you don’t see extra sections, ensure:

- your app.js is applying `data-experience="complete"` to `<html>`
- `extrasWrap` is not forced `hidden` in your HTML
- your CSS isn’t accidentally hiding the section

---

## Guidance density (Minimal / Supportive / Silent)

In **Settings → Guidance density**:

- **Minimal:** guidance line, hint and the **quote of the day**.
- **Supportive:** the same, for reflective, meaning-centred days.
- **Silent:** hides guidance, hint and quote, so you see only the day number and your note.

### Quote of the day

There is one quote for every calendar date (366, including 29 February). The same date always shows the same quote, in your chosen language. The yearly themes run from beginnings in January to carrying forward in December.

## Language

**Settings → Language** switches the whole app (buttons, guidance, prompts, templates, quotes, help text, reminders and exports) between **English, Español, Deutsch, Français, Русский and Lietuvių**. **Auto** follows your device language. Your notes are never translated or changed. The privacy and terms pages are in English only.

---

## Day boundary mode (UTC-safe vs Local midnight)

This controls **when the app changes “today”**.

### UTC-safe (recommended)

- Uses UTC date boundaries
- More stable across travel, DST shifts, and timezone changes
  Best if you want the cycle to stay consistent across devices.

### Local midnight

- Uses your device’s local midnight
  Best if you want “today” to match your local calendar day exactly.

Tip: If you switch this later, the calculated “Day X” may change. That’s expected because the app is using a different definition of a “day.”

---

## Desktop view vs Mobile view

The **Desktop view** button changes layout:

### Mobile view

- One-column flow
- Swipe gestures available on the Today card

### Desktop view

- Two-column layout
- Today card can stay visible while you scroll
- May show an extra “Life on Earth” aside (if enabled)

---

## Close the cycle (Complete experience)

Near the end of a 36-day run, you can write:

- **What did this cycle teach me?**
- **What stays (carry forward)?**
- **What leaves (release)?**

These fields help you “close the loop” so the next cycle starts clean.

---

## Clearing data

### Clear current pattern data (Settings)

This wipes **only the current pattern** on this device (or your before-pattern notes, if no pattern has started):

- marks
- notes
- intention/reflection/close fields

It does not affect other saved patterns. Clearing your first pattern also forgets its start, so your next note on Day 1 or 18 starts a fresh pattern.

---

## Where your data is stored

All data is stored locally in your browser using **localStorage**:

- No account needed
- No cloud sync by default
- If you clear browser storage, notes can be lost (Safari may also clear data for sites you haven't visited in 7 days unless the app is installed to the Home Screen)

### Backup options (Settings → Backup)

- **Download / Import backup file** — a `.json` file with all notes and settings. Works offline, no account needed.
- **Google Drive** — a private copy in your Drive *app data* folder (only this app can read it).
  - **Auto-backup** uploads shortly after you write. Google sessions last about an hour; after that, tap **Reconnect Google** to resume (browsers block sign-in pop-ups that don't come from a tap).
  - **Daily snapshots** of the last 14 days are kept, and **Restore…** lets you pick a version.
  - If another device changed the Drive backup, you're offered a **merge** instead of an overwrite.
  - Auto-backup pauses and asks first if many notes disappear at once (e.g. after clearing a cycle).
- **Undo last restore** puts back what this device had before a restore, merge or import.

---

## Common troubleshooting

### “Nothing happens when I click the ⓘ button”

Check:

- Your HTML uses `<script type="module" src="./assets/app.js"></script>`
- You have `infoContent.js` in the same folder as `app.js`
- `patternInfoBtn` exists in the DOM and the ID matches

### “Complete mode looks the same as Compact”

Check:

- `extrasWrap` exists
- Your JS sets `state.experience` correctly
- `<html data-experience="complete">` is being applied
- CSS isn’t overriding `hidden` or display rules

### “My day number changed”

This can happen if:

- you changed **Day boundary mode**
- your system clock/timezone changed
- you switched devices with different date handling

---

## Suggested daily ritual (30 seconds)

1. Open the app.
2. Read the guidance line (or skip if silent).
3. Write **one honest sentence**.
4. Mark the day if you completed your intention.

That’s enough. The power comes from repetition.

---

## Version notes (optional section you can keep)

- v1: One note/day + mark
- v2: Review + export
- v3: Complete experience (Intention/Reflection/Close)
- v4: Tooltips + density modes + improved desktop layout
- v5: Personal patterns (your Day 1 starts on the first cycle Day 1 or 18 you write on), backups to file and Google Drive, and a "start fresh or continue" offer when you return after a break

---
