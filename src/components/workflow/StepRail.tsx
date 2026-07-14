import { ChevronDown, ChevronRight, GripVertical, LayoutTemplate, Search } from "lucide-react";
import { memo, useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { StepDefinition } from "../../types";

const STEP_GROUPS: Array<{
  id: string;
  title: string;
  kinds: StepDefinition["kind"][];
}> = [
  { id: "io", title: "Input / Output", kinds: ["input", "output"] },
  { id: "image", title: "Image Operations", kinds: ["fill", "delete", "insert", "merge"] },
  { id: "checksum", title: "Checksum / Hash", kinds: ["crc", "sha256", "sha256-bin", "aes-cmac", "hmac-sha256"] },
  { id: "crypto", title: "AES", kinds: ["aes-ctr", "aes-cbc", "aes-ecb"] },
  { id: "security", title: "Security", kinds: ["rsa-sign-pkcs1-v15", "rsa-sign-pss"] },
];

const RAIL_TEMPLATES = ["Boot + App Merge", "Add CRC32", "MDK / IAR Post-build"];

export const StepRail = memo(function StepRail({
  filteredSteps,
  stepFilter,
  setStepFilter,
  dragStateKind,
  onStartStepDrag,
  onInspectStep,
  inspectedStep,
  stepCount,
  edgeCount,
  generatedFileCount,
  isCanvasLocked,
}: {
  filteredSteps: StepDefinition[];
  stepFilter: string;
  setStepFilter: (value: string) => void;
  dragStateKind: string | undefined;
  onStartStepDrag: (event: ReactPointerEvent<HTMLElement>, step: StepDefinition) => void;
  onInspectStep: (kind: string) => void;
  inspectedStep?: StepDefinition;
  stepCount: number;
  edgeCount: number;
  generatedFileCount: number;
  isCanvasLocked: boolean;
}) {
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const groupedSteps = useMemo(() => {
    const stepByKind = new Map(filteredSteps.map((step) => [step.kind, step]));
    return STEP_GROUPS.map((group) => ({
      ...group,
      steps: group.kinds.map((kind) => stepByKind.get(kind)).filter((step): step is StepDefinition => Boolean(step)),
    })).filter((group) => group.steps.length > 0);
  }, [filteredSteps]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  return (
    <aside className="stepRail">
      <div className="brandBlock">
        <strong>tool-firmware-editor</strong>
        <span>workflow studio</span>
      </div>
      <label className="searchBox">
        <span>Steps</span>
        <div className="searchInput">
          <Search size={15} />
          <input
            value={stepFilter}
            onChange={(event) => setStepFilter(event.target.value)}
            placeholder="Filter by name or mode"
          />
        </div>
      </label>
      <div className="stepStats">
        <span>{stepCount} step(s)</span>
        <span>{edgeCount} link(s)</span>
        <span>{generatedFileCount} file(s)</span>
      </div>
      <div className={`stepList${isCanvasLocked ? " isCanvasLocked" : ""}`}>
        {groupedSteps.map((group) => {
          const collapsed = collapsedGroups.has(group.id);
          return (
            <section className="stepGroup" key={group.id}>
              <button className="stepGroupHeader" onClick={() => toggleGroup(group.id)} type="button">
                {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                <span>{group.title}</span>
                <small>{group.steps.length}</small>
              </button>
              {collapsed ? null : (
                <div className="stepGroupBody">
                  {group.steps.map((step) => (
                    <div
                      key={step.kind}
                      className={`stepCard ${dragStateKind === step.kind ? "isDragging" : ""}`}
                      onPointerDown={(event) => {
                        if (isCanvasLocked) return;
                        onStartStepDrag(event, step);
                      }}
                      onMouseEnter={() => onInspectStep(step.kind)}
                    >
                      <div className="stepCardHeader">
                        <div className="stepButtonTitle">
                          <GripVertical size={15} />
                          <span>{step.label}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
        <section className="railTemplates">
          <div className="railTemplatesHeader">
            <LayoutTemplate size={15} />
            <strong>Templates</strong>
          </div>
          {RAIL_TEMPLATES.map((template) => (
            <button className="railTemplateButton" key={template} type="button">
              <span>{template}</span>
            </button>
          ))}
        </section>
        {groupedSteps.length === 0 ? (
          <div className="emptyStepList">
            <strong>No matching steps</strong>
            <span>Try another keyword.</span>
          </div>
        ) : null}
      </div>
      <div className="stepInfoPanel">
        <div className="panelTitle">Step Info</div>
        <div className="stepInfoPanelBody">
          <strong>{inspectedStep?.label ?? "No step selected"}</strong>
          <p>{inspectedStep?.description ?? "Hover a step in the list to inspect what it does."}</p>
        </div>
      </div>
    </aside>
  );
});
