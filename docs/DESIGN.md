# Missing Events: design

The approved design for every screen. Read this before any UI work. Build to the screenshots; when a screenshot and this file disagree, this file wins.

- **Editable source:** [Paper file](https://app.paper.design/file/01MAMHDCN30FJPAYC726H3A608/Pa1) (needs access). Use only the screens named in the table below. Ignore anything called "version 2" or "Revolut style", and the plain "Home, desktop" and "Home, phone".
- **Style:** quiet and warm, after ElevenLabs. Large light headlines, warm neutrals, thin lines, black pill buttons. No shadows, gradients or decoration.
- **Sample data:** names, times and amounts in the screenshots are made up.

## Screens

| Screen | Route | Desktop | Phone |
|---|---|---|---|
| Home | `/` | [light](design/home-desktop-light.jpg), [dark](design/home-desktop-dark.jpg) | [light](design/home-phone-light.jpg), [dark](design/home-phone-dark.jpg) |
| Home, nothing wrong | `/` | [dark](design/home-nothing-wrong-desktop-dark.jpg) | [dark](design/home-nothing-wrong-phone-dark.jpg) |
| Events | `/events` | [light](design/events-desktop-light.jpg), [dark](design/events-desktop-dark.jpg) | [light](design/events-phone-light.jpg) |
| Event details | panel on `/events` | [light](design/event-details-desktop-light.jpg), [dark](design/event-details-desktop-dark.jpg) | [dark](design/event-details-phone-dark.jpg) |
| Events, none yet | `/events` | [light](design/events-none-yet-desktop-light.jpg) | [light](design/events-none-yet-phone-light.jpg) |
| Events, loading | `/events` | [dark](design/events-loading-desktop-dark.jpg) | not drawn |
| Send again, confirm | dialog on `/events` | [light](design/send-again-desktop-light.jpg), [dark](design/send-again-desktop-dark.jpg) | not drawn |
| Apps | `/apps` | [light](design/apps-desktop-light.jpg), [dark](design/apps-desktop-dark.jpg) | [light](design/apps-phone-light.jpg) |
| Add an app | from `/apps` | [dark](design/add-app-desktop-dark.jpg) | [dark](design/add-app-phone-dark.jpg) |
| Send test events | `/simulator` | [light](design/send-test-events-desktop-light.jpg), [dark](design/send-test-events-desktop-dark.jpg) | [light](design/send-test-events-phone-light.jpg) |

Where only one theme is pictured, the other has the same layout and swaps the colors below. Editing an app reuses the Add an app form.

## Colors

| Role | Light | Dark | Use |
|---|---|---|---|
| `page` | `#FFFFFF` | `#1D1A16` | Page background, text on the action button |
| `panel` | `#F8F6F4` | `#2B2722` | Panels, current page and tab, selected rows |
| `line` | `#E1DDD9` | `#4C4741` | Row dividers, loading blocks |
| `text` | `#34302A` | `#F8F6F4` | Main text |
| `text-quiet` | `#4C4741` | `#C8C3BE` | Secondary text |
| `mark` | `#777169` | `#A6A19A` | Input and checkbox borders, "arrived" bars |
| `action` | `#1D1A16` | `#F8F6F4` | The main button, checked controls |
| `delivered` | `#538E75` | `#7CAE98` | "Delivered" bars |
| `delivered-text` | `#0E553D` | `#A7CFBC` | Delivered and working text |
| `failed` | `#D52236` | `#FA6F6E` | Failure marks, border of a field with an error |
| `failed-text` | `#8A001A` | `#FFAAA6` | Failure text |

- The theme follows the device setting. There is no switch.
- Every text pair is at least 4.5:1, and every mark at least 3:1. Keep it that way when adding a color.
- Color never carries a status alone. The words always say it: "Gave up 03:12", "Delivered".

## Type

Inter for words. JetBrains Mono for times in lists, event types, addresses and JSON, with `tabular-nums`.

| Role | Desktop | Phone |
|---|---|---|
| Headline | 48/54, weight 300, -0.03em | 36/42, weight 300, -0.025em |
| Section | 24/32, weight 300, -0.01em | 20/28, weight 300 |
| Body and navigation | 16/24, weight 400 or 500 | 16/24 |
| Rows and secondary | 14/20 | 14/20 |
| Axis and phone tabs | 12/16 | 12/16 |

## Layout

- **Desktop:** 1440 wide with 1088 of content. The top bar is 64 high: product name left, Home, Events and Apps in the center, "Send test events" right. The current page has a `panel` pill.
- **Phone:** 390 wide with 16 at the sides. Product name and "Send test events" on top, Home, Events and Apps as tabs at the bottom. Rows stack. Event details fill the screen, with a back link.
- **Spacing:** steps of 8, with 4 inside small groups. 16 radius on panels, 8 on inputs, full on pills.
- **Lines:** 1 px dividers between rows. No boxes inside boxes.

## Parts

- **Main button:** `action` pill, 48 high (44 in bars). One per view. A second choice is an outlined pill.
- **Panel:** `panel` background, 16 radius, no border.
- **Event row:** checkbox, time, customer, event type, then one result per app. Failed events come first.
- **Selection bar:** appears when rows are ticked. Count and Clear on the left, "Resend 2 events" on the right.
- **Details panel:** 640 wide on desktop. In order: customer, app tabs, the app's last answer, every try, event body with Copy, headers. The resend button stays at the bottom.
- **Outage timeline:** one bar per event, on real times. It is a record of what happened, not a decorative chart.
- **Field:** label above, 48 high, `mark` border. An error turns the border `failed`, with an icon and a sentence saying what to do.
- **Loading:** still `line` blocks in the shape of the rows. No spinners.
- **Icons:** Lucide outline, 16 px with a 1.5 px stroke; 20 px in the phone tabs.

## Behavior

- `J` and `K` move between rows, `Enter` opens one, `Esc` closes it, `/` starts a search.
- Every control has a visible keyboard focus ring. It is not drawn in the screenshots: use a 2 px `action` outline with a 2 px gap.
- Touch targets are at least 44 px on phones.
- Resending an event an app already accepted asks first. Resending never removes earlier tries.
- Long names wrap on phones and shorten with "…" in the desktop table.

## Words

Plain and specific, said the way Riya would. "Gave up" not "dead", "Resend" not "replay", "try" not "attempt", "Send test events" not "Simulator". Code may keep the technical names.

## Correct when building

Three phone screenshots have small text faults. Do not copy them:

- **Event details:** keep the app's answer on one line; the closing `}` should not wrap alone.
- **Apps:** break a long address after the domain, not inside a word.
- **Home, nothing wrong:** break the headline as "Everything was / delivered. / Nothing needs you."
