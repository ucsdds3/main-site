import applicationAnswers from "../Dummy Data/ApplicationAnswers.json";
import applicationQuestions from "../Dummy Data/ApplicationQuestions.json";
import applicationRows from "../Dummy Data/Applications.json";
import formQuestions from "../Dummy Data/FormQuestions.json";
import submissions from "../Dummy Data/ApplicationSubmissions.json";

import { localDateTimeInput } from "./format";
import type { AnswerMap, AnswerValue, FormDraft, QuestionDraft, QuestionTypeId } from "./types";
import { QUESTION_TYPE_IDS } from "./types";

export type StoredResponse = {
  id: number;
  memberId: number;
  label: string;
  status: string;
  reviewStatus: string | null;
  reviewNotes: string | null;
  submittedAt: string | null;
  resume: string;
  answers: AnswerMap;
};

const QUESTION_TYPES = new Set<string>(QUESTION_TYPE_IDS);

function isQuestionType(value: string): value is QuestionTypeId {
  return QUESTION_TYPES.has(value);
}

function emptyAnswer(type: QuestionTypeId): AnswerValue {
  return type === "multi_select" ? [] : "";
}

/** The dummy Software application, shaped the way the editor preview reads a form. */
export function softwareApplication(): { form: FormDraft; responses: StoredResponse[] } {
  const application = applicationRows[0];
  const questions: QuestionDraft[] = applicationQuestions
    .filter(link => link.application_id === application.id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .flatMap(link => {
      const bank = formQuestions.find(question => question.id === link.question_id);
      if (!bank || !isQuestionType(bank.type)) return [];
      return [
        {
          id: String(bank.id),
          type: bank.type,
          prompt: bank.prompt,
          helpText: bank.help_text ?? "",
          required: link.required,
          options: bank.options ?? [],
          maxLength: bank.max_length == null ? "" : String(bank.max_length),
        },
      ];
    });

  const form: FormDraft = {
    id: String(application.id),
    title: application.title,
    description: application.description,
    teamKey: application.team_key,
    cycle: application.cycle ?? "",
    opensAt: localDateTimeInput(new Date(application.opens_at)),
    dueAt: localDateTimeInput(new Date(application.due_at)),
    posterEmails: application.poster_emails,
    preferredExperience: application.preferred_experience ?? "",
    requiresResume: application.requires_resume,
    questions,
    updatedAt: new Date(application.updated_at).getTime(),
  };

  const responses = submissions
    .filter(row => row.application_id === application.id)
    .map(row => {
      const answers: AnswerMap = {};
      for (const question of questions) answers[question.id] = emptyAnswer(question.type);
      for (const stored of applicationAnswers) {
        if (stored.submission_id !== row.id) continue;
        const key = String(stored.question_id);
        if (key in answers) answers[key] = stored.answer;
      }
      const preferred = answers["1"];
      const label =
        typeof preferred === "string" && preferred.trim()
          ? preferred.trim()
          : `Member ${row.member_id}`;
      return {
        id: row.id,
        memberId: row.member_id,
        label,
        status: row.status,
        reviewStatus: row.review_status,
        reviewNotes: row.review_notes,
        submittedAt: row.submitted_at,
        resume: row.resume_link ?? "",
        answers,
      };
    });

  return { form, responses };
}

export function reviewStatusClass(status: string | null): string | undefined {
  if (status === "pending") return "text-[#fbbf24]";
  if (status === "interview") return "text-[#60a5fa]";
  if (status === "accepted") return "text-[#4ade80]";
  if (status === "rejected") return "text-red-500";
  return undefined;
}

export function responseStatusLabel(response: StoredResponse): string {
  const review: Record<string, string> = {
    pending: "Pending review",
    interview: "Interview",
    accepted: "Accepted",
    rejected: "Rejected",
  };
  if (response.reviewStatus && review[response.reviewStatus]) return review[response.reviewStatus];
  if (response.status === "submitted") return "Submitted";
  if (response.status === "withdrawn") return "Withdrawn";
  return "Draft";
}
