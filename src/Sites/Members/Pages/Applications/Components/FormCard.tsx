import { useState } from "react";
import { FiCopy, FiTrash2 } from "react-icons/fi";

import { teamKeyToLabel } from "src/Sites/Main/Pages/Board/boardTeamConfig";
import type { BoardTeamCatalogEntry } from "src/Sites/Main/Pages/Board/boardTeamTypes";
import { teamAccent } from "src/Sites/Members/Pages/Sprints/constants";

import { editedLabel, questionCountLabel } from "../Utils/format";
import type { FormDraft } from "../Utils/types";
import IconButton from "./IconButton";

type FormCardProps = {
  form: FormDraft;
  catalog: BoardTeamCatalogEntry[];
  onOpen: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

export default function FormCard({ form, catalog, onOpen, onDuplicate, onDelete }: FormCardProps) {
  const [confirming, setConfirming] = useState(false);
  const title = form.title.trim() || "Untitled form";

  return (
    <article className="obs-panel flex min-h-44 flex-col overflow-hidden">
      <div className="h-1.5" style={{ background: teamAccent(form.teamKey) }} />
      <div className="relative flex flex-1 flex-col p-5">
        <button
          type="button"
          onClick={onOpen}
          className="flex flex-1 cursor-pointer flex-col pr-16 text-left"
        >
          <h2 className="m-0 text-xl text-(--obs-text-primary)">{title}</h2>
          <p className="mt-2 mb-0 line-clamp-2 text-sm leading-6 text-(--obs-text-muted)">
            {form.description.trim() || "No description yet"}
          </p>
          <p className="mt-auto mb-0 pt-4 font-mono text-[0.68rem] uppercase tracking-[0.12em] text-(--obs-text-faint)">
            {form.teamKey ? teamKeyToLabel(form.teamKey, catalog) : "No team"}
            {" · "}
            {questionCountLabel(form.questions.length)}
            {" · "}
            {editedLabel(form.updatedAt)}
          </p>
        </button>
        <div
          className="absolute top-3 right-3 z-10 flex gap-1"
          onMouseLeave={() => setConfirming(false)}
        >
          <IconButton label="Duplicate" onClick={onDuplicate}>
            <FiCopy size={16} />
          </IconButton>
          {confirming ? (
            <button
              type="button"
              onClick={onDelete}
              className="h-10 cursor-pointer rounded-xl border border-red-500/60 bg-transparent px-3 font-mono text-[0.65rem] uppercase tracking-[0.12em] text-red-500"
            >
              Delete?
            </button>
          ) : (
            <IconButton label="Delete" onClick={() => setConfirming(true)}>
              <FiTrash2 size={16} />
            </IconButton>
          )}
        </div>
      </div>
    </article>
  );
}
