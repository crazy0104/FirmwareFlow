import { useI18n } from "../../i18n";

export function PathScroller({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  const displayValue = value || t("notSelected");
  return (
    <div className="workflowMeta pathMeta">
      <span className="workflowMetaLabel">{label}</span>
      <div className="pathScroller">
        <input className="pathScrollerInput" readOnly value={displayValue} title={displayValue} />
      </div>
    </div>
  );
}
