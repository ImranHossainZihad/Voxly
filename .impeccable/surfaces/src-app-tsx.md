---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/screens/Assistant.tsx"]
---

# Voxly AI app shell (main window + floating assistant)

Scope: every screen of the desktop app (Translate, History, Settings incl. AI, Onboarding) and the floating assistant. Mode: operate.
Audience and job: Bangla speakers turning speech into English for work and personal chat, many times a day, mostly from the global shortcut.
Constraints: dark primary, light supported; no plain/boring, no glossy or over-colourful, no copy of other AI apps, no heavy or slow animation. Bangla text first-class.

## Direction contract

THESIS: Nakshi kantha: speech is sewn into English. Refuses the category default of a graphite utility with one violet accent and glowing mic.

OWN-WORLD: Indigo-black cloth ground, darker indigo sidebar, cream thread text. Thread colours do jobs: madder red = recording/live and errors, turmeric = primary action and selection, indigo-blue thread = working/progress, leaf green = done. Separators and containers use running-stitch (dashed) lines, not solid rules. Light: unbleached cotton ground, indigo ink, same threads deeper. Bangla set in Hind Siliguri (self-hosted); UI in the system sans.

STORY: The user sees at once where to speak, what they said in Bangla, the English beside it, and one Insert action. They trust it because state is always shown in the thread colour.

FIRST VIEWPORT: Left sidebar (brand, Translate / History / Settings, engine status). Work area: Bangla heading, one stitched line under it (the live voice meter / progress), tone chips, two stitched panels side by side (Bangla | English) on one baseline, bottom bar with mic, timer, Copy and turmeric Insert.

FORM: The sewn stitch line is the signature move: while recording its stitches appear with the voice, while working they travel along the line, when done the line closes in green. Position on my list: 1 (picked by user). seed:1517743406e2776b

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
