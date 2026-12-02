import { useState } from "react";

import { Input } from "src/Sites/Members/Components/Input";
import Button from "src/Shared/Components/Button";
import { twMerge } from "src/Utils/cn";

import FieldError from "../Components/FieldError";
import FormCardShell from "../Components/FormCardShell";
import { QuestionControl } from "../Components/QuestionFields";
import { emptyAnswers, validateAnswers } from "../Utils/draft";
import { formatDateTime } from "../Utils/format";
import type { AnswerMap, FormDraft } from "../Utils/types";

type FormPreviewProps = {
  form: FormDraft;
  onEdit?: () => void;
  initialAnswers?: AnswerMap;
  initialResume?: string;
  /** Filled responses stay in the inputs and cannot be edited or submitted. */
  locked?: boolean;
};

export default function FormPreview({
  form,
  onEdit,
  initialAnswers,
  initialResume = "",
  locked = false,
}: FormPreviewProps) {
  const [answers, setAnswers] = useState<AnswerMap>(() => initialAnswers ?? emptyAnswers(form));
  const [resume, setResume] = useState(initialResume);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  const setAnswer = (id: string, value: AnswerMap[string]) => {
    if (locked) return;
    setAnswers(current => ({ ...current, [id]: value }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (locked) return;
    const next = validateAnswers(form, answers, resume);
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      document.getElementById(`preview-${first}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <FormCardShell accent>
        <h2 className="m-0 text-3xl text-(--obs-text-primary)">Preview complete</h2>
        <p className="m-0 max-w-xl text-sm leading-6 text-(--obs-text-muted)">
          Nothing was saved. This is the confirmation an applicant will see once responses are
          connected.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Button
            onClick={() => {
              setDone(false);
              setAnswers(emptyAnswers(form));
              setResume("");
              setErrors({});
            }}
          >
            Try again
          </Button>
          <button type="button" onClick={onEdit} className="obs-link">
            Back to editor
          </button>
        </div>
      </FormCardShell>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className={twMerge(
        "flex flex-col gap-8",
        locked && "[&_.obs-input-row]:text-white/70 [&_.obs-textarea-shell]:text-white/70"
      )}
    >
      <FormCardShell accent>
        <h2 className="m-0 text-3xl text-(--obs-text-primary)">{form.title}</h2>
        <div className="flex flex-col gap-2">
          {form.dueAt ? (
            <p className="m-0 text-sm text-(--obs-text-muted)">Due {formatDateTime(form.dueAt)}</p>
          ) : null}
          <p className="m-0 whitespace-pre-wrap text-sm leading-6 text-(--obs-text-muted)">
            {form.description}
          </p>
          {form.preferredExperience.trim() ? (
            <p className="m-0 text-sm leading-6 text-(--obs-text-primary)">
              <span className="text-(--obs-text-muted)">Preferred experience. </span>
              {form.preferredExperience}
            </p>
          ) : null}
        </div>
      </FormCardShell>

      {form.requiresResume ? (
        <FormCardShell id="preview-resume">
          <div className="flex flex-col gap-2">
            <Input
              label="Resume link"
              fieldId="preview-resume-link"
              required
              type="url"
              placeholder="https://"
              autoComplete="off"
              value={resume}
              setValue={locked ? undefined : setResume}
              readOnly={locked}
              error={Boolean(errors.resume)}
              className="w-full min-w-0"
            />
            <FieldError message={errors.resume} />
          </div>
        </FormCardShell>
      ) : null}

      {form.questions.map((question, index) => (
        <FormCardShell key={question.id} id={`preview-${question.id}`}>
          <div className="flex flex-col gap-4">
            <h3 className="m-0 text-base text-(--obs-text-primary)">
              {index + 1}. {question.prompt}
              {question.required ? <span className="text-red-500"> *</span> : null}
            </h3>
            {question.helpText.trim() ? (
              <p className="m-0 text-sm text-(--obs-text-muted)">{question.helpText}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-2">
            <QuestionControl
              question={question}
              value={answers[question.id] ?? (question.type === "multi_select" ? [] : "")}
              onChange={value => setAnswer(question.id, value)}
              locked={locked}
            />
            <FieldError message={errors[question.id]} />
          </div>
        </FormCardShell>
      ))}

      {locked ? null : (
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit">Submit</Button>
          {onEdit ? (
            <button type="button" onClick={onEdit} className="obs-link">
              Back to editor
            </button>
          ) : null}
        </div>
      )}
    </form>
  );
}
