import { teamKeyToLabel } from "src/Sites/Main/Pages/Board/boardTeamConfig";
import type { BoardTeamCatalogEntry } from "src/Sites/Main/Pages/Board/boardTeamTypes";
import { Input, TextArea } from "src/Sites/Members/Components/Input";
import Select from "src/Sites/Members/Components/Select";
import { nearbyQuarterOptions } from "src/Sites/Members/Pages/Admin/Utils/fundraising";

import type { FormDraft, FormIssues } from "../Utils/types";
import FieldError from "./FieldError";
import FormCardShell from "./FormCardShell";
import Switch from "./Switch";

const NO_CYCLE = "No cycle";

type FormSettingsProps = {
  form: FormDraft;
  catalog: BoardTeamCatalogEntry[];
  issues: FormIssues;
  showErrors: boolean;
  onChange: (form: FormDraft) => void;
};

export default function FormSettings({
  form,
  catalog,
  issues,
  showErrors,
  onChange,
}: FormSettingsProps) {
  const quarters = nearbyQuarterOptions();
  const teams =
    !form.teamKey || catalog.some(team => team.team_key === form.teamKey)
      ? catalog
      : [
          {
            team_key: form.teamKey,
            label: teamKeyToLabel(form.teamKey, catalog),
            description: "",
            sort_order: 0,
          },
          ...catalog,
        ];
  const cycleLabel = form.cycle
    ? (quarters.find(quarter => quarter.key === form.cycle)?.label ?? form.cycle)
    : NO_CYCLE;
  const cycleOptions = [
    NO_CYCLE,
    ...quarters.map(quarter => quarter.label),
    ...(form.cycle && !quarters.some(quarter => quarter.key === form.cycle) ? [form.cycle] : []),
  ];

  return (
    <FormCardShell id="application-settings">
      <div className="flex flex-col gap-4">
        <h2 className="m-0 text-lg text-(--obs-text-primary)">Application details</h2>
        <p className="m-0 text-sm leading-6 text-(--obs-text-muted)">
          Team, dates, and contact info sit with the form. The questions below are what an applicant
          fills out.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Select
            label="Team"
            fieldId="application-team"
            required
            className="w-full min-w-0"
            options={teams.map(team => team.label)}
            value={teams.find(team => team.team_key === form.teamKey)?.label ?? ""}
            error={showErrors && Boolean(issues.teamKey)}
            setValue={label => {
              const team = teams.find(item => item.label === label);
              if (team) onChange({ ...form, teamKey: team.team_key });
            }}
          />
          <FieldError message={showErrors ? issues.teamKey : undefined} />
        </div>
        <div className="flex flex-col gap-2">
          <Select
            label="Quarter"
            fieldId="application-cycle"
            showPlaceholderOption={false}
            className="w-full min-w-0"
            options={cycleOptions}
            value={cycleLabel}
            error={showErrors && Boolean(issues.cycle)}
            setValue={label => {
              if (label === NO_CYCLE) {
                onChange({ ...form, cycle: "" });
                return;
              }
              const quarter = quarters.find(item => item.label === label);
              onChange({ ...form, cycle: quarter?.key ?? label });
            }}
          />
          <FieldError message={showErrors ? issues.cycle : undefined} />
        </div>
        <div className="flex flex-col gap-2">
          <Input
            label="Opens"
            fieldId="application-opens"
            required
            type="datetime-local"
            className="w-full min-w-0"
            value={form.opensAt}
            setValue={opensAt => onChange({ ...form, opensAt })}
            error={showErrors && Boolean(issues.opensAt)}
            style={{ colorScheme: "dark" }}
          />
          <FieldError message={showErrors ? issues.opensAt : undefined} />
        </div>
        <div className="flex flex-col gap-2">
          <Input
            label="Due"
            fieldId="application-due"
            required
            type="datetime-local"
            className="w-full min-w-0"
            value={form.dueAt}
            setValue={dueAt => onChange({ ...form, dueAt })}
            error={showErrors && Boolean(issues.dueAt)}
            style={{ colorScheme: "dark" }}
          />
          <FieldError message={showErrors ? issues.dueAt : undefined} />
        </div>
        <div className="flex flex-col gap-2 md:col-span-2">
          <Input
            label="Contact emails"
            fieldId="application-emails"
            required
            className="w-full min-w-0"
            placeholder="software@ds3atucsd.com"
            autoComplete="off"
            value={form.posterEmails}
            setValue={posterEmails => onChange({ ...form, posterEmails })}
            error={showErrors && Boolean(issues.posterEmails)}
          />
          <FieldError message={showErrors ? issues.posterEmails : undefined} />
        </div>
        <div className="flex flex-col gap-2 md:col-span-2">
          <TextArea
            label="Preferred experience"
            fieldId="application-experience"
            rows={2}
            placeholder="Optional. Shown to applicants above the questions."
            value={form.preferredExperience}
            setValue={preferredExperience => onChange({ ...form, preferredExperience })}
          />
        </div>
      </div>
      <Switch
        id="application-resume"
        label="Require a resume link"
        checked={form.requiresResume}
        onChange={requiresResume => onChange({ ...form, requiresResume })}
      />
    </FormCardShell>
  );
}
