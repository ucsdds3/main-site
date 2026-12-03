import { currentQuarterKey } from "src/Sites/Members/Pages/Admin/Utils/fundraising";

import { localDateTimeInput } from "./format";
import { QUESTION_TYPE_META } from "./questionTypes";
import type {
  AnswerMap,
  AnswerValue,
  FormDraft,
  FormIssues,
  QuestionDraft,
  QuestionIssue,
} from "./types";

const CYCLE_PATTERN = /^(FA|WI|SP|SU)[0-9]{2}$/;
const URL_PATTERN = /^https?:\/\/\S+$/i;
const STORAGE_KEY = "ds3.application-forms.v1";

export function newQuestion(): QuestionDraft {
  return {
    id: crypto.randomUUID(),
    type: "short_text",
    prompt: "",
    helpText: "",
    required: false,
    options: [],
    maxLength: "",
  };
}

export function blankForm(): FormDraft {
  return {
    id: crypto.randomUUID(),
    title: "",
    description: "",
    teamKey: "",
    cycle: "",
    opensAt: "",
    dueAt: "",
    posterEmails: "",
    preferredExperience: "",
    requiresResume: false,
    questions: [newQuestion()],
    updatedAt: Date.now(),
  };
}

export function duplicateDraft(source: FormDraft): FormDraft {
  const title = `Copy of ${source.title.trim() || "Untitled form"}`.slice(0, 120);
  return {
    ...source,
    id: crypto.randomUUID(),
    title,
    questions: source.questions.map(question => ({
      ...question,
      id: crypto.randomUUID(),
      options: [...question.options],
    })),
    updatedAt: Date.now(),
  };
}

export function insertQuestionAfter(
  questions: QuestionDraft[],
  afterId: string | null
): { questions: QuestionDraft[]; selectedId: string } {
  const question = newQuestion();
  const index = questions.findIndex(item => item.id === afterId);
  const next = questions.slice();
  next.splice(index === -1 ? next.length : index + 1, 0, question);
  return { questions: next, selectedId: question.id };
}

export function copyQuestion(
  questions: QuestionDraft[],
  id: string
): { questions: QuestionDraft[]; selectedId: string } | null {
  const index = questions.findIndex(item => item.id === id);
  if (index < 0) return null;
  const source = questions[index];
  const copy: QuestionDraft = {
    ...source,
    id: crypto.randomUUID(),
    options: [...source.options],
  };
  const next = questions.slice();
  next.splice(index + 1, 0, copy);
  return { questions: next, selectedId: copy.id };
}

export function removeQuestion(questions: QuestionDraft[], id: string): QuestionDraft[] {
  const next = questions.filter(question => question.id !== id);
  return next.length === questions.length ? questions : next;
}

export function reorderQuestions(
  questions: QuestionDraft[],
  fromId: string,
  toId: string
): QuestionDraft[] {
  if (fromId === toId) return questions;
  const from = questions.findIndex(question => question.id === fromId);
  const to = questions.findIndex(question => question.id === toId);
  if (from < 0 || to < 0) return questions;
  const next = questions.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function moveQuestion(
  questions: QuestionDraft[],
  id: string,
  direction: -1 | 1
): QuestionDraft[] {
  const index = questions.findIndex(question => question.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= questions.length) return questions;
  return reorderQuestions(questions, id, questions[target].id);
}

export function validateForm(form: FormDraft): FormIssues {
  const issues: FormIssues = { questions: {} };
  const title = form.title.trim();
  if (!title || title.length > 120) issues.title = "Add a title of 120 characters or fewer.";
  if (!form.description.trim()) issues.description = "Add a description.";
  if (!form.teamKey.trim()) issues.teamKey = "Choose a team.";
  if (form.posterEmails.trim().length < 3)
    issues.posterEmails = "Add the contact emails for this application.";
  if (!form.opensAt) issues.opensAt = "Choose when applications open.";
  if (!form.dueAt) issues.dueAt = "Choose a deadline.";
  else if (form.opensAt && form.dueAt <= form.opensAt)
    issues.dueAt = "Deadline must be after the opening time.";
  if (form.cycle && !CYCLE_PATTERN.test(form.cycle)) issues.cycle = "Choose a quarter like FA26.";

  for (const question of form.questions) {
    const issue: QuestionIssue = {};
    if (!question.prompt.trim()) issue.prompt = "Add a question.";
    const meta = QUESTION_TYPE_META[question.type];
    if (meta.usesOptions) {
      const filled = question.options.map(option => option.trim()).filter(Boolean);
      if (
        question.options.some(option => !option.trim()) ||
        filled.length < 2 ||
        filled.length > 30
      )
        issue.options = "Add 2 to 30 options. Each one needs text.";
    }
    if (meta.maxLengthCap && question.maxLength.trim()) {
      const raw = question.maxLength.trim();
      const value = Number(raw);
      if (!/^\d+$/.test(raw) || value < 1 || value > meta.maxLengthCap) {
        issue.maxLength = `Use a whole number from 1 to ${meta.maxLengthCap}, or leave it blank.`;
      }
    }
    if (issue.prompt || issue.options || issue.maxLength) issues.questions[question.id] = issue;
  }

  return issues;
}

export function hasIssues(issues: FormIssues): boolean {
  if (
    issues.title ||
    issues.description ||
    issues.teamKey ||
    issues.posterEmails ||
    issues.opensAt ||
    issues.dueAt ||
    issues.cycle
  ) {
    return true;
  }
  return Object.values(issues.questions).some(
    issue => issue.prompt || issue.options || issue.maxLength
  );
}

export function firstIssueAnchor(form: FormDraft, issues: FormIssues): string {
  if (issues.title || issues.description) return "application-title";
  if (issues.teamKey || issues.posterEmails || issues.opensAt || issues.dueAt || issues.cycle) {
    return "application-settings";
  }
  const question = form.questions.find(item => issues.questions[item.id]);
  return question ? `question-${question.id}` : "application-title";
}

export function emptyAnswers(form: FormDraft): AnswerMap {
  return Object.fromEntries(
    form.questions.map(question => [question.id, question.type === "multi_select" ? [] : ""])
  );
}

export function validateAnswers(
  form: FormDraft,
  answers: AnswerMap,
  resumeLink: string
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.requiresResume && !URL_PATTERN.test(resumeLink.trim())) {
    errors.resume = "Add a resume link that starts with http:// or https://.";
  }
  for (const question of form.questions) {
    const message = answerError(question, answers[question.id]);
    if (message) errors[question.id] = message;
  }
  return errors;
}

function answerError(question: QuestionDraft, value: AnswerValue | undefined): string | undefined {
  if (question.type === "multi_select") {
    const selected = Array.isArray(value) ? value : [];
    if (question.required && selected.length === 0) return "Choose at least one option.";
    if (selected.some(item => !question.options.includes(item)))
      return "Choose an option from the list.";
    return undefined;
  }

  const text = typeof value === "string" ? value.trim() : "";
  if (question.type === "yes_no") {
    if (!text && question.required) return "Choose Yes or No.";
    if (text && text !== "Yes" && text !== "No") return "Choose Yes or No.";
    return undefined;
  }
  if (question.type === "single_select") {
    if (!text && question.required) return "Choose an option.";
    if (text && !question.options.includes(text)) return "Choose an option from the list.";
    return undefined;
  }
  if (question.type === "url") {
    if (!text && question.required) return "Add a link.";
    if (text && !URL_PATTERN.test(text)) return "Use a link that starts with http:// or https://.";
    return undefined;
  }

  if (!text && question.required) return "This question is required.";
  if (text.length > 20000) return "This answer is too long.";
  const cap = question.maxLength.trim() ? Number(question.maxLength) : null;
  if (cap && text.length > cap) return `Use ${cap} characters or fewer.`;
  return undefined;
}

function sampleQuestion(
  partial: Pick<QuestionDraft, "type" | "prompt" | "required"> &
    Partial<Pick<QuestionDraft, "helpText" | "options" | "maxLength">>
): QuestionDraft {
  return {
    id: crypto.randomUUID(),
    helpText: "",
    options: [],
    maxLength: "",
    ...partial,
  };
}

export function sampleForms(): FormDraft[] {
  const opens = new Date();
  opens.setMinutes(0, 0, 0);
  const due = new Date(opens);
  due.setDate(due.getDate() + 14);
  const cycle = currentQuarterKey();

  const software: FormDraft = {
    id: crypto.randomUUID(),
    title: "Software committee",
    description: "Tell us what you want to build with DS3 this quarter.",
    teamKey: "SOFTWARE",
    cycle,
    opensAt: localDateTimeInput(opens),
    dueAt: localDateTimeInput(due),
    posterEmails: "software@ds3atucsd.com",
    preferredExperience: "A project, internship, or class where you wrote code.",
    requiresResume: true,
    updatedAt: Date.now(),
    questions: [
      sampleQuestion({
        type: "long_text",
        prompt: "Why do you want to join Software?",
        required: true,
        helpText: "A short paragraph is enough.",
        maxLength: "1000",
      }),
      sampleQuestion({
        type: "multi_select",
        prompt: "Which tools have you used?",
        required: true,
        options: ["Python", "SQL", "React", "None yet"],
      }),
      sampleQuestion({
        type: "url",
        prompt: "Portfolio or GitHub",
        required: false,
        helpText: "Optional.",
      }),
      sampleQuestion({
        type: "yes_no",
        prompt: "Can you make a weekly meeting?",
        required: true,
      }),
      sampleQuestion({
        type: "short_text",
        prompt: "Preferred name",
        required: true,
        maxLength: "80",
      }),
    ],
  };

  const social: FormDraft = {
    id: crypto.randomUUID(),
    title: "Social events committee",
    description: "Help plan the gatherings that make DS3 feel like a community.",
    teamKey: "SOCIAL_EVENTS",
    cycle,
    opensAt: localDateTimeInput(opens),
    dueAt: localDateTimeInput(due),
    posterEmails: "social@ds3atucsd.com",
    preferredExperience: "",
    requiresResume: false,
    updatedAt: Date.now() - 60_000,
    questions: [
      sampleQuestion({
        type: "short_text",
        prompt: "What kind of events do you want to host?",
        required: true,
        maxLength: "200",
      }),
      sampleQuestion({
        type: "single_select",
        prompt: "How many hours a week can you give?",
        required: true,
        options: ["1–2", "3–4", "5 or more"],
      }),
    ],
  };

  return [software, social];
}

function isQuestion(value: unknown): value is QuestionDraft {
  if (!value || typeof value !== "object") return false;
  const row = value as QuestionDraft;
  return (
    typeof row.id === "string" &&
    typeof row.type === "string" &&
    row.type in QUESTION_TYPE_META &&
    typeof row.prompt === "string" &&
    typeof row.helpText === "string" &&
    typeof row.required === "boolean" &&
    Array.isArray(row.options) &&
    row.options.every(option => typeof option === "string") &&
    typeof row.maxLength === "string"
  );
}

function isForm(value: unknown): value is FormDraft {
  if (!value || typeof value !== "object") return false;
  const row = value as FormDraft;
  return (
    typeof row.id === "string" &&
    typeof row.title === "string" &&
    typeof row.description === "string" &&
    typeof row.teamKey === "string" &&
    typeof row.cycle === "string" &&
    typeof row.opensAt === "string" &&
    typeof row.dueAt === "string" &&
    typeof row.posterEmails === "string" &&
    typeof row.preferredExperience === "string" &&
    typeof row.requiresResume === "boolean" &&
    Array.isArray(row.questions) &&
    row.questions.every(isQuestion) &&
    typeof row.updatedAt === "number"
  );
}

export function readStoredForms(): FormDraft[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw == null) return sampleForms();
    const parsed = JSON.parse(raw) as { version?: number; forms?: unknown };
    if (parsed?.version !== 1 || !Array.isArray(parsed.forms)) return sampleForms();
    if (!parsed.forms.every(isForm)) return sampleForms();
    return parsed.forms;
  } catch {
    return sampleForms();
  }
}

export function writeStoredForms(forms: FormDraft[]) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, forms }));
  } catch {
    // A full quota or private mode should not take down the editor.
  }
}
