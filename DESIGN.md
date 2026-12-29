# Design

The approved screens are in `design/screens/`.

When this file and a screen disagree, ask. When code and this file disagree, fix one of them
in the same change.

## Direction: gallery wall

The site is a quiet gallery. The artefacts bring all the colour.

- Every artefact hangs on the **same white mat**, with its preview at **4:3**. No artefact gets a
  bigger frame than another.
- Under each one is a **wall label**, like in a museum: title, maker, "Made with <AI>",
  kind, and a number ("No. 0412").
- **My dashboard is a green room**: its top band is the deep green. It tells you that you are in
  your own space.
- Light and dark themes. The theme follows the device setting unless the user picks one with
  the icon in the header. The icon opens a small menu. Each theme has a round swatch to the left of
  its name (one half the page colour, one half the main colour; the device option is half light, half dark),
  with a thin outline and a check mark on the current one. It changes as soon as they pick. They can also pick Sepia, Ocean, Midnight or High contrast.

Things this design refuses: gradients, glass and blur, emoji as icons, a coloured bar down one
side of a card, small labels above headings, fake numbers.

## Colour

Light theme.

| Token | Value | Used for |
|---|---|---|
| `wall` | `#ECEEEA` | Page background. |
| `mat` | `#FFFFFF` | Artefact mats, cards, fields, dialogs. |
| `ink` | `#161917` | Main text, selected chip. |
| `ink-2` | `#2E3330` | Body text on white. |
| `muted` | `#3F4541` | Secondary text. |
| `muted-2` | `#555B57` | Small details (number, dates). Passes 4.5:1 on `wall`. |
| `line` | `#D3D7D2` | Dividers. |
| `field-line` | `#C9CEC8` | Field and outline-button borders. |
| `room` | `#1D4A3B` | Primary buttons, links, dashboard band, focus ring. |
| `room-hover` | `#163A2E` | Primary button hover. |
| `room-tint` | `#DDE8E2` | Selected state (voted, saved, active tab pill). |
| `segment` | `#DDE3DD` | Segmented control track, active nav item. |
| `danger` | `#8A2A1B` | Report, delete, hide. |
| `danger-tint` | `#F6DED9` | Danger badges. |
| `warn-tint` | `#F7EBD6` | Warning notes (text `#4A3500`, border `#E2C48E`). |

Dark theme.

| Token | Value |
|---|---|
| `wall` | `#151816` |
| `mat` | `#23282A` (artefact mats), `#1F2320` (cards, fields, bars) |
| `ink` | `#ECEFEB` |
| `muted` | `#B8C0BA` |
| `muted-2` | `#A9B1AB` |
| `line` | `#2E3430` |
| `field-line` | `#3A413C` |
| `room` | `#8FD0B2` (text on it: `#0E2A20`) |
| `room-tint` | `#2C5E4D` |
| `segment` | `#262B27` |
| `danger` | `#FF9B8A` (text on it: `#2A0D08`), tint `#4A1F18`. Added in Phase 3 for contrast. |
| text on `room-tint` | `#ECEFEB` (avatars, badges). Added in Phase 3 for contrast. |

Extra themes (values in `src/styles/tokens.css`). Each one passes the same contrast checks.

| Theme | Starts from | Look |
|---|---|---|
| Sepia | Light | Cream paper, brown accents and dashboard band. |
| Ocean | Light | Pale blue-grey, deep blue accents and band. |
| Midnight | Dark | Black background, soft blue accents, navy band. |
| High contrast | Light | Black on white. Borders are black, and cards get a border instead of a shadow. |

Artefact previews keep their own colours in every theme. That is the point of the gallery.

## Type

- One family: **Schibsted Grotesk** (Google Fonts, weights 400, 500, 600, 700, 800). Self-host it.
- Code only: **JetBrains Mono** 400, in the code box on Publish and in "See the code".
- Numbers in counts and tables use `font-variant-numeric: tabular-nums`.

| Role | Size / weight / tracking |
|---|---|
| Page title (Browse) | 52px / 800 / -0.03em, line height 1.04 |
| Page title (other) | 40–48px / 800 / -0.03em |
| Artefact title (detail) | 34px / 800 |
| Section title | 26–28px / 800 / -0.02em |
| Card title | 18px / 700 |
| Body | 15–17px / 400, line height 1.5 |
| Label meta | 14px (maker), 13px (kind and number) |
| Button | 14–16px / 700 |

Sentence case everywhere. No all-caps labels.

## Space and shape

- Spacing steps: 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 80 px.
- Content max width: 1280px, side padding 32px (20px on phones).
- The artefact frame is 4:3. On phones (up to 600px) it is tall instead: 75% of the screen height, at most 560px.
- Browse grid: `repeat(auto-fill, minmax(280px, 1fr))`, gap 48px rows / 32px columns.
- Radius: mat 4px, preview inside mat 2px, buttons and fields 10px, cards 6–8px, dialogs 12px,
  chips fully round.
- Shadow on mats and cards: `0 1px 2px rgba(22,25,23,.08)`. On hover:
  `0 10px 24px rgba(22,25,23,.12)` and lift 2px.

## Components

- **Plate** (artefact card): mat with 14px padding → 4:3 preview → wall label → actions row
  (Vote with count, Add to dashboard). Saved state: "On your dashboard" with a tick, room-tint.
- **Buttons:** primary (room fill, white text), outline (field-line border), danger (danger fill).
  Height 44–52px. Press moves down 1px.
- **Segmented control:** Newest / Top voted, and the same shape for other two-way choices.
- **Chips:** kind filters. Selected = ink fill, white text.
- **Fields:** 48px tall, label above, help or error text below. Errors in `danger`, with an icon,
  and say how to fix it.
  Dropdowns draw their own arrow, 14px from the edge like the text (`.select` in `base.css`).
- **Safe-box note:** lock icon + "Runs in a safe box. It can’t see your account or your files."
  Shown under every running artefact.
- **Removed tile:** dashed border, grey tile, "Its maker removed it", Remove button.
- **Icons:** simple stroke icons, 2px, round caps. Use one library (Lucide is fine).

## Motion

- Plate hover: lift 2px + shadow, 250ms, ease-out.
- Buttons: colour change 150ms, press 1px.
- No scroll animations. Respect `prefers-reduced-motion` (turn lifts off).

## Screens (website)

| Screen | Canvas file |
|---|---|
| Browse (home) | `Main.dc.html` |
| Artefact page | `Web-Artefact.dc.html` |
| Publish | `Web-Publish.dc.html` |
| My dashboard | `Web-Dashboard.dc.html` |
| Sign in + check your email | `Web-SignIn.dc.html` |
| Maker profile | `Web-Profile.dc.html` |
| Report dialog | `Web-Report.dc.html` |
| Admin reports | `Web-Admin.dc.html` |
| Empty and error states | `Web-States.dc.html` |
| Browse, dark | `Web-Browse-Dark.dc.html` |

App screens are for later and have no current designs. They will use the same tokens. The app adds a bottom bar:
Browse, Dashboard, Publish, Profile.

## Open design items

- Real product name and logo. The current mark (an outlined square with a green base) is a stand-in.
- Real Google and GitHub logos on the sign-in buttons (use their official assets).
- Social share image for artefact pages.
