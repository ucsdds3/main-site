import { useMemo, useState } from "react";
import { IoIosArrowBack, IoIosArrowForward } from "react-icons/io";

import { useAuthStore } from "src/Sites/Members/Hooks/useAuthStore";

import IconButton from "../Components/IconButton";
import ReviewUpdate from "../Components/ReviewUpdate";
import { softwareApplication } from "../Utils/dummyApplication";
import FormPreview from "./FormPreview";

type ReviewEdit = {
  reviewStatus: string | null;
  reviewNotes: string | null;
};

export default function ResponseReview() {
  const adminLevel = useAuthStore(state => state.adminLevel);
  const canEdit = adminLevel === "Executive";
  const { form, responses: loaded } = useMemo(() => softwareApplication(), []);
  const [edits, setEdits] = useState<Record<number, ReviewEdit>>({});
  const [index, setIndex] = useState(0);

  const responses = loaded.map(row => {
    const edit = edits[row.id];
    return edit ? { ...row, ...edit } : row;
  });
  const response = responses[index];

  const step = (direction: -1 | 1) => {
    if (responses.length === 0) return;
    setIndex(current => (current + direction + responses.length) % responses.length);
  };

  const saveReview = (reviewStatus: string | null, reviewNotes: string | null) => {
    if (!response) return;
    setEdits(current => ({ ...current, [response.id]: { reviewStatus, reviewNotes } }));
  };

  if (!response) {
    return <p className="m-0 text-sm text-(--obs-text-muted)">No responses yet.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="obs-panel flex items-center gap-4 px-4 py-2">
        <IconButton label="Previous response" onClick={() => step(-1)}>
          <IoIosArrowBack size={16} />
        </IconButton>
        <div className="flex min-w-0 flex-1 flex-col gap-4 text-center">
          <p className="m-0 text-sm text-(--obs-text-primary)">
            {response.label}
            <span className="text-(--obs-text-faint)"> · Member {response.memberId}</span>
          </p>
          <p className="m-0 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-(--obs-text-muted)">
            {index + 1} of {responses.length}
          </p>
        </div>
        <IconButton label="Next response" onClick={() => step(1)}>
          <IoIosArrowForward size={16} />
        </IconButton>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <FormPreview
          key={response.id}
          form={form}
          initialAnswers={response.answers}
          initialResume={response.resume}
          locked
        />
        <div className="lg:sticky lg:top-24">
          <ReviewUpdate
            key={response.id}
            response={response}
            canEdit={canEdit}
            onUpdate={saveReview}
          />
        </div>
      </div>
    </div>
  );
}
