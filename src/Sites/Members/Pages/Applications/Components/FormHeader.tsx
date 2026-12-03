import { Input, TextArea } from "src/Sites/Members/Components/Input";

import type { FormDraft, FormIssues } from "../Utils/types";
import FieldError from "./FieldError";
import FormCardShell from "./FormCardShell";

type FormHeaderProps = {
  form: FormDraft;
  issues: FormIssues;
  showErrors: boolean;
  onChange: (form: FormDraft) => void;
};

export default function FormHeader({ form, issues, showErrors, onChange }: FormHeaderProps) {
  return (
    <FormCardShell id="application-title" accent>
      <div className="flex flex-col gap-2">
        <Input
          label="Title"
          fieldId="application-form-title"
          hideLabel
          required
          maxLength={120}
          placeholder="Untitled form"
          autoComplete="off"
          value={form.title}
          setValue={title => onChange({ ...form, title })}
          error={showErrors && Boolean(issues.title)}
          className="w-full min-w-0 text-2xl"
        />
        <FieldError message={showErrors ? issues.title : undefined} />
      </div>
      <div className="flex flex-col gap-2">
        <TextArea
          label="Description"
          fieldId="application-form-description"
          hideLabel
          required
          rows={3}
          placeholder="Form description"
          value={form.description}
          setValue={description => onChange({ ...form, description })}
          error={showErrors && Boolean(issues.description)}
        />
        <FieldError message={showErrors ? issues.description : undefined} />
      </div>
    </FormCardShell>
  );
}
