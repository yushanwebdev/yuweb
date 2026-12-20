# Manual checks (for a person, not automatable here)

Run against `npm run dev -w sites/personal` (http://127.0.0.1:4173) or the
deployed site. Record date, browser/AT versions and result.

## Screen readers

1. **VoiceOver + Safari (macOS)**: VO-U → Headings: one H1 per page, sections as H2.
   VO-U → Landmarks: banner, navigation "Main", main, contentinfo.
2. From the top, Tab once: "Skip to content" is announced; Enter moves to main.
3. Main nav announces the current page ("current page").
4. `/projects/`: each project heading is a link; images are skipped (decorative).
5. `/contact/`: the email link is announced as a link with the address.
6. Form build (`CONTACT_ACTION=/contact/`, test server `node tests/support/server.ts`,
   port 4302): submit with only an email → error page announces "There is a
   problem"; each summary link moves focus to its field; the field announces
   "invalid" and its error text.
7. **NVDA + Firefox (Windows)**: repeat 1–6 (H, D, Tab, F).

## Devices and browsers

8. A midrange Android phone (Chrome) and an iPhone (Safari): every page at
   default and largest text size; no horizontal scrolling; tap targets usable.
9. Desktop Safari: 400 % zoom on `/projects/` and `/writing/<post>/`.
10. Windows High Contrast: focus outline and borders visible on nav, cards, form.
11. Print `/cv/` to PDF: no nav/footer, external link URLs printed.
12. Open `.out/personal/index.html` directly from disk: styles and images load
    (directory links show a folder listing — known, decision 0001).
