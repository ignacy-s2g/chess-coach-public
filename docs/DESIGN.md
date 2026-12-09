# Chess Coach: design brief (v5)

Written before any code, using the frontend-design, apple-design and ux-motion skills. The app's markup, CSS and motion follow this file.

## Subject
A private chess teacher for one adult learner (about 570 rating) on a Mac. Main job: practise your own mistakes while a teacher explains them. Secondary: see what you keep getting wrong.

## Critique of v4 (why it reads as generic)
- Near-black green with one brass accent is the "dark plus one accent" default.
- The overview is a grid of identical rounded cards and bars with the same border and radius.
- The paper speech bubble is a chat widget; it does not feel like a teacher.
- Motion is mostly a shake and a fade. The board never moves a piece.

## Concept: the classroom chalkboard
The whole window is the teacher's chalkboard. The board sits on it in a walnut frame. Henrik hangs in a wooden picture frame beside it and writes his advice on the slate in chalk handwriting. Arrows and bars are drawn in chalk. The subject's own materials (slate, chalk, walnut, brass) carry the look, not a template.

One bold element: Henrik's chalk writing. Everything else stays quiet.

## Tokens
| Token | Value | Use |
| --- | --- | --- |
| slate | `#1b3a31` | page, the chalkboard |
| slate-deep | `#13271f` | header, popover |
| chalk | `#f1eee4` | text, outlines |
| chalk-dim | `#a8bdb3` | secondary text |
| chalk-yellow | `#f0d36a` | the one accent: primary buttons, selected, focus |
| chalk-red | `#ea7a62` | mistakes, blunder bars |
| walnut | `#4a3020` | board frame; picture frame `#6a4a30` |
| squares | `#f0d9b5` / `#b58863` | classic light and dark squares |

Type: Iowan Old Style / Palatino for the wordmark, headings and big figures (tight tracking, -0.02em at display sizes). Chalkboard SE (a font every Mac has) for Henrik's words only, 21px, line-height 1.55. system-ui for controls. No all-caps labels, no eyebrows, no numbered markers.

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
Left-aligned content. Board is the hero and always fits the window height. Henrik's column is sticky.

Overview has no cards: three large figures set in serif with thin chalk dividers, then chalk-drawn bars (rough edge) for recurring mistakes, phases and the game-by-game ticks.

## Apple design rules applied
- Header is a translucent material (`backdrop-filter`) with a bright top edge; solid under reduced transparency.
- Segmented control for Overview and Lessons with a thumb that springs to the chosen tab and can be interrupted.
- Dragging a piece is 1:1 with the pointer; a dropped-wrong piece returns with a spring that starts from where it was released.
- Games panel grows from its button (origin-aware) and closes faster than it opens.
- Large type tracks tighter, body stays at normal tracking.
- Support reduced motion, reduced transparency and more contrast.

## UX motion rules applied
- Press feedback within 100 ms (scale .97). Small feedback 100 to 150 ms, UI changes 150 to 300 ms.
- Chips stagger in 40 ms apart, only when the Lessons tab opens (not on every refresh).
- Wrong move: shake. Piece returns with a slight overshoot spring (damping about .8, because the drop carried momentum).
- Right answer: a chalk check draws itself on Henrik's frame and he nods once. This is the one moment of celebration; everything frequent stays quiet.
- Tab content changes cross-fade; close is faster than open.
- Everything honours `prefers-reduced-motion` with a plain fade or no motion.

## Self-critique of this plan
- Green plus yellow could still read as "dark with an acid accent". It is justified by slate and chalk, and yellow is used sparingly (primary action, selection, focus), never for decoration.
- The handwriting face risks poor legibility. It is used only for short coaching lines at 21px; all controls and data stay in system fonts.
- Chalk texture is a small SVG displacement filter on bars and arrows only, so it cannot hurt readability or speed.
