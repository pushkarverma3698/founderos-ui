# Design: direction 4 · Voice

**Status:** Picked by the founder on 2026-12-02 ("we need to go with 4th design"). It replaces looks A, B and C from T-3.
**Prototype:** the design canvas, boards "4 · Voice (phone)" and "4 · Voice · Drive (car screen)", version 7. Directions 1 to 3 (Orbit, Deck, Command) were not picked.

The app is a voice you can also touch. One orb is the only talk control. The app says each decision out loud and shows it as one short line, and he answers with one tap or one word. The look is dark and premium, the 3D is one wireframe orb, and nothing moves that he does not need to watch.

## Principles
1. **One control.** The orb starts, stops and interrupts speech. No second mic button.
2. **Say long, show short.** Speech carries the full sentence. The screen shows a short headline and one muted detail line.
3. **Answers are one tap or one word.** "Yes", "Later", "Repeat". There are no confirm dialogs; each answer gets a 10 s undo instead.
4. **Thumbs on the bottom, eyes on the top.** Text sits in the top half and controls in the bottom half.
5. **Dark only.** There is no light theme.
6. **Nothing goes out without his yes.** Any send, money, secret, personal, data or access decision says its reason in plain words and has no voice or swipe shortcut. He answers it with a button only.

## Tokens
Every palette is dark. **Aurora** is the only shipped palette. Ember and Mint stay in the prototype as options and are not built (T-18).

| Token | Aurora | Use |
|---|---|---|
| `bg` | `#07061A` | page |
| `bg2` | `#16123A` | radial glow behind the orb |
| `text` | `#F1EFFF` | headlines, body |
| `muted` | `#B3B1D6` | detail lines, labels |
| `accent` (a) | `#9D8CFF` | orb while speaking, primary button, current word |
| `listen` (b) | `#41E4FF` | orb while listening |
| `you` | `#8FE9FF` on `rgba(65,228,255,0.12)` | the founder's quoted words |
| `warm` | `#FFB86B` | "need you" chip, project tag, current progress dot |
| `onAccent` | `#0B0820` | text on the primary button |
| `line` | `rgba(157,140,255,0.32)` | borders, secondary buttons |

For reference, the unbuilt palettes: Ember is `#0D0605`, `#2A120A` and accents `#FF8A4C` / `#FFD166`. Mint is `#03090B`, `#0A2226` and accents `#3DD9C1` / `#8FB7FF`.

Contrast: `text` and `muted` on `bg` both pass WCAG AA for body text.

## Type
- **Display:** Space Grotesk 500/600 for headlines and the wordmark. **Body:** Inter 400/500/600. Both are self-hosted via `@fontsource`. Sora is dropped.
- Sentence case everywhere. No all-caps tracked labels.
- Tabular numbers (`font-feature-settings: 'tnum'`) for counts and timers.

| Role | Phone | Car screen |
|---|---|---|
| Spoken line / headline | Space Grotesk 27px / 1.22, weight 500, tracking −0.015em, `text-wrap: pretty` | Space Grotesk 60px / 1.06, weight 600, tracking −0.025em, `text-wrap: balance` |
| Detail | Inter 17px, `muted` | Inter 26px / 1.35, `muted` |
| His words | Inter 17px, `you` colour, as a quote: “Ship it” | a chip: You said “yes” |
| State label | Inter 15px, weight 500 | Inter 22px, weight 600, in the orb's colour |
| Button | Inter 17px, weight 600 | Space Grotesk 44px, weight 600, with an 18px voice hint below it |

While the app speaks, the word currently being spoken is in `accent`.

## The orb
- A wireframe sphere made of 8 meridians and 5 parallels. One meridian is solid.
- A ring of 60 level bars around it follows the voice level.
- A soft core and glow pulse with that level. A tilted orbit ring carries one `listen`-coloured satellite.
- **States:**
  - `idle`: slow spin, low bars, 0.45 opacity.
  - `listening`: `listen` colour, a pulse ring, bars follow the mic level.
  - `thinking`: a fast spin and a sweep travelling round the bars.
  - `speaking`: `accent` colour, bars follow the speech.
- It is CSS 3D (`preserve-3d`), with no WebGL and no physics.
- With `prefers-reduced-motion`, the spin stops and the bars and glow hold still. The states change only colour and label.

## Phone layout (390 × 844 reference)
1. **Header:**
   - The "FounderOS" wordmark and the line "3 agents building".
   - A warm "2 need you" chip, which reads "All clear" when nothing waits.
   - A Drive pill.
2. **Conversation (top, about 300px):**
   - The last spoken line in display type.
   - His last words above it, as a quote.
   - The YOU and FOUNDEROS labels are gone.
3. **Answer slot (fixed 64px):** choice buttons for the current decision, or the typing form. The slot keeps its height when empty, so nothing jumps.
4. **Orb (thumb zone, about 260px):** the single talk button.
5. **Bottom row:**
   - A keyboard toggle on the left.
   - The state label in the middle: "Tap the orb to talk", "Listening" or "Speaking · tap to stop".
   - Undo with a 10 s countdown on the right, after any answer.

Background: a radial `bg2` glow behind the orb and a slow floor grid under the orb only.

## Car screen layout (1280 × 720 reference, Drive mode)
- **Left:**
  - A 360px orb.
  - Its state label below it: "Tap or say “Hey Founder”", then "Say “yes” or “later”" while a decision waits.
- **Right (about 770px):**
  1. Progress dots ("1 of 3"), the current dot wide and `warm`.
  2. The project tag.
  3. The headline, for example "Ship the Watch view to beta?".
  4. One detail line, for example "Every check is green.".
  5. Two buttons about 150px tall: Yes (flex 1.4, `accent` fill) and Later (flex 1, outline). Each has its voice hint below it.
- **Top:** "Drive · 2 need you" and an "End drive" button 64px tall.
- **Done state:** "All clear." followed by "Eyes on the road. I will speak up if something needs you."
- **Motion:** the floor does not move, and there are no slide-ins over 350ms. The headline appears whole; it does not reveal word by word.
- **Voice commands:** "yes", "later", "repeat" and "stop". A send-type decision is never answered by voice in Drive. The app says "That one needs your thumb when you stop" and holds it.

## Modes in this direction
| Mode | Card | How it looks here |
|---|---|---|
| Decide | T-4 | The conversation shows one decision at a time, oldest first. The answer slot holds Take default, Answer and Later. On the phone, swiping the conversation right takes the default and swiping left is Later; reason-gated rows get buttons only. Keys 1, 2 and 3 on desktop. Undo sits in the bottom row. |
| Brief | T-5 | Per project, a headline and a detail line in the conversation area. "Read aloud" is the orb: tap it and the app speaks, highlighting the current word. "Mark seen" sits in the answer slot. |
| Watch | T-8 | Projects are small wireframe spheres in the orb's style on one ring. Running builders orbit as `listen`-coloured satellites, a merge pulses `accent`, and waiting decisions glow `warm` with their count. The 2D list uses the same tokens. Drive and reduced motion get the list. |
| Ask | T-9 | The orb listens or the keyboard opens the typing form in the answer slot. The proposed card appears as a headline (title) and a detail line (project · type). |
| Voice | T-11 | The orb states above map one to one to the speech engine states. |
| Drive | T-12 | The car screen layout above. |

## Motion
- UI transitions: 300 to 420ms, `cubic-bezier(0.22, 1, 0.36, 1)`. Anything new fades and rises 10px.
- The orb's slow spin takes 30s per turn, the satellite 12s per orbit.
- Bar levels ease at 0.45 per 90ms tick.
- `prefers-reduced-motion` turns off every looping animation.

## Accessibility
- The orb is a `<button>`. Its `aria-label` is "Talk to FounderOS" when idle and "Stop" otherwise.
- The state label and the conversation are `aria-live="polite"`.
- A visible focus ring is a 3px outline in `currentColor`.
- Touch targets: 44px minimum on the phone and 64px in the car.

## What this replaces
- Looks A (glass orbit), B (holo grid) and C (aurora) and the `?look=` switch, which T-18 deletes.
- The tokens move into one `voice` theme with the shape of `LookTokens` minus `scene`, since the orb replaces the particle scene.
