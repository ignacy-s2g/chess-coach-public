# Chess Coach: design brief (v5)

Updated for v15: panels, stat cards and pill chips. This replaces the v4 critique below where they differ.

Written before any code, using the frontend-design, apple-design and ux-motion skills. The app's markup, CSS and motion follow this file.

## Subject
A private chess teacher for one adult learner (about 570 rating) on a Mac. Main job: practise your own mistakes while a teacher explains them. Secondary: see what you keep getting wrong.

## Critique of v4 (why it reads as generic)
- Near-black green with one brass accent is the "dark plus one accent" default.
- The overview is a grid of identical rounded cards and bars with the same border and radius.
- The paper speech bubble is a chat widget; it does not feel like a teacher.
- Motion is mostly a shake and a fade. The board never moves a piece.

## Concept: the classroom chalkboard
The whole window is the teacher's chalkboard. The board sits on it in a walnut frame. Henrik hangs in a wooden picture frame beside it and writes his advice on the slate in chalk handwriting. Arrows are drawn in chalk. The subject's own materials (slate, chalk, walnut, brass) carry the look, not a template.

One bold element: Henrik's chalk writing. Everything else stays quiet.

## Tokens
| Token | Value | Use |
| --- | --- | --- |
| slate | `#1b3a31` | page, the chalkboard |
| slate-deep | `#13271f` | header, popover |
| chalk | `#f1eee4` | text, outlines |
| chalk-dim | `#a8bdb3` | secondary text |
| chalk-yellow | `#f0d36a` | the one accent: primary buttons, focus, the exercise chip, the gauge's even mark |
| chalk-red | `#ea7a62` | mistakes, blunder bars |
| walnut | `#4a3020` | board frame; picture frame `#6a4a30` |
| squares | `#f0d9b5` / `#b58863` | classic light and dark squares |

Type: Iowan Old Style / Palatino for the wordmark, headings and big figures (tight tracking, -0.02em at display sizes). Chalkboard SE (a font every Mac has) for Henrik's words only, 19px, line-height 1.5. system-ui for controls. No all-caps labels, no eyebrows, no numbered markers.

Sizes in use: 20px wordmark, 18px headings (16px for headings inside the disclosure), 30px figures, 19px Henrik, 14px rows and controls, 12 to 13px meta. Nothing else.

## Layout (Mac window, about 1240 x 800)
```
+----------------------------------------------------------------+
| Chess Coach        ( Overview | Lessons )      status Voice Games|  translucent header
+--------------------------------------------+-------------------+
|  Henrik's notes / report                    |  [frame] Coach    |
|  or                                         |   Henrik          |
|  chips: pattern lessons                     |                   |
|  +-------------------------+                |  chalk writing    |
|  |  8  board               |                |  on the slate     |
|  |  ...  coordinates       |                |                   |
|  +-------------------------+                |  [Show answer]    |
|   Previous   1 of 7   Next                  |  actions          |
+--------------------------------------------+-------------------+
```
The two columns sit centred in the window. Board is the hero; it shrinks with the window height, down to 320px. Henrik's column is a sticky panel.

"What to fix first" is the main content: smooth bars on a faint track, in one panel. The four totals are four small cards above it. Phases and the game-by-game ticks are behind a "Phases and game by game" disclosure, closed by default.

## Calmer pass (v6)
Why: the first screens asked for too much at once (four big figures, five bars, a chart, a timeline, a large coach portrait and a long paragraph; on Lessons, seven buttons after reveal). Nothing was removed. Things moved one level down or lost weight.

- **One primary action per state.** `setButtons()` sets `data-view` on the action bar; CSS fills exactly one button:

| State | Filled (primary) | Quiet |
| --- | --- | --- |
| Trying a move | none: the board is the primary | Hint, Show answer, Ask |
| After reveal, comparing | Explain the better move | Explain my move, Start over (Back and Next hidden) |
| Walking a line | Next move | Back, Explain my move, Explain the better move, Start over |

- **Quiet by default.** Pattern chips are outlined pills, the chosen one solid chalk; the exercise chip is outlined yellow. Ask and the action bar use outlines; only the one primary button per state is filled. A filled primary that is disabled (no engine line yet, or a walkthrough step still being worked out) shows dimmed, and no other button takes its place.
- **Smaller Henrik.** A 96px portrait, 19px chalk writing and a shorter writing area, so the board stays the hero.
- **Narrow window (760px and under).** The header wraps, and the status line takes its own full-width row so errors stay readable. Voice and Settings move to the right at 640px and under.
- **Motion cut back.** The chip stagger on each Lessons open is removed (a tab opens often, so it stays calm). The tab thumb now glides with ease-out and no overshoot, because a tap carries no momentum. The board's wrong-move shake, the drop spring and the chalk check are unchanged.

## Apple design rules applied
- Header is a translucent material (`backdrop-filter`) with a bright top edge; solid under reduced transparency.
- Segmented control for Overview and Lessons with a thumb that glides (ease-out) to the chosen tab and can be interrupted.
- Dragging a piece is 1:1 with the pointer; a dropped-wrong piece returns with a spring that starts from where it was released.
- Games panel grows from its button (origin-aware) and closes faster than it opens.
- Large type tracks tighter, body stays at normal tracking.
- Support reduced motion, reduced transparency and more contrast.

## UX motion rules applied
- Press feedback within 100 ms (scale .97). Small feedback 100 to 150 ms, UI changes 150 to 300 ms.
- No stagger on tab open: it is frequent, so it is removed (frequency of use).
- Wrong move: shake. Piece returns with a slight overshoot spring (damping about .8, because the drop carried momentum).
- Right answer: a chalk check draws itself on Henrik's frame and he nods once. This is the one moment of celebration; everything frequent stays quiet.
- Tab content changes cross-fade; close is faster than open.
- Everything honours `prefers-reduced-motion` with a plain fade or no motion.

## Self-critique of this plan
- Green plus yellow could still read as "dark with an acid accent". It is justified by slate and chalk, and yellow is used sparingly (primary action, focus, exercise, even mark), never for decoration.
- The handwriting face risks poor legibility. It is used only for short coaching lines at 21px; all controls and data stay in system fonts.
- Chalk texture is a small SVG displacement filter on arrows only, so it cannot hurt readability or speed.
