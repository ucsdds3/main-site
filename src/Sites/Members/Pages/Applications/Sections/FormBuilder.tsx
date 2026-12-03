import { useState } from "react";
import { FiArrowLeft, FiPlus } from "react-icons/fi";

import type { BoardTeamCatalogEntry } from "src/Sites/Main/Pages/Board/boardTeamTypes";
import { twMerge } from "src/Utils/cn";

import FormHeader from "../Components/FormHeader";
import FormSettings from "../Components/FormSettings";
import IconButton from "../Components/IconButton";
import QuestionList from "../Components/QuestionList";
import {
  copyQuestion,
  firstIssueAnchor,
  hasIssues,
  insertQuestionAfter,
  moveQuestion,
  removeQuestion,
  reorderQuestions,
  validateForm,
} from "../Utils/draft";
import type { FormDraft } from "../Utils/types";
import FormPreview from "./FormPreview";
import ResponseReview from "./ResponseReview";

type FormBuilderProps = {
  form: FormDraft;
  catalog: BoardTeamCatalogEntry[];
  onChange: (form: FormDraft) => void;
  onBack: () => void;
};

export default function FormBuilder({ form, catalog, onChange, onBack }: FormBuilderProps) {
  const [mode, setMode] = useState<"edit" | "preview" | "responses">("edit");
  const [showErrors, setShowErrors] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(form.questions[0]?.id ?? null);
  const issues = validateForm(form);

  const replaceQuestions = (questions: FormDraft["questions"]) => {
    if (questions === form.questions) return;
    onChange({ ...form, questions });
  };

  const addQuestion = () => {
    const next = insertQuestionAfter(form.questions, selectedId);
    onChange({ ...form, questions: next.questions });
    setSelectedId(next.selectedId);
  };

  const duplicateQuestion = (id: string) => {
    const next = copyQuestion(form.questions, id);
    if (!next) return;
    onChange({ ...form, questions: next.questions });
    setSelectedId(next.selectedId);
  };

  const deleteQuestion = (id: string) => {
    const next = removeQuestion(form.questions, id);
    if (next === form.questions) return;
    if (selectedId === id) {
      const index = form.questions.findIndex(question => question.id === id);
      const neighbor = form.questions[index + 1] ?? form.questions[index - 1];
      setSelectedId(neighbor && neighbor.id !== id ? neighbor.id : null);
    }
    replaceQuestions(next);
  };

  const openPreview = () => {
    if (hasIssues(issues)) {
      setShowErrors(true);
      const anchor = firstIssueAnchor(form, issues);
      requestAnimationFrame(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
    setMode("preview");
  };

  return (
    <div className="flex w-full flex-col gap-8">
      <div className="mx-auto flex w-full max-w-[860px] flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 font-mono text-[0.72rem] uppercase tracking-[0.14em] text-[#19B5CA]"
        >
          <FiArrowLeft size={14} />
          Applications
        </button>
        <div className="flex rounded-full border border-(--obs-border) p-2">
          {(
            [
              ["edit", "Edit"],
              ["preview", "Preview"],
              ["responses", "Responses"],
            ] as const
          ).map(([item, label]) => (
            <button
              key={item}
              type="button"
              aria-pressed={mode === item}
              onClick={() => (item === "preview" ? openPreview() : setMode(item))}
              className={twMerge(
                "cursor-pointer rounded-full border-0 px-4 py-2 font-mono text-[0.68rem] uppercase tracking-[0.14em]",
                mode === item ? "bg-[#19B5CA] text-white" : "bg-transparent text-(--obs-text-muted)"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "preview" ? (
        <div className="mx-auto w-full max-w-[860px]">
          <FormPreview form={form} onEdit={() => setMode("edit")} />
        </div>
      ) : mode === "responses" ? (
        <ResponseReview />
      ) : (
        <div className="mx-auto grid w-full max-w-[860px] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 flex-col gap-8">
            <FormHeader form={form} issues={issues} showErrors={showErrors} onChange={onChange} />
            <FormSettings
              form={form}
              catalog={catalog}
              issues={issues}
              showErrors={showErrors}
              onChange={onChange}
            />
            <QuestionList
              questions={form.questions}
              selectedId={selectedId}
              showErrors={showErrors}
              issues={issues.questions}
              onSelect={setSelectedId}
              onChange={question =>
                onChange({
                  ...form,
                  questions: form.questions.map(item =>
                    item.id === question.id ? question : item
                  ),
                })
              }
              onDuplicate={duplicateQuestion}
              onDelete={deleteQuestion}
              onMove={(id, direction) =>
                replaceQuestions(moveQuestion(form.questions, id, direction))
              }
              onReorder={(fromId, toId) =>
                replaceQuestions(reorderQuestions(form.questions, fromId, toId))
              }
            />
            <button
              type="button"
              onClick={addQuestion}
              className="obs-panel w-full cursor-pointer px-4 py-4 font-mono text-xs uppercase tracking-[0.14em] text-[#19B5CA] lg:hidden"
            >
              Add question
            </button>
          </div>
          <div className="sticky top-24 hidden lg:block">
            <div className="obs-panel flex flex-col gap-2 p-2">
              <IconButton label="Add question" onClick={addQuestion}>
                <FiPlus size={18} />
              </IconButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
