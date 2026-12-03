import type { QuestionDraft, QuestionTypeId } from "./types";

export type QuestionTypeMeta = {
  label: string;
  /** Grey hint shown on the question card, the way Google Forms shows "Short answer text". */
  editorHint: string;
  maxLengthCap: number | null;
  usesOptions: boolean;
};

export const QUESTION_TYPE_META: Record<QuestionTypeId, QuestionTypeMeta> = {
  short_text: {
    label: "Short answer",
    editorHint: "Short answer text",
    maxLengthCap: 500,
    usesOptions: false,
  },
  long_text: {
    label: "Paragraph",
    editorHint: "Long answer text",
    maxLengthCap: 5000,
    usesOptions: false,
  },
  single_select: {
    label: "Multiple choice",
    editorHint: "",
    maxLengthCap: null,
    usesOptions: true,
  },
  multi_select: {
    label: "Checkboxes",
    editorHint: "",
    maxLengthCap: null,
    usesOptions: true,
  },
  url: {
    label: "URL",
    editorHint: "https://",
    maxLengthCap: null,
    usesOptions: false,
  },
  yes_no: {
    label: "Yes / No",
    editorHint: "",
    maxLengthCap: null,
    usesOptions: false,
  },
};

export const QUESTION_TYPE_LABELS = Object.values(QUESTION_TYPE_META).map(meta => meta.label);

export function questionTypeFromLabel(label: string): QuestionTypeId | null {
  const match = (Object.entries(QUESTION_TYPE_META) as [QuestionTypeId, QuestionTypeMeta][]).find(
    ([, meta]) => meta.label === label
  );
  return match?.[0] ?? null;
}

/** Switching type keeps a valid max length and starts a choice list when the new type needs one. */
export function applyQuestionType(question: QuestionDraft, type: QuestionTypeId): QuestionDraft {
  const meta = QUESTION_TYPE_META[type];
  let maxLength = "";
  if (meta.maxLengthCap && question.maxLength.trim()) {
    const raw = question.maxLength.trim();
    const value = Number(raw);
    if (/^\d+$/.test(raw) && value >= 1 && value <= meta.maxLengthCap) maxLength = String(value);
  }

  const options = meta.usesOptions
    ? (question.options.length ? question.options : ["Option 1"]).slice(0, 30)
    : [];

  return { ...question, type, maxLength, options };
}
