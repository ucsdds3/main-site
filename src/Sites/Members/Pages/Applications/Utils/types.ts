export const QUESTION_TYPE_IDS = [
  "short_text",
  "long_text",
  "single_select",
  "multi_select",
  "url",
  "yes_no",
] as const;

export type QuestionTypeId = (typeof QUESTION_TYPE_IDS)[number];

/** One question on a native application, before it is saved. */
export type QuestionDraft = {
  id: string;
  type: QuestionTypeId;
  prompt: string;
  helpText: string;
  required: boolean;
  options: string[];
  /** Blank means no limit. Stored as text so the field can be cleared while typing. */
  maxLength: string;
};

/** A native application form. `form_mode` is always native in this builder. */
export type FormDraft = {
  id: string;
  title: string;
  description: string;
  teamKey: string;
  cycle: string;
  opensAt: string;
  dueAt: string;
  posterEmails: string;
  preferredExperience: string;
  requiresResume: boolean;
  questions: QuestionDraft[];
  updatedAt: number;
};

export type QuestionIssue = {
  prompt?: string;
  options?: string;
  maxLength?: string;
};

export type FormIssues = {
  title?: string;
  description?: string;
  teamKey?: string;
  posterEmails?: string;
  opensAt?: string;
  dueAt?: string;
  cycle?: string;
  questions: Record<string, QuestionIssue>;
};

export type AnswerValue = string | string[];
export type AnswerMap = Record<string, AnswerValue>;
