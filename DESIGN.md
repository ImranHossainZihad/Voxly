---
name: Voxly AI
description: Bangla speech and text sewn into natural English, on a global shortcut.
colors:
  bg: "oklch(0.19 0.006 270)"
  surface: "oklch(0.225 0.007 270)"
  surface-2: "oklch(0.27 0.008 270)"
  sidebar: "oklch(0.165 0.005 270)"
  line: "oklch(0.35 0.01 270)"
  line-strong: "oklch(0.46 0.01 270)"
  ink: "oklch(0.93 0.012 85)"
  ink-2: "oklch(0.76 0.012 85)"
  ink-3: "oklch(0.64 0.01 270)"
  accent: "oklch(0.77 0.13 78)"
  accent-hover: "oklch(0.82 0.12 80)"
  accent-soft: "oklch(0.3 0.045 78)"
  on-accent: "oklch(0.19 0.006 270)"
  live: "oklch(0.62 0.17 32)"
  work: "oklch(0.72 0.07 240)"
  success: "oklch(0.7 0.11 150)"
  danger: "oklch(0.66 0.16 30)"
  danger-soft: "oklch(0.3 0.06 30)"
typography:
  display:
    fontFamily: "Hind Siliguri, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
  headline:
    fontFamily: "Hind Siliguri, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1
  title:
    fontFamily: "Hind Siliguri, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body-lg:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Segoe UI Variable Text, Segoe UI, Hind Siliguri, Noto Sans Bengali, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.7
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Segoe UI Variable Text, Segoe UI, Hind Siliguri, Noto Sans Bengali, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Segoe UI Variable Text, Segoe UI, Hind Siliguri, Noto Sans Bengali, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, Segoe UI Variable Text, Segoe UI, Hind Siliguri, Noto Sans Bengali, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  kbd: "5px"
  control: "9px"
  md: "10px"
  lg: "14px"
  window: "16px"
  full: "9999px"
spacing:
  2xs: "6px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "32px"
  2xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
    typography: "{typography.label}"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-2}"
  button-ghost:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
  button-danger:
    textColor: "{colors.danger}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  button-danger-hover:
    backgroundColor: "{colors.danger-soft}"
  chip-tone:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "32px"
  chip-tone-selected:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.ink}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "40px"
  select:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 32px 0 12px"
    height: "36px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "0 20px 16px"
  nav-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "36px"
  nav-item-active:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
  mic-button:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.full}"
    size: "48px"
  mic-button-recording:
    backgroundColor: "{colors.live}"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bg}"
    rounded: "{rounded.full}"
    padding: "8px 16px"
  kbd:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.kbd}"
    padding: "0 6px"
    height: "20px"
---

# Design System: Voxly AI

## Overview

**Creative North Star: "The Nakshi Kantha"**

Voxly is a quilt in progress. The ground is charcoal cloth, the text is cream thread, and shapes are patches of cloth told apart by tone, not outlined. The one sewn line is the StitchLine. Speech is the needle. While the user speaks, stitches appear along one line at the pace and weight of their voice; while the engine works, the stitches travel; when the English is ready, the line pulls taut and closes in leaf green. The whole system grows from that one move.

Colour is thread, and each thread has one job. Turmeric is the hand that acts (primary action, selection, focus). Madder is the live needle (recording, errors). Indigo-blue is work in progress. Leaf is done. Nothing else is coloured, so state can always be read from colour alone. Density is calm and desktop-native: a darker indigo sidebar, a wide work area, generous panel insets, and the system sans for UI so the app feels at home on macOS and Windows. Bangla is first-class: it is set in Hind Siliguri at large sizes and loose leading, and the main heading is in Bangla.

Dark (charcoal cloth, near-neutral, not black) is the primary appearance. Light is unbleached cotton with indigo ink and the same threads dyed deeper; every token flips under `.dark`, so components never branch on theme. The system rejects the category default it was built against: a graphite utility with one violet accent and a glowing mic.

**Key Characteristics:**
- Charcoal cloth ground, cream thread text, four thread colours with one job each.
- No outlines: containers, controls and chips are separated by fill tone (`bg` < `surface` < `surface-2` < `line` on hover); list rows get a faint 1px rule.
- The StitchLine status line is the signature: sewn by the voice, travelling while working, closing when done.
- Hind Siliguri for Bangla and display; system sans for UI.
- Flat at rest; shadows only on the things that float or must be pressed.

## Colors

Indigo-dyed ground and cream thread, with four vegetable-dye accents that each mean exactly one thing. Frontmatter values are the dark (primary) appearance; the light appearance values live in `src/styles/tokens.css` `:root` and in the sidecar.

### Primary
- **Turmeric Thread** (`accent`): the primary action (Translate, Insert, idle mic), selected tone chip, active nav icon, focus outline, caret, text selection tint (`accent-soft`). Text on it is indigo (`on-accent`), never white.

### Secondary
- **Madder Red** (`live`): recording only: the mic while recording, its swelling soft halo, the live stitches, a faint madder tint on the Bangla panel while listening, the recording timer, and the error icon in toasts. `danger` / `danger-soft` are its close sibling for destructive actions and inline error notes.

### Tertiary
- **Indigo-Blue Thread** (`work`): transcribing and translating: travelling stitches, progress status text, the "uses a cloud engine" dot.
- **Leaf Green** (`success`): done: the closed stitch line, a faint leaf tint on the English panel when the result lands, the "everything on this computer" dot, success toast check.

### Neutral
- **Charcoal Cloth** (`bg`): the window ground.
- **Deep Indigo** (`sidebar`): the sidebar, one step darker than the ground.
- **Raised Cloth** (`surface`, `surface-2`): panels and cards; `surface-2` for hover, active nav and keycaps.
- **Resting Thread** (`line`, `line-strong`): no longer drawn as borders. `line` is the hover fill for `surface-2` controls and the off track of toggles; at 40% it is the row divider, at 45% the idle StitchLine.
- **Cream Thread** (`ink`, `ink-2`, `ink-3`): primary text, secondary text, placeholders and quiet icons.

### Named Rules
**The One Thread, One Job Rule.** Turmeric acts, madder is live, indigo-blue works, leaf is done. A thread colour never decorates, and no fifth accent is added.

**The Token-Only Rule.** Components use the semantic tokens only, never raw colours; theme switching is done entirely by the `.dark` token swap.

## Typography

**Display Font:** Hind Siliguri 400/500/600 (self-hosted via @fontsource), falling back to the system sans
**Body Font:** System sans (-apple-system / SF Pro Text, Segoe UI Variable Text), with Hind Siliguri and Noto Sans Bengali in the stack for Bangla glyphs
**Label/Mono Font:** ui-monospace / SF Mono for inline code only

**Character:** A native, quiet UI sans carries the controls; Hind Siliguri, a Bangla face with a matching Latin, gives headings and every Bangla run a warmer, hand-set voice. Any element marked `lang="bn"` switches to Hind Siliguri.

### Hierarchy
- **Display** (600, 1.75rem, 1.25): one per screen, the page heading (Bangla on Translate, English elsewhere).
- **Headline** (600, 1.25rem, 1): the sidebar wordmark.
- **Title** (600, 1rem): settings group headings.
- **Body Large** (400, 1.25rem, 1.7): the Bangla and English panel text; the loose leading is for Bangla conjuncts and vowel marks.
- **Body** (400, 0.875rem): the base size of the app.
- **Label** (500, 0.8125rem): buttons, chips, panel labels, status lines.
- **Caption** (400, 0.75rem): sidebar footer, small buttons, hints; keycaps at 11px.

### Named Rules
**The Bangla First Rule.** Bangla is never set smaller than the English beside it, and always in Hind Siliguri with at least 1.7 leading in reading areas.

**The Sentence Case Rule.** No uppercase labels, tracking or eyebrows; hierarchy comes from size and weight.

## Layout

A two-column desktop shell: a fixed 224px sidebar (brand, three nav items, engine-status footer) and a scrolling work area. The window top is a draggable title region (48px on macOS for the traffic lights, 16px elsewhere in the sidebar; 40px over the work area). The Translate screen fills the window height at up to 1152px wide with a 40px gutter: heading row, stitch line, tone chips, then two equal panels (Bangla | English) on one baseline with a 16px gutter (20px from 1024px up), and a bottom bar holding mic, status, and actions. History and Settings are single reading columns at 768px max with 32px gutters and 20-32px between groups. Onboarding is a centred 512px column. The floating assistant is a compact panel inset 8px from its transparent window.

Spacing runs on a 4px base, used mainly at 6, 8, 12, 16, 20, 32 and 40px. Panels and setting rows inset their content by 20px.

## Elevation & Depth

Flat by default. Depth comes from tone (sidebar darker than ground, panels one step lighter) and from fill steps, never from borders or shadows. Shadows exist in three steps and are reserved for things that float or must be pressed.

### Shadow Vocabulary
- **Pressable** (`--shadow-sm`): the primary button and the toggle knob.
- **Raised** (`--shadow-md`): the idle mic button.
- **Floating** (`--shadow-lg`): toasts and the floating assistant window.

Dark shadows are black at 25-65%; light shadows are indigo-tinted at 6-30%. Exact values are in the sidecar.

### Named Rules
**The Flat Cloth Rule.** Panels, cards and settings groups carry no shadow. Only floating windows, toasts and pressable primary controls lift.

## Shapes

Soft rectangles and full pills. Controls round at 9px, fields and inline notes at 10px, panels and cards at 14px, the assistant window at 16px (a full pill while it is the small speaking bar), and chips, the mic, toggles and toasts are full pills. There are no resting borders; shapes read by fill tone. The only dashed line is the drawn 9-on/7-off StitchLine. Focus is a thin 2px solid turmeric ring at 45%, 1px offset.

### Named Rules
**The No Outline Rule.** Nothing has a resting border. Panels, groups, cards and lists are `surface` patches on `bg`; controls, chips and option cards are `surface-2` fills, with `line` on hover. List rows divide with one faint 1px rule (`.divide-soft`). The StitchLine is the only dashed line in the app. The one exception is the floating assistant window, which keeps a faint 1px `line`/50 edge so it reads over other apps.

**The Taut Thread Rule.** State is shown by fill and colour, never by an outline: selected is `accent-soft` fill with turmeric text or icon, listening is a faint madder tint, done is a faint leaf tint. Keyboard focus is a thin 2px turmeric ring at 45% with a 1px offset, so focus never makes a control look bigger.

## Components

### Buttons
Tactile and quiet; one turmeric action per view.
- **Shape:** gently rounded (9px), 36px tall (28px small), 14px horizontal padding (10px small), icon gap 8px.
- **Primary:** turmeric fill, indigo label, semibold, small shadow. Used for Translate, Insert and the onboarding next step.
- **Secondary:** `surface-2` fill, `line` fill on hover, no border.
- **Ghost:** no border, `ink-2` text, `surface-2` fill on hover (Cancel, Regenerate, Clear all).
- **Danger:** `danger-soft` fill with `danger` text, slightly brighter on hover, no border.
- **States:** 150ms colour/border transitions, press scales to 0.97, disabled at 45% opacity.
- **Icon button:** 32px square, 10px radius, `ink-2` icon brightening on hover; always labelled.

### Chips
- **Style:** tone chips (Professional, Casual, Formal, Friendly, Concise) are 32px pills (24px compact in the assistant), `surface-2` fill, `ink-2` label, `line` fill on hover.
- **State:** selected is `accent-soft` fill with turmeric text; it is a radio group.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** `surface` on the `bg` ground.
- **Shadow Strategy:** none (Flat Cloth Rule).
- **Border:** none; groups divide their rows with the faint `.divide-soft` rule.
- **Internal Padding:** 20px horizontal, 16px vertical for setting rows.

### Inputs / Fields
- **Style:** no border. Selects are `surface-2` with a chevron (native appearance off); text inputs are `bg` wells inside `surface` groups, or `surface` on the page. 10px radius (9px for selects), 36-40px tall.
- **Focus:** fields step up one fill level (`surface-2`); buttons and selects show the thin focus ring. Caret is turmeric.
- **Error:** inline error note: `danger-soft` fill, no border, message plus the one action that fixes it.

### Navigation
Sidebar items are 36px rows with a 16px icon and label, 9px radius. Rest: `ink-2`, hover `surface` fill. Active: `surface-2` fill, `ink` medium label, turmeric icon. The sidebar is separated from the work area only by its darker `sidebar` tone.

### Mic Button
A full circle, 48px (64px large). Idle it is the turmeric primary with a raised shadow; when a result exists and Insert becomes primary it goes quiet (`surface-2` fill). Recording it turns madder with a stop square and a soft madder halo (`live`/25) that swells with the voice level.

### StitchLine (signature)
A 28px-tall full-width line under the heading (and under the assistant title bar) that shows state in thread colour:
- **Idle:** 1.5px `line` stitches at 45% opacity, 9 on / 7 off.
- **Live:** a faint resting stitch with madder stitches sewn on top, one every 140ms on a 16px pitch, each angled and thickened by the voice level at that moment, so the line is a record of what was said.
- **Work:** 2.5px indigo-blue stitches travelling along the line (600ms linear loop).
- **Done:** leaf stitches close into a solid line (450ms, ease-out).
- **Error:** madder, static.

### Toasts
Ink-on-ground inverted pills at the bottom centre, with a leaf check or madder alert icon, at most three, entering with the 220ms rise.

## Do's and Don'ts

### Do:
- **Do** separate shapes by fill tone only; keep the StitchLine as the single dashed line. **Don't** add borders or outlines to containers, controls or chips, and never nest one outline inside another.
- **Do** give each thread colour its one job: turmeric acts, madder is live, indigo-blue works, leaf is done.
- **Do** keep one turmeric primary action per view, with indigo text on it.
- **Do** set Bangla in Hind Siliguri at the larger size with 1.7 leading, and mark it `lang="bn"`.
- **Do** show every engine state on the StitchLine and in the status text, in its thread colour.
- **Do** keep motion short (150-220ms, ease-out `cubic-bezier(0.22, 1, 0.36, 1)`) and let reduced motion collapse it.

### Don't:
- **Don't** use rules except the faint 1px `.divide-soft` between list rows.
- **Don't** add a fifth accent, gradients or glow: no violet accent, no glowing mic, no graphite ground.
- **Don't** put shadows on panels, cards or settings groups.
- **Don't** use raw colours in components; use the semantic tokens so the `.dark` swap stays the only theme switch.
- **Don't** use uppercase eyebrows or tracked labels.
