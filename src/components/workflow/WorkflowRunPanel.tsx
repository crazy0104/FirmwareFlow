import type {
  RuntimeFileBinding,
  WorkflowExecutionResult,
} from "../../types";

type WorkflowRunPanelProps = {
  inputs: RuntimeFileBinding[];
  outputs: RuntimeFileBinding[];
  paths: Record<string, string>;
  executablePath: string;
  executableIsCurrent: boolean;
  isBusy: boolean;
  result: WorkflowExecutionResult | null;
  onPathChange: (nodeId: string, path: string) => void;
  onBrowseInput: (binding: RuntimeFileBinding) => void;
  onBrowseOutput: (binding: RuntimeFileBinding) => void;
  onBuildAndRun: () => void;
  onRun: () => void;
};

function formatBytes(size: number | null): string {
  if (size === null) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MiB`;
}

export function WorkflowRunPanel({
  inputs,
  outputs,
  paths,
  executablePath,
  executableIsCurrent,
  isBusy,
  result,
  onPathChange,
  onBrowseInput,
  onBrowseOutput,
  onBuildAndRun,
  onRun,
}: WorkflowRunPanelProps) {
  const bindings = [...inputs, ...outputs];
  const pathsReady = bindings.length > 0 && bindings.every((binding) => paths[binding.nodeId]?.trim());
  const canRun = pathsReady && executablePath.length > 0 && executableIsCurrent && !isBusy;

  if (inputs.length === 0 || outputs.length === 0) {
    return (
      <span className="mutedText">
        Add at least one Input step and one CLI Output step before running this workflow.
      </span>
    );
  }

  return (
    <div className="workflowRunPanel">
      <div className="runtimeBindingGrid">
        {inputs.map((binding) => (
          <label className="runtimeBindingRow" key={binding.nodeId}>
            <span>
              Input {binding.order}: {binding.label}
            </span>
            <input
              value={paths[binding.nodeId] ?? ""}
              onChange={(event) => onPathChange(binding.nodeId, event.target.value)}
              placeholder={binding.example || "Select an input firmware file"}
              spellCheck={false}
            />
            <button type="button" onClick={() => onBrowseInput(binding)} disabled={isBusy}>
              Browse
            </button>
          </label>
        ))}
        {outputs.map((binding) => (
          <label className="runtimeBindingRow" key={binding.nodeId}>
            <span>
              Output {binding.order}: {binding.label}
            </span>
            <input
              value={paths[binding.nodeId] ?? ""}
              onChange={(event) => onPathChange(binding.nodeId, event.target.value)}
              placeholder={binding.example || "Choose where to save the output file"}
              spellCheck={false}
            />
            <button type="button" onClick={() => onBrowseOutput(binding)} disabled={isBusy}>
              Save As
            </button>
          </label>
        ))}
      </div>

      <div className="runtimeActionBar">
        <button type="button" className="primaryButton" onClick={onBuildAndRun} disabled={!pathsReady || isBusy}>
          Build &amp; Run
        </button>
        <button type="button" onClick={onRun} disabled={!canRun}>
          Run
        </button>
        <span className="mutedText">
          {executablePath
            ? executableIsCurrent
              ? `Executable: ${executablePath}`
              : "The workflow changed after the last build. Use Build & Run to refresh the executable."
            : "No executable has been built for this workflow yet."}
        </span>
      </div>

      {result ? (
        <div className="runtimeResult">
          <code>{result.command}</code>
          <code className={result.success ? "runtimeSuccess" : "warningCode"}>
            Exit code: {result.exit_code ?? "unavailable"} · {result.success ? "completed" : "failed"}
          </code>
          {result.stdout.trim() ? <pre>{result.stdout}</pre> : null}
          {result.stderr.trim() ? <pre className="runtimeStderr">{result.stderr}</pre> : null}
          {result.outputs.map((output) => (
            <code key={output.node_id} className={output.exists ? "runtimeSuccess" : "warningCode"}>
              {output.label}: {output.path} {output.exists ? `(${formatBytes(output.size_bytes)})` : "(not created)"}
            </code>
          ))}
        </div>
      ) : null}
    </div>
  );
}
