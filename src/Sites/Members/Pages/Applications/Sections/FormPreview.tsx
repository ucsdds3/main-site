import { useState } from "react";

import { teamKeyToLabel } from "src/Sites/Main/Pages/Board/boardTeamConfig";
import type { BoardTeamCatalogEntry } from "src/Sites/Main/Pages/Board/boardTeamTypes";
import { Input } from "src/Sites/Members/Components/Input";
import Button from "src/Shared/Components/Button";

import FieldError from "../Components/FieldError";
import FormCardShell from "../Components/FormCardShell";
import { QuestionControl } from "../Components/QuestionFields";
import { emptyAnswers, validateAnswers } from "../Utils/draft";
import { formatDateTime } from "../Utils/format";
import type { AnswerMap, FormDraft } from "../Utils/types";

type FormPreviewProps = {
  form: FormDraft;
  catalog: BoardTeamCatalogEntry[];
  onEdit: () => void;
};

export default function FormPreview({ form, catalog, onEdit }: FormPreviewProps) {
  const [answers, setAnswers] = useState<AnswerMap>(() => emptyAnswers(form));
  const [resume, setResume] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  const setAnswer = (id: string, value: AnswerMap[string]) => {
    setAnswers(current => ({ ...current, [id]: value }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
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
        <div className="flex flex-wrap items-center gap-3">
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
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <FormCardShell accent>
        <p className="m-0 font-mono text-[0.68rem] uppercase tracking-[0.14em] text-[#19B5CA]">
          {form.teamKey ? teamKeyToLabel(form.teamKey, catalog) : "Application"}
          {form.dueAt ? ` · Due ${formatDateTime(form.dueAt)}` : ""}
        </p>
        <h2 className="m-0 text-3xl text-(--obs-text-primary)">{form.title}</h2>
        <p className="m-0 whitespace-pre-wrap text-sm leading-6 text-(--obs-text-muted)">
          {form.description}
        </p>
        {form.preferredExperience.trim() ? (
          <p className="m-0 text-sm leading-6 text-(--obs-text-primary)">
            <span className="text-(--obs-text-muted)">Preferred experience. </span>
            {form.preferredExperience}
          </p>
        ) : null}
      </FormCardShell>

      {form.requiresResume ? (
        <FormCardShell id="preview-resume">
          <Input
            label="Resume link"
            fieldId="preview-resume-link"
            required
            type="url"
            placeholder="https://"
            autoComplete="off"
            value={resume}
            setValue={setResume}
            error={Boolean(errors.resume)}
            className="w-full min-w-0"
          />
          <FieldError message={errors.resume} />
        </FormCardShell>
      ) : null}

      {form.questions.map((question, index) => (
        <FormCardShell key={question.id} id={`preview-${question.id}`}>
          <div>
            <h3 className="m-0 text-base text-(--obs-text-primary)">
              {index + 1}. {question.prompt}
              {question.required ? <span className="text-red-500"> *</span> : null}
            </h3>
            {question.helpText.trim() ? (
              <p className="mt-1 mb-0 text-sm text-(--obs-text-muted)">{question.helpText}</p>
            ) : null}
          </div>
          <QuestionControl
            question={question}
            value={answers[question.id] ?? (question.type === "multi_select" ? [] : "")}
            onChange={value => setAnswer(question.id, value)}
          />
          <FieldError message={errors[question.id]} />
        </FormCardShell>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">Submit</Button>
        <button type="button" onClick={onEdit} className="obs-link">
          Back to editor
        </button>
      </div>
    </form>
  );
}
