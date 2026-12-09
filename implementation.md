# Care Wishes PDF redesign implementation

## Goal

Make the exported guide easy to scan during a care decision and comfortable to read in full. A reader opening the first page should quickly find the recorded CPR preference, the ventilation instruction and its specific limit, and who can act on the guide. Keep every condition attached to the instruction it qualifies.

This plan covers the print export from `care-wishes/`. The baseline is the 16-page A4 [latest.pdf](latest.pdf), reviewed as rendered pages. Page references below describe the baseline. Print behavior, keyboard navigation, and PDF reading order require verification during implementation.

## 1. Rebuild the immediate decision reference

On page 1, the cover and priorities card take up much of the first screenful before the reader reaches treatment instructions. The CPR scenarios fill a narrow bold column while the instruction sits at the top of a mostly empty cell. Acceptable outcomes and protected limits continue onto page 2 without their own clear hierarchy.

In `care-wishes/app.js`, update `appendQuickReference()` and the presentation of `criticalReferenceRows()`:

- Reduce the cover to the guide title and a compact identity, date, and status line.
- Put a compact representative block immediately below the title. Keep contact details, appointment status, and document status together. Make formal appointment status explicit beside the representative's name.
- Follow with full-width CPR and mechanical ventilation blocks. Give each block a treatment heading and clearly labeled instruction type. Use a short lead for the recorded action and a list for its applicable situations. Give delegated CPR its own clearly labeled group. Keep the ventilation-specific duration limit within the ventilation block and visually distinct from any review interval or general trial duration.
- Give acceptable outcomes and protected limits separate headings. Use bullets for minimum abilities when multiple are recorded. Place ranked priorities after the urgent instructions and limits while keeping their original order.
- Keep the four-step checklist and legal notice in the immediate reference. On page 2, the two index columns nearly touch and bullets run into the neighboring page numbers. Use a single-column index with wrapping titles and right-aligned page numbers. Let longer exports use more pages.

Keep the underlying policy and validation logic, recorded wording, instruction strengths, conditions, exceptions, and legal notices intact. Derive each treatment block from the same data used by the detailed guide.

## 2. Establish a consistent print layout

Pages 3–13 alternate between heavily compressed tables and unused space at the bottom of several pages. On page 13, three narrow columns make the authority matrix especially hard to scan. Page 14 shows a clearer pattern in its spending summary, where the amount and its scope are easy to pair.

In `care-wishes/style.css`, consolidate the print-specific guide rules under `#print-guide`. Apply the same dimensions and type styles during measurement and printing. Keep the existing serif headings, sans-serif body, and green accent. Use these values as starting points and adjust after reviewing a fresh export.

| Element | Target |
| --- | --- |
| A4 page margins | 15 mm on all sides with content aligned to a common left and right edge |
| Document title | 22–23 pt with a 1.15 line height |
| Section heading | 15–16 pt with 16 pt above a new section and 6 pt below its heading |
| Subheading | 11–12 pt with 10–12 pt above and 4–6 pt below |
| Body and table text | Body 10.5–11 pt with a 1.4 line height. Table text at least 10 pt with a 1.35 line height |
| Table cells and callouts | 4–5 pt vertical and 6–8 pt horizontal cell padding. 8–10 pt callout padding |
| Running title and footer | 8.5–9 pt, with enough room for a wrapped identity line |

- Use tables for comparable values, such as duration limits and costs. Keep one left alignment for equivalent label columns and right-align numeric values where comparison benefits.
- In `appendAuthorityMatrix()`, render a full-width block per decision, with the decision-maker immediately below the heading and the remaining roles, conditions, and fallback as labeled lines. Use stacked label/value groups for nested records like the long visitor and communication entries on page 15.
- Retain one spending summary with total, monthly, and per-expense scopes clearly labeled. Keep protected resources and the instruction to apply all applicable limits together alongside the figures.
- On page 16, present sharing recipients as a labeled list and use a consistent two-field signing layout. Keep the signer name, role, signature line, and date line together. Preserve writing room and the signed image's aspect ratio.
- Reserve tinted surfaces for critical instructions and summaries. Give statuses legible text that carries the meaning in grayscale. Drop the vertical edge tabs and use the reclaimed 6 mm to align content with the footer. Show a single running section label where it helps orient readers.

## 3. Paginate by reading unit

Page 2 starts the ventilation chapter at the bottom and immediately continues it on page 3. Page 14 starts finances below a fragment of the authority matrix, while page 15 starts with one leftover finance topic. Browser-generated metadata also repeats the title, local URL, timestamp, and page count around the guide's own footer.

- In `paginateReference()`, start the decision-making guide on the page after the immediate reference. Elsewhere, keep a section title and its introduction with its first substantive item. Give a long section a continuation label only when it actually spans pages. Use one visible label for a section that opens midstream.
- Change the current independent page dimensions into shared print geometry. A4 with 15 mm margins provides a 180 × 267 mm content box. Derive the measured body height from that box after allowing for header, footer, and a small safety gap. The current 239 mm probe and 247 mm sheet height leave part of the available box unused. Measure the actual running lines when names or headings wrap.
- Repeat table headings on continuation pages and split at row boundaries. Keep status labels with their relevant text. Treat each acknowledgement as its own keep-together block so a long signer list can flow. Let genuinely oversized content use well-tested browser flow with no clipping or guessed page numbers.
- Assign index page numbers after initial placement, then validate with the page-number column occupied. Reserve its width during measurement, or rerun pagination if adding page numbers changes placement. Check each section link still points to the first printed occurrence and each footer matches the physical page.
- Keep the generated document footer as the primary page count. Since the export calls `window.print()`, verify output with browser headers and footers disabled. Where the browser controls that setting, add a short instruction beside the export action and verify the guide remains readable with the setting enabled.

## Acceptance checks

1. Export a confirmed guide with synthetic data covering multiple CPR situations, delegated CPR, a ventilation-specific duration limit, several minimum abilities, and several named signers. At 100% PDF zoom, ask a reviewer to locate CPR, ventilation, and representative status from the first page without reading the detail chapters.
2. Export a sparse draft, a fully populated guide, and a stress case with long names, contacts, instructions, and an oversized note. Check that late content, warnings, and signatures survive pagination. Compare the exported policy values, conditions, strengths, and legal notices with the existing guide before release.
3. Compare the new A4 PDF with the baseline at 100% and on a grayscale print. Check common column edges, heading spacing, wrapped index entries, readable cells, and one coherent continuation label per page. Look for clipped text, blank sheets, orphan headings, fragmented signer blocks, and recurring bottom gaps from the measurement budget.
4. Check physical page numbers and index destinations in the supported browsers, including the flowing fallback. Use a PDF viewer to follow links where supported and walk through selectable text or screen-reader order. Verify export in draft and confirmed states and check that the on-screen guide still lays out correctly.

Implement the first-page hierarchy and shared print styles first. Then update the detailed layouts and remeasure pagination with the new typography. Let readability and correct grouping determine the final page count.
