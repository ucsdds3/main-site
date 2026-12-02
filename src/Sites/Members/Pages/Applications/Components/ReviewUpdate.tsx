import { useState } from "react";

import { TextArea } from "src/Sites/Members/Components/Input";
import Select from "src/Sites/Members/Components/Select";
import Button from "src/Shared/Components/Button";
import { twMerge } from "src/Utils/cn";

import {
  responseStatusLabel,
  reviewStatusClass,
  type StoredResponse,
} from "../Utils/dummyApplication";
import { formatDateTime } from "../Utils/format";
import FormCardShell from "./FormCardShell";

const REVIEW_OPTIONS = [
  { value: "pending", label: "Pending review" },
  { value: "interview", label: "Interview" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
];

type ReviewUpdateProps = {
  response: StoredResponse;
  canEdit: boolean;
  onUpdate: (reviewStatus: string | null, reviewNotes: string | null) => void;
};

export default function ReviewUpdate({ response, canEdit, onUpdate }: ReviewUpdateProps) {
  const [status, setStatus] = useState(response.reviewStatus ?? "");
  const [notes, setNotes] = useState(response.reviewNotes ?? "");
  const shown = {
    ...response,
    reviewStatus: status || null,
    reviewNotes: notes.trim() || null,
  };
  const when = response.submittedAt
    ? `Submitted ${formatDateTime(response.submittedAt)}`
    : "Not submitted";

  return (
    <FormCardShell>
      <div className="flex flex-col gap-4">
        <p
          className={twMerge(
            "m-0 text-lg",
            reviewStatusClass(shown.reviewStatus) ?? "text-(--obs-text-primary)"
          )}
        >
          {responseStatusLabel(shown)}
        </p>
        <p className="m-0 text-sm text-(--obs-text-muted)">{when}</p>
      </div>

      {canEdit ? (
        <Select
          label="Status"
          fieldId={`review-status-${response.id}`}
          showPlaceholderOption={!status}
          className="w-full min-w-0"
          options={REVIEW_OPTIONS.map(option => option.label)}
          value={REVIEW_OPTIONS.find(option => option.value === status)?.label ?? ""}
          setValue={label => {
            const next = REVIEW_OPTIONS.find(option => option.label === label);
            setStatus(next?.value ?? "");
          }}
        />
      ) : null}

      <TextArea
        label="Comments"
        fieldId={`review-notes-${response.id}`}
        rows={6}
        value={notes}
        readOnly={!canEdit}
        setValue={canEdit ? setNotes : undefined}
        placeholder={canEdit ? "Notes for this applicant" : "No comments"}
        className="w-full min-w-0"
      />

      {canEdit ? (
        <Button
          className="my-0 self-start"
          onClick={() => onUpdate(status || null, notes.trim() || null)}
        >
          Update
        </Button>
      ) : null}
    </FormCardShell>
  );
}
