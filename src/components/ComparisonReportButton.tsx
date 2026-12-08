"use client";

import { useState } from "react";
import { FileText, Loader2, Download, AlertCircle, RefreshCw, Settings2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/tabs";
import { canExportAdvanced, PLAN_GATE_COPY } from "@/utils/plan";
import {
  useComparisonReportStatus,
  useTriggerComparisonReport,
} from "@/hooks/useReportGeneration";
import { useReportSettings } from "@/hooks/useReportSettings";
import { useUserProfile } from "@/hooks/useUserProfile";
import type { CoverInfo, FirstPageType, LastPageType, ReportTemplate } from "@/types/report";
import PageModelSelector from "./report/PageModelSelector";
import CoverInfoFields from "./report/CoverInfoFields";
import api from "@/utils/api";

interface Props {
  datasetId: string;
  comparisonName: string;
}

const FORMAT_ITEMS: { value: ReportTemplate; label: string }[] = [
  { value: "latex", label: "Classic report" },
  { value: "editorial", label: "OmicSkin editorial" },
];

const FORMAT_HELP: Record<ReportTemplate, string> = {
  latex: "The branded scientific report: quality control, differential expression and enrichment.",
  editorial:
    "Transcriptomic evidence review built on the CosmOmics nova: pathway evidence by claim, " +
    "with one OmicSkin score per claim, the pathways and genes behind it, then the scientific results.",
};

/**
 * Why the report could not be started, as the server says it (a 409 lists what to fill in before
 * an OmicSkin dossier can be exported), else a generic line. Without it the button did nothing
 * visible on a refusal.
 */
export function reportTriggerErrorText(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } } | null)?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (detail && typeof detail === "object" && "message" in detail) return String((detail as { message: unknown }).message);
  return "The report could not be started. Try again in a moment.";
}

export default function ComparisonReportButton({ datasetId, comparisonName }: Props) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [conclusion, setConclusion] = useState("");
  const [materialsMethods, setMaterialsMethods] = useState("");
  const [firstPageType, setFirstPageType] = useState<FirstPageType>("detailed");
  const [lastPageType, setLastPageType] = useState<LastPageType>("color");
  const [cover, setCover] = useState<CoverInfo>({});
  const [template, setTemplate] = useState<ReportTemplate>("latex");
  const [showFormatModal, setShowFormatModal] = useState(false);

  const { data: profile } = useUserProfile();
  const hasModule = profile?.has_report_customization === true;
  // The OmicSkin editorial format reads the CosmOmics nova: cosmetics add-on only.
  const hasCosmetics = profile?.has_cosmetics_module === true;
  const canExport = canExportAdvanced(profile);

  // Defaults pre-fill the editor (only fetched when the module is unlocked).
  const { data: settings } = useReportSettings(hasModule);

  const trigger = useTriggerComparisonReport(datasetId, comparisonName);
  const { data: job } = useComparisonReportStatus(datasetId, comparisonName, true);

  const isDone = job?.status === "DONE";
  const isFailed = job?.status === "FAILED";
  const isRunning = job?.status === "PENDING" || job?.status === "RUNNING";

  const openCustomizeModal = () => {
    setConclusion(settings?.default_conclusion ?? "");
    setMaterialsMethods(settings?.default_materials_methods ?? "");
    setFirstPageType(settings?.first_page_type ?? "detailed");
    setLastPageType(settings?.last_page_type ?? "color");
    setCover(settings?.cover_info ?? {});
    setTemplate(job?.template ?? "latex");
    setShowModal(true);
  };

  const handleGenerate = () => {
    if (hasModule) {
      openCustomizeModal();
    } else if (hasCosmetics) {
      setTemplate(job?.template ?? "latex");
      setShowFormatModal(true);
    } else {
      trigger.mutate();
    }
  };

  const handleGenerateWithCustomization = () => {
    trigger.mutate({
      payload: {
        conclusion: conclusion || undefined,
        materials_methods: materialsMethods || undefined,
        first_page_type: firstPageType,
        last_page_type: lastPageType,
        cover_info: cover,
      },
      template: hasCosmetics ? template : undefined,
    });
    setShowModal(false);
  };

  const handleGenerateFormat = () => {
    trigger.mutate({ template });
    setShowFormatModal(false);
  };

  const formatSelector = (
    <div className="mb-6">
      <h3 className="mb-2 text-body-sm font-semibold" style={{ color: "var(--text-primary)" }}>
        Report format
      </h3>
      <SegmentedControl<ReportTemplate>
        items={FORMAT_ITEMS}
        value={template}
        onValueChange={setTemplate}
        label="Report format"
        stretch
      />
      <p className="mt-2 text-caption" style={{ color: "var(--text-muted)" }}>
        {FORMAT_HELP[template]}
      </p>
    </div>
  );
  const isEditorial = hasCosmetics && template === "editorial";
  const downloadLabel = job?.template === "editorial" ? "Download OmicSkin Report" : "Download Report";

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const res = await api.get(`/datasets/${datasetId}/report/download`, {
        // _ts busts any HTTP cache so a freshly regenerated PDF is always fetched.
        params: {
          comparison_name: comparisonName,
          ...(job?.template ? { template: job.template } : {}),
          _ts: Date.now(),
        },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `report_${comparisonName}_${job?.template ?? "latex"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      alert("Download failed. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-2">
        {renderButton()}
        {trigger.isError && (
          <span role="alert" className="flex max-w-md items-start gap-1 text-caption text-danger-ink">
            <AlertCircle className="mt-1 h-3 w-3 shrink-0" />
            {reportTriggerErrorText(trigger.error)}
          </span>
        )}
      </span>
      {showFormatModal && (
        <Dialog
          open
          onClose={() => setShowFormatModal(false)}
          title="Generate report"
          footer={
            <>
              <Button variant="outline" onClick={() => setShowFormatModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleGenerateFormat}>
                <FileText className="h-4 w-4" aria-hidden /> Generate
              </Button>
            </>
          }
        >
          {formatSelector}
        </Dialog>
      )}
      {showModal && (
        <Dialog
          open
          onClose={() => setShowModal(false)}
          title="Customize report"
          size="lg"
          footer={
            <>
              <Button variant="outline" onClick={() => setShowModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleGenerateWithCustomization}>
                <FileText className="h-4 w-4" aria-hidden /> Generate
              </Button>
            </>
          }
        >
            <p className="mb-4 text-caption" style={{ color: "var(--text-muted)" }}>
              Your saved logo and colours are applied automatically. Page models, project
              information, Material &amp; Methods and conclusion are pre-filled from your
              defaults and can be overridden for this report.
            </p>

            {hasCosmetics && formatSelector}

            {!isEditorial && (
            <>
            <h3 className="mb-2 text-body-sm font-semibold" style={{ color: "var(--text-primary)" }}>Page layout</h3>
            <div className="mb-6">
              <PageModelSelector
                firstPageType={firstPageType}
                lastPageType={lastPageType}
                onChange={(patch) => {
                  if (patch.first_page_type) setFirstPageType(patch.first_page_type);
                  if (patch.last_page_type) setLastPageType(patch.last_page_type);
                }}
                primaryColor={settings?.primary_color}
                secondaryColor={settings?.secondary_color}
              />
            </div>
            </>
            )}

            <h3 className="mb-2 text-body-sm font-semibold" style={{ color: "var(--text-primary)" }}>Project information</h3>
            <div className="mb-6">
              <CoverInfoFields value={cover} onChange={setCover} />
            </div>

            {isEditorial ? (
              <p className="text-caption" style={{ color: "var(--text-muted)" }}>
                The editorial report uses the project information above (study reference,
                sponsor, sign-off). &ldquo;Checked by&rdquo; is printed as the report&apos;s sign-off only; it
                does not mark AI-generated texts as reviewed. Material &amp; Methods and conclusion
                apply to the classic report only.
              </p>
            ) : (
            <>
            <label htmlFor="report-materials-methods" className="mb-1 block text-body-sm font-medium" style={{ color: "var(--text-secondary)" }}>
              Material &amp; Methods
            </label>
            <textarea
              id="report-materials-methods"
              value={materialsMethods}
              onChange={(e) => setMaterialsMethods(e.target.value)}
              rows={6}
              placeholder="Leave empty to use the default Material & Methods section."
              className="mb-4 w-full rounded-control p-3 text-body-sm"
              style={{ border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)" }}
            />

            <label htmlFor="report-conclusion" className="mb-1 block text-body-sm font-medium" style={{ color: "var(--text-secondary)" }}>
              Conclusion
            </label>
            <textarea
              id="report-conclusion"
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value)}
              rows={4}
              placeholder="Optional conclusion section."
              className="w-full rounded-control p-3 text-body-sm"
              style={{ border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)" }}
            />
            </>
            )}

        </Dialog>
      )}
    </>
  );

  function renderButton() {
    // PDF generation is TEAM/ON_PREMISE (grid: advanced_export). A report already
    // produced stays downloadable — the backend gates the triggers only, so a
    // plan change must not hide work that was already done. Only Regenerate and
    // the initial Generate disappear.
    if (!canExport) {
      if (isDone) {
        return (
          <button
            onClick={handleDownload}
            disabled={isDownloading}
            className="inline-flex items-center gap-2 rounded-control bg-success px-4 py-2
 text-body-sm font-medium text-on-accent transition-colors hover:bg-success-hover
 disabled:opacity-50"
          >
            {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {isDownloading ? "Downloading…" : downloadLabel}
          </button>
        );
      }
      return (
        <button
          type="button"
          disabled
          title={PLAN_GATE_COPY.pdfReport}
          className="inline-flex cursor-not-allowed items-center gap-2 rounded-control
 bg-accent px-4 py-2 text-body-sm font-medium text-on-accent opacity-50"
        >
          <Lock className="h-4 w-4" />
          Generate Report
        </button>
      );
    }

    if (isDone) {
      return (
        <div className="inline-flex items-center gap-2">
          <button
            onClick={handleDownload}
            disabled={isDownloading}
            className="inline-flex items-center gap-2 rounded-control bg-success px-4 py-2
 text-body-sm font-medium text-on-accent transition-colors hover:bg-success-hover
 disabled:opacity-50"
          >
            {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {isDownloading ? "Downloading…" : downloadLabel}
          </button>
          <button
            onClick={handleGenerate}
            disabled={trigger.isPending}
            title="Regenerate with the latest branding and content"
            className="inline-flex items-center gap-2 rounded-control border px-3 py-2
 text-body-sm font-medium transition-colors hover:bg-hover disabled:opacity-50"
            style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
          >
            {trigger.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Regenerate
          </button>
        </div>
      );
    }

    if (isFailed) {
      return (
        <div className="inline-flex items-center gap-2">
          <button
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 rounded-control bg-danger-soft px-4 py-2
 text-body-sm font-medium text-danger-ink transition-colors hover:bg-danger/20"
          >
            <RefreshCw className="h-4 w-4" />
            Retry Report
          </button>
          {job?.error_message && (
            <span className="flex items-center gap-1 text-caption text-danger-ink">
              <AlertCircle className="h-3 w-3" />
              {job.error_message}
            </span>
          )}
        </div>
      );
    }

    if (isRunning) {
      return (
        <button
          disabled
          className="inline-flex cursor-not-allowed items-center gap-2 rounded-control
 bg-accent-soft px-4 py-2 text-body-sm font-medium text-accent-ink"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          Generating Report…
        </button>
      );
    }

    return (
      <button
        onClick={handleGenerate}
        disabled={trigger.isPending}
        className="inline-flex items-center gap-2 rounded-control bg-accent px-4 py-2
 text-body-sm font-medium text-on-accent transition-colors hover:bg-accent-hover
 disabled:opacity-50"
      >
        {trigger.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : hasModule ? (
          <Settings2 className="h-4 w-4" />
        ) : (
          <FileText className="h-4 w-4" />
        )}
        {hasModule ? "Customize & Generate" : "Generate Report"}
      </button>
    );
  }
}
