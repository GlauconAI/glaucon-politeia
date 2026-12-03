import type { ObservatoryProjectVersionRow } from "@/lib/observatory/repository";
import { PROJECT_VERSION_STATUS_LABELS } from "@/lib/observatory/project-versions";

type ProjectVersionPickerProps = {
  id: string;
  versions: ObservatoryProjectVersionRow[];
  projectKey: string;
  value: string;
  onChange: (value: string) => void;
  name?: string;
  required?: boolean;
  allowAll?: boolean;
  label?: string;
};

export function ProjectVersionPicker({
  id,
  versions,
  projectKey,
  value,
  onChange,
  name = "projectVersionId",
  required = false,
  allowAll = false,
  label = "Project Version",
}: ProjectVersionPickerProps) {
  const closedBindingStatuses = new Set(["released", "archived", "cancelled"]);
  const available = versions.filter(
    (version) => version.project_key === projectKey && (allowAll || !closedBindingStatuses.has(version.status)),
  );
  const selectedAvailable = available.some((version) => version.id === value);
  return (
    <label className="observatory-field work-tracker-version-picker" htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        name={name}
        value={value}
        required={required}
        disabled={!projectKey || projectKey === "all"}
        onChange={(event) => onChange(event.target.value)}
      >
        {allowAll ? (
          <option value="all">全部版本</option>
        ) : (
          <option value="">{projectKey && projectKey !== "all" ? "Choose a version" : "Choose a Project first"}</option>
        )}
        {value && value !== "all" && !selectedAvailable ? (
          <option value={value}>Current version</option>
        ) : null}
        {available.map((version) => (
          <option key={version.id} value={version.id}>
            {version.is_backlog ? "待规划" : version.semver ?? version.version_label} · {PROJECT_VERSION_STATUS_LABELS[version.status]}{version.is_release_target ? " · Release target" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
