"use strict";

const storageKey = "care-wishes.draft.v2";
const previousStorageKey = "care-wishes.draft.v1";
const emptyDraft = () => ({
  schemaVersion: questionnaire.schemaVersion, screen: "welcome", answers: {}, displayedAnswers: {},
  visitedSections: [], confirmationHistory: [], mode: "type", typed: "", strokes: [], signatureFont: 0, uploadedSignature: "",
});
function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.schemaVersion === questionnaire.schemaVersion) {
      return { ...emptyDraft(), ...saved, screen: byId[saved.screen] ? saved.screen : "welcome" };
    }
    const earlier = JSON.parse(localStorage.getItem(previousStorageKey));
    const name = earlier?.answers?.patient;
    return { ...emptyDraft(), answers: typeof name === "string" ? { patient: { fullName: name } } : {},
      earlierAnswers: earlier?.answers };
  } catch {
    return emptyDraft();
  }
}

function defaultSpendingCurrency(answers) {
  const spending = answers["spending-limits"];
  if (spending?.spendingMode === "numeric-limits" && !present(spending.currency)) {
    spending.currency = "USD";
  }
}

let draft = loadDraft();
defaultSpendingCurrency(draft.answers);
const $ = (selector) => document.querySelector(selector);
const form = $("#worksheet");
const status = $("#form-status");
const content = $("#step-content");
const current = () => byId[draft.screen];
const core = screens.filter(({ section }) => section.required);
const requiredSections = sections.filter(({ required }) => required);
const flags = questionnaire.questionnaire;
const ruleById = Object.fromEntries(questionnaire.validation.rules.map((rule) => [rule.id, rule]));

function save() {
  if (!flags.allowSaveAndResume) return;
  try {
    draft.displayedAnswers = Object.fromEntries(screens.flatMap((question) => {
      const values = draft.answers[question.id] ?? {};
      const entries = describeFields(questionFields(question), values, values, draft.answers);
      return entries.length ? [[question.id, entries]] : [];
    }));
    localStorage.setItem(storageKey, JSON.stringify(draft));
    $("#save-status").textContent = "Draft saved in this browser";
  } catch {
    $("#save-status").textContent = "Browser storage unavailable";
  }
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, run, className = "secondary") {
  const element = node("button", label, className);
  element.type = "button";
  element.addEventListener("click", run);
  return element;
}

function changeAnswer() {
  defaultSpendingCurrency(draft.answers);
  if (draft.confirmedRevision) {
    draft.confirmedRevision = null;
    if (draft.screen !== finalQuestion.id) {
      draft.answers[finalQuestion.id] = {};
      draft.typed = "";
      draft.strokes = [];
      draft.uploadedSignature = "";
    }
  }
  status.textContent = "";
  clearFieldWarning();
  save();
  updateSectionStatuses();
}

function refreshFields(id) {
  const old = document.getElementById(id);
  const hadFocus = old && document.activeElement === old;
  render(false);
  if (hadFocus) document.getElementById(id)?.focus({ preventScroll: true });
}

function renderField(field, values, questionAnswers, prefix) {
  const { key, type } = field;
  const id = prefix + "-" + key;
  const label = field.label ?? humanize(key);
  const required = field.required || field.requiredWhen;
  const currency = type === "non-negative-money-or-unlimited" ||
    current().id === "spending-limits" && key === "maximumAdditionalAmountOrDelegation"
    ? questionAnswers.currency : "";
  const caption = label + (currency ? " (" + currency + ")" : "") + (required ? " (required)" : "");
  const value = values[key];
  function markField(element) {
    element.dataset.field = id;
    return element;
  }

  if (field.notes) {
    const notes = field.notes;
    const details = node("details", "", "callout optional-guide-notes");
    details.id = "guide-notes";
    details.open = present(value);
    details.append(node("summary", notes.title + " (optional)"), node("p", notes.intro));
    if (notes.prompts) {
      const prompts = node("ul");
      for (const prompt of notes.prompts) prompts.append(node("li", prompt));
      details.append(prompts);
    }
    if (current().id === "discretion") {
      for (const paragraph of personalStatement) details.append(node("p", paragraph));
    }
    const answers = values[key] ??= {};
    details.append(...field.fields.map((entry) => renderField(entry, answers, questionAnswers, id)));
    return details;
  }

  if (type === "group" || type === "list") {
    const group = node("fieldset", "", "field structured-field");
    group.append(node("legend", caption));
    if (field.hint) {
      const hint = node("p", field.hint, "hint field-help");
      hint.id = id + "-help";
      group.setAttribute("aria-describedby", hint.id);
      group.append(hint);
    }
    if (field.examples?.length) {
      const examples = node("details", "", "question-note");
      examples.append(node("summary", "See examples"));
      const list = node("dl", "", "field-examples");
      for (const [topic, example] of field.examples) list.append(node("dt", topic), node("dd", example));
      examples.append(list);
      group.append(examples);
    }
    if (type === "group") {
      const children = values[key] ??= {};
      const fields = activeFields(field.fields, children, questionAnswers, draft.answers);
      fields.forEach((child, index) => {
        group.append(renderField(child, children, questionAnswers, id));
        if (field.copyRows && index > 0) {
          group.append(button("Copy previous row", () => {
            children[child.key] = structuredClone(children[fields[index - 1].key]);
            changeAnswer();
            render();
          }));
        }
        if (field.copyColumns && child.fields) {
          group.append(button("Copy first column across this row", () => {
            const row = children[child.key];
            const [first, ...rest] = child.fields;
            for (const column of rest) row[column.key] = structuredClone(row[first.key]);
            changeAnswer();
            render();
          }));
        }
      });
    } else {
      const items = values[key] ??= [];
      items.forEach((item, index) => {
        const row = node("fieldset", "", "field structured-field");
        row.dataset.field = id + "-" + index;
        row.append(node("legend", (field.itemLabel ?? label) + " " + (index + 1)),
          ...activeFields(field.fields, item, questionAnswers, draft.answers)
            .map((entry) => renderField(entry, item, questionAnswers, id + "-" + index)),
          button("Remove entry " + (index + 1), () => {
            items.splice(index, 1);
            changeAnswer();
            render();
          }, "text-button"));
        group.append(row);
      });
      if (items.length < (field.maximumItems ?? Infinity)) group.append(button(field.addLabel ?? "Add entry", () => {
        items.push({});
        changeAnswer();
        render();
        document.getElementById(id)?.focus();
      }));
      group.id = id;
      group.tabIndex = -1;
    }
    return markField(group);
  }

  if (type === "signature") {
    const wrapper = node("div", "", "field");
    const preview = node("div", "", "signature-summary");
    const update = () => preview.replaceChildren(hasSignature(draft) ? signatureMark(draft) : node("p", "Signature pending", "hint"));
    wrapper.append(node("p", caption), preview, button("Edit signature", () => openSignatureDialog(wrapper, update)));
    update();
    return markField(wrapper);
  }

  if (type === "ranking") {
    const group = node("fieldset", "", "field structured-field");
    group.append(node("legend", caption));
    const ranked = Array.isArray(value) ? value : [];
    const count = Math.min(field.maximumSelections ?? field.options.length, field.options.length);
    group.append(node("small", "Choose up to " + count + " in priority order.", "hint"));
    for (let index = 0; index < count; index++) {
      if (index > ranked.length) break;
      const select = node("select");
      select.id = id + "-" + index;
      const rankLabel = node("label", "Priority " + (index + 1));
      rankLabel.htmlFor = select.id;
      select.append(new Option("Choose an option", ""));
      for (const { id: optionId, label } of field.options) {
        if (!ranked.includes(optionId) || ranked[index] === optionId) select.append(new Option(label, optionId));
      }
      select.value = ranked[index] ?? "";
      select.addEventListener("change", () => {
        const next = ranked.slice();
        next[index] = select.value;
        values[key] = next.filter(Boolean);
        changeAnswer();
        refreshFields(select.id);
      });
      group.append(rankLabel, select);
    }
    return markField(group);
  }

  if (field.options) {
    const multiple = type === "choices";
    const group = node("fieldset", "", multiple ? "checklist" : "single-choice");
    group.append(node("legend", caption));
    for (const [index, option] of field.options.entries()) {
      const control = node("input");
      control.id = id + "-" + index;
      control.type = multiple ? "checkbox" : "radio";
      control.name = id;
      control.checked = multiple ? (value ?? []).includes(option.id) : value === option.id;
      control.addEventListener("change", () => {
        if (!multiple) values[key] = option.id;
        else {
          const exclusive = ["none", "inherit"];
          const remaining = (values[key] ?? []).filter((entry) => entry !== option.id && !exclusive.includes(entry));
          values[key] = control.checked && exclusive.includes(option.id) ? [option.id]
            : control.checked ? [...remaining, option.id] : remaining;
        }
        changeAnswer();
        refreshFields(control.id);
      });
      const choice = node("label", "", "choice-option");
      choice.append(control, node("span", option.label));
      group.append(choice);
    }
    return markField(group);
  }

  const wrapper = node("div", "", "field");
  const confirmation = type === "confirmation";
  const multiline = ["text", "structured-condition", "policy-compatible-value", "boolean-combination-builder"].includes(type);
  const control = node(multiline ? "textarea" : "input");
  control.id = id;
  const inputLabel = node("label", caption);
  inputLabel.htmlFor = id;
  if (confirmation) {
    control.type = "checkbox";
    control.checked = value === true;
    inputLabel.classList.add("confirmation");
    inputLabel.prepend(control);
    wrapper.append(inputLabel);
  } else {
    if (control.tagName === "INPUT") control.type = ["date", "tel", "email"].includes(type) ? type : "text";
    control.value = value ?? "";
    wrapper.append(inputLabel, control);
  }
  if (field.hint) {
    const hint = node("small", field.hint, "hint");
    hint.id = id + "-help";
    control.setAttribute("aria-describedby", hint.id);
    wrapper.append(hint);
  }
  control.addEventListener("input", () => {
    values[key] = confirmation ? control.checked : control.value;
    changeAnswer();
  });
  if (key === "fullName" && id.startsWith("representative-alternate")) {
    control.addEventListener("change", () => refreshFields(id));
  }
  return markField(wrapper);
}

function goTo(id, issue, showWarning = false) {
  const sectionId = byId[id].section.id;
  if (!draft.visitedSections.includes(sectionId)) draft.visitedSections.push(sectionId);
  draft.screen = id;
  status.textContent = "";
  save();
  render(!issue);
  if (issue) focusIssue(issue, showWarning);
}

function openQuestionnaireLocation(fallbackId, questionIds) {
  const issues = validateGuide(questionIds.includes(finalQuestion.id))
    .filter(({ question }) => questionIds.includes(question));
  const issue = issues.find(({ blocks }) => blocks) ?? issues[0];
  goTo(issue?.question ?? fallbackId, issue, true);
}

function nextScreen(direction) {
  const step = current();
  const path = step.section.required ? core : step.section.questions;
  return path[path.findIndex(({ id }) => id === step.id) + direction]?.id ?? finalQuestion.id;
}

function clearFieldWarning() {
  const questionWarning = $("#question-warning");
  if (questionWarning) {
    $("#step-title").removeAttribute("aria-describedby");
    questionWarning.remove();
  }
  const warning = content.querySelector(".field-warning");
  if (!warning) return;
  const field = warning.parentElement;
  const described = [field, ...field.querySelectorAll('[aria-describedby~="required-field-warning"]')];
  for (const target of described) {
    const ids = target.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
    if (!ids.includes(warning.id)) continue;
    const other = ids.filter((id) => id !== warning.id);
    if (other.length) target.setAttribute("aria-describedby", other.join(" "));
    else target.removeAttribute("aria-describedby");
    target.removeAttribute("aria-invalid");
  }
  field.classList.remove("field-needs-answer");
  warning.remove();
}

function focusIssue(issue, warn = false) {
  clearFieldWarning();
  const field = issue.field && content.querySelector('[data-field="' + CSS.escape(issue.field) + '"]');
  if (!field) {
    const title = $("#step-title");
    if (warn) {
      const warning = node("p", issue.message, "question-warning");
      warning.id = "question-warning";
      warning.setAttribute("role", "alert");
      title.setAttribute("aria-describedby", warning.id);
      title.after(warning);
    }
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
    return;
  }
  const input = (issue.control && document.getElementById(issue.control))
    || field.querySelector("input:checked, select") || field.querySelector("input, textarea, button");
  const target = input ?? field;
  if (warn) {
    const warning = node("p", issue.inputMessage ?? issue.message, "field-warning");
    warning.id = "required-field-warning";
    warning.setAttribute("role", "alert");
    field.classList.add("field-needs-answer");
    const legend = field.querySelector(":scope > legend");
    if (legend) legend.after(warning);
    else field.prepend(warning);
    const description = target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby", [description, warning.id].filter(Boolean).join(" "));
    target.setAttribute("aria-invalid", "true");
  }
  if (!input) field.tabIndex = -1;
  target.focus({ preventScroll: true });
  field.scrollIntoView({ block: "start" });
}

function continueForward(issues = validateGuide()) {
  if (!current().section.required) {
    const next = nextScreen(1);
    return goTo(next, issues.find(({ question, field }) => question === next && field));
  }
  const index = core.findIndex(({ id }) => id === draft.screen);
  for (const { id } of core.slice(index + 1)) {
    const issue = issues.find(({ question, field, blocks }) => question === id && field && blocks);
    if (issue) return goTo(id, issue);
  }
  goTo(finalQuestion.id);
}

function updateSectionStatuses(issues = validateGuide()) {
  const sectionsWithIssues = new Set(issues.map(({ question }) => byId[question].section.id));
  for (const section of sections) {
    const label = document.getElementById("section-status-" + section.id);
    if (!label) continue;
    const answered = section.questions.some(({ id }) => present(draft.answers[id]));
    const started = answered || draft.visitedSections.includes(section.id);
    let state = "Not started";
    if (section === current().section) state = "Current section";
    else if (section === questionnaire.finalSection) {
      if (draft.confirmedRevision) state = "Completed";
      else if (started) state = "Needs attention";
    } else if (sectionsWithIssues.has(section.id)) {
      if (started) state = "Needs attention";
    } else if (answered) state = "Completed";
    label.textContent = state;
    label.closest("button").dataset.status = state;
  }
}

function render(focus = false) {
  const step = current();
  $("#welcome").hidden = Boolean(step);
  $("#compact-header").hidden = !step;
  $("#questionnaire-workspace").hidden = !step;
  if (!step) {
    if (focus) $("#start").focus();
    return;
  }
  const answers = draft.answers[step.id] ??= {};
  const optional = node("details", "", "optional-topics");
  optional.open = !step.section.required || Boolean($("#optional-topics details")?.open);
  optional.append(node("summary", "Optional topics"));
  $("#steps").replaceChildren();
  for (const section of sections) {
    const group = node("li");
    const active = section === step.section;
    const link = button("", () => {
      const fallbackId = active ? step.id : section.questions[0].id;
      if (active || link.dataset.status === "Needs attention") {
        openQuestionnaireLocation(fallbackId, section.questions.map(({ id }) => id));
      } else goTo(fallbackId);
    }, "section-link");
    const label = node("span", "", "section-status");
    label.id = "section-status-" + section.id;
    link.append(node("span", section.nav), label);
    if (active) link.setAttribute("aria-current", "location");
    group.append(link);
    if (active) {
      const list = node("ol", "", "substeps");
      for (const question of section.questions) {
        const item = node("li");
        const jump = button(question.title, () => goTo(question.id));
        if (question.id === step.id) jump.setAttribute("aria-current", "step");
        item.append(jump);
        list.append(item);
      }
      group.append(list);
    }
    if (section.required) $("#steps").append(group);
    else {
      if (!optional.querySelector("ul")) optional.append(node("ul"));
      optional.querySelector("ul").append(group);
    }
  }
  $("#optional-topics").replaceChildren(optional,
    button("Personal statement", () => openGuideNotes("acceptable-outcome")));
  const issues = validateGuide();
  updateSectionStatuses(issues);
  const title = node("h2", step.title);
  title.id = "step-title";
  title.tabIndex = -1;
  const sectionNumber = requiredSections.indexOf(step.section) + 1;
  const progress = sectionNumber
    ? "Section " + sectionNumber + " of " + requiredSections.length + " · " + step.section.nav
    : "Optional section · " + step.section.nav;
  content.replaceChildren(node("p", progress, "step-progress"), title);
  if (step.intro) content.append(node("p", step.intro, "step-description"));
  if (step.example) {
    const example = node("details", "", "callout");
    example.append(node("summary", "See an example"), node("p", step.example));
    content.append(example);
  }
  if (step.id === finalQuestion.id) content.append(renderReview(issues));
  const fields = node("div", "", "fields");
  fields.append(...activeFields(questionFields(step), answers, answers, draft.answers)
    .filter((field) => step.id !== "spending-limits" || field.type !== "iso-currency"
      || !/^[a-z]{3}$/i.test(answers.currency ?? ""))
    .map((field) => renderField(field, answers, answers, step.id)));
  content.append(fields);
  const resources = questionnaire.learningLinks[step.id] ?? [];
  if (resources.length) {
    const reading = node("details", "", "question-note");
    reading.append(node("summary", "Learn more"));
    for (const resource of resources) {
      const link = node("a", resource.title);
      link.href = resource.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const paragraph = node("p");
      paragraph.append(link);
      reading.append(paragraph);
    }
    content.append(reading);
  }
  if (step.id === core[0].id && draft.earlierAnswers) {
    const earlier = node("details", "", "callout");
    earlier.append(node("summary", "Earlier draft for reference"));
    for (const [key, value] of Object.entries(draft.earlierAnswers)) {
      if (typeof value === "string" && value.trim()) earlier.append(node("p", humanize(key) + " · " + value));
    }
    content.append(earlier);
  }
  $("#back").hidden = step.id === core[0].id;
  $("#skip").hidden = step.id === finalQuestion.id;
  $("#next").textContent = step.id === finalQuestion.id ? "Confirm and save PDF" : "Continue";
  if (step.id === finalQuestion.id) $("#next").setAttribute("aria-describedby", "pdf-print-hint");
  else $("#next").removeAttribute("aria-describedby");
  if (focus) {
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: "start" });
  }
}
function signatureMark(signature) {
  if (signature.mode === "type") {
    const script = node("div", signature.typed.trim(), "signature-script");
    script.dataset.font = signature.signatureFont;
    return script;
  }
  const image = node("img", "", "signature-image");
  image.alt = signature.mode === "draw" ? "Hand-drawn signature" : "Uploaded signature";
  if (signature.mode === "draw") {
    const canvas = node("canvas");
    canvas.width = 900;
    canvas.height = 300;
    paintSignature(canvas, signature.strokes);
    image.src = canvas.toDataURL("image/png");
  } else {
    image.src = signature.uploadedSignature;
  }
  return image;
}

function openSignatureDialog(container, updatePreview) {
  const signature = {
    mode: draft.mode,
    typed: draft.typed,
    signatureFont: draft.signatureFont,
    strokes: structuredClone(draft.strokes),
    uploadedSignature: draft.uploadedSignature,
  };
  const dialog = node("dialog", "", "signature-dialog");
  dialog.setAttribute("aria-labelledby", "signature-title");
  const title = node("h3", "Add your signature");
  title.id = "signature-title";
  const close = node("button", "×", "signature-close");
  close.type = "button";
  close.setAttribute("aria-label", "Close signature dialog");
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());

  const methods = node("fieldset", "", "signature-methods");
  methods.setAttribute("aria-label", "Signature method");
  const panels = {};
  for (const [mode, label] of [["draw", "Draw"], ["type", "Type"], ["upload", "Upload"]]) {
    const radio = node("input");
    radio.type = "radio";
    radio.name = "signature-method";
    radio.value = mode;
    radio.checked = signature.mode === mode;
    radio.autofocus = radio.checked;
    const choice = node("label", "", "signature-method");
    choice.append(radio, node("span", label));
    methods.append(choice);
    panels[mode] = node("div", "", "signature-surface signature-" + mode);
    radio.addEventListener("change", () => {
      signature.mode = mode;
      update();
    });
  }

  const typed = node("input", "", "signature-script");
  typed.type = "text";
  typed.id = "typed";
  typed.value = signature.typed;
  typed.placeholder = "Type your name";
  typed.setAttribute("aria-label", "Type your name as your signature");
  const changeFont = node("button", "Change font", "signature-tool");
  changeFont.type = "button";
  changeFont.addEventListener("click", () => {
    signature.signatureFont = (signature.signatureFont + 1) % 3;
    update();
  });
  typed.addEventListener("input", () => {
    signature.typed = typed.value;
    update();
  });
  typed.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    insert.click();
  });
  const line = node("div", "", "signature-line");
  const mark = node("span", "×");
  mark.setAttribute("aria-hidden", "true");
  line.append(mark, typed);
  panels.type.append(changeFont, line);

  const canvas = node("canvas");
  canvas.width = 900;
  canvas.height = 300;
  canvas.setAttribute("aria-label", "Draw your signature using a mouse, pen or touch");
  canvas.setAttribute("role", "img");
  const clear = node("button", "Clear drawing", "signature-tool");
  clear.type = "button";
  clear.addEventListener("click", () => {
    signature.strokes = [];
    paintSignature(canvas, signature.strokes);
    update();
  });
  panels.draw.append(clear, canvas);
  bindPad(canvas, signature, update);
  paintSignature(canvas, signature.strokes);

  const file = node("input");
  file.type = "file";
  file.accept = "image/png,image/jpeg,image/webp";
  file.setAttribute("aria-label", "Upload a signature image");
  const uploadStatus = node("p", "", "hint");
  uploadStatus.setAttribute("role", "status");
  const uploaded = node("img", "", "signature-image");
  uploaded.alt = "Uploaded signature preview";
  let loading = false;
  file.addEventListener("change", async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.disabled = true;
    loading = true;
    uploadStatus.textContent = "Loading image…";
    update();
    try {
      signature.uploadedSignature = await readSignatureImage(selected);
      uploadStatus.textContent = "";
    } catch {
      uploadStatus.textContent = "Choose a PNG, JPEG or WebP image up to 10 MB.";
    } finally {
      file.disabled = false;
      file.value = "";
      loading = false;
      update();
    }
  });
  panels.upload.append(node("label", "Choose a PNG, JPEG or WebP image", "signature-upload-label"), file, uploaded, uploadStatus);
  file.id = "signature-file";
  panels.upload.querySelector("label").htmlFor = file.id;

  const insert = node("button", "Insert signature");
  insert.type = "button";
  insert.addEventListener("click", () => {
    if (insert.disabled) return;
    changeAnswer();
    Object.assign(draft, signature);
    save();
    updatePreview();
    dialog.close();
  });
  function update() {
    for (const [mode, panel] of Object.entries(panels)) panel.hidden = signature.mode !== mode;
    typed.dataset.font = signature.signatureFont;
    uploaded.hidden = !signature.uploadedSignature;
    if (signature.uploadedSignature && uploaded.getAttribute("src") !== signature.uploadedSignature) {
      uploaded.src = signature.uploadedSignature;
    }
    insert.disabled = !hasSignature(signature) || (signature.mode === "upload" && loading);
  }
  const actions = node("div", "", "signature-dialog-actions");
  actions.append(node("p", "I intend to use this as my signature on this guide."), insert);
  dialog.append(title, close, methods, ...Object.values(panels), actions);
  update();
  container.append(dialog);
  dialog.showModal();
}

async function readSignatureImage(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error("Unsupported signature image");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 900 / image.naturalWidth, 300 / image.naturalHeight);
    const canvas = node("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function paintSignature(canvas, strokes) {
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = context.fillStyle = "#193430";
  context.lineWidth = 5;
  context.lineCap = context.lineJoin = "round";
  for (const stroke of strokes) {
    context.beginPath();
    const [x, y] = stroke[0];
    if (stroke.length === 1) {
      context.arc(x * canvas.width, y * canvas.height, 2.5, 0, Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(x * canvas.width, y * canvas.height);
      stroke.slice(1).forEach(([px, py]) => context.lineTo(px * canvas.width, py * canvas.height));
      context.stroke();
    }
  }
}

function bindPad(canvas, signature, changed) {
  let pointer = null;
  function addPoint(event) {
    const stroke = signature.strokes.at(-1);
    if (!stroke) return;
    const rect = canvas.getBoundingClientRect();
    const clamp = (value) => Math.min(1, Math.max(0, value));
    stroke.push([
      clamp((event.clientX - rect.left) / rect.width),
      clamp((event.clientY - rect.top) / rect.height),
    ]);
    paintSignature(canvas, signature.strokes);
    changed();
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    signature.strokes.push([]);
    addPoint(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId === pointer) addPoint(event);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, (event) => {
      if (event.pointerId !== pointer) return;
      if (type === "pointerup") addPoint(event);
      pointer = null;
    });
  }
}


function hasSignature(signature) {
  if (signature.mode === "type") return Boolean(signature.typed.trim());
  if (signature.mode === "upload") return Boolean(signature.uploadedSignature);
  return signature.strokes.some(([start, ...points]) =>
    points.some(([x, y]) => x !== start[0] || y !== start[1]));
}

function validateGuide(includeConfirmation = false) {
  const issues = [];
  const add = (id, question, detail = "", fieldInfo = {}) => {
    const rule = ruleById[id];
    issues.push({
      id, question, ...fieldInfo,
      severity: rule.severity, blocks: rule.severity === "block" || rule.blocksFinalisationUntilResolved,
      message: [detail.replace(/([?!])\.$/, "$1"), rule.message].filter(Boolean).join(" "),
    });
  };
  const answers = draft.answers;
  function check(fields, values, questionValues, question, prefix = question, parent = "") {
    for (const field of activeFields(fields, values, questionValues, answers)) {
      const value = values[field.key];
      const label = parent + (field.label ?? humanize(field.key));
      const id = prefix + "-" + field.key;
      const required = field.required || field.requiredWhen;
      const supplied = field.type === "signature" ? hasSignature(draft) : present(value);
      const report = (rule, inputMessage, control) => add(rule, question, label + ".",
        { field: id, inputMessage, control });
      if (field.type === "group" && (required || supplied)) {
        const previous = issues.length;
        check(field.fields, value ?? {}, questionValues, question, id, label + " / ");
        if (!supplied && issues.length === previous) report("required-policy-missing", "Complete this section before confirming your guide.");
        continue;
      }
      if (field.type === "list" && value?.length) {
        value.forEach((item, index) => {
          const previous = issues.length;
          check(field.fields, item, questionValues, question, id + "-" + index, label + " " + (index + 1) + " / ");
          if (!present(item) && issues.length === previous) {
            add("required-policy-missing", question, label + " " + (index + 1) + ".",
              { field: id + "-" + index, inputMessage: "Complete or remove this entry." });
          }
        });
        continue;
      }
      if (!supplied) {
        if (required) {
          const count = field.minimumSelections;
          const message = field.type === "signature" ? "Add your signature to confirm the guide."
            : field.type === "list" ? "Add at least one entry and fill in its required details."
            : field.type === "confirmation" ? "Check this box to confirm the statement."
            : count ? "Choose at least " + count + (count === 1 ? " option." : " options.")
            : field.options ? "Choose an option for this required field." : "Enter a value for this required field.";
          report("required-policy-missing", message);
        }
        continue;
      }
      if (value === "unresolved" || Array.isArray(value) && value.includes("unresolved")) {
        report("unresolved-required-answer", "This answer still needs a decision. You can decide later and return before confirming.");
      }
      if (Array.isArray(value) && value.length < field.minimumSelections) {
        report("required-policy-missing", "Choose at least " + field.minimumSelections + " options.",
          field.type === "ranking" ? id + "-" + value.length : undefined);
      }
      if (field.options && field.type !== "group" && (Array.isArray(value) ? value : [value]).some((id) =>
        !field.options.some((option) => option.id === id))) report("required-policy-missing", "Choose one of the available options.");
      if (Array.isArray(value) && new Set(value).size !== value.length) report("tied-goal-priorities", "Choose a different option for each priority.");
      if (field.type === "iso-currency" && !/^[a-z]{3}$/i.test(value.trim())) report("spending-limit-currency-missing", "Enter a three-letter currency code.");
      if (field.type === "non-negative-money-or-unlimited" && !/^(?:unlimited|\d+(?:\.\d{1,2})?)$/i.test(value.trim())) {
        report("invalid-expenditure-limit", "Enter a non-negative amount or “unlimited”.");
      }
      if (field.type === "positive-integer" && !/^[1-9]\d*$/.test(value.trim())) report("invalid-duration", "Enter a positive whole number of days.");
      if (field.type === "unique-integer" && !/^-?\d+$/.test(value.trim())) report("visitor-precedence-conflict", "Enter a whole number for the rule’s priority.");
      if (field.type === "non-negative-number-or-delegation" && !/^(?:delegate|\d+(?:\.\d+)?)$/i.test(value.trim())) {
        report("required-policy-missing", "Enter a non-negative number or “delegate”.");
      }
      if (field.type.startsWith("positive-") && field.type.endsWith("-or-inherit")
        && !/^(?:inherit|no limit|[1-9]\d*(?:\.\d+)?)$/i.test(value.trim())) {
        const unit = field.key === "maximumVisitMinutes" ? " of minutes" : "";
        report("visitor-condition-unresolved", "Enter a positive number" + unit + ", “no limit” or “inherit”.");
      }
    }
  }
  for (const question of screens) {
    if (question.id === finalQuestion.id && !includeConfirmation) continue;
    const values = answers[question.id] ?? {};
    if (question.required || present(values)) check(questionFields(question), values, values, question.id);
  }

  const representative = answers.representative?.appointmentStatus;
  if (representative === "nominated-not-appointed") add("nomination-not-formalised", "representative");
  const financialAuthority = answers["other-authorities"]?.financialAuthority?.selection;
  if (financialAuthority === "same-person-if-separately-authorised" && !present(answers.representative?.primary?.fullName)) {
    add("spending-authority-missing", "other-authorities");
  }
  const documents = answers.documents;
  if (documents?.documentStatus === "uncertain") add("uncertain-formal-document-status", "documents");
  const cpr = answers.resuscitation;
  if (cpr?.professionalReview === "not-discussed") add("cpr-preference-not-discussed", "resuscitation");
  if (documents?.documentStatus === "existing" && documents.documentRegister?.some((item) =>
    item.documentType === "resuscitation-order" && /\b(?:dnr|dnacpr|do not resuscitate|do not attempt (?:cpr|resuscitation))\b/i
      .test([item.title, item.relevantInstructions].join(" "))) &&
    Object.values(cpr?.matrix ?? {}).some((value) => value.startsWith("consider-"))) {
    add("resuscitation-directive-conflict", "resuscitation");
  }
  const benefits = answers["spending-benefits"];
  if (["substantial-only", "moderate-durable", "small-important"].includes(benefits?.spendingThreshold)
    && !present(benefits.preferredBenefits)) add("spending-benefit-without-benefit-selection", "spending-benefits");

  const probabilities = Object.fromEntries(optionsOf({ optionsFrom: "definitions.probabilityThresholds" }).map(
    ({ id, minimumProbability }) => [id, ({ "any-plausible-chance": 0, "not-worthwhile": Infinity })[id] ?? minimumProbability]));
  const thresholds = ["low", "moderate", "high"].map((key) => probabilities[answers["possible-recovery"]?.matrix?.[key]])
    .filter((threshold) => threshold !== undefined);
  if (thresholds.some((value, index) => index > 0 && value < thresholds[index - 1])) {
    add("non-monotonic-recovery-threshold", "possible-recovery");
  }
  for (const row of Object.values(answers["care-goal"]?.matrix ?? {})) {
    const goals = [row.primaryGoal, row.secondaryGoal, row.thirdGoal].filter(Boolean);
    if (new Set(goals).size !== goals.length) add("tied-goal-priorities", "care-goal");
  }
  const outcome = answers["acceptable-outcome"];
  if (outcome?.answer === "custom-combination" && outcome.combination?.some((term) =>
    term.abilities?.some((id) => !outcome.minimumAbilities?.includes(id)))) {
    add("invalid-minimum-outcome", "acceptable-outcome");
  }
  if (answers["spending-limits"]?.spendingMode === "no-discretionary-spending"
    && ["substantial-only", "moderate-durable", "small-important"].includes(benefits?.spendingThreshold)) {
    add("prohibited-spending-conflict", "spending-benefits");
  }
  const visitor = answers["visitor-limits"];
  const rules = visitor?.visitorPolicy === "defined-rules" ? visitor.visitorRules ?? [] : [];
  if (rules.length) {
    const base = rules.filter((rule) => rule.condition?.selection === "general");
    if (base.length !== 1 || base.some((rule) => Object.values(rule).flat().includes("inherit"))) {
      add("visitor-base-rule-missing", "visitor-limits");
    }
    const precedence = rules.filter((rule) => present(rule.precedence)).map((rule) => Number(rule.precedence));
    if (new Set(precedence).size !== precedence.length) add("visitor-precedence-conflict", "visitor-limits");
    const names = (value) => (value ?? "").split(/[,\n]/).map((name) => name.trim().toLowerCase()).filter(Boolean);
    if (rules.some((rule) => names(rule.namedPeople).some((name) => names(rule.excludedPeople).includes(name)))) {
      add("visitor-permission-conflict", "visitor-limits");
    }
  }
  return issues;
}

function namedAcknowledgementSigners(answers) {
  const healthcare = answers.representative;
  const other = answers["other-authorities"];
  const discretion = answers.discretion;
  const information = answers.information;
  const nominees = ["formally-appointed", "nominated-not-appointed"].includes(healthcare?.appointmentStatus);
  const namedAuthority = (authority) => ["another-named-person", "existing-verified-financial-representative",
    "existing-separately-authorised-person"].includes(authority?.selection) && authority.person;
  const contacts = [
    [nominees && healthcare.primary, "First-choice healthcare representative"],
    [healthcare?.alternate, "Backup healthcare representative"],
    [namedAuthority(other?.financialAuthority), "Financial decisions"],
    [namedAuthority(other?.personalAuthority), "Visitors and personal arrangements"],
    [namedAuthority(other?.afterDeathAuthority), "Arrangements after death"],
    [discretion?.exceptionConsultation === "named-person" && discretion.consultationPerson, "Consultation contact"],
    [information?.prognosisPreference === "nominated-support" && information.supportPerson, "Support person"],
  ];
  const signers = new Map();
  for (const [person, role] of contacts) {
    const name = person?.fullName?.trim();
    if (!name) continue;
    const key = name.replace(/\s+/g, " ").toLowerCase();
    if (!signers.has(key)) signers.set(key, { name, roles: [] });
    signers.get(key).roles.push(role);
  }
  return [...signers.values()];
}

function buildReadAcknowledgements(signers) {
  const section = node("section", "", "guide-section read-acknowledgements");
  section.append(node("h2", "Read acknowledgements"),
    node("p", "I acknowledge that I have read this guide.", "acknowledgement-intro"));
  for (const { name, roles } of signers) {
    const signer = node("div", "", "acknowledgement-signer");
    signer.append(node("h3", name), node("p", roles.join(" · ")));
    const lines = node("div", "", "acknowledgement-lines");
    lines.append(node("span", "Signature", "acknowledgement-line"),
      node("span", "Date", "acknowledgement-line"));
    signer.append(lines);
    section.append(signer);
  }
  return section;
}

function openGuideNotes(id) {
  goTo(id);
  const details = $("#guide-notes");
  details.open = true;
  details.querySelector("summary").focus();
  details.scrollIntoView({ block: "start" });
}

function renderReview(issues) {
  const container = node("div", "", "fields");
  container.append(node("h3", questionnaire.review.title), node("p", questionnaire.review.intro));
  for (const group of questionnaire.review.groups.filter(({ severity }) => severity)) {
    const entries = issues.filter(({ severity }) => severity === group.severity);
    if (!entries.length) continue;
    const details = node("details", "", "callout");
    details.open = true;
    const list = node("ul");
    for (const issue of entries) {
      const item = node("li");
      item.append(button(byId[issue.question].title, () => goTo(issue.question, issue, true), "text-button"),
        node("p", issue.message));
      list.append(item);
    }
    details.append(node("summary", group.title + " (" + entries.length + ")"), list);
    container.append(details);
  }
  const optionalNotes = node("details", "", "question-note");
  optionalNotes.append(node("summary", "Revisit optional statements and treatment notes"));
  const notesList = node("ul");
  for (const [id, notes] of Object.entries(guideNotes)) {
    const item = node("li");
    item.append(button(notes.title, () => openGuideNotes(id), "text-button"));
    notesList.append(item);
  }
  optionalNotes.append(notesList);
  container.append(optionalNotes);
  const printHint = node("p", "For a clean PDF, turn off browser headers and footers in the print dialog.", "hint");
  printHint.id = "pdf-print-hint";
  container.append(printHint);
  if (flags.allowDraftExport) {
    const exportDraft = button("Save draft PDF", () => printGuide(false));
    exportDraft.setAttribute("aria-describedby", printHint.id);
    container.append(exportDraft);
  }
  if (namedAcknowledgementSigners(draft.answers).length) {
    container.append(node("p", "The confirmed PDF includes signature and date lines for your named representatives and support contacts to acknowledge that they have read it.", "hint"));
  }
  const preview = node("details", "", "question-note");
  preview.append(node("summary", "Preview guide"), buildGuide(false));
  container.append(preview);
  return container;
}

const policyHeadings = {
  representative: "Healthcare representatives",
  "other-authorities": "Financial and personal authority",
  documents: "Formal documents",
  discretion: "Representative discretion",
  "valued-abilities": "Abilities I value",
  "acceptable-outcome": "My minimum acceptable outcome",
  "general-priorities": "My overall care priorities",
  "care-goal": "Goals by health state",
  "lasting-change": "When acceptable recovery is unlikely",
  "possible-recovery": "Minimum chance of benefit by treatment burden",
  "treatment-duration": "Treatment duration limits",
  "recurring-treatment": "Recurring treatment",
  burdens: "Other treatment burdens",
  "uncertain-recovery": "Time-limited treatment trials",
  resuscitation: "CPR",
  "prolonged-unresponsiveness": "Prolonged unresponsiveness",
  "memory-loss": "Advanced memory loss",
  ventilation: "Mechanical ventilation",
  "artificial-nutrition": "Medically assisted nutrition and hydration",
  "near-death": "Life extension near death",
  "alertness-balance": "Alertness and symptom relief",
  "place-and-support": "Place of care and transfer",
  "independence-safety": "Independence and safety",
  "family-care-burden": "Family caregiving",
  "financial-resources": "Resources and assets",
  "spending-limits": "Spending limits",
  "spending-benefits": "Benefits that justify additional spending",
  "carve-outs": "Specific exceptions",
  "protected-instructions": "Protected limits",
  information: "Communication and information sharing",
  "visitor-limits": "Visitors",
  "personal-requirements": "Personal and cultural requirements",
};

function guideTable(columns, rows, className = "") {
  const table = node("table", "", "reference-table " + className);
  const header = table.createTHead().insertRow();
  for (const title of columns) {
    const cell = node("th", title);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  for (const [label, ...values] of rows) {
    const row = body.insertRow();
    const heading = node("th", label);
    heading.scope = "row";
    row.append(heading);
    for (const value of values) {
      const cell = row.insertCell();
      if (typeof value === "string") cell.textContent = value;
      else if (value) cell.append(value);
    }
  }
  return table;
}

const referenceOptionText = {
  "answer:all-required": "I need to retain all of the listed abilities.",
  "answer:any-sufficient": "Retaining at least one of the listed abilities may be sufficient.",
  "answer:custom-combination": "At least one of the listed combinations of abilities is necessary.",
  "tieBreaker:lower-burden": "favour the option with less overall burden",
  "tieBreaker:reversible": "favour the option that preserves future choices",
  "tieBreaker:lower-financial-cost": "favour the option with lower financial cost",
  "tieBreaker:delegate": "let my representative choose",
  "hydrationDifference:separate": "A separate policy applies to medically assisted hydration.",
  "exceptionMode:defined-exceptions": "The listed exceptions apply.",
  "visitorPolicy:defined-rules": "The listed visitor rules apply.",
  "limitStrength:additional-approval": "Spending above these limits requires the documented additional approval.",
  "selection:custom": "Custom value pending.",
};

function referenceEntryLabel(entry) {
  return referenceFieldLabels[entry.key] ?? (entry.label.endsWith("?") ? humanize(entry.key) : entry.label);
}

function entryText(entry) {
  if (entry.value) {
    return referenceOptionText[entry.key + ":" + entry.optionId] ?? [entry.value, entry.unit].filter(Boolean).join(" ");
  }
  const selection = entry.children?.find(({ key }) => key === "selection");
  const custom = entry.children?.find(({ key }) => key === "custom");
  if (selection?.optionId === "custom" && custom) return entryText(custom);
  return entry.children?.map((child) => {
    const value = entryText(child);
    return child.key === "selection" ? value : referenceEntryLabel(child) + " · " + value;
  }).filter(Boolean).join("\n") ?? "";
}

const referenceFieldLabels = {
  permanentDependence: "Acceptable physical dependence",
  selection: "Preference",
  custom: "Specific instruction",
  protectedFamilyCommitments: "Family commitments to protect",
  tieBreaker: "When goals conflict",
  durationStrength: "Strength of duration limits",
  minimumBenefitDuration: "Minimum benefit duration",
  reviewInterval: "Review interval",
  reassessmentInterval: "Symptom reassessment",
  continuationRequirement: "Requirements for continuing",
  hydrationDifference: "Hydration compared with nutrition",
  transferThreshold: "Threshold for hospital transfer",
  finalDaysOverride: "Transfer in the final days",
  fallbackLocation: "Alternative place of care",
  reviewTriggers: "Triggers for reassessment",
  overnightCare: "Voluntary overnight care",
  caregiverExpense: "Caregiver contributions",
  protectedResources: "Resources to protect",
  protectedResourceDetails: "Protection requirements",
  resource: "Resource",
  protectionRequirement: "Protection requirement",
  amountIfApplicable: "Amount",
  currencyIfApplicable: "Currency",
  monthlyLimit: "Monthly limit",
  singleExpenseLimit: "Single expense limit",
  totalLimit: "Total limit",
  preferredBenefits: "Ranked spending benefits",
  spendingThreshold: "Minimum benefit for extra spending",
  prognosisPreference: "How to explain the prognosis",
  sharingRecipients: "Recipients",
  answer: "Preference",
  professionalReview: "Clinical discussion",
  durationOverride: "Ventilation-specific duration limit",
  longTermReview: "Review of long-term ventilation",
  hydrationPolicy: "Separate hydration policy",
  minimumAbilities: "Minimum abilities",
  combination: "Required combinations of abilities",
  appointmentStatus: "Appointment status",
  confirmPreviouslyProtected: "Previously marked strong limits",
  protectedPolicyReferences: "Policies protected from departure",
  trialMaximumDuration: "Maximum initial trial duration",
};

const instructionTypes = {
  strong: ["Strong instruction", "Depart only when an applicable exception or legal requirement permits it."],
  conditional: ["Conditional instruction", "Apply the instruction when its stated conditions are met."],
  preference: ["Preference", "Favour this option when circumstances permit."],
  delegated: ["Delegated decision", "Decide within your lawful authority and the stated limits."],
  unresolved: ["Unresolved", "Clarify an incomplete, uncertain or conflicting wish."],
};

function instructionTag(type) {
  return node("span", instructionTypes[type][0], "instruction-tag instruction-" + type);
}

function preferenceCell(entry, fallback) {
  const type = entry.optionId?.startsWith("delegat") ? "delegated"
    : ["unresolved", "uncertain"].includes(entry.optionId) ? "unresolved" : fallback;
  const cell = node("div", "", "reference-instruction");
  if (type) cell.append(instructionTag(type));
  cell.append(node("span", entryText(entry)));
  return cell;
}

function protectedPolicies(answers) {
  const protectedIds = new Set(answers["protected-instructions"]?.protectedPolicyReferences ?? []);
  if (answers["treatment-duration"]?.durationStrength === "strong-limit") protectedIds.add("treatment-duration-limits");
  if (answers["spending-limits"]?.spendingMode === "numeric-limits"
    && answers["spending-limits"]?.limitStrength === "protected-limit") protectedIds.add("expenditure-limits");
  protectedIds.delete("none");
  return protectedIds;
}

const usdWholeDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const spendingAmountKeys = new Set(["monthlyLimit", "singleExpenseLimit", "totalLimit", "maximumAdditionalAmountOrDelegation"]);

function spendingEntriesForPrint(entries) {
  const currency = draft.answers["spending-limits"]?.currency?.trim().toUpperCase() || "USD";
  const visible = entries.filter(({ key, optionId }) =>
    !(key === "currency" && currency === "USD")
    && !(key === "spendingMode" && optionId === "numeric-limits" && entries.some((entry) => spendingAmountKeys.has(entry.key))));
  if (currency !== "USD") return visible;
  return visible.map((entry) => {
    if (entry.children) return { ...entry, children: spendingEntriesForPrint(entry.children) };
    const value = entry.value.trim();
    if (!spendingAmountKeys.has(entry.key) || !/^\d+(?:\.\d{1,2})?$/.test(value)
      || !Number.isFinite(Number(value))) return entry;
    return { ...entry, value: usdWholeDollars.format(value) };
  });
}

function selectedOptions(questionId, ids) {
  const options = new Map(optionsOf(byId[questionId]).map((entry) => [entry.id, entry]));
  return (ids ?? []).flatMap((id) => options.has(id) ? [options.get(id)] : []);
}

function carePriorities(title) {
  const answers = draft.answers["general-priorities"];
  const priorities = selectedOptions("general-priorities", answers?.answer);
  if (!priorities.length) return null;
  const card = node("div", "", "reference-card");
  if (title) card.append(node("h3", title));
  const list = node("ol", "", "reference-priorities");
  for (const [index, { label }] of priorities.entries()) {
    const item = node("li");
    const rank = node("span", String(index + 1), "reference-rank");
    rank.setAttribute("aria-hidden", "true");
    item.append(rank, node("strong", label));
    list.append(item);
  }
  list.setAttribute("role", "list");
  card.append(list);
  const tieBreaker = selectedEntries("general-priorities", ["tieBreaker"])[0];
  if (tieBreaker) card.append(node("p", "If options serve my goals about equally well, "
    + entryText(tieBreaker) + ". Apply any applicable treatment instructions and limits first."));
  return card;
}

const abilityPictograms = {
  awareness: ["Awareness", "M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"],
  recognition: ["Recognition", "M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 20v-2a7 7 0 0 1 14 0v2M3 7v-3h3m12 0h3v3"],
  communication: ["Communication", "M3 5h18v11h-8l-5 4v-4H3ZM7 10h10m-10 3h6"],
  enjoyment: ["Enjoyment", "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM8 13c1 4 7 4 8 0M9 9h.01M15 9h.01"],
  "personal-choice": ["Everyday choices", "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-5 0v6"],
  "physical-independence": ["Daily activities", "M4 11l8-7 8 7v9h-6v-5h-4v5H4Z"],
  relationships: ["Relationships", "M10 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm10 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM2 20v-2a5 5 0 0 1 10 0v2m0 0v-2a5 5 0 0 1 10 0v2"],
  "spiritual-life": ["Beliefs and traditions", "M12 3c3 4 4 6 4 8a4 4 0 1 1-8 0c0-2 1-4 4-8Zm-6 17h12m-6-5v5"],
  other: ["Other ability", "M12 5v14M5 12h14"],
};

function abilityIcon(pathData) {
  const svgNamespace = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(svgNamespace, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svgNamespace, "path");
  path.setAttribute("d", pathData);
  icon.append(path);
  return icon;
}

function minimumOutcome(entries) {
  const answer = entries.find(({ key }) => key === "answer");
  if (!["all-required", "any-sufficient", "custom-combination"].includes(answer?.optionId)) return null;
  const abilities = selectedOptions("valued-abilities", draft.answers["acceptable-outcome"]?.minimumAbilities);
  if (!abilities.length) return null;
  const card = node("div", "", "reference-card");
  const dependence = entries.find(({ key }) => key === "permanentDependence");
  const tiles = node("ul", "", "reference-abilities");
  tiles.setAttribute("role", "list");
  for (const { id, label } of abilities) {
    const [shortLabel, path] = abilityPictograms[id] ?? [label, abilityPictograms.other[1]];
    const item = node("li");
    item.append(abilityIcon(path), node("span", shortLabel));
    tiles.append(item);
  }
  card.append(node("p", entryText(answer)), tiles);
  if (dependence) card.append(node("p", entryText(dependence)));
  const definitions = node("ul", "", "reference-ability-definitions");
  for (const { label } of abilities) definitions.append(node("li", label));
  card.append(node("h4", "What these abilities mean"), definitions);
  return card;
}

function healthStateCards(rows) {
  const cards = node("div", "", "reference-health-states");
  for (const row of rows) {
    const card = node("div", "", "reference-card reference-health-state");
    card.dataset.healthState = row.key;
    const goals = new Map(row.children.map((entry) => [entry.key, entryText(entry)]));
    card.append(node("h4", row.label), node("strong", goals.get("primaryGoal") ?? "Primary goal needs attention"));
    if (goals.has("secondaryGoal")) card.append(node("p", "Secondary: " + goals.get("secondaryGoal")));
    if (goals.has("thirdGoal")) card.append(node("p", "Third: " + goals.get("thirdGoal")));
    const inherit = goals.get("inheritRemainingGeneralPriorities");
    if (inherit) card.append(node("p", inherit === "Yes"
      ? "Use my remaining overall priorities where applicable."
      : "Use the goals listed for this health state."));
    cards.append(card);
  }
  return cards;
}

function durationDays(entry) {
  const selection = entry.children?.find(({ key }) => key === "selection");
  if (selection?.optionId !== "custom") {
    return questionnaire.definitions.durationOptions.find(({ id }) => id === selection?.optionId)?.days;
  }
  const custom = entry.children.find(({ key }) => key === "custom")?.value;
  const match = /^([1-9]\d*)(?:\s+days?)?$/i.exec(custom?.trim() ?? "");
  const days = Number(match?.[1]);
  return Number.isFinite(days) ? days : undefined;
}

function durationLabel(entry) {
  const text = entryText(entry);
  return /^\d+$/.test(text) ? text + " days" : text;
}

function durationCell(entry, maximum) {
  const days = durationDays(entry);
  const cell = preferenceCell({ value: durationLabel(entry) },
    entry.children?.find(({ key }) => key === "selection")?.optionId === "delegate" ? "delegated" : undefined);
  if (days > 0) {
    const track = node("div", "", "reference-duration-track");
    track.setAttribute("aria-hidden", "true");
    const bar = node("div");
    bar.style.width = (days / maximum * 100) + "%";
    track.append(bar);
    cell.append(track);
  }
  return cell;
}

function alertnessSpectrum(rows) {
  const group = node("div", "", "reference-alertness");
  const options = optionsOf(byId["alertness-balance"]).filter(({ id }) => id !== "delegate");
  for (const row of rows) {
    const card = node("div", "", "reference-card");
    const inherited = row.optionId === "inherit";
    const effective = inherited ? rows.find(({ key }) => key === "not-dying") : row;
    const marker = options.findIndex(({ id }) => id === effective?.optionId);
    card.append(node("h4", row.label), preferenceCell(row));
    if (inherited && effective) card.append(node("p", entryText(effective)));
    if (marker >= 0) {
      const scale = node("div", "", "reference-spectrum");
      scale.setAttribute("aria-hidden", "true");
      for (const [index] of options.entries()) {
        const tick = node("span");
        if (index === marker) tick.className = "reference-spectrum-selected";
        scale.append(tick);
      }
      const labels = node("div", "", "reference-spectrum-labels");
      labels.append(node("span", "Prioritise alertness"), node("span", "Prioritise symptom relief"));
      card.append(scale, labels);
    }
    group.append(card);
  }
  return group;
}

function spendingDashboard() {
  const spending = draft.answers["spending-limits"];
  if (spending?.spendingMode !== "numeric-limits") return null;
  const recordedCurrency = spending.currency?.trim().toUpperCase() || "USD";
  const currency = /^[A-Z]{3}$/.test(recordedCurrency) ? recordedCurrency : null;
  const resources = draft.answers["financial-resources"] ?? {};
  const choices = questionFields(byId["financial-resources"]).find(({ key }) => key === "protectedResources").options;
  const protectedResources = (resources.protectedResources ?? []).filter((id) => id !== "none");
  const card = node("div", "", "reference-card reference-spending");
  card.append(node("h3", "Discretionary care expenditure limits · " + (currency ?? "Currency needs attention")));
  const limits = node("dl", "", "reference-spending-limits");
  for (const [key, label] of [["totalLimit", "Total additional expenditure"], ["monthlyLimit", "Per month"], ["singleExpenseLimit", "Per expense"]]) {
    const item = node("div");
    const stored = spending[key]?.trim() ?? "";
    let amount = "Needs attention";
    if (/^unlimited$/i.test(stored)) amount = "No fixed limit";
    else if (/^\d+(?:\.\d{1,2})?$/.test(stored) && Number.isFinite(Number(stored))) {
      amount = new Intl.NumberFormat("en-US", {
        ...(currency ? { style: "currency", currency } : {}), maximumFractionDigits: 2,
        minimumFractionDigits: stored.includes(".") ? 2 : 0,
      }).format(Number(stored));
    }
    item.append(node("dt", label), node("dd", amount));
    limits.append(item);
  }
  card.append(limits);
  if (protectedResources.length) {
    const list = node("ul");
    for (const id of protectedResources) {
      const label = choices.find((choice) => choice.id === id)?.label ?? humanize(id);
      list.append(node("li", label));
    }
    card.append(node("h4", "Resources to protect"), list);
    const definedCount = (resources.protectedResourceDetails ?? []).filter(({ resource, protectionRequirement }) =>
      present(resource) && present(protectionRequirement)).length;
    if (definedCount < protectedResources.length) {
      card.append(node("p", "Add a definition for each protected resource that still needs one.", "reference-chart-warning"));
    }
  }
  card.append(node("p", "Apply all applicable limits together."));
  return card;
}

function appendPolicy(container, entries, questionId, issues, printable) {
  if (questionId === "general-priorities") {
    const card = carePriorities();
    if (card) {
      container.append(card);
      return;
    }
  }
  if (questionId === "acceptable-outcome") {
    const card = minimumOutcome(entries);
    if (card) {
      container.append(card);
      entries = entries.filter(({ key }) => !["answer", "minimumAbilities", "permanentDependence"].includes(key));
    }
  }
  if (questionId === "spending-limits") entries = spendingEntriesForPrint(entries);
  const tables = [];
  const rows = [];
  for (const entry of entries) {
    if (["matrix", "hydrationPolicy"].includes(entry.key) && entry.children?.length) {
      if (questionId === "care-goal") {
        container.append(healthStateCards(entry.children));
        continue;
      }
      if (questionId === "alertness-balance") {
        container.append(alertnessSpectrum(entry.children));
        continue;
      }
      const durationMatrix = questionId === "treatment-duration";
      const longestDuration = durationMatrix ? Math.max(0, ...entry.children.flatMap(({ children }) =>
        children.map((cell) => durationDays(cell) ?? 0))) : 0;
      if (longestDuration) container.append(node("p", "Bar scale: 0 to " + longestDuration + " days across all treatment limits."));
      if (questionId === "possible-recovery" && issues.some(({ id }) => id === "non-monotonic-recovery-threshold")) {
        container.append(node("p", "Needs clarification: a more burdensome treatment has a lower minimum chance of benefit.", "reference-chart-warning"));
      }
      const columns = new Map(entry.children.flatMap(({ children = [] }) =>
        children.map((child) => [child.key, referenceEntryLabel(child)])));
      const matrix = columns.size && !columns.has("selection");
      const labels = matrix ? [...columns.values()] : ["Preference"];
      const values = entry.children.map((row) => [row.label, ...(matrix
        ? [...columns.keys()].map((column) => {
          const cell = row.children?.find(({ key }) => key === column);
          if (durationMatrix && cell) return durationCell(cell, longestDuration);
          return cell ? preferenceCell(cell, cell.children?.find(({ key }) => key === "selection")?.optionId === "delegate"
            ? "delegated" : undefined) : "—";
        })
        : [questionId === "possible-recovery" ? probabilityCell(row) : preferenceCell(row)])]);
      tables.push({ title: entry.label === "Hydration policy" ? entry.label : "", labels, values });
    } else if (entry.key === "answer") {
      container.append(preferenceCell(entry, byId[questionId].type === "conditional-policy" ? "conditional" : "preference"));
    } else if (entry.children?.length && entry.children.every(({ value }) => value)) {
      rows.push([referenceEntryLabel(entry), entryText(entry)]);
    } else {
      const strength = entry.children?.find(({ key }) => key === "strength")?.optionId;
      rows.push([referenceEntryLabel(entry),
        preferenceCell(entry, strength === "strong" ? "strong" : strength === "ordinary" ? "preference" : undefined)]);
    }
  }
  for (const { title, labels, values } of tables) {
    if (title) container.append(node("h4", title));
    container.append(guideTable(["Situation", ...labels], values, "reference-matrix"));
  }
  if (rows.length) {
    const personalRecords = ["information", "visitor-limits", "personal-requirements"];
    container.append(printable && personalRecords.includes(questionId)
      ? referenceProperties(rows) : guideTable(["Topic", "Preference or instruction"], rows, "reference-properties"));
  }
}

function probabilityCell(row) {
  const cell = preferenceCell(row);
  const threshold = optionsOf({ optionsFrom: "definitions.probabilityThresholds" })
    .find(({ id }) => id === row.optionId)?.minimumProbability;
  if (typeof threshold === "number") {
    const count = Math.round(threshold * 100);
    const icons = node("div", "", "reference-probability-icons");
    icons.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 100; index++) {
      icons.append(node("span", "", index < count ? "reference-probability-filled" : ""));
    }
    cell.append(node("strong", count + "% · " + count + " chances in 100"), icons);
  }
  return cell;
}

function authorityLabel(value) {
  if (Array.isArray(value)) return value.map(authorityLabel).join(", ");
  if (typeof value === "object") return Object.entries(value)
    .map(([key, role]) => humanize(key) + " · " + authorityLabel(role)).join("\n");
  return questionnaire.definitions.authorityRoles.find(({ id }) => id === value)?.label ?? humanize(value);
}

function referenceProperties(rows) {
  const list = node("dl", "", "reference-stacked-properties");
  for (const [label, value] of rows) {
    const detail = node("dd");
    if (typeof value === "string") detail.textContent = value;
    else detail.append(value);
    list.append(node("dt", label), detail);
  }
  return list;
}

function appendAuthorityMatrix(section, printable) {
  const rows = questionnaire.authorityMatrix.map((row) => {
    const support = ["advise", "inform", "implement", "authoriseExpenditure", "fallback"].flatMap((role) =>
      row[role] && row[role] !== "not-applicable" ? [humanize(role) + " · " + authorityLabel(row[role])] : []);
    return [row.decision, authorityLabel(row.decide), [...support, ...(row.conditions ?? [])].join("\n")];
  });
  section.append(node("h3", "Responsibilities by decision"));
  if (printable) {
    for (const [decision, maker, support] of rows) {
      const record = node("div", "", "reference-authority-record");
      record.append(node("h4", decision), referenceProperties([["Decision-maker", maker]]));
      const responsibilities = node("ul");
      for (const line of support.split("\n").filter(Boolean)) responsibilities.append(node("li", line));
      if (responsibilities.childElementCount) record.append(responsibilities);
      section.append(record);
    }
    return;
  }
  section.append(guideTable(["Decision", "Decision-maker", "Other responsibilities and conditions"], rows, "reference-authority"));
}

function selectedEntries(questionId, keys) {
  const answers = draft.answers[questionId] ?? {};
  return describeFields(questionFields(byId[questionId]).filter(({ key }) => keys.includes(key)),
    answers, answers, draft.answers);
}

function criticalReferenceRows(printable = false) {
  const cpr = selectedEntries("resuscitation", ["matrix"])[0]?.children ?? [];
  const grouped = new Map();
  for (const row of cpr) {
    if (!grouped.has(row.optionId)) grouped.set(row.optionId, { ...row, situations: [] });
    grouped.get(row.optionId).situations.push(row.label);
  }
  const cprRows = [...grouped.values()].map((entry) => {
    const shared = grouped.size === 1 && cpr.length === questionnaire.definitions.healthStates.length;
    if (printable) {
      const instruction = preferenceCell(entry, "conditional");
      if (shared) instruction.append(node("p", "All recorded health states"));
      else {
        const situations = node("ul");
        for (const situation of entry.situations) situations.append(node("li", situation));
        instruction.append(situations);
      }
      return ["CPR", instruction];
    }
    return [shared ? "CPR · All recorded health states" : "CPR · " + entry.situations.join("; "), preferenceCell(entry, "conditional")];
  });
  if (printable && cprRows.length > 1) {
    const policies = node("div", "", "reference-cpr-policies");
    policies.append(...cprRows.map(([, instruction]) => instruction));
    cprRows.splice(0, cprRows.length, ["CPR", policies]);
  }
  const ventilation = selectedEntries("ventilation", ["answer", "durationOverride"]);
  const outcome = selectedEntries("acceptable-outcome", ["answer", "minimumAbilities", "combination", "permanentDependence"]);
  const protectedIds = [...protectedPolicies(draft.answers)];
  const protectedNames = protectedIds.map((id) => policyHeadings[screens.find(({ policy }) => policy === id)?.id] ?? humanize(id));
  return [
    ...(cprRows.length ? cprRows : [["CPR", instructionTag("unresolved")]]),
    ["Mechanical ventilation", ventilation.length ? compactEntries(ventilation, "conditional") : instructionTag("unresolved")],
    ["Acceptable outcomes", outcome.length ? compactEntries(outcome, undefined, printable) : instructionTag("unresolved")],
    ...(protectedNames.length ? [["Protected limits", preferenceCell({ value: protectedNames.join(" · ") }, "strong")]] : []),
  ];
}

function compactEntries(entries, type, bulletedAbilities = false) {
  const wrapper = node("div", "", "reference-entry-list");
  for (const entry of entries) {
    if (entry.key !== "answer") wrapper.append(node("strong", referenceEntryLabel(entry)));
    if (bulletedAbilities && entry.key === "minimumAbilities") {
      const abilities = node("ul");
      const labels = new Map(optionsOf(questionFields(byId["acceptable-outcome"])
        .find(({ key }) => key === "minimumAbilities")).map(({ id, label }) => [id, label]));
      for (const id of draft.answers["acceptable-outcome"].minimumAbilities) {
        abilities.append(node("li", labels.get(id) ?? id));
      }
      wrapper.append(abilities);
    } else {
      wrapper.append(preferenceCell(entry, entry.key === "answer" ? type : undefined));
    }
  }
  return wrapper;
}

function buildVentilationReference(prefix) {
  const section = node("section", "", "guide-section reference-section");
  section.id = prefix + "ventilation-decision";
  section.append(node("h2", "Deciding about mechanical ventilation"));
  const decision = node("aside", "", "reference-card reference-decision-path");
  decision.append(node("h3", "Start with the outcome the care team expects"));
  const branches = node("ul");
  branches.append(
    node("li", "If recovery could meet my minimum outcome, check my threshold for the expected treatment burden and my limits on duration."),
    node("li", "If recovery is uncertain, check whether I recorded a time-limited trial and when to reassess."),
    node("li", "If a recovery I would accept is unlikely, check my instructions for that situation and any applicable exceptions."),
  );
  decision.append(branches);
  section.append(decision);
  const outcomes = selectedEntries("acceptable-outcome", ["answer", "minimumAbilities", "combination", "permanentDependence"]);
  const authority = selectedEntries("representative", ["appointmentStatus", "primary", "alternate", "noBackupFallback"]);
  const thresholds = selectedEntries("possible-recovery", ["matrix"])[0]?.children ?? [];
  const stateGoals = (selectedEntries("care-goal", ["matrix"])[0]?.children ?? []).flatMap((row) => {
    const primary = row.children.find(({ key }) => key === "primaryGoal");
    return primary ? [row.label + " · " + primary.value] : [];
  });
  const spending = spendingEntriesForPrint(selectedEntries("spending-limits",
    ["currency", "spendingMode", "monthlyLimit", "singleExpenseLimit", "totalLimit"]));
  const intensiveCare = selectedEntries("treatment-duration", ["matrix"])[0]?.children.find(({ key }) => key === "intensive-care");
  const strengths = protectedPolicies(draft.answers);
  const trial = selectedEntries("uncertain-recovery", ["answer", "trialMaximumDuration", "reviewInterval", "continuationRequirement"]);
  const withdrawal = draft.answers["uncertain-recovery"]?.guideNotes?.withdrawal;
  const ventilation = selectedEntries("ventilation", ["answer", "durationOverride", "longTermReview"]);
  const exceptions = selectedEntries("carve-outs", ["exceptions"]).filter((_, index) =>
    draft.answers["carve-outs"]?.exceptions?.[index] &&
    ["mechanical-ventilation", "treatment-duration-limits", "treatment-trial", "non-financial-burden-limits",
      "recovery-benefit-threshold", "expenditure-limits", "financial-resources"].includes(
      draft.answers["carve-outs"].exceptions[index].affectedPolicy));
  const linkTo = (id, text) => {
    const link = node("a", text);
    link.href = "#" + prefix + id;
    return link;
  };
  const withLink = (value, link) => {
    const cell = node("div", value, "reference-entry-list");
    cell.append(link);
    return cell;
  };
  const rows = [
    ["Who can decide", authority.length ? compactEntries(authority) : instructionTag("unresolved")],
    ["Ventilation policy", ventilation.length ? compactEntries(ventilation, strengths.has("mechanical-ventilation") ? "strong" : "conditional") : instructionTag("unresolved")],
    ["Minimum acceptable outcome", outcomes.length ? compactEntries(outcomes) : instructionTag("unresolved")],
    ["Relevant goals and precedence", withLink(stateGoals.join("\n"), linkTo("core-principles", "Full goal order and order of precedence"))],
    ...thresholds.map((row) => [row.label + " · Minimum chance of benefit", preferenceCell(row)]),
    ...(intensiveCare ? [["Intensive care duration", compactEntries(intensiveCare.children.map((entry) => ({ ...entry, value: durationLabel(entry) })))]] : []),
    ...(trial.length ? [["Trial and review", compactEntries(trial, "conditional")]] : []),
    ...(withdrawal ? [["Reconsidering or stopping treatment", withdrawal]] : []),
    ...(exceptions.length ? [["Applicable exceptions to check", compactEntries(exceptions)]] : []),
    ["Spending limits", withLink(spending.map((entry) => entry.key === "spendingMode" ? entryText(entry)
      : referenceEntryLabel(entry) + " · " + entryText(entry)).join("\n"),
      linkTo("financial-arrangements", "Financial authority and protected resources"))],
    ["Protected limits", linkTo("exceptions-and-limits", "Check protected limits and any separately confirmed exceptions")],
  ];
  section.append(guideTable(["Decision point", "What to check"], rows));
  return section;
}

function buildOptionalNotesSection(prefix, ids, title) {
  const section = node("section", "", "guide-section reference-section");
  section.id = prefix + ids[0] + "-notes";
  section.append(node("h2", title));
  for (const id of ids) {
    const values = draft.answers[id]?.guideNotes ?? {};
    if (!present(values)) continue;
    if (id === "acceptable-outcome" || id === "discretion") {
      const statement = node("div", "", "reference-personal-statement");
      statement.append(node("h3", id === "acceptable-outcome" ? "What matters to me" : guideNotes[id].title));
      const paragraphs = id === "acceptable-outcome" ? values.personalNarrative.trim().split(/\n\s*\n/) : personalStatement;
      const quote = node("blockquote");
      for (const paragraph of paragraphs) quote.append(node("p", paragraph));
      statement.append(quote);
      section.append(statement);
    } else {
      const rows = guideNotes[id].fields.filter(([key]) => present(values[key])).map(([key, label]) => [label, values[key]]);
      if (rows.length) section.append(guideTable(["Topic", "My instructions"], rows));
    }
  }
  return section;
}

function birthDateForReference(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return value;
  const date = new Date(value + "T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return value;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(date);
}

function appendQuickReference(guide, confirmed, state, visibleSections, printable) {
  const answers = draft.answers;
  const patient = answers.patient;
  const representative = answers.representative;
  const cover = node("header", "", "guide-cover reference-cover");
  cover.append(node("h1", questionnaire.document.title));
  const date = confirmed ? answers[finalQuestion.id].confirmationDate : "";
  cover.append(node("p", [patient?.fullName, date, flags.completionStates[state].label]
    .filter(Boolean).join(" · "), "reference-meta"));
  if (!printable) cover.append(node("p", "Full paid version", "reference-meta"));
  guide.prepend(cover);

  const quick = node("section", "", "guide-section reference-quick");
  quick.append(node("h2", "Immediate decision reference"));
  const contact = (person) => [person?.fullName, person?.phone, person?.email].filter(Boolean).join(" · ");
  const primary = ["formally-appointed", "nominated-not-appointed"].includes(representative?.appointmentStatus)
    ? contact(representative.primary) : "";
  const authorityStatus = optionsOf(byId.representative.fields[0]).find(({ id }) => id === representative?.appointmentStatus)?.label;
  const documentStatus = optionsOf(byId.documents.fields[0]).find(({ id }) => id === answers.documents?.documentStatus)?.label;
  const rows = [
    ["Born / jurisdiction", [birthDateForReference(patient?.dateOfBirth), patient?.jurisdiction, patient?.additionalJurisdictions]
      .filter(Boolean).join(" · ")],
    ["Healthcare decision-maker", [primary, authorityStatus].filter(Boolean).join("\n")],
    ["Backup", contact(representative?.alternate)],
    ["Formal documents", documentStatus],
  ].filter(([, value]) => value);
  const priorities = carePriorities("My overall care priorities");
  if (printable) {
    if (rows.length) {
      const people = referenceProperties(rows);
      people.classList.add("reference-quick-people");
      quick.append(people);
    }
    for (const [title, instruction] of criticalReferenceRows(true)) {
      const block = node("div", "", "reference-quick-item");
      if (title === "CPR" || title === "Mechanical ventilation") block.classList.add("reference-critical");
      block.append(node("h3", title), instruction);
      quick.append(block);
    }
    if (priorities) quick.append(priorities);
  } else {
    if (rows.length) quick.append(guideTable(["Look up", "At a glance"], rows, "reference-properties"));
    if (priorities) quick.append(priorities);
    quick.append(node("h3", "Critical treatment instructions"),
      guideTable(["Decision", "Instruction"], criticalReferenceRows(), "reference-critical"));
  }
  const urgent = validateGuide().filter(({ blocks, severity }) => blocks || severity === "review");
  if (urgent.length) {
    const topics = [...new Set(urgent.map(({ question }) => policyHeadings[question] ?? humanize(question)))];
    const unresolved = node("p", "", "reference-urgent");
    unresolved.append(instructionTag("unresolved"), node("span", topics.join(" · ")));
    quick.append(unresolved);
  }
  const flow = node("ol", "", "reference-flow");
  for (const [title, detail] of [
    ["Start with the person", "Check urgency, current wishes and ability to make this decision."],
    ["Check authority and limits", "Verify the decision-maker, formal instructions, protected limits and applicable exceptions."],
    ["Compare the options", "Check the health state and likely outcomes, including without treatment. Apply specific policies, then the relevant goals."],
    ["Record the decision", "Use authorised discretion where needed. Record the decision, reasons and when to review."],
  ]) {
    const step = node("li");
    step.append(node("strong", title), node("span", detail));
    flow.append(step);
  }
  quick.append(node("h3", "Treatment decision checklist"), flow);
  if (printable) quick.append(node("p", questionnaire.legalNotice, "reference-notice"));
  if (visibleSections.length) {
    const index = node("ul", "", "reference-index");
    for (const section of visibleSections) {
      const item = node("li");
      const link = node("a", section.querySelector("h2").textContent);
      link.href = "#" + section.id;
      item.append(link);
      index.append(item);
    }
    quick.append(node("h3", "Find a section"), index);
  }
  if (!printable) quick.append(node("p", questionnaire.legalNotice, "reference-notice"));
  cover.after(quick);
}

const policyReferences = {
  "representative": "AUTH-01", "other-authorities": "AUTH-02", "discretion": "AUTH-03",
  "documents": "DOC-01", "valued-abilities": "VALUES-01", "general-priorities": "VALUES-02",
  "acceptable-outcome": "VALUES-03", "care-goal": "VALUES-04", "lasting-change": "VALUES-05",
  "possible-recovery": "TRT-01", "treatment-duration": "TRT-02", "recurring-treatment": "TRT-03",
  "burdens": "TRT-04", "uncertain-recovery": "TRT-05",
  "resuscitation": "MED-01", "prolonged-unresponsiveness": "MED-02", "memory-loss": "MED-03",
  "ventilation": "MED-04", "artificial-nutrition": "MED-05", "near-death": "MED-06",
  "alertness-balance": "CARE-01", "place-and-support": "CARE-02", "independence-safety": "CARE-03",
  "family-care-burden": "CARE-04", "financial-resources": "FIN-01", "spending-limits": "FIN-02",
  "spending-benefits": "FIN-03", "carve-outs": "EXC-01", "protected-instructions": "EXC-02",
  "information": "PER-01", "visitor-limits": "PER-02", "personal-requirements": "PER-03",
  "special-arrangements": "PER-04",
};

const sectionSummaries = {
  "core-principles": "Use my overall priorities and my minimum acceptable outcome to understand what matters to me.",
  "treatment-policy": "Read my chance-of-benefit thresholds alongside my limits on duration and burden.",
  "medical-situations": "Look up my wishes for the specific treatment or situation under consideration.",
  "comfort-and-daily-care": "Check how I balance symptom relief, alertness, independence and support.",
  "financial-arrangements": "Check which resources may be used, which must be protected and which limits apply.",
  "exceptions-and-limits": "Check whether a protected limit or a specific exception applies to this decision.",
};

function policyNote(questionId) {
  if (questionId === "possible-recovery") {
    return ["Reading the thresholds", questionnaire.definitions.probabilityThresholds.description];
  }
  if (questionId === "treatment-duration") {
    return ["Worked example with illustrative limits", "Suppose my threshold is 50% and my duration limit is two weeks. If the estimated chance of an outcome I would accept is 60%, the chance threshold is met. The two-week limit still applies. Use my recorded instructions to decide what to do at that point."];
  }
  if (questionId === "resuscitation") {
    return ["CPR", "Cardiopulmonary resuscitation is an attempt to restart the heart or restore circulation."];
  }
  return null;
}

function buildGuide(confirmed, printable = false) {
  const guide = node("div", "", "guide reference-guide");
  if (printable) guide.dataset.printIdentity = guidePrintIdentity(confirmed);
  const issues = validateGuide();
  const state = confirmed ? "confirmed" : issues.some(({ severity }) => severity === "review") ? "needs-review" : "draft";
  const policies = collectPolicies(draft.answers);
  const groups = {
    "decision-authority": ["authority", "representative-discretion"],
    "core-principles": ["acceptable-outcomes", "goal-hierarchy"],
    "exceptions-and-limits": ["protected-limits", "explicit-exceptions"],
  };
  const sections = [];
  const sectionPrefix = printable ? "print-" : "preview-";
  const strengths = protectedPolicies(draft.answers);
  const rendered = new Set();
  const referenced = new Set();
  for (const spec of questionnaire.document.sections.slice(1)) {
    const section = node("section", "", "guide-section reference-section");
    section.id = sectionPrefix + spec.id;
    if (spec.id === "confirmation") section.classList.add("reference-confirmation");
    section.append(node("h2", spec.title));
    if (sectionSummaries[spec.id]) section.append(node("p", sectionSummaries[spec.id], "reference-section-summary"));
    if (spec.id === "financial-arrangements") {
      const dashboard = spendingDashboard();
      if (dashboard) section.append(dashboard);
    }
    const openingCount = section.childElementCount;
    for (const id of groups[spec.id] ?? spec.include) {
      for (const { questionId, entries } of policies[id] ?? []) {
        const key = questionId === "special-arrangements" ? id : questionId;
        if (rendered.has(key) || questionId === "protected-instructions" && id !== "protected-limits") continue;
        rendered.add(key);
        const heading = policyHeadings[questionId] ?? humanize(id);
        const policy = node("div", "", "reference-policy");
        const title = node("h3", heading);
        const code = policyReferences[questionId];
        if (code) {
          if (!referenced.has(code)) {
            policy.id = sectionPrefix + code.toLowerCase();
            referenced.add(code);
          }
          title.append(node("span", code, "reference-policy-code"));
        }
        if (strengths.has(byId[questionId].policy)) title.append(instructionTag("strong"));
        policy.append(title);
        appendPolicy(policy, entries, questionId, issues, printable);
        const note = policyNote(questionId);
        if (note) {
          const aside = node("aside", "", "reference-policy-note");
          aside.append(node("strong", note[0]), node("p", note[1]));
          policy.append(aside);
        }
        section.append(policy);
      }
    }
    if (spec.id === "decision-authority") {
      const framework = questionnaire.decisionFramework;
      section.append(guideTable(["Situation", "Decision process"], [
        ["Fluctuating capacity", framework.activation.join(" ")],
        ["Neither representative available", questionnaire.authorityResolution.healthcare.whenUnresolved],
        ["Disagreement", framework.disagreementPolicy],
      ]));
      appendAuthorityMatrix(section, printable);
    }
    if (spec.id === "core-principles") {
      const framework = questionnaire.decisionFramework;
      section.append(node("h3", "Instruction types"),
        guideTable(["Type", "Meaning"], Object.values(instructionTypes)),
        node("h3", "What takes precedence"),
        guideTable(["Order of precedence", "How to apply it"], framework.precedence.map((entry) => [
          entry.level + ". " + entry.label, entry.rule,
        ])));
    }
    if (spec.id === "confirmation") {
      const reviewRows = questionnaire.review.groups.filter(({ severity }) => severity).flatMap((group) => {
        const entries = issues.filter(({ severity }) => severity === group.severity);
        if (!entries.length) return [];
        if (group.severity === "block") {
          const topics = [...new Set(entries.map(({ question }) => policyHeadings[question] ?? humanize(question)))];
          return [[group.title, topics.join(" · ")]];
        }
        return entries.map(({ question, message }) => [policyHeadings[question] ?? group.title, message]);
      });
      if (reviewRows.length) section.append(guideTable(["Review item", "Details"], reviewRows));
      if (confirmed) {
        const values = draft.answers[finalQuestion.id];
        const signature = node("div", "", "guide-signature");
        signature.append(node("p", "Signed by " + (draft.answers.patient?.fullName ?? "")
          + " · " + values.confirmationDate), signatureMark(draft));
        section.append(signature);
        const recipients = describeFields(questionFields(finalQuestion).filter(({ key }) => key === "sharingRecipients"),
          values, values, draft.answers);
        if (recipients.length) {
          if (printable) {
            const list = node("ul", "", "reference-sharing");
            for (const entry of recipients) list.append(node("li", entryText(entry)));
            section.append(node("h3", "Sharing recipients"), list);
          } else {
            section.append(guideTable(["Sharing", "Recipients"], recipients.map((entry) => [referenceEntryLabel(entry), entryText(entry)])));
          }
        }
      }
    }
    if (section.childElementCount > openingCount || section.querySelector(".reference-spending")) sections.push(section);
  }
  const signers = confirmed ? namedAcknowledgementSigners(draft.answers) : [];
  if (signers.length) {
    const section = buildReadAcknowledgements(signers);
    section.id = sectionPrefix + "acknowledgements";
    sections.push(section);
  }
  const decisionIds = ["core-principles", "treatment-policy", "medical-situations", "comfort-and-daily-care", "exceptions-and-limits"];
  const decisionSections = decisionIds.map((id) => sections.find((section) => section.id === sectionPrefix + id)).filter(Boolean);
  const personal = buildOptionalNotesSection(sectionPrefix, ["acceptable-outcome", "discretion"], "Personal guidance for my representative");
  const treatmentNotes = buildOptionalNotesSection(sectionPrefix, ["treatment-duration", "uncertain-recovery", "alertness-balance"], "Additional treatment instructions");
  const practicalNotes = buildOptionalNotesSection(sectionPrefix, ["representative", "place-and-support", "special-arrangements"], "Additional practical arrangements");
  const detailed = sections.filter((section) => !decisionSections.includes(section));
  if (practicalNotes.childElementCount > 1) detailed.splice(Math.max(0, detailed.length - (signers.length ? 2 : 1)), 0, practicalNotes);
  const decisions = [buildVentilationReference(sectionPrefix), ...decisionSections];
  if (personal.childElementCount > 1) decisions.splice(1, 0, personal);
  if (treatmentNotes.childElementCount > 1) decisions.push(treatmentNotes);
  guide.append(node("p", "Decision-making guide · About 5–10 minutes", "reference-layer reference-decision-layer"), ...decisions,
    node("p", "Detailed reference · Consult as needed", "reference-layer"), ...detailed);
  appendQuickReference(guide, confirmed, state, [...decisions, ...detailed], printable);
  return guide;
}

function paginateReference(printable) {
  const source = printable.firstElementChild;
  const guide = source.cloneNode(false);
  const pageNumbers = new Map();
  const first = source.cloneNode(true);
  const [cover, quick, ...details] = first.children;
  const decisionLayer = details[0];
  printable.classList.add("is-paginating");
  printable.replaceChildren(guide);
  const probe = node("div", "", "reference-page-measure");
  printable.append(probe);
  const geometry = node("div", "", "reference-content-measure");
  const sampleFooter = guidePrintFooter(guide.dataset.printIdentity, 999, 999);
  sampleFooter.classList.add("reference-footer-measure");
  probe.append(geometry, sampleFooter);
  const pageLimit = geometry.getBoundingClientRect().height - sampleFooter.getBoundingClientRect().height;
  probe.remove();

  let sheet;
  function nextPage() {
    sheet = node("div", "", "reference-print-sheet");
    guide.append(sheet);
  }
  const fits = () => sheet.getBoundingClientRect().height <= pageLimit;
  function appendBlock(block) {
    block.querySelector(":scope > .reference-continuation-title")?.remove();
    if (!sheet.childElementCount && block.dataset.continuationTitle && !block.querySelector(":scope > h2")) {
      block.prepend(node("h2", block.dataset.continuationTitle + " · continued", "reference-continuation-title"));
    }
    sheet.append(block);
  }
  function place(block, splitTable = true) {
    appendBlock(block);
    if (fits()) return true;
    block.remove();
    const table = splitTable
      ? block.querySelector(":scope > table, :scope > .reference-policy > table:last-child") : null;
    if (table?.tBodies[0].rows.length > 1) {
      const rows = [...table.tBodies[0].rows];
      const emptyTable = table.cloneNode(false);
      emptyTable.append(table.tHead.cloneNode(true));
      table.tBodies[0].replaceChildren(rows[0]);
      if (!place(block, false)) return false;
      let body = table.tBodies[0];
      for (const row of rows.slice(1)) {
        body.append(row);
        if (fits()) continue;
        row.remove();
        nextPage();
        const continuation = block.cloneNode(false);
        continuation.removeAttribute("id");
        if (block.dataset.tableContinuationTitle) continuation.dataset.continuationTitle = block.dataset.tableContinuationTitle;
        const continuedTable = emptyTable.cloneNode(true);
        body = continuedTable.createTBody();
        body.append(row);
        if (table.parentElement !== block) {
          const policy = table.parentElement.cloneNode(false);
          policy.removeAttribute("id");
          policy.append(continuedTable);
          continuation.append(policy);
        } else {
          continuation.append(continuedTable);
        }
        if (!place(continuation, false)) return false;
      }
      return true;
    }
    if (sheet.childElementCount) nextPage();
    appendBlock(block);
    return fits();
  }
  const hasHeading = (element) => /^H[234]$/.test(element.tagName)
    || element.matches(".reference-section-summary, .acknowledgement-intro");
  function sectionParts(section) {
    const items = [...section.children];
    const parts = [];
    const sectionTitle = section.querySelector(":scope > h2")?.textContent;
    let contextTitle = sectionTitle;
    while (items.length) {
      const block = section.cloneNode(false);
      if (section.id) block.dataset.printSection = section.id;
      if (sectionTitle) block.dataset.runningTitle = sectionTitle;
      if (parts.length) block.removeAttribute("id");
      while (items.length && hasHeading(items[0])) {
        const heading = items.shift();
        if (/^H[234]$/.test(heading.tagName)) contextTitle = heading.textContent;
        block.append(heading);
      }
      const item = items.shift();
      if (!item) break;
      block.append(item);
      const beginsWithContext = Array.from(block.children).some((child) =>
        /^H[234]$/.test(child.tagName) && child.textContent === contextTitle);
      const policyTitle = item.matches(".reference-policy") ? item.querySelector(":scope > h3")?.firstChild?.textContent : null;
      if (contextTitle) block.dataset.continuationTitle = (beginsWithContext && sectionTitle) || contextTitle;
      if (policyTitle) block.dataset.tableContinuationTitle = policyTitle;
      parts.push(block);
      if (item.classList.contains("reference-policy")) contextTitle = sectionTitle;
    }
    return parts;
  }
  try {
    nextPage();
    sheet.append(cover, quick);
    if (!fits()) {
      // Keep the title on the first sheet and let individual reference blocks flow.
      quick.remove();
      for (const block of sectionParts(quick)) {
        if (!place(block)) return;
      }
    }
    let layer;
    for (const section of details) {
      if (section.classList.contains("reference-layer")) {
        layer = section;
        continue;
      }
      const parts = sectionParts(section);
      if (layer && parts.length) {
        if (layer === decisionLayer && sheet.childElementCount) nextPage();
        parts[0].prepend(layer);
        layer = null;
      }
      for (const block of parts) {
        // Very long free-text answers can use the browser's flowing print layout.
        if (!place(block)) return;
        if (block.id) pageNumbers.set(block.id, Array.from(guide.children).indexOf(block.parentElement) + 1);
      }
    }
    for (const link of guide.querySelectorAll(".reference-index a")) {
      const page = pageNumbers.get(link.hash.slice(1));
      if (page) link.append(node("span", "p. " + page, "reference-index-page"));
    }
    if (Array.from(guide.children).some((page) => page.getBoundingClientRect().height > pageLimit)) return;
    const pages = [...guide.children];
    pages.forEach((page, index) => {
      const opening = page.firstElementChild;
      const sectionTitle = opening?.dataset.runningTitle
        ?? opening?.querySelector(":scope > h2")?.textContent ?? "Immediate decision reference";
      if (!opening?.querySelector(":scope > h2") && !opening?.classList.contains("reference-cover")) {
        page.prepend(node("div", sectionTitle, "reference-running-title"));
      }
      page.append(guidePrintFooter(guide.dataset.printIdentity, index + 1, pages.length));
    });
    guide.classList.add("reference-paginated");
  } finally {
    if (!guide.classList.contains("reference-paginated")) {
      const footer = guidePrintFooter(source.dataset.printIdentity);
      footer.classList.add("reference-flowing-footer");
      printable.replaceChildren(source, footer);
    }
    printable.classList.remove("is-paginating");
  }
}

function guidePrintIdentity(confirmed) {
  const name = draft.answers.patient?.fullName?.trim() || "Care Wishes";
  const date = confirmed ? draft.answers[finalQuestion.id].confirmationDate
    : new Date().toLocaleDateString(questionnaire.language, { dateStyle: "medium" });
  return [name, date, confirmed ? "" : "Draft"].filter(Boolean).join(" · ").replace(/\s+/g, " ");
}

function guidePrintFooter(identity, page, total) {
  const footer = node("div", "", "reference-page-footer");
  footer.append(node("span", identity));
  if (page) footer.append(node("span", page + " / " + total, "reference-page-count"));
  return footer;
}

async function printGuide(confirmed) {
  const printable = $("#print-guide");
  printable.replaceChildren(buildGuide(confirmed, true));
  try {
    await printable.querySelector("img")?.decode();
    await document.fonts.ready;
    paginateReference(printable);
    window.print();
  } catch {
    status.textContent = "The signature image could not be printed. Reinsert it and try again.";
  }
}

$("#skip-to-question").addEventListener("click", (event) => {
  event.preventDefault();
  $("#step-title").focus();
});
$("#start").addEventListener("click", () => goTo(core[0].id));
$("#back").addEventListener("click", () => goTo(nextScreen(-1)));
$("#skip").addEventListener("click", () => continueForward());
$("#erase").addEventListener("click", () => {
  if (!window.confirm("Erase all Care Wishes drafts and signatures saved in this browser?")) return;
  try {
    localStorage.removeItem(storageKey);
    localStorage.removeItem(previousStorageKey);
    draft = emptyDraft();
    $("#skip").hidden = true;
    status.textContent = "";
    $("#save-status").textContent = "Draft erased";
    render(true);
  } catch {
    status.textContent = "Could not access browser storage.";
  }
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (draft.screen !== finalQuestion.id) {
    const issues = validateGuide();
    const issue = issues.find(({ question, field, blocks }) => question === draft.screen && field && blocks);
    if (issue) {
      focusIssue(issue, true);
    } else {
      continueForward(issues);
    }
    return;
  }
  const issues = validateGuide(true).filter(({ blocks }) => blocks);
  if (issues.length && !flags.allowIncompleteFinalisation) {
    const issue = issues[0];
    if (issue.question !== finalQuestion.id) goTo(issue.question);
    focusIssue(issue, true);
    return;
  }
  if (!draft.confirmedRevision) {
    draft.confirmedRevision = {
      revision: (draft.confirmationHistory.at(-1)?.revision ?? 0) + 1,
      recordedAt: new Date().toISOString(), schemaVersion: questionnaire.schemaVersion,
      confirmations: structuredClone(draft.answers[finalQuestion.id]),
    };
    draft.confirmationHistory.push(draft.confirmedRevision);
    save();
  }
  printGuide(true);
});
window.addEventListener("afterprint", () => {
  $("#print-guide").replaceChildren();
});
$("#app-version").textContent = "Care Wishes · Schema " + questionnaire.schemaVersion;
render();
