import { RefObject, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { TfiClose } from "react-icons/tfi";

import {
  catalogLabels,
  labelToTeamKey,
  teamKeyToLabel,
} from "src/Sites/Main/Pages/Board/boardTeamConfig";
import type { BoardTeamCatalogEntry } from "src/Sites/Main/Pages/Board/boardTeamTypes";
import { useBoardTeamsCatalog } from "src/Sites/Main/Pages/Board/useBoardTeamsCatalog";

import { ColumnDefinition } from "../Utils/types";
import useEditCard from "../Hooks/useEditCard";
import {
  formatColumnLabel,
  formatCellValue,
  convertUTCToPST,
  convertPSTToUTC,
} from "../../../Utils/functions";
import { FileInput } from "src/Sites/Members/Components/FileInput";
import { Input, TextArea } from "src/Sites/Members/Components/Input";
import Select from "src/Sites/Members/Components/Select";

import EventQRCode from "./EventQRCode";
import {
  EVENT_WORKFLOW_STATUS_LABELS,
  EVENT_WORKFLOW_STATUS_VALUES,
  eventWorkflowStatusFromLabel,
  formatEventWorkflowStatus,
} from "../Utils/eventWorkflow";
import { eventTagOptionsForForm, normalizeEventTag } from "../Utils/eventTags";

function readTeamsFormRecord(raw: unknown): Record<string, string> {
  if (raw === null || raw === undefined) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    out[k] = typeof v === "string" ? v : "";
  }
  return out;
}

function sortTeamEntries(
  entries: [string, string][],
  catalog: BoardTeamCatalogEntry[]
): [string, string][] {
  const order = new Map(catalog.map((t, i) => [t.team_key, i]));
  return [...entries].sort((a, b) => {
    const ia = order.has(a[0]) ? order.get(a[0])! : 1000;
    const ib = order.has(b[0]) ? order.get(b[0])! : 1000;
    if (ia !== ib) return ia - ib;
    return a[0].localeCompare(b[0]);
  });
}

export interface EditCardProps<T> {
  tableName: string;
  columns: ColumnDefinition<T>[];
  selectedRow: T | null;
  reloadRef?: RefObject<{ reload: () => void; clearSelection: () => void } | null>;
  canEdit?: boolean;
  canAdd?: boolean;
}

export default function EditCard<T extends Record<string, unknown>>({
  tableName,
  columns,
  selectedRow,
  reloadRef,
  canEdit = false,
  canAdd = false,
}: EditCardProps<T>) {
  const {
    formData,
    loading,
    isNew,
    handleChange,
    handleFileUpload,
    handleSave,
    handleDelete,
    handleExtendEventEnd,
    handleConfirmWorkflowStatus,
    workflowStatusDirty,
  } = useEditCard({
    tableName,
    columns,
    selectedRow,
    reloadRef,
  });

  const [customTagInput, setCustomTagInput] = useState("");
  useEffect(() => {
    setCustomTagInput("");
  }, [selectedRow]);

  const { catalog, refetch: refetchBoardTeams } = useBoardTeamsCatalog();
  const committeeLabels = useMemo(() => catalogLabels(catalog), [catalog]);
  const committeeStorageKeys = useMemo(() => new Set(catalog.map(t => t.team_key)), [catalog]);

  useEffect(() => {
    if (tableName === "Members" || tableName === "BoardTeams" || tableName === "Applications") {
      void refetchBoardTeams();
    }
  }, [tableName, selectedRow, refetchBoardTeams]);

  const canModify = isNew ? canAdd : canEdit;

  const getColumnLabel = (col: ColumnDefinition<T>) => col.label ?? formatColumnLabel(col.key);

  const renderInput = (col: ColumnDefinition<T>) => {
    const value = formData[col.key];

    if (col.join) {
      return (
        <span className="input input-bordered w-full bg-base-200 cursor-not-allowed">
          {formatCellValue(value, col.type)}
        </span>
      );
    }

    if (col.key === "qr_code" && col.type === "qr_code") {
      const password = String(formData.password ?? "");
      return (
        <div className="flex flex-col items-center justify-center gap-2">
          <EventQRCode password={password} eventName={String(formData.name ?? "")} />
          <span className="text-xs text-(--obs-text-muted)">Click to download</span>
        </div>
      );
    }

    if (col.key === "image" && col.type === "text") {
      const isBlobUrl = value && String(value).startsWith("blob:");
      return (
        <div className="space-y-2">
          {value && (
            <div>
              <img
                src={String(value)}
                alt="Preview"
                className="aspect-video w-full rounded-lg border border-(--obs-border) object-cover"
                onError={e => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
                onLoad={e => {
                  (e.target as HTMLImageElement).style.display = "block";
                }}
              />
              {isBlobUrl ? (
                <p className="text-sm text-success mt-1">File ready for upload</p>
              ) : (
                <p className="text-sm text-gray-400 mt-1 truncate">{String(value)}</p>
              )}
            </div>
          )}
          <FileInput
            key={String(selectedRow?.id || "new")}
            label="Upload image"
            fieldId={`ec-image-${String(col.key)}`}
            hideLabel
            accept="image/*"
            disabled={loading || !canModify}
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) {
                handleFileUpload(col.key, file);
              }
            }}
            className="w-full min-w-0"
          />
        </div>
      );
    }

    switch (col.type) {
      case "boolean":
        return (
          <input
            type="checkbox"
            className="toggle toggle-primary"
            checked={Boolean(value)}
            onChange={e => handleChange(col.key, e.target.checked, col.type)}
            disabled={!canModify}
          />
        );
      case "number":
        return (
          <Input
            label={getColumnLabel(col)}
            fieldId={`ec-${String(col.key)}`}
            hideLabel
            type="number"
            value={
              value === null || value === undefined || value === "" ? "0" : String(value as number)
            }
            setValue={v => handleChange(col.key, v, col.type)}
            disabled={!canModify}
            className="w-full min-w-0"
          />
        );
      case "date": {
        if (col.key === "temp_end" && tableName === "Events") {
          const tempEnd = value as string | null | undefined;

          return (
            <Input
              label={getColumnLabel(col)}
              fieldId={`ec-${String(col.key)}`}
              hideLabel
              type="datetime-local"
              value={tempEnd ? convertUTCToPST(tempEnd) : ""}
              setValue={v => {
                const utcValue = v ? convertPSTToUTC(v) : "";
                handleChange(col.key, utcValue, col.type);
              }}
              placeholder="Not extended"
              disabled={!canModify}
              className="w-full min-w-0 flex-1"
              inputRowClassName="flex-1"
              endAdornment={
                !isNew && formData.id ? (
                  <button
                    type="button"
                    className="btn btn-primary shrink-0"
                    onClick={() => handleExtendEventEnd()}
                    disabled={loading}
                  >
                    {loading ? <span className="loading loading-spinner" /> : "+5 Mins"}
                  </button>
                ) : undefined
              }
            />
          );
        }
        return (
          <Input
            label={getColumnLabel(col)}
            fieldId={`ec-${String(col.key)}`}
            hideLabel
            type="datetime-local"
            value={value ? convertUTCToPST(value as string) : ""}
            setValue={v => {
              const utcValue = v ? convertPSTToUTC(v) : "";
              handleChange(col.key, utcValue, col.type);
            }}
            disabled={!canModify}
            className="w-full min-w-0"
          />
        );
      }
      case "array":
        if (col.key === "tags") {
          const selectedTags = Array.isArray(value) ? (value as string[]) : [];
          const tagOptions = eventTagOptionsForForm(selectedTags);

          const handleTagToggle = (tag: string) => {
            const newTags = selectedTags.includes(tag)
              ? selectedTags.filter(t => t !== tag)
              : [...selectedTags, tag];
            handleChange(col.key, newTags, col.type);
          };

          const addCustomTag = () => {
            const normalized = normalizeEventTag(customTagInput);
            if (!normalized) {
              toast.error("Enter a tag name");
              return;
            }
            const exists = selectedTags.some(t => t.toLowerCase() === normalized.toLowerCase());
            if (exists) {
              toast.error("That tag is already selected");
              return;
            }
            handleChange(col.key, [...selectedTags, normalized], col.type);
            setCustomTagInput("");
          };

          return (
            <div className="space-y-2">
              {tagOptions.map(tag => (
                <label key={tag} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-primary"
                    checked={selectedTags.includes(tag)}
                    onChange={() => handleTagToggle(tag)}
                    disabled={!canModify}
                  />
                  <span>{tag}</span>
                </label>
              ))}
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-end">
                <Input
                  label="Custom tag"
                  fieldId="ec-event-custom-tag"
                  hideLabel
                  type="text"
                  placeholder="Add custom tag…"
                  value={customTagInput}
                  setValue={setCustomTagInput}
                  disabled={!canModify}
                  className="min-w-0 flex-1"
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm shrink-0"
                  onClick={addCustomTag}
                  disabled={!canModify || !customTagInput.trim()}
                >
                  Add tag
                </button>
              </div>
            </div>
          );
        }
        return (
          <TextArea
            label={getColumnLabel(col)}
            fieldId={`ec-${String(col.key)}`}
            hideLabel
            rows={3}
            value={JSON.stringify(value || [], null, 2)}
            setValue={v => handleChange(col.key, v, col.type)}
            placeholder='["item1", "item2"]'
            disabled={!canModify}
            className="w-full min-w-0"
          />
        );
      case "json":
        if (col.key === "teams") {
          const record = readTeamsFormRecord(value);
          const usedKeys = new Set(Object.keys(record));
          const entries = sortTeamEntries(Object.entries(record), catalog);
          const firstFreeLabel = committeeLabels.find(l => !usedKeys.has(labelToTeamKey(l)));
          const canAddMore = firstFreeLabel !== undefined;

          const commit = (next: Record<string, string>) => {
            handleChange(col.key, next, col.type);
          };

          return (
            <div className="space-y-2">
              {entries.length === 0 ? (
                <p className="text-sm text-(--obs-text-muted)">No board teams assigned.</p>
              ) : null}
              {entries.map(([storageKey, role]) => {
                const isKnown = committeeStorageKeys.has(storageKey);
                const labelsForRow = committeeLabels.filter(l => {
                  const k = labelToTeamKey(l);
                  return k === storageKey || !usedKeys.has(k);
                });
                return (
                  <div key={storageKey} className="flex gap-2 items-center">
                    <label
                      className="obs-input-row min-w-32 flex-1"
                      htmlFor={`ec-team-pick-${storageKey}`}
                    >
                      <select
                        id={`ec-team-pick-${storageKey}`}
                        className="obs-select-field"
                        value={storageKey}
                        onChange={e => {
                          const newKey = e.target.value;
                          if (newKey === storageKey) return;
                          if (record[newKey] !== undefined) {
                            toast.error("That team is already listed");
                            return;
                          }
                          const next = { ...record };
                          delete next[storageKey];
                          next[newKey] = role;
                          commit(next);
                        }}
                        disabled={!canModify}
                      >
                        {!isKnown ? (
                          <option value={storageKey}>{teamKeyToLabel(storageKey, catalog)}</option>
                        ) : null}
                        {labelsForRow.map(lbl => {
                          const k = labelToTeamKey(lbl);
                          return (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                    <Input
                      label="Role / title"
                      fieldId={`ec-team-role-${storageKey}`}
                      hideLabel
                      type="text"
                      value={role}
                      placeholder="Role / title"
                      setValue={v => commit({ ...record, [storageKey]: v })}
                      disabled={!canModify}
                      className="min-w-32 flex-1"
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-square shrink-0"
                      aria-label="Remove team"
                      onClick={() => {
                        const next = { ...record };
                        delete next[storageKey];
                        commit(next);
                      }}
                      disabled={!canModify}
                    >
                      <TfiClose />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                className="btn btn-outline btn-sm w-full"
                disabled={!canModify || !canAddMore}
                onClick={() => {
                  if (!firstFreeLabel) {
                    toast.error("All teams are already listed");
                    return;
                  }
                  const k = labelToTeamKey(firstFreeLabel);
                  commit({ ...record, [k]: "" });
                }}
              >
                Add Team
              </button>
              {committeeLabels.length === 0 ? (
                <p className="text-xs text-(--obs-text-muted)">
                  No active committees in BoardTeams. Add one under the BoardTeams admin tab.
                </p>
              ) : null}
            </div>
          );
        }
        return (
          <TextArea
            label={getColumnLabel(col)}
            fieldId={`ec-${String(col.key)}`}
            hideLabel
            rows={3}
            value={JSON.stringify(value || [], null, 2)}
            setValue={v => handleChange(col.key, v, col.type)}
            placeholder='["item1", "item2"]'
            disabled={!canModify}
            className="w-full min-w-0"
          />
        );
      default:
        if (col.key === "admin_level" && col.type === "text") {
          const adminLevelOptions = ["Member", "Board", "Executive"];
          return (
            <Select
              label={getColumnLabel(col)}
              fieldId={`ec-${String(col.key)}`}
              hideLabel
              showPlaceholderOption={false}
              options={adminLevelOptions}
              value={String(value || "")}
              setValue={v => handleChange(col.key, v || null, col.type)}
              disabled={!canModify}
              className="w-full min-w-0"
            />
          );
        }
        if (col.key === "workflow_status" && tableName === "Events") {
          const statusLabels = EVENT_WORKFLOW_STATUS_VALUES.map(
            v => EVENT_WORKFLOW_STATUS_LABELS[v]
          );
          return (
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                <Select
                  label={getColumnLabel(col)}
                  fieldId={`ec-${String(col.key)}`}
                  hideLabel
                  showPlaceholderOption={false}
                  options={statusLabels}
                  value={formatEventWorkflowStatus(value)}
                  setValue={v => {
                    const next = eventWorkflowStatusFromLabel(v) ?? "none";
                    handleChange(col.key, next, col.type);
                  }}
                  disabled={!canModify}
                  className="w-full min-w-0 flex-1"
                />
                {!isNew ? (
                  <button
                    type="button"
                    className="btn btn-primary shrink-0"
                    onClick={() => handleConfirmWorkflowStatus()}
                    disabled={loading || !canModify || !workflowStatusDirty}
                  >
                    {loading ? <span className="loading loading-spinner" /> : "Confirm status"}
                  </button>
                ) : null}
              </div>
              {isNew ? (
                <p className="text-xs text-(--obs-text-muted)">
                  Defaults to None. Change before Create to apply status (emails fire on create when
                  applicable).
                </p>
              ) : workflowStatusDirty ? (
                <p className="text-xs text-(--obs-text-muted)">
                  Status changed — click Confirm status to save
                  {formatEventWorkflowStatus(value).startsWith("Waiting")
                    ? " and send the notification email"
                    : ""}
                  .
                </p>
              ) : (
                <p className="text-xs text-(--obs-text-muted)">
                  Waiting for room/finance email officers. Waiting for marketing emails Marketing
                  and publishes to the public events page. Complete marks ops finished.
                </p>
              )}
            </div>
          );
        }
        if (col.key === "internal_notes" && tableName === "Events") {
          return (
            <div className="flex flex-col gap-1">
              <TextArea
                label={getColumnLabel(col)}
                fieldId={`ec-${String(col.key)}`}
                hideLabel
                rows={4}
                value={String(value ?? "")}
                setValue={v => handleChange(col.key, v, col.type)}
                placeholder="Internal ops notes (Board and Executive only)"
                disabled={!canModify}
                className="w-full min-w-0"
              />
              <p className="text-xs text-(--obs-text-muted)">
                Put the link to the event planning doc here.
              </p>
            </div>
          );
        }
        if (col.key === "description" && col.type === "text" && tableName === "Events") {
          const descValue = String(value || "");
          const charCount = descValue.length;
          const minChars = 100;
          const isValid = charCount >= minChars;

          return (
            <div>
              <TextArea
                label={getColumnLabel(col)}
                fieldId={`ec-${String(col.key)}`}
                hideLabel
                rows={4}
                value={descValue}
                setValue={v => handleChange(col.key, v, col.type)}
                placeholder="Enter description (minimum 100 characters)"
                disabled={!canModify}
                error={!isValid && !!descValue}
                className="w-full min-w-0"
              />
              <div className="label">
                <span className={`label-text-alt ${isValid ? "text-success" : "text-error"}`}>
                  {charCount} / {minChars} characters {isValid ? "✓" : ""}
                </span>
              </div>
            </div>
          );
        }
        if (col.key === "team_key" && tableName === "Applications") {
          const currentKey = String(value ?? "");
          const currentLabel = currentKey ? teamKeyToLabel(currentKey, catalog) : "";
          return (
            <Select
              label={getColumnLabel(col)}
              fieldId={`ec-${String(col.key)}`}
              hideLabel
              required
              showPlaceholderOption
              options={committeeLabels}
              value={committeeLabels.includes(currentLabel) ? currentLabel : ""}
              setValue={label => handleChange(col.key, labelToTeamKey(label), col.type)}
              disabled={!canModify}
              className="w-full min-w-0"
            />
          );
        }
        if (col.key === "team_key" && tableName === "BoardTeams") {
          const label = String(formData.label ?? "");
          const previewKey = labelToTeamKey(label);
          return (
            <div className="flex flex-col gap-1">
              <Input
                label={getColumnLabel(col)}
                fieldId={`ec-${String(col.key)}`}
                hideLabel
                type="text"
                value={String(value ?? "")}
                setValue={v => handleChange(col.key, v, col.type)}
                placeholder={isNew ? previewKey || "AUTO from label" : ""}
                disabled={!canModify || !isNew}
                className="w-full min-w-0"
              />
              <p className="text-xs text-(--obs-text-muted)">
                {isNew
                  ? "Leave blank to auto-generate from Label (e.g. Open Source → OPEN_SOURCE). Do not change after members are assigned."
                  : "Storage key is locked after create so member assignments stay valid."}
              </p>
            </div>
          );
        }
        if (col.key === "description" && col.type === "text" && tableName === "BoardTeams") {
          return (
            <TextArea
              label={getColumnLabel(col)}
              fieldId={`ec-${String(col.key)}`}
              hideLabel
              rows={4}
              value={String(value ?? "")}
              setValue={v => handleChange(col.key, v, col.type)}
              placeholder="Shown under the team name on /board"
              disabled={!canModify}
              className="w-full min-w-0"
            />
          );
        }
        if (
          tableName === "Applications" &&
          col.type === "text" &&
          (col.key === "description" || col.key === "preferred_experience")
        ) {
          return (
            <TextArea
              label={getColumnLabel(col)}
              fieldId={`ec-${String(col.key)}`}
              hideLabel
              rows={4}
              value={String(value ?? "")}
              setValue={v => handleChange(col.key, v, col.type)}
              placeholder={
                col.key === "preferred_experience"
                  ? "Optional: skills or qualities you're looking for"
                  : "What this role is and what the person will do"
              }
              disabled={!canModify}
              className="w-full min-w-0"
            />
          );
        }

        return (
          <Input
            label={getColumnLabel(col)}
            fieldId={`ec-${String(col.key)}`}
            hideLabel
            type="text"
            value={String(value ?? "")}
            setValue={v => handleChange(col.key, v, col.type)}
            disabled={!canModify}
            className="w-full min-w-0"
          />
        );
    }
  };

  return (
    <div className={`obs-panel p-6 font-body ${canModify || "opacity-50"}`}>
      <div className="flex justify-between items-center mb-4 px-2">
        <h3 className="text-fluid-subsection-title">{isNew ? "Add New Row" : "Edit Row"}</h3>
        {selectedRow && (
          <button
            className="btn btn-sm btn-ghost font-body text-xl font-semibold"
            onClick={() => reloadRef?.current?.clearSelection()}
          >
            <TfiClose />
          </button>
        )}
      </div>

      <div className="flex flex-col max-h-[70vh] gap-4">
        <div className="space-y-4 overflow-y-auto rounded-lg border border-(--obs-border) p-4">
          {columns
            .filter(col => col.key !== "id" && col.key !== "created_at" && col.key !== "updated_at")
            .map(col => (
              <div key={String(col.key)} className="form-control flex flex-col gap-2">
                <label className="label">
                  <span className="label-text font-body text-sm font-medium text-(--obs-text-muted)">
                    {getColumnLabel(col)}
                    {col.optional !== true && <span className="ml-1 text-error">*</span>}
                  </span>
                </label>
                {renderInput(col)}
              </div>
            ))}
        </div>

        <div className="flex gap-2">
          <>
            <button
              className="btn btn-primary btn-lg flex-1 font-body"
              onClick={handleSave}
              disabled={loading || !canModify}
            >
              {loading ? (
                <span className="loading loading-spinner loading-sm" />
              ) : isNew ? (
                "Create"
              ) : (
                "Save"
              )}
            </button>
            {!isNew && (
              <button
                className="btn btn-error btn-lg font-body"
                onClick={handleDelete}
                disabled={loading || !canModify}
              >
                {loading ? <span className="loading loading-spinner loading-sm" /> : "Delete"}
              </button>
            )}
          </>
          <button
            className="btn btn-outline btn-lg font-body"
            onClick={() => reloadRef?.current?.clearSelection()}
            disabled={loading}
          >
            {canModify ? "Cancel" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
