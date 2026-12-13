# Care Wishes questionnaire audit

Scope covers all 35 screens in `../_data/care_wishes_questions.yml`, the field expansion and extra prompts in `guided.js`, and the guide builder in `app.js`. This is a content and interaction review. The recommendations need testing with people completing the guide and people using it. No patient preferences can be inferred from how common an answer seems.

## Where to cut first

Keep a prompt when two plausible answers would change what someone does, who they call, what limit they observe, or how they interpret a difficult choice. Keep essential identifying facts. For every other prompt, try removing it and naming the information lost.

The YAML budgets 32 required screens including review, plus three optional screens. Its 45 minutes is an estimate. Six grids alone have 35 required choices before copying or follow-ups. The five health states require five primary goals and five yes/no decisions about carrying over remaining priorities. Add 12 duration cells, five CPR answers, three recovery thresholds, three nutrition answers and two alertness answers. A copy button saves clicks but still asks the person to evaluate every case.

1. Remove the five carry-over questions. Show the usual priorities once. Let people explicitly apply them across situations or edit the situations that differ.
2. Replace the 12 duration cells with a single trial preference and optional exceptions. Someone who rejects treatment solely for extra time should never have to choose four durations for it. Preserve distinctions between a check-in and a firm limit.
3. Replace the second ranking exercise with one personal example. Someone can treasure conversation and still accept a life without speech.
4. Drop routine scheduling questions and generic safety checklists from the main path. Keep a place to specify unusual limits.
5. Move money, care logistics and records into clearly named branches. Offer them to everyone. Distinguish skipped, undecided, explicitly delegated and explicitly declined in saved answers and output.

## Screen-by-screen decisions

“Merge” retains distinct information inside another question. “Branch” means offer a visible route to detail. “Cut” refers to the standalone prompt.

| YAML ID | Decision | What earns its place |
|---|---|---|
| valued-abilities | Merge into acceptable-outcome | Ask “What would a day you’d still enjoy look like, even with help?” Offer examples without a ranking. A valued ability is not automatically a condition for treatment. |
| general-priorities | Keep | Ask “When you can’t have both, what comes first?” Let one priority suffice. Offer a second if helpful. Drop the forced three-to-five ranking and abstract tie-breaker. |
| acceptable-outcome | Keep | Ask “Is there anything you’d need to be able to do or experience for recovery to feel worthwhile?” Keep no fixed minimum, a named minimum, and delegation distinct. Ask all versus any only for multiple selections. |
| care-goal | Cut grid | Offer “When would your priorities change?” Show the five situations as optional examples. Record only changes and their scope after the user confirms the general rule. |
| lasting-change | Keep | Ask “If you couldn’t recover to that point, what would still make treatment worthwhile?” For people without a fixed minimum, describe lasting decline without implying a threshold. |
| alertness-balance | Keep | Ask “Would you put up with more discomfort to stay awake enough to talk?” Include degrees and delegation. Ask about final days only if different. Drop routine reassessment timing. |
| place-and-support | Keep | Pair preferred place with “What would make a move worthwhile?” Ask about a backup only for a specific preference. Move international arrangements behind a link. |
| independence-safety | Branch | Ask for a specific activity and risk the person would accept to keep doing it. Drop the generic list of reasons to reassess safety. |
| family-care-burden | Branch | Ask “What help would you be comfortable asking people close to you for?” Keep overnight care and explicit limits. Skip hours and duration for visits only. Don’t imply anyone has agreed. |
| possible-recovery | Merge into trial | Ask whether a small chance could justify a difficult treatment. Offer numerical thresholds by burden only to people who want to set them. |
| treatment-duration | Merge into trial | Ask “When should the person speaking for you ask for a review?” Then ask whether there is a firm stopping limit. Offer specific treatment and purpose exceptions. |
| recurring-treatment | Branch | Keep a concrete trade-off about time between sessions and benefit. Ask frequency only if it sets a boundary. Remove the repeat duration question when already answered. |
| burdens | Merge into trial | Replace low, moderate and high self-classification with “Is there a burden you would refuse even if recovery were possible?” Include an optional example. |
| uncertain-recovery | Keep | Ask “If recovery is uncertain, would you try treatment for a limited time?” If yes, ask what progress would justify continuing. Keep the option to delegate. |
| resuscitation | Keep | Ask about CPR directly. Offer a general preference and visible exceptions by situation. Separate willingness under uncertainty from the choice itself. Move prior discussion status to review. |
| prolonged-unresponsiveness | Branch | Show the general trial rule first. Ask whether lack of awareness would change the time allowed or the outcome required. Preserve requests for additional assessment. |
| memory-loss | Keep scenario | “If you enjoyed daily life with advanced memory loss, would you want treatment to get back to that life after a new illness?” This tests a genuine exception to an earlier minimum. Allow uncertainty. |
| ventilation | Branch | Show trial preference alongside distinct options to avoid invasive support or consider longer support. Ask about duration only for an override. |
| artificial-nutrition | Branch | Ask about temporary versus ongoing support. Offer separate hydration and final-days preferences. Avoid making the user restate a confirmed general rule for every case. |
| near-death | Merge into lasting-change | Keep “Is there an event you’d accept more discomfort to be present for?” Allow a different final-days rule even without an event. Drop repeated burden and time thresholds unless different. |
| patient | Keep | Name and birth date identify the guide. Ask about additional locations only when relevant to the person’s arrangements. |
| representative | Keep | Capture who, how to reach them, appointment status and backup. Separate a preferred person from a documented appointment. Ask fallback details only if needed. |
| other-authorities | Branch | Ask for money, personal arrangements and after-death contacts in the relevant sections. Reuse names while recording each role separately. |
| discretion | Keep | “If following your wishes closely would work against what matters most to you, what should your representative do?” Offer category overrides only on request. |
| documents | Keep | Ask whether documents exist and where to find them. Keep “unsure” separate. Skip register and professional details when there’s nothing to locate. |
| financial-resources | Branch | Ask what can be used and what must be protected. Ask for details only for named restrictions. |
| spending-limits | Branch | Keep no extra spending, delegation and explicit caps distinct. Let the person select relevant periods and whether approval can change a cap. |
| spending-benefits | Merge into spending-limits | Ask “What would you pay extra for?” only if extra spending is possible. Drop generic benefit size and duration scales. |
| carve-outs | Merge into review | Show exceptions already entered. Offer one “Add another exception” action with the rule affected and when it changes. |
| protected-instructions | Merge into discretion | Let people flag a firm limit beside the answer. Review those flags together without asking them to select everything again. |
| information | Keep | Separate how much the person wants to hear, who may receive information and who should be called promptly. Reuse contacts. |
| visitor-limits | Branch | Ask for specific people or restrictions. A blank response conveys no instruction. Keep an explicit option for no restrictions. |
| personal-requirements | Branch | Ask “What should someone caring for you do or avoid?” Preserve meaningful rituals, language and bedside needs. |
| special-arrangements | Split optional topics | Give research, after-death arrangements and private messages separate links. People looking for donation details shouldn’t have to scan research choices. |
| review-and-sign | Keep | Show actual decisions, exceptions and outstanding questions with direct edit links. Separate recording a preference from signing the guide. |

## Answer choices that fail the distinction test

| Current ambiguity | Better interaction |
|---|---|
| CPR “could achieve my applicable goals” and “medically appropriate, even if recovery is uncertain” can both describe the same case. | First ask whether to consider CPR, prefer no CPR, delegate, or record uncertainty. If considering CPR, ask what outcome would make it worthwhile. |
| “No minimum” and “let my representative assess” can both be true. | Separate whether a minimum exists from who interprets it. Explain that “I haven’t decided” leaves the question open. |
| “Additional life alone is insufficient” can include “prefer symptom relief.” | Ask whether extra time alone is worth any burden. If no, ask which other benefits count, including relief alone. |
| Alertness choices mix willingness to feel sleepy with a separate decision about deep sedation. | Anchor the main choice in being able to interact versus getting more relief. Offer a separate note about deep sedation. |
| Transfer options compare the size of a benefit with its purpose. A move for major relief could match three answers. | Ask which reasons justify moving, then invite a specific threshold if the person has one. |
| “Substantial only,” “moderate durable” and “small important” mix size, duration and personal importance. | Ask for one concrete use of extra money and any cap. |

The weakest prompts ask users to endorse routine good practice. Selecting serious injury as a reason to reconsider risk tells a reader little. Naming a walk someone would keep taking despite a fall risk tells them something useful. Likewise, “medically appropriate” supplies context but does little to distinguish two preferences. Keep hard trade-offs even when one answer sounds socially desirable.

## Prototype and PDF

Test a short path with one decision per view. Start with a personal example, priorities, acceptable recovery, lasting decline, a treatment trial, CPR, the memory-loss scenario, alertness and place. Then collect identity, representative, flexibility, documents and communication. Offer a visible checklist of specific treatments, family help, finances and personal arrangements before review. This is a proposed 16-view path including the checklist and review. Count actual choices and time in testing.

Use the question as the heading, one concrete example where needed, and plain labelled choices. Show the person’s earlier answer beside any request for an exception. Replace the six narrative prompts and half-page writing target in guided.js with one optional sentence. Reveal the five treatment-specific text boxes only when selected. These changes address the repetitive feel even before visual styling changes.

The print builder adds a quick reference before detailed sections. It also has separate spending summaries and personal notes. Target a first page with identity, representative and backup contacts, CPR preference and exceptions, minimum outcome, trial limits, firm instructions, unresolved decisions and document location. Put remaining distinct instructions in a compact continuation. Keep financial details, personal messages and signature records separate. Let important conditions overflow instead of shrinking text or dropping them. Actual page count was not measured.

Print a shared answer once with its confirmed scope. For example, four identical CPR answers plus one exception can become one rule and one named exception. Never compress an unanswered state into that rule. Do not print empty headings or repeat generic explanations. Keep a full record available for verification.

Before changing the schema, test a uniform-answer case, a single exception, conflicting limits, an undecided answer and a delegated answer. Check saved drafts, validation, policy compilation and print together. Ask a reader to locate the backup contact, CPR exception and trial stopping rule without coaching. If they miss an exception, revise the summary before cutting more.
