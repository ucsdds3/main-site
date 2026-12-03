import { useParams } from "react-router-dom";

import { useBoardTeamsCatalog } from "src/Sites/Main/Pages/Board/useBoardTeamsCatalog";
import { useSiteHandler } from "src/Hooks/useSiteHandler";
import Page from "src/Shared/Page/Page";

import { useApplicationForms } from "./Hooks/useApplicationForms";
import FormBuilder from "./Sections/FormBuilder";
import FormGallery from "./Sections/FormGallery";

export default function Applications() {
  const { formId } = useParams();
  const { navigate } = useSiteHandler();
  const { catalog } = useBoardTeamsCatalog();
  const { forms, updateForm, createBlank, duplicateForm, deleteForm } = useApplicationForms();
  const form = formId ? forms.find(item => item.id === formId) : undefined;

  const openGallery = () => navigate({ pathname: "/admin/applications" });

  return (
    <Page>
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-8 px-8 py-8 font-body">
        {formId && !form ? (
          <div className="flex flex-col gap-4">
            <h1 className="m-0 text-fluid-page-hero">Applications</h1>
            <div className="flex flex-col gap-2">
              <p className="m-0 max-w-xl text-sm leading-6 text-(--obs-text-muted)">
                That form is not in this browser tab.
              </p>
              <button type="button" onClick={openGallery} className="obs-link self-start">
                Back to Applications
              </button>
            </div>
          </div>
        ) : form ? (
          <FormBuilder
            key={form.id}
            form={form}
            catalog={catalog}
            onChange={updateForm}
            onBack={openGallery}
          />
        ) : (
          <FormGallery
            forms={forms}
            catalog={catalog}
            onOpen={id => navigate({ pathname: `/admin/applications/${id}` })}
            onCreate={() => {
              const created = createBlank();
              navigate({ pathname: `/admin/applications/${created.id}` });
            }}
            onDuplicate={duplicateForm}
            onDelete={deleteForm}
          />
        )}
      </div>
    </Page>
  );
}
