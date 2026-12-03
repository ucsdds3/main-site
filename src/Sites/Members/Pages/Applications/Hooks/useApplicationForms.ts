import { useEffect, useState } from "react";

import { blankForm, duplicateDraft, readStoredForms, writeStoredForms } from "../Utils/draft";
import type { FormDraft } from "../Utils/types";

/** Browser-tab store for the form builder. Nothing here is written to Supabase. */
export function useApplicationForms() {
  const [forms, setForms] = useState<FormDraft[]>(readStoredForms);

  useEffect(() => {
    writeStoredForms(forms);
  }, [forms]);

  const updateForm = (form: FormDraft) => {
    setForms(current =>
      current.map(item => (item.id === form.id ? { ...form, updatedAt: Date.now() } : item))
    );
  };

  const createBlank = () => {
    const form = blankForm();
    setForms(current => [form, ...current]);
    return form;
  };

  const duplicateForm = (id: string) => {
    const source = forms.find(item => item.id === id);
    if (!source) return null;
    const copy = duplicateDraft(source);
    setForms(current => [copy, ...current]);
    return copy;
  };

  const deleteForm = (id: string) => {
    setForms(current => current.filter(item => item.id !== id));
  };

  return { forms, updateForm, createBlank, duplicateForm, deleteForm };
}
