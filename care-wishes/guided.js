"use strict";

const questionnaire = JSON.parse(document.getElementById("questionnaire").content.textContent);
// Start with lived experience and everyday care, then move into clinical trade-offs and formal arrangements.
const guidedSectionOrder = [
  "goals-outcomes", "comfort-location", "treatment-burdens", "medical-situations",
  "identity-authority", "finances", "exceptions-communication",
];
const goalsOrder = ["valued-abilities", "general-priorities", "acceptable-outcome", "care-goal", "lasting-change"];
const guidedSections = guidedSectionOrder.map((id) => {
  const section = questionnaire.guidedSections.find((entry) => entry.id === id);
  return id === "goals-outcomes" ? {
    ...section,
    questions: goalsOrder.map((questionId) => section.questions.find(({ id }) => id === questionId)),
  } : section;
});
const sections = [...guidedSections, ...questionnaire.optionalSections, questionnaire.finalSection];
const screens = sections.flatMap((section) => section.questions.map((question) => ({ ...question, section })));
const byId = Object.fromEntries(screens.map((question) => [question.id, question]));
const finalQuestion = questionnaire.finalSection.questions[0];
const humanize = (id) => id.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase());
const present = (value) => Array.isArray(value) ? value.some(present)
  : value && typeof value === "object" ? Object.values(value).some(present)
  : typeof value === "string" ? Boolean(value.trim()) : Boolean(value);
const resolve = (path) => path?.split(".").reduce((value, key) => value?.[key], { ...questionnaire, ...byId });
const optionsOf = (spec) => {
  const source = spec.options ?? resolve(spec.optionsFrom) ?? [];
  return (source.options ?? source).map((entry) => {
    // YAML 1.1 loaders read unquoted yes/no scalars as booleans.
    const id = typeof entry === "boolean" ? (entry ? "yes" : "no") : entry;
    return typeof id === "string" ? option(id,
      id === "unresolved" ? questionnaire.questionnaire.unresolvedAnswer.label : humanize(id)) : id;
  }).filter(({ id }) => !spec.exclude?.includes(id));
};

function matches(condition, answers, questionAnswers, allAnswers) {
  if (!condition) return true;
  if (condition.hasExceptions) return present(allAnswers["carve-outs"]?.exceptions)
    && allAnswers["carve-outs"]?.exceptionMode === "defined-exceptions";
  const value = condition.field ? answers[condition.field] : questionAnswers.answer;
  if ("isEmpty" in condition) return !present(value) === condition.isEmpty;
  if ("isNotEmpty" in condition) return present(value) === condition.isNotEmpty;
  if ("hasSelections" in condition) return (Array.isArray(value) && value.some((id) => id !== "none")) === condition.hasSelections;
  if ("selectedOption" in condition) return value?.includes(condition.selectedOption) ?? false;
  if ("notEquals" in condition) return present(value) && value !== condition.notEquals;
  const allowed = condition.in ?? condition.answerIn ?? [condition.equals ?? condition.answer];
  return allowed.includes(value);
}

const sharedOptions = {
  "benefit-selector": "benefitTypes", "duration-selector": "durationOptions",
  "duration-or-not-applicable": "durationOptions", "optional-policy-override": "durationOptions",
  "review-interval": "reviewIntervals", "instruction-strength": "instructionStrength",
  "probability-or-delegation": "probabilityThresholds", "severity-selector": "distressLevels",
};
const personFields = ["fullName", "relationship", "phone", "email", "willingnessConfirmed"];
const option = (id, label) => ({ id, label });
const textField = (key, properties = {}) => ({ key, type: "text", ...properties });

function matrixFields(config, options) {
  const rows = config.rows ?? resolve(config.rowsFrom);
  return rows.map((row, index) => {
    const { id, label, description } = typeof row === "string" ? option(row, humanize(row)) : row;
    const goalOptions = resolve(config.goalOptionsFrom);
    let fields;
    if (goalOptions) {
      fields = [
        { key: "primaryGoal", options: goalOptions, required: true },
        { key: "secondaryGoal", options: goalOptions },
        { key: "thirdGoal", options: goalOptions },
        { key: "inheritRemainingGeneralPriorities", options: [option("yes", "Yes"), option("no", "No")], required: true },
      ];
    } else if (config.columns) {
      fields = config.columns.map(({ id, label }) => ({ key: id, label, options, required: true }));
    } else if (!config.allowInheritOtherRow || index === 0) {
      return expandField({ key: id, label, hint: description, options, required: true });
    } else {
      return expandField({ key: id, label, options: [...options, option("inherit", "Use the previous row’s policy")], required: true });
    }
    return { key: id, label, hint: description, type: "group", required: true, fields: fields.map(expandField) };
  });
}

const protectedResourceLabels = {
  resource: "What should be protected?",
  protectionRequirement: "How should it be protected?",
  amountIfApplicable: "Amount, if there is a specific figure",
  currencyIfApplicable: "Currency, if you entered an amount",
};

const protectedResourceHelp = {
  hint: "Add one entry for each thing you want to protect. Name the asset, savings reserve or ongoing payment, then say what should be kept, set aside or paid before spending extra on care. Leave the amount and currency blank if your instruction is about an asset or commitment with no fixed figure.",
  itemLabel: "Protected item",
  addLabel: "Add protected item",
  examples: [
    ["A particular asset", "Our main home. Keep it available for my partner to live in."],
    ["A savings reserve", "Emergency savings. Keep at least $25,000 USD available after extra care spending. Enter 25000 as the amount and USD as the currency."],
    ["Support for someone who depends on you", "My child’s living expenses. Keep paying $800 USD per month. Include “per month” in the instruction so the amount has a time period."],
    ["An ongoing obligation", "Mortgage payments and home insurance. Keep enough set aside to pay them as they fall due."],
  ],
};

function expandField(field) {
  if (typeof field === "string") {
    if (field === "willingnessConfirmed") return { key: field, type: "confirmation" };
    return textField(field, { type: ({ date: "date", phone: "tel", email: "email" })[field] ?? "text" });
  }
  const { type, key } = field;
  if (type === "boolean-combination-builder") {
    return { ...field, type: "list", label: "Acceptable combinations of abilities",
      fields: [expandField({ key: "abilities", label: "Abilities that must remain together",
        type: "choices", optionsFrom: "valued-abilities.options", required: true })],
    };
  }
  if (type === "person" || type === "approval-policy") {
    const fields = (field.fields ?? personFields).map(expandField);
    if (type === "person") fields[0] = { ...fields[0], required: true };
    else fields.forEach((item) => { item.required = true; });
    return { ...field, type: "group", fields };
  }
  if (type === "matrix" || type === "conditional-choice-matrix") {
    const source = byId[field.reuseRowsAndOptionsFrom];
    return { ...field, type: "group", fields: matrixFields(source?.typeConfig ?? field, optionsOf(source ?? field)) };
  }
  if (field.itemFields || field.schemaFrom) {
    const fields = (field.itemFields ?? resolve(field.schemaFrom)).map((item) => {
      const spec = typeof item === "string" ? expandField(item) : item;
      if (spec.key === "documentType") return expandField({ ...spec, options: field.documentTypes, required: true });
      if (spec.key === "permittedInformationLevel") return expandField({ ...spec, options: field.informationLevels, required: true });
      if (field.type === "protected-resource-list") {
        return expandField({
          ...spec,
          label: protectedResourceLabels[spec.key],
          required: ["resource", "protectionRequirement"].includes(spec.key),
        });
      }
      if (field.type === "scoped-authority-restrictions" || field.type === "information-permission-list" && spec.key === "person") {
        return expandField({ ...spec, required: true });
      }
      return expandField(spec);
    });
    const help = type === "protected-resource-list" ? protectedResourceHelp : {};
    return { ...field, ...help, type: "list", fields };
  }

  let options = optionsOf(sharedOptions[type] && !field.optionsFrom
    ? { ...field, optionsFrom: "definitions." + sharedOptions[type] } : field);
  if (type === "choices-or-inherit") options.push(option("inherit", "Inherit from the general rule"));
  if (field.allowNone || field.allowNoneWithConfirmation) options.push(option("none", "None"));
  if (type === "boolean-or-inherit") options = ["yes", "no", "inherit"].map((id) => option(id, humanize(id)));
  if (type === "duration-or-not-applicable") options.push(option("not-applicable", "Not applicable"));
  if (type === "optional-policy-override") options.unshift(option("inherit", "Apply the general duration policy"));
  if (type === "policy-reference" || type === "protected-limit-reference" || type === "existing-policy-value-selector") {
    options = screens.filter((q) => q.policy && (!field.includePolicies || field.includePolicies.includes(q.policy)))
      .map((q) => option(q.policy, q.title));
    if (field.allowNone) options.push(option("none", "None"));
  }
  if (key === "maximumVisitMinutes") {
    return {
      ...field,
      label: "Maximum length of each visit (minutes)",
      hint: "Enter a number of minutes, such as 30. Enter “no limit” for no time cap, or “inherit” to use the time limit from your general visitor rule.",
    };
  }
  if (!options.length) return { ...field, type: type ?? "text" };

  const multiple = ["choices", "choices-or-inherit", "person-and-role-selector", "existing-policy-value-selector"].includes(type);
  const choice = { ...field, options, type: type === "ranking" ? type : multiple ? "choices" : "single-choice" };
  if (type === "authority-selector") {
    return { ...field, type: "group", fields: [
      { ...choice, key: "selection", label: "Authority arrangement", required: true },
      expandField({
        key: "person", type: "person",
        requiredWhen: { field: "selection", in: field.requirePersonFor ?? options.map(({ id }) => id)
          .filter((id) => id === "another-named-person" || id.startsWith("existing-")) },
      }),
    ] };
  }

  const unit = sharedOptions[type] === "durationOptions" || field.optionsFrom === "definitions.durationOptions" ? "days" : "";
  const custom = option("custom", "Custom");
  if (!options.some(({ id }) => id === custom.id)) return choice;
  return { ...field, type: "group", fields: [
    { ...choice, key: "selection", label: "Choose an option", required: true },
    textField("custom", { label: unit ? "Custom duration in days" : "Specify the custom option",
      unit, type: unit ? "positive-integer" : "text", requiredWhen: { field: "selection", equals: "custom" } }),
  ] };
}

const personalStatement = [
  "I understand that you may have to make difficult decisions on my behalf without certainty about the outcome.",
  "I ask you to make those decisions according to my wishes, the available clinical information and the authority I have given you.",
  "I do not expect you to guarantee a successful outcome. I expect you to make a reasonable decision using the information available at the time.",
  "You do not need to continue treatment solely because stopping it would be emotionally difficult for you or other people.",
  "You must also respect the limits I have placed on the sacrifices expected from my family.",
];
const guideNotes = {
  "acceptable-outcome": {
    title: "In my own words",
    intro: "A short personal statement can help your representative understand how to apply your choices when the situation is uncertain. Write in your own words and aim for about half a page.",
    prompts: [
      "What makes your life worth living?",
      "What do you fear most about prolonged illness?",
      "Which losses could you adapt to?",
      "Which losses would fundamentally change your willingness to continue treatment?",
      "Why would you accept some burdens and avoid others?",
      "What should your representative understand when there is no clear decision?",
    ],
    fields: [["personalNarrative", "My personal statement"]],
  },
  discretion: {
    title: "A message for your representative",
    intro: "This statement can help your representative understand what you expect when the outcome is uncertain. Include it if it reflects your wishes.",
    fields: [["includeRepresentativeStatement", "Include this statement in my guide", "confirmation"]],
  },
  "treatment-duration": {
    title: "Treatment-specific exceptions",
    intro: "Your general treatment policies apply across treatments. Add detail where your wishes differ materially, and describe the circumstances, limits or review trigger.",
    fields: [
      ["dialysis", "Dialysis · temporary and long-term kidney support"],
      ["antibiotics", "Antibiotics · irreversible decline or active dying"],
      ["surgery", "Surgery · emergency and planned operations"],
      ["transfusions", "Blood transfusions"],
      ["circulatorySupport", "Vasopressors and other circulatory support"],
    ],
  },
  "uncertain-recovery": {
    title: "Stopping or withdrawing treatment",
    intro: "Explain any difference between when you would start a treatment and when you would reconsider or stop it. This can help your representative interpret a trial that has not gone as expected.",
    fields: [["withdrawal", "My criteria for reconsidering or stopping treatment"]],
  },
  "alertness-balance": {
    title: "Palliative care and sedation",
    intro: "These notes can help your representative know when to ask for specialist support and when your general alertness preference needs more detail.",
    fields: [["sedation", "Deep sedation for otherwise uncontrollable distress"], ["hospice", "When to ask for hospice or specialist palliative care"]],
  },
  representative: {
    title: "Changing capacity and backup arrangements",
    intro: "The guide already provides a lawful fallback. Add practical instructions that would help people involve you or reach the right person in an urgent decision.",
    fields: [["fluctuatingCapacity", "How to involve me when my capacity fluctuates"], ["unavailable", "Practical steps if neither representative is reachable"],
      ["disagreement", "Who to consult if decision-makers disagree"]],
  },
  "place-and-support": {
    title: "Care in another country",
    intro: "Details about language, returning home and where to verify authority can help if care takes place in another country.",
    fields: [["internationalCare", "Language, repatriation and representative authority"]],
  },
  "special-arrangements": {
    title: "Donation and autopsy",
    intro: "Recording where to find a formal registration and your personal or cultural preferences helps people locate your instructions.",
    fields: [["organDonation", "Organ and tissue donation preferences and registration location"],
      ["autopsy", "Personal or cultural preferences about autopsy"]],
  },
};

function questionFields(question) {
  const config = question.typeConfig ?? {};
  const options = optionsOf(question);
  const fields = (question.fields ?? []).map(expandField);
  if (config.rows || config.rowsFrom) {
    fields.unshift({ key: "matrix", label: "Policies by circumstance", type: "group", required: question.required,
      fields: matrixFields(config, optionsOf(config).length ? optionsOf(config) : options),
      copyRows: config.allowCopyFromPreviousRow, copyColumns: config.allowCopyFromPreviousColumn,
    });
  } else if (options.length) {
    fields.unshift(expandField({ ...config, key: "answer", label: "Your answer",
      type: config.input ?? "single-choice", options, required: question.required }));
  }
  const notes = guideNotes[question.id];
  if (notes) fields.push({
    key: "guideNotes", label: notes.title, type: "group", notes,
    fields: notes.fields.map(([key, label, type]) => textField(key, { label, type: type ?? "text" })),
  });
  return fields;
}

function activeFields(fields, values, questionAnswers, allAnswers) {
  return fields.filter((field) => matches(field.showWhen, values, questionAnswers, allAnswers)
    && (!field.requiredWhen || matches(field.requiredWhen, values, questionAnswers, allAnswers)));
}

function describeFields(fields, values, questionAnswers, allAnswers) {
  return activeFields(fields, values, questionAnswers, allAnswers).flatMap((field) => {
    const value = values[field.key];
    if (!present(value)) return [];
    const label = field.label ?? humanize(field.key);
    if (field.type === "group") return [{ key: field.key, label, children: describeFields(field.fields, value, questionAnswers, allAnswers) }];
    if (field.type === "list") return value.flatMap((item, index) => present(item)
      ? [{ key: field.key, label: label + " " + (index + 1), children: describeFields(field.fields, item, questionAnswers, allAnswers) }] : []);
    const display = (id) => field.options?.find((option) => option.id === id)?.label ?? String(id);
    return [{ key: field.key, label, unit: field.unit, optionId: field.options && typeof value === "string" ? value : undefined, value: field.type === "confirmation" ? "Confirmed"
      : Array.isArray(value) ? value.map(display).join(field.type === "ranking" ? " → " : ", ") : display(value) }];
  });
}

function collectPolicies(answers) {
  const policies = {};
  for (const [id, policy] of Object.entries(questionnaire.policyCompilation)) {
    policies[id] = policy.sources.flatMap((source) => {
      const [questionId, key] = source.split(".");
      const question = byId[questionId];
      const values = answers[questionId] ?? {};
      const fields = questionFields(question).filter((field) => field.key !== "guideNotes" && (!key || field.key === key));
      const entries = describeFields(fields, values, values, answers);
      return entries.length ? [{ questionId, entries }] : [];
    });
  }
  return policies;
}
