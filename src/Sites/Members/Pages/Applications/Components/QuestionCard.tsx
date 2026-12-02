import { useState } from "react";
import { FiCopy, FiMenu, FiTrash2 } from "react-icons/fi";
import { IoIosArrowDown, IoIosArrowUp } from "react-icons/io";

import { Input } from "src/Sites/Members/Components/Input";
import Select from "src/Sites/Members/Components/Select";
import { twMerge } from "src/Utils/cn";

import {
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_META,
  applyQuestionType,
  questionTypeFromLabel,
} from "../Utils/questionTypes";
import type { QuestionDraft, QuestionIssue } from "../Utils/types";
import FieldError from "./FieldError";
import IconButton from "./IconButton";
import { QuestionEditor } from "./QuestionFields";
import Switch from "./Switch";

type QuestionCardProps = {
  question: QuestionDraft;
  index: number;
  count: number;
  selected: boolean;
  dragging: boolean;
  showErrors: boolean;
  issue?: QuestionIssue;
  onSelect: () => void;
  onChange: (question: QuestionDraft) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropId: (draggedId: string) => void;
};

export default function QuestionCard({
  question,
  index,
  count,
  selected,
  dragging,
  showErrors,
  issue,
  onSelect,
  onChange,
  onDuplicate,
  onDelete,
  onMove,
  onDragStart,
  onDragEnd,
  onDropId,
}: QuestionCardProps) {
  const [over, setOver] = useState(false);

  return (
    <article
      id={`question-${question.id}`}
      onClick={onSelect}
      onDragOver={event => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDragEnter={event => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={event => {
        event.preventDefault();
        setOver(false);
        const id = event.dataTransfer.getData("text/plain");
        if (id) onDropId(id);
      }}
      className={twMerge(
        "obs-panel scroll-mt-24 cursor-default p-8 transition-shadow",
        selected && "shadow-[inset_4px_0_0_#19B5CA]",
        over && "ring-2 ring-[#19B5CA]",
        dragging && "opacity-50"
      )}
    >
      <div className="mb-4 flex items-center gap-2">
        <button
          type="button"
          draggable
          aria-label="Drag to reorder"
          title="Drag to reorder"
          onDragStart={event => {
            event.dataTransfer.setData("text/plain", question.id);
            event.dataTransfer.effectAllowed = "move";
            onDragStart();
          }}
          onDragEnd={onDragEnd}
          className="inline-flex h-8 w-8 cursor-grab items-center justify-center rounded-lg border-0 bg-transparent text-(--obs-text-faint) active:cursor-grabbing"
        >
          <FiMenu size={16} />
        </button>
        <IconButton label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
          <IoIosArrowUp size={16} />
        </IconButton>
        <IconButton label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
          <IoIosArrowDown size={16} />
        </IconButton>
        <span className="ml-auto font-mono text-[0.68rem] uppercase tracking-[0.12em] text-(--obs-text-faint)">
          {index + 1}
        </span>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex flex-col gap-2">
          <Input
            label="Question"
            fieldId={`prompt-${question.id}`}
            hideLabel
            maxLength={500}
            placeholder="Question"
            autoComplete="off"
            value={question.prompt}
            setValue={prompt => onChange({ ...question, prompt })}
            error={showErrors && Boolean(issue?.prompt)}
            className="w-full min-w-0"
          />
          <FieldError message={showErrors ? issue?.prompt : undefined} />
        </div>
        <Select
          label="Question type"
          fieldId={`type-${question.id}`}
          showPlaceholderOption={false}
          className="w-full min-w-0"
          options={[...QUESTION_TYPE_LABELS]}
          value={QUESTION_TYPE_META[question.type].label}
          setValue={label => {
            const type = questionTypeFromLabel(label);
            if (!type || type === question.type) return;
            onChange(applyQuestionType(question, type));
          }}
        />
      </div>

      <Input
        label="Help text"
        fieldId={`help-${question.id}`}
        hideLabel
        maxLength={1000}
        placeholder="Help text (optional)"
        autoComplete="off"
        value={question.helpText}
        setValue={helpText => onChange({ ...question, helpText })}
        className="mt-4 w-full min-w-0"
      />

      <div className="mt-4">
        <QuestionEditor
          question={question}
          optionsError={showErrors ? issue?.options : undefined}
          maxLengthError={showErrors ? issue?.maxLength : undefined}
          onChange={onChange}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-(--obs-border) pt-4">
        <IconButton label="Duplicate question" onClick={onDuplicate}>
          <FiCopy size={16} />
        </IconButton>
        <IconButton label="Delete question" onClick={onDelete}>
          <FiTrash2 size={16} />
        </IconButton>
        <span className="mx-2 hidden h-6 w-px bg-(--obs-border) sm:block" />
        <Switch
          id={`required-${question.id}`}
          label="Required"
          checked={question.required}
          onChange={required => onChange({ ...question, required })}
        />
      </div>
    </article>
  );
}
