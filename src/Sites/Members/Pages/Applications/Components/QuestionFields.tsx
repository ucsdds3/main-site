import { useEffect, useRef } from "react";
import { FiX } from "react-icons/fi";

import { Input, TextArea } from "src/Sites/Members/Components/Input";
import { twMerge } from "src/Utils/cn";

import { QUESTION_TYPE_META } from "../Utils/questionTypes";
import type { AnswerValue, QuestionDraft } from "../Utils/types";
import FieldError from "./FieldError";

type EditorProps = {
  question: QuestionDraft;
  optionsError?: string;
  maxLengthError?: string;
  onChange: (question: QuestionDraft) => void;
};

type ControlProps = {
  question: QuestionDraft;
  value: AnswerValue;
  onChange: (value: AnswerValue) => void;
  /** Stored responses stay visible in the inputs without being edited. */
  locked?: boolean;
};

function AnswerHint({ text }: { text: string }) {
  return (
    <p className="m-0 border-b border-dotted border-(--obs-border-mid) pb-2 text-sm text-(--obs-text-faint)">
      {text}
    </p>
  );
}

function FixedChoices({ choices }: { choices: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {choices.map(choice => (
        <li key={choice} className="flex items-center gap-2 text-sm text-(--obs-text-faint)">
          <span className="h-4 w-4 rounded-full border border-(--obs-border-mid)" />
          {choice}
        </li>
      ))}
    </ul>
  );
}

function ChoiceEditor({ question, optionsError, onChange }: EditorProps) {
  const pendingFocus = useRef<number | null>(null);
  const multi = question.type === "multi_select";

  useEffect(() => {
    if (pendingFocus.current == null) return;
    const index = pendingFocus.current;
    pendingFocus.current = null;
    document.getElementById(`option-${question.id}-${index}`)?.focus();
  }, [question.id, question.options]);

  const write = (options: string[], focusIndex: number | null = null) => {
    pendingFocus.current = focusIndex;
    onChange({ ...question, options });
  };

  const insertAfter = (index: number) => {
    if (question.options.length >= 30) return;
    const options = question.options.slice();
    options.splice(index + 1, 0, "");
    write(options, index + 1);
  };

  return (
    <div className="flex flex-col gap-2">
      {question.options.map((option, index) => (
        <div key={`${question.id}-${index}`} className="flex items-center gap-2">
          <span
            className={twMerge(
              "h-4 w-4 shrink-0 border border-(--obs-border-mid)",
              multi ? "rounded-[4px]" : "rounded-full"
            )}
          />
          <Input
            label={`Option ${index + 1}`}
            fieldId={`option-${question.id}-${index}`}
            hideLabel
            maxLength={200}
            placeholder={`Option ${index + 1}`}
            autoComplete="off"
            value={option}
            setValue={value => {
              const options = question.options.map((item, itemIndex) =>
                itemIndex === index ? value : item
              );
              onChange({ ...question, options });
            }}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                insertAfter(index);
              }
              if (
                event.key === "Backspace" &&
                option === "" &&
                question.options.length > 1 &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                write(
                  question.options.filter((_, itemIndex) => itemIndex !== index),
                  Math.max(0, index - 1)
                );
              }
            }}
            className="min-w-0 flex-1"
          />
          <button
            type="button"
            aria-label={`Remove option ${index + 1}`}
            disabled={question.options.length <= 1}
            onClick={() =>
              write(
                question.options.filter((_, itemIndex) => itemIndex !== index),
                null
              )
            }
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-(--obs-border) bg-transparent text-(--obs-text-muted) disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FiX size={16} />
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={question.options.length >= 30}
        onClick={() => insertAfter(question.options.length - 1)}
        className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-[#19B5CA] disabled:cursor-not-allowed disabled:opacity-40"
      >
        Add option
      </button>
      <FieldError message={optionsError} />
    </div>
  );
}

function TextLengthEditor({ question, maxLengthError, onChange }: EditorProps) {
  const cap = QUESTION_TYPE_META[question.type].maxLengthCap ?? 500;
  return (
    <div className="flex flex-col gap-4">
      <AnswerHint text={QUESTION_TYPE_META[question.type].editorHint} />
      <Input
        label="Max length"
        fieldId={`max-${question.id}`}
        type="number"
        min={1}
        max={cap}
        inputMode="numeric"
        placeholder={`Optional, up to ${cap}`}
        value={question.maxLength}
        setValue={maxLength => onChange({ ...question, maxLength })}
        error={Boolean(maxLengthError)}
        className="w-full min-w-0 sm:w-64"
      />
      <FieldError message={maxLengthError} />
    </div>
  );
}

const editors = {
  short_text: TextLengthEditor,
  long_text: TextLengthEditor,
  single_select: ChoiceEditor,
  multi_select: ChoiceEditor,
  url: function UrlEditor() {
    return <AnswerHint text={QUESTION_TYPE_META.url.editorHint} />;
  },
  yes_no: function YesNoEditor() {
    return <FixedChoices choices={["Yes", "No"]} />;
  },
} satisfies Record<QuestionDraft["type"], (props: EditorProps) => React.ReactNode>;

export function QuestionEditor(props: EditorProps) {
  const Editor = editors[props.question.type];
  return <Editor {...props} />;
}

function ChoiceControl({ question, value, onChange, locked }: ControlProps) {
  if (question.type === "multi_select") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="flex flex-col gap-2">
        {question.options.map((option, index) => (
          <label
            key={`${question.id}-${index}`}
            className={twMerge(
              "flex items-center gap-2 text-sm",
              locked ? "text-white/70" : "text-(--obs-text-primary)"
            )}
          >
            <input
              type="checkbox"
              className="accent-[#19B5CA]"
              checked={selected.includes(option)}
              onChange={() => {
                if (locked) return;
                const next = selected.includes(option)
                  ? selected.filter(item => item !== option)
                  : [...selected, option];
                onChange(next);
              }}
            />
            {option}
          </label>
        ))}
      </div>
    );
  }

  const selected = typeof value === "string" ? value : "";
  return (
    <div className="flex flex-col gap-2">
      {question.options.map((option, index) => (
        <label
          key={`${question.id}-${index}`}
          className={twMerge(
            "flex items-center gap-2 text-sm",
            locked ? "text-white/70" : "text-(--obs-text-primary)"
          )}
        >
          <input
            type="radio"
            name={`question-${question.id}`}
            className="accent-[#19B5CA]"
            checked={selected === option}
            onChange={() => {
              if (locked) return;
              onChange(option);
            }}
          />
          {option}
        </label>
      ))}
    </div>
  );
}

function TextControl({ question, value, onChange, locked }: ControlProps) {
  const text = typeof value === "string" ? value : "";
  const cap = question.maxLength.trim() ? Number(question.maxLength) : undefined;
  const shared = {
    label: question.prompt || "Answer",
    fieldId: `answer-${question.id}`,
    hideLabel: true,
    value: text,
    maxLength: cap,
    autoComplete: "off" as const,
    readOnly: locked,
  };

  return (
    <div className="flex flex-col gap-2">
      {question.type === "long_text" ? (
        <TextArea {...shared} rows={4} setValue={locked ? undefined : onChange} />
      ) : (
        <Input
          {...shared}
          type={question.type === "url" ? "url" : "text"}
          placeholder={question.type === "url" ? "https://" : undefined}
          setValue={locked ? undefined : onChange}
          className="w-full min-w-0"
        />
      )}
      {cap ? (
        <span className="text-xs text-(--obs-text-faint)">
          {text.length}/{cap}
        </span>
      ) : null}
    </div>
  );
}

export function QuestionControl(props: ControlProps) {
  if (props.question.type === "single_select" || props.question.type === "multi_select") {
    return <ChoiceControl {...props} />;
  }
  if (props.question.type === "yes_no") {
    return <ChoiceControl {...props} question={{ ...props.question, options: ["Yes", "No"] }} />;
  }
  return <TextControl {...props} />;
}
