"use strict";

const storageKey = "care-wishes.draft.v3";
const previousStorageKey = "care-wishes.draft.v1";
const emptyDraft = () => ({
  schemaVersion: questionnaire.schemaVersion, screen: "welcome", answers: {},
  confirmationHistory: [], mode: "type", typed: "", strokes: [], signatureFont: 0, uploadedSignature: "",
});

const earlierKeys = ["care-wishes.draft.v2", previousStorageKey];
function readDraft(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
const earlier = earlierKeys.map(readDraft).find(saved => saved?.answers);
const saved = readDraft(storageKey);
let draft = emptyDraft();
if (saved?.schemaVersion === questionnaire.schemaVersion) {
  draft = { ...draft, ...saved, screen: byId[saved.screen] ? saved.screen : "welcome" };
} else if (earlier) {
  const person = earlier.answers.patient;
  draft.answers.patient = { fullName: typeof person === "string" ? person : person?.fullName,
    dateOfBirth: person?.dateOfBirth };
}
const $ = (selector) => document.querySelector(selector);
const form = $("#worksheet");
const status = $("#form-status");
const content = $("#step-content");
const current = () => byId[draft.screen];

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(draft));
    if ($("#save-status").textContent !== "Draft saved in this browser") $("#save-status").textContent = "Draft saved in this browser";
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
  draft.confirmedRevision = null;
  if (current() !== finalQuestion) {
    const review = draft.answers[finalQuestion.id];
    if (review) draft.answers[finalQuestion.id] = { sharing: review.sharing };
    draft.typed = draft.uploadedSignature = "";
    draft.strokes = [];
  }
  status.textContent = "";
  clearFieldWarning();
  save();
  updateNavigation();
}

function cprBranches(recovery) {
  const figure = node("figure", "", "branches");
  figure.append(node("figcaption", "If your heart stops"));
  for (const [title, action, outcomes] of [
    ["CPR attempted", "Rescuers try to restart your heart.", [
      ["If your heart restarts", recovery],
      ["If your heart doesn’t restart", "You die despite CPR."],
    ]],
    ["No CPR", "No one tries to restart your heart.", []],
  ]) {
    const branch = node("div");
    const choice = node("div");
    choice.append(node("strong", title), node("div", action));
    branch.append(choice);
    for (const [heading, description] of outcomes) {
      const outcome = node("div", "", "outcome");
      outcome.append(node("strong", heading), node("div", description));
      branch.append(outcome);
    }
    figure.append(branch);
  }
  return figure;
}

function contactPath(values, printing = false) {
  const path = node("div", "", "contact-path");
  const named = ["preferred", "appointed"].includes(values.answer);
  const first = node("div");
  first.append(node("strong", "Primary contact"), node("div", named
    ? [values.name, values.phone].filter(present).join("\n") || (printing ? "Incomplete" : "Name and contact details")
    : "No primary contact named"));
  const backup = node("div");
  const backupDetails = [values.alternate, values.alternatePhone].filter(present).join("\n");
  backup.append(node("strong", "Backup contact"), node("div",
    backupDetails || (printing ? "None listed" : "If the first person is unavailable")));
  path.append(first, backup);
  return path;
}

function renderField(field, values, prefix) {
  const { key, type, label } = field;
  const id = prefix + "-" + key;
  const caption = label + (field.required ? " (required)" : " (optional)");
  const value = values[key];
  function markField(element) {
    element.dataset.field = id;
    return element;
  }
  if (type === "signature") {
    const wrapper = node("div", "", "field");
    const preview = node("div", "", "signature-summary");
    const edit = button("", () => openSignatureDialog(wrapper, update));
    const update = () => {
      edit.textContent = hasSignature(draft) ? "Edit signature" : "Add signature";
      preview.hidden = !hasSignature(draft);
      preview.replaceChildren(...(hasSignature(draft) ? [signatureMark(draft)] : []));
    };
    wrapper.append(node("strong", caption), preview, edit);
    update();
    return markField(wrapper);
  }

  if (field.options) {
    const group = node("fieldset");
    group.append(node("legend", caption));
    if (prefix === "representative") {
      group.append(contactPath(values));
      group.addEventListener("change", () => group.querySelector(".contact-path").replaceWith(contactPath(values)));
    }
    for (const [key, text] of Object.entries(field.options)) {
      const control = node("input");
      control.id = id + "-" + key;
      control.type = "radio";
      control.name = id;
      control.required = Boolean(field.required);
      control.checked = value === key;
      control.addEventListener("change", () => {
        values.answer = key;
        changeAnswer();
        // Keep the focused radio in the DOM for arrow-key and screen-reader users.
        const followups = activeFields(current(), values).filter(f => f.key !== field.key);
        while (group.nextElementSibling) group.nextElementSibling.remove();
        group.after(...followups.map(f => renderField(f, values, prefix)));
        const visible = followups.filter(f => f.when);
        $("#field-status").textContent = visible.length ? "Follow-up questions below. " +
          visible.map(f => f.label).join(". ") : "";
      });
      const choice = node("label", "", "choice-option");
      choice.append(control, node("span", text));
      if (prefix === "alertness-balance" && ["awake", "mild", "relief"].includes(key)) {
        choice.classList.add("spectrum");
        const copy = choice.lastChild;
        copy.prepend(node("strong", { awake: "Stay alert", mild: "Accept mild discomfort", relief: "Prioritise relief" }[key]));
      }
      group.append(choice);
    }
    return markField(group);
  }
  const wrapper = node("div", "", "field");
  const confirmation = type === "confirmation";
  const multiline = type === "text";
  const control = node(multiline ? "textarea" : "input");
  control.id = id;
  control.required = Boolean(field.required);
  if (prefix === "patient" && key === "fullName") control.autocomplete = "name";
  if (key === "dateOfBirth") control.autocomplete = "bday";
  if (type === "date") control.max = localDate();
  if (key === "guidance") {
    const help = node("div", "", "decision-help");
    help.id = id + "-help";
    const ideas = node("ul");
    ideas.append(
      node("li", "What matters most to you in this situation?"),
      node("li", "Is there an outcome you’d want to avoid?"),
      node("li", "Who would you like them to talk to before deciding?")
    );
    help.append(node("p", "This guide helps your representative understand what you’d want if you couldn’t speak for yourself. A few words can help them decide without having to guess."), ideas);
    wrapper.append(help);
    control.setAttribute("aria-describedby", help.id);
  }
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
    if (prefix === "representative") wrapper.parentElement.querySelector(".contact-path").replaceWith(contactPath(values));
    changeAnswer();
  });
  return markField(wrapper);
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
    window.scrollTo(0, 0);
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
  const title = node("h3", hasSignature(draft) ? "Edit your signature" : "Add your signature");
  title.id = "signature-title";
  const close = node("button", "Close", "signature-close");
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
  const typeLabel = node("label", "Type your name as your signature");
  typeLabel.htmlFor = typed.id;
  typed.autocomplete = "name";
  panels.type.append(typeLabel, changeFont, line);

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
  file.setAttribute("aria-describedby", "upload-status");
  const uploadStatus = node("p", "", "hint");
  uploadStatus.id = "upload-status";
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
    updateNavigation();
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
  dialog.append(close, title, methods, ...Object.values(panels), actions);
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

function goTo(id, fromReview = false) {
  draft.returnToReview = fromReview;
  draft.screen = id;
  status.textContent = "";
  save();
  render(true);
}

function incomplete(q) {
  return issuesFor(q, draft.answers[q.id]).length > 0;
}

function updateNavigation() {
  const step = current();
  $("#steps").replaceChildren(...sections.map(({ nav, questions }) => {
    const item = node("li");
    const group = questions[0].id === "topics" ? [...questions, ...topics] : questions;
    const missing = group.filter(incomplete);
    const link = button(nav, () => goTo((missing[0] ?? questions[0]).id), "section-link");
    if (group.includes(step)) link.setAttribute("aria-current", "step");
    let state = missing.length ? missing.length + " remaining" : "Complete";
    if (questions[0] === finalQuestion) state = draft.confirmedRevision ? "Confirmed" : "Review and sign";
    else if (questions[0].id === "topics" && !missing.length) state = hasAnswers(questions[0], draft.answers.topics)
      || topics.some(q => hasAnswers(q, draft.answers[q.id])) ? "Added" : "Optional";
    const label = node("span", state);
    link.append(label);
    item.append(link);
    return item;
  }));
}

function earlierDraft() {
  const details = node("details", "", "earlier");
  details.append(node("summary", "Read your earlier draft"),
    node("p", "The questions have changed. Only your name and birth date carry over. Review other wishes here as you answer."));
  function show(value, label) {
    if (Array.isArray(value)) return value.forEach(entry => show(entry, label));
    if (value && typeof value === "object") {
      if (value.children) return show(value.children, value.label);
      if (value.label && value.value) return show(value.value, value.label);
      for (const [key, entry] of Object.entries(value)) show(entry, key);
    } else if (present(value)) details.append(node("p", label + " — " + value));
  }
  const displayed = earlier.displayedAnswers;
  for (const [id, entry] of Object.entries(displayed && Object.keys(displayed).length ? displayed : earlier.answers)) {
    details.append(node("strong", id.replaceAll("-", " ")));
    show(entry, id);
  }
  return details;
}

function chanceExample(percent) {
  const example = node("details", "", "chance-example");
  const grid = node("div", "", "chance-grid");
  grid.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 100; i++) {
    grid.append(node("span", "", i < percent ? "filled" : ""));
  }
  const key = node("div", "", "chance-key");
  key.append(node("p", percent + " recover.", "filled"),
    node("p", (100 - percent) + " don’t recover."));
  const chart = node("div", "", "chance-chart");
  chart.append(grid, key);
  example.append(node("summary", "What does a " + percent + "% chance mean?"),
    node("p", "Imagine 100 people. Each dot is one person."),
    chart, node("small", "Illustration only. Your own chances may differ.", "hint"));
  return example;
}

function render(focus = false) {
  const step = current();
  $("#welcome").hidden = Boolean(step);
  $("#save-status").hidden = !step;
  $("#menu").setAttribute("aria-expanded", "false");
  $("#questionnaire-workspace").hidden = !step;
  if (!step) return;
  const values = draft.answers[step.id] ??= {};
  if (step === finalQuestion && !("confirmationDate" in values)) values.confirmationDate = localDate();
  const index = core.indexOf(step);
  const optional = index < 0;
  const review = step === finalQuestion;
  updateNavigation();
  form.classList.toggle("reviewing", review);
  document.title = step.title + " · Care Wishes";
  $("#field-status").textContent = "";
  const title = node("h1", step.title);
  title.id = "step-title";
  title.tabIndex = -1;
  title.setAttribute("aria-describedby", "step-number");
  const meter = node("progress");
  meter.max = core.length;
  meter.value = optional ? core.indexOf(byId.topics) + 1 : index + 1;
  meter.setAttribute("aria-label", "Current step");
  const progress = optional ? "Optional topic" : "Step " + (index + 1) + " of " + core.length;
  const number = node("p", progress, "step-progress");
  number.id = "step-number";
  content.replaceChildren(number, meter, title);
  if (step.intro) content.append(node("p", step.intro, "step-description"));
  if (step.id === "resuscitation") content.append(cprBranches(step.recovery));
  if (step.chanceExample) content.append(chanceExample(step.chanceExample));
  if (step.id === "topics") {
    for (const topic of topics) {
      const link = button(topic.title, () => goTo(topic.id), "topic");
      link.append(node("span", hasAnswers(topic, draft.answers[topic.id]) ? "Edit" : "+"));
      content.append(link);
    }
  }
  if (review) renderReview();
  const reading = document.createDocumentFragment();
  for (const resource of questionnaire.learningLinks[step.id] ?? []) {
    const note = node("aside", "", "reading-note");
    const link = node("a", "Read more — " + resource.title);
    link.href = resource.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    note.append(node("p", resource.summary), link);
    reading.append(note);
  }
  if (!optional) content.append(reading);
  const fields = node("div", "", "fields");
  fields.append(...activeFields(step, values).map(field => renderField(field, values, step.id)));
  if (review) {
    const contact = draft.answers.representative ?? {};
    if (present(contact.alternate) || ["preferred", "appointed"].includes(contact.answer)) {
      fields.append(renderField({ key: "acknowledgements", label: "Include acknowledgement lines for my representatives",
        type: "confirmation" }, values, step.id));
    }
  }
  content.append(fields);
  if (optional && ["stalled-treatment", "ventilation", "artificial-nutrition", "prolonged-unresponsiveness", "recurring-treatment"].includes(step.id)) {
    const trial = byId["uncertain-recovery"];
    const previous = draft.answers[trial.id];
    if (hasAnswers(trial, previous)) {
      const reference = node("details", "", "topic-reference");
      reference.append(node("summary", "Your earlier answers about trying treatment"));
      for (const field of activeFields(trial, previous)) {
        const value = previous[field.key];
        if (!present(value)) continue;
        const label = field.key === "answer" ? "Trying treatment for a chance to recover"
          : shortLabels[field.key] ?? field.label;
        reference.append(node("strong", label), node("p", field.options?.[value] ?? value));
      }
      content.append(reference);
    }
  }
  if (optional) content.append(reading);
  if (optional) content.append(button("Clear this topic", () => {
    if (!confirm("Remove your answers for this topic?")) return;
    delete draft.answers[step.id];
    changeAnswer();
    goTo("topics");
  }, "text-button"));
  $("#back").hidden = index === 0;
  $("#skip").hidden = draft.returnToReview || review || optional || step.id === "topics" || !step.fields.some(f => f.required);
  $("#next").textContent = review ? "Confirm and save PDF" : draft.returnToReview ? "Return to review" : optional ? "Return to topics" : "Continue";
  if (focus) {
    title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

// The preview and the printout use the same active answers, in decision order.
const order = ["patient", "representative", "resuscitation", "discretion", "documents",
  "general-priorities", "acceptable-outcome", "lasting-change", "uncertain-recovery", "topics",
  "memory-loss", "alertness-balance", "place-and-support", "valued-abilities", "information",
  ...topics.map(topic => topic.id)];
const headings = {
  patient: "My details", "valued-abilities": "A good day", topics: "Exceptions",
  documents: "Formal care documents", discretion: "My representative’s discretion",
  "lasting-change": "If my health won’t improve", "acceptable-outcome": "What makes recovery worthwhile",
  "memory-loss": "Advanced memory loss",
  "stalled-treatment": "If treatment stalls",
  ventilation: "Ventilator use for short or longer support",
  "prolonged-unresponsiveness": "Life support during prolonged unconsciousness",
  "independence-safety": "Activities worth the risk of injury",
  representative: "Who to call", "place-and-support": "Place of care",
};
const shortLabels = {
  guidance: "Guidance for my representative",
  dateOfBirth: "Born", phone: "Contact", changes: "Priority changes", finalDays: "Final days", change: "Final days", review: "Review",
  progress: "Progress to look for", move: "Reasons to move", limits: "Firm instructions", limit: "Firm limits",
  alternate: "Backup", alternatePhone: "Backup contact details",
  notify: "Call promptly", recipients: "May receive information",
  benefit: "What I’d pay for or skip", assets: "Funds and assets", home: "Selling my home",
  estate: "Care and inheritance", consultation: "Before a major expense", jurisdiction: "Location",
};

// Keep free text verbatim. Only known choices can safely be turned into sentences.
const guideStatements = {
  "general-priorities": {
    time: "My first priority is to live as long as possible.",
    comfort: "My first priority is relief from pain or distress.",
    connection: "What matters most to me is interacting with people I love.",
    independence: "What matters most to me is making my own daily choices.",
    place: "What matters most to me is staying somewhere familiar.",
  },
  "lasting-change": {
    time: "I want more time, even if treatment means pain or long hospital stays.",
    low: "I want more time only if treatment causes little discomfort or disruption.",
    relief: "I want treatment only to relieve symptoms.",
    other: "I would consider treatment for a specific benefit or event.",
  },
  "uncertain-recovery": {
    small: "I would try treatment even for a small chance of recovery.",
    likely: "I would try treatment only if my chance of recovery were above 50%.",
    custom: "I would try treatment only under specific conditions.",
    avoid: "I would avoid this kind of treatment.",
  },
  "place-and-support": {
    home: "I prefer care at home.",
    facility: "I prefer care in a familiar care facility.",
    hospice: "I prefer care in a hospice.",
    hospital: "I prefer care in hospital.",
    open: "I have no fixed preference.",
  },
  documents: {
    existing: "I have formal care documents.",
    none: "I don’t know of any formal care documents.",
  },
  "stalled-treatment": {
    early: "I’m more worried about stopping too soon and missing a chance to recover.",
    late: "I’m more worried about continuing too long without getting better.",
    equal: "Stopping too soon and continuing too long worry me equally.",
  },
  discretion: { broad: "My representative may use their judgement even if my usual priorities change." },
};

const detailLabels = {
  "acceptable-outcome": "Abilities or experiences I need",
  "lasting-change": "Benefit and discomfort I’d accept",
  "uncertain-recovery": "Conditions for trying treatment",
  resuscitation: "When to attempt or decline CPR",
  information: "Tell first",
  "stalled-treatment": "Instructions for my representative",
  "spending-limits": "Amount and time period",
};

function guideLabel(q, field) {
  if (field.options || ["example", "exceptions"].includes(field.key)) return "";
  if (field.key === "detail") return detailLabels[q.id] ?? "";
  return shortLabels[field.key] ?? field.label;
}

function summaryRow(q, edit) {
  const values = draft.answers[q.id] ?? {};
  const row = node("div", "", "entry");
  const heading = headings[q.id] ?? (topics.includes(q) ? q.title : q.fields[0].label);
  row.append(node("strong", heading));
  const body = node("div");
  if (q.id === "memory-loss" && present(values.answer)) {
    body.append(node("div", "This applies if I develop a new illness while I still enjoy daily life with advanced memory loss."));
  }
  if (q.id === "stalled-treatment") {
    body.append(node("div", "This applies when I’m no better or worse and it’s unclear whether more time will help."));
  }
  if (q.id === "uncertain-recovery" && present(values.answer)) {
    body.append(node("div", "This applies to treatment that could mean pain or weeks in hospital for a chance to return to a life I’d find worthwhile."));
  }
  for (const field of activeFields(q, values)) {
    const value = values[field.key];
    if (!present(value)) continue;
    // The supplied detail stands on its own under the row heading.
    if (field.key === "answer" && present(values.detail) &&
        ((q.id === "documents" && value === "existing") ||
         (q.id === "general-priorities" && value === "other"))) continue;
    const line = node("div");
    if (["exceptions", "limits", "limit", "changes", "change", "finalDays"].includes(field.key)
        || (field.key === "detail" && q.id === "resuscitation")) line.className = "exception";
    const label = guideLabel(q, field);
    if (q.id === "uncertain-recovery" && ["small", "likely", "custom"].includes(values.answer)
        && ["answer", "progress", "review", "limit"].includes(field.key)) line.classList.add("trial-point");
    if (label) line.append(node("b", label + " — "));
    line.append(field.options ? guideStatements[q.id]?.[value] ?? field.options[value] ?? value : value);
    body.append(line);
  }
  if (issuesFor(q, values).length) body.append(node("em", "Incomplete"));
  else if (!body.childElementCount) body.append(node("em", "No instruction"));
  row.append(body);
  if (edit) {
    const link = button("Edit", () => goTo(q.id, true), "text-button");
    link.setAttribute("aria-label", "Edit " + heading);
    row.append(link);
  }
  return row;
}

function guideRows(edit) {
  return order.map(id => byId[id]).filter(q => hasAnswers(q, draft.answers[q.id])
    || (!edit && incomplete(q)))
    .map(q => summaryRow(q, edit));
}

function renderReview() {
  const missing = order.map(id => byId[id]).filter(incomplete);
  const undecided = order.map(id => byId[id]).filter(q => draft.answers[q.id]?.answer === "unknown");
  if (missing.length) {
    const notice = node("section", "", "outstanding");
    notice.append(node("h2", missing.length === 1 ? "One question left" : missing.length + " questions left"),
      node("p", "Finish these before signing. You can save a draft at any time."));
    for (const q of missing) notice.append(button(q.title, () => goTo(q.id, true), "text-button"));
    content.append(notice);
  }
  if (undecided.length) {
    const open = node("details", "", "question-note");
    open.append(node("summary", "Left open for now (" + undecided.length + ")"),
      node("p", "These answers can stay in your signed guide."));
    for (const q of undecided) open.append(button(q.title, () => goTo(q.id, true), "text-button"));
    content.append(open);
  }
  const paper = node("article", "", "paper");
  const rows = guideRows(true);
  paper.append(node("p", "Document preview", "eyebrow"), node("h2", "My care wishes"), ...rows);
  if (!rows.length) paper.append(node("p", "Your answers will appear here as you fill in the guide."));
  for (const id of ["valued-abilities", "topics"]) {
    if (!hasAnswers(byId[id], draft.answers[id])) {
      paper.append(button(id === "topics" ? "Add an exception" : "Describe a good day", () => goTo(id, true), "text-button"));
    }
  }
  content.append(paper, button("Add or change optional topics", () => goTo("topics"), "text-button"),
    button("Save draft PDF", () => printGuide(false)),
    node("p", "Choose Save as PDF in the print dialog. Turn off browser headers and footers.", "hint"),
    node("h2", "Confirm and sign", "confirm-title"),
    node("p", "Signing records that these are your wishes today. It doesn’t appoint a representative or create a medical order. If you change an answer, you’ll need to sign again."),
    node("p", "Your signature stays in this browser and appears on the signed PDF. You choose who receives a copy. Nothing is sent automatically."));
}

function printSection(title, symbol) {
  const heading = node("h2", title);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", {
    person: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 8 0 0 1 16 0",
    pulse: "M1 12h6l3-9 4 18 3-9h6",
    notes: "M5 2h14v20H5zM9 7h6M9 12h6M9 17h3",
  }[symbol]);
  svg.append(path);
  heading.prepend(svg);
  return heading;
}

function printAnswers() {
  const answers = draft.answers;
  const rep = answers.representative ?? {};
  const contacts = contactPath(rep, true);
  const status = node("div", byId.representative.fields[0].options[rep.answer] ?? "Incomplete");
  status.prepend(node("b", "Appointment status — "));
  if (incomplete(byId.representative) && rep.answer) status.append(" (incomplete)");
  const first = ["patient", "representative", "discretion", "resuscitation", "uncertain-recovery", "topics"];
  const remaining = order.filter(id => !first.includes(id) &&
    (hasAnswers(byId[id], answers[id]) || incomplete(byId[id])));
  const rows = [summaryRow(byId.patient, false), printSection("Who should speak for me", "person"),
    contacts, status, summaryRow(byId.discretion, false), printSection("My treatment preferences", "pulse"),
    node("div", "These are my wishes. This guide is not a medical order.", "hint"),
    summaryRow(byId.resuscitation, false), summaryRow(byId["uncertain-recovery"], false)];
  if (hasAnswers(byId.topics, answers.topics)) rows.push(summaryRow(byId.topics, false));
  if (remaining.length) {
    const details = printSection("My priorities and further instructions", "notes");
    details.className = "further";
    rows.push(details, ...remaining.map(id => summaryRow(byId[id], false)));
  }
  return rows;
}

function prepareGuide(confirmed) {
  const printable = $("#print-guide");
  const signed = draft.answers[finalQuestion.id] ?? {};
  const heading = confirmed ? "My care wishes" : "Draft · My care wishes";
  printable.replaceChildren(node("h1", heading), ...printAnswers());
  if (confirmed) {
    for (const field of finalQuestion.fields) {
      if (field.type === "confirmation" && signed[field.key]) printable.append(node("p", field.label));
    }
    const signature = node("div", "", "signed");
    signature.append(signatureMark(draft), node("span", "Signed " + signed.confirmationDate));
    printable.append(signature);
    if (signed.acknowledgements) {
      const contacts = draft.answers.representative;
      const primary = ["preferred", "appointed"].includes(contacts.answer) ? contacts.name : null;
      for (const contact of [primary, contacts.alternate].filter(present)) {
        printable.append(node("p", "Read by " + contact + "     Signature __________________    Date __________", "ack"));
      }
    }
  }
  if (present(signed.sharing)) printable.append(node("p", "Share with " + signed.sharing));
  printable.append(node("p", questionnaire.legalNotice, "hint"));
  return printable;
}

window.addEventListener("beforeprint", () => {
  if (!$("#questionnaire-workspace").hidden && !$("#print-guide").childElementCount) prepareGuide(false);
});

async function printGuide(confirmed) {
  const printable = prepareGuide(confirmed);
  try {
    await printable.querySelector("img")?.decode();
    await document.fonts.ready;
    window.print();
  } catch {
    status.textContent = "Unable to print. Check your signature and try again.";
  }
}

$("#home").onclick = event => {
  event.preventDefault();
  document.title = questionnaire.title;
  $("#welcome").hidden = false;
  $("#questionnaire-workspace").hidden = $("#save-status").hidden = true;
  if (current()) $("#start").textContent = "Resume my guide";
  $("#start").focus({ preventScroll: true });
  window.scrollTo(0, 0);
};
$("#menu").onclick = event => {
  const menu = event.currentTarget;
  menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
};
for (const link of document.querySelectorAll('a[href^="#"]')) {
  const target = $(link.hash);
  if (target?.tagName !== "DETAILS") continue;
  link.onclick = event => {
    event.preventDefault();
    target.open = true;
    target.querySelector("summary").focus();
    target.scrollIntoView({ block: "start" });
  };
}
$("#start").onclick = () => goTo(current()?.id ?? core[0].id, draft.returnToReview);
$("#back").onclick = () => goTo(core[core.indexOf(current()) - 1]?.id ?? "topics");
$("#skip").onclick = () => goTo(core[core.indexOf(current()) + 1].id);
$("#erase").onclick = () => {
  if (!confirm("Erase all Care Wishes drafts and signatures saved in this browser?")) return;
  try {
    for (const key of [storageKey, ...earlierKeys]) localStorage.removeItem(key);
    location.reload();
  } catch {
    status.textContent = "Could not access browser storage.";
  }
};
form.addEventListener("submit", event => {
  event.preventDefault();
  const step = current();
  const review = step === finalQuestion;
  const partialDate = form.querySelector('input[type="date"]');
  if (partialDate?.validity.badInput) {
    focusIssue({field: partialDate.id, message: "Enter a complete date."}, true);
    return;
  }
  const issue = (review ? [...core.slice(0, -1), ...topics, step] : [step])
    .flatMap(q => issuesFor(q, draft.answers[q.id]))[0];
  if (issue) {
    if (step.id !== issue.question) goTo(issue.question, true);
    focusIssue(issue, true);
    return;
  }
  if (!review && draft.returnToReview) return goTo(finalQuestion.id);
  if (!review) return goTo(core.indexOf(step) < 0 ? "topics" : core[core.indexOf(step) + 1].id);
  if (!draft.confirmedRevision) {
    draft.confirmedRevision = { revision: draft.confirmationHistory.length + 1, recordedAt: new Date().toISOString() };
    draft.confirmationHistory.push(draft.confirmedRevision);
    save();
  }
  printGuide(true);
});
window.addEventListener("afterprint", () => $("#print-guide").replaceChildren());
if (saved && current()) $("#save-status").textContent = "Draft in this browser";
if (earlier) $("#optional-topics").append(earlierDraft());
render();
