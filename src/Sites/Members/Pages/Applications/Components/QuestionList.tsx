import { useState } from "react";

import type { QuestionDraft, QuestionIssue } from "../Utils/types";
import QuestionCard from "./QuestionCard";

type QuestionListProps = {
  questions: QuestionDraft[];
  selectedId: string | null;
  showErrors: boolean;
  issues: Record<string, QuestionIssue>;
  onSelect: (id: string) => void;
  onChange: (question: QuestionDraft) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onReorder: (fromId: string, toId: string) => void;
};

export default function QuestionList({
  questions,
  selectedId,
  showErrors,
  issues,
  onSelect,
  onChange,
  onDuplicate,
  onDelete,
  onMove,
  onReorder,
}: QuestionListProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);

  if (questions.length === 0) {
    return (
      <p className="m-0 rounded-2xl border border-dashed border-(--obs-border) px-8 py-8 text-center text-sm text-(--obs-text-muted)">
        This form has no questions yet. Add one to start building it.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {questions.map((question, index) => (
        <QuestionCard
          key={question.id}
          question={question}
          index={index}
          count={questions.length}
          selected={question.id === selectedId}
          dragging={question.id === draggingId}
          showErrors={showErrors}
          issue={issues[question.id]}
          onSelect={() => onSelect(question.id)}
          onChange={onChange}
          onDuplicate={() => onDuplicate(question.id)}
          onDelete={() => onDelete(question.id)}
          onMove={direction => onMove(question.id, direction)}
          onDragStart={() => setDraggingId(question.id)}
          onDragEnd={() => setDraggingId(null)}
          onDropId={fromId => onReorder(fromId, question.id)}
        />
      ))}
    </div>
  );
}
