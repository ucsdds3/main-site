import { useState } from "react";
import { FiPlus, FiSearch } from "react-icons/fi";
import toast from "react-hot-toast";

import { teamKeyToLabel } from "src/Sites/Main/Pages/Board/boardTeamConfig";
import type { BoardTeamCatalogEntry } from "src/Sites/Main/Pages/Board/boardTeamTypes";
import { Input } from "src/Sites/Members/Components/Input";

import FormCard from "../Components/FormCard";
import type { FormDraft } from "../Utils/types";

type FormGalleryProps = {
  forms: FormDraft[];
  catalog: BoardTeamCatalogEntry[];
  onOpen: (id: string) => void;
  onCreate: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
};

export default function FormGallery({
  forms,
  catalog,
  onOpen,
  onCreate,
  onDuplicate,
  onDelete,
}: FormGalleryProps) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = forms
    .filter(form => {
      if (!needle) return true;
      const team = form.teamKey ? teamKeyToLabel(form.teamKey, catalog) : "";
      return [form.title, form.description, team].join("\n").toLowerCase().includes(needle);
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <div className="obs-eyebrow-row">
          <div className="obs-accent-bar-cyan" />
          <span className="text-eyebrow text-eyebrow-cyan">Admin</span>
        </div>
        <h1 className="mb-2 mt-3 text-fluid-page-hero">Applications</h1>
        <p className="m-0 max-w-xl text-sm leading-6 text-(--obs-text-muted)">
          Build a native application the way you would a Google Form. Questions and the preview stay
          in this browser tab. Nothing is published yet.
        </p>
      </div>

      <Input
        label="Search applications"
        fieldId="application-search"
        hideLabel
        placeholder="Search applications"
        autoComplete="off"
        value={query}
        setValue={setQuery}
        icon={<FiSearch className="text-(--obs-text-faint)" />}
        className="w-full min-w-0 max-w-md"
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <button
          type="button"
          onClick={onCreate}
          className="flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[rgba(25,181,202,0.45)] bg-[rgba(25,181,202,0.06)] p-6 text-[#19B5CA] transition hover:bg-[rgba(25,181,202,0.12)]"
        >
          <FiPlus size={22} />
          <span className="font-mono text-xs uppercase tracking-[0.16em]">Blank form</span>
        </button>
        {visible.map(form => (
          <FormCard
            key={form.id}
            form={form}
            catalog={catalog}
            onOpen={() => onOpen(form.id)}
            onDuplicate={() => {
              onDuplicate(form.id);
              toast.success("Application copied.");
            }}
            onDelete={() => {
              onDelete(form.id);
              toast.success("Application deleted.");
            }}
          />
        ))}
      </div>

      {needle && visible.length === 0 ? (
        <p className="m-0 text-sm text-(--obs-text-muted)">No applications match that search.</p>
      ) : null}
    </div>
  );
}
