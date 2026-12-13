"use strict";

const questionnaire = JSON.parse(document.getElementById("questionnaire").content.textContent);
const sections = questionnaire.sections;
const core = sections.flatMap(section => section.questions);
for (const question of core) {
  if (question.fields[0]?.options?.delegate) {
    question.fields.splice(1, 0, {
      key: "guidance", type: "text", when: ["delegate"],
      label: "My guidance for this decision",
    });
  }
}
const topics = questionnaire.topics;
const screens = [...core, ...topics];
const byId = Object.fromEntries(screens.map(q => [q.id, q]));
const finalQuestion = core.at(-1);
const present = value => typeof value === "string" ? Boolean(value.trim()) : Boolean(value);
const activeFields = (q, values) => q.fields.filter(field => !field.when || field.when.includes(values.answer));
const hasAnswers = (q, values = {}) => activeFields(q, values).some(field => present(values[field.key]));

function issuesFor(q, values = {}) {
  if (topics.includes(q) && !hasAnswers(q, values)) return [];
  return activeFields(q, values).flatMap(field => {
    const value = values[field.key];
    const supplied = field.type === "signature" ? hasSignature(draft) : present(value);
    let message;
    if (field.required && !supplied) {
      message = field.options ? "Choose one answer to continue."
        : field.type === "signature" ? "Add your signature before confirming."
        : field.type === "confirmation" ? "Check this box to confirm, or save a draft."
        : "Please complete this field.";
    }
    if (field.type === "date" && value && value > localDate()) message = "Choose today or an earlier date.";
    if (field.options && value && !Object.hasOwn(field.options, value)) message = "Choose an available answer.";
    if (!message) return [];
    return [{ question: q.id, field: q.id + "-" + field.key, message: field.label + " — " + message, inputMessage: message }];
  });
}

function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
