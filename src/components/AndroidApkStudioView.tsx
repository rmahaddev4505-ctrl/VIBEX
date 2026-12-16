import React, { useMemo, useState } from 'react';
import {
  Download,
  Copy,
  Check,
  Smartphone,
  ShieldCheck,
  FileCode2,
  Cpu,
  BookOpen,
  Layers,
  FileJson,
} from 'lucide-react';
import {
  ANDROID_MODEL_CATALOG,
  buildAndroidProjectZip,
  generateAndroidProjectFiles,
  type AndroidBuildConfig,
} from '../lib/androidProjectGenerator';

interface AndroidApkStudioViewProps {
  config: AndroidBuildConfig;
  onUpdateConfig: (patch: Partial<AndroidBuildConfig>) => void;
}

export const AndroidApkStudioView: React.FC<AndroidApkStudioViewProps> = ({
  config,
  onUpdateConfig,
}) => {
  const files = useMemo(() => generateAndroidProjectFiles(config), [config]);
  const [selectedPath, setSelectedPath] = useState<string>(
    files.find((f) => f.path.endsWith('ModelRegistry.kt'))?.path ?? files[0].path
  );
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const selectedBase = selectedPath.split('/').pop() ?? '';
  const activeFile =
    files.find((f) => f.path === selectedPath) ??
    (selectedBase ? files.find((f) => f.path.endsWith(`/${selectedBase}`)) : undefined) ??
    files[0];

  const handleToggleModel = (modelId: string) => {
    const exists = config.selectedModelIds.includes(modelId);
    if (exists && config.selectedModelIds.length <= 1) return; // keep at least 1 model
    const next = exists
      ? config.selectedModelIds.filter((id) => id !== modelId)
      : [...config.selectedModelIds, modelId];
    onUpdateConfig({ selectedModelIds: next });
  };

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      window.setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleDownloadZip = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const blob = await buildAndroidProjectZip(config);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(config.appName || 'Vibex').replace(/\s+/g, '-')}-Android-APK-Project.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExportStatus(
        `Exported ${files.length} Android project files (100% Free Gemma 4 E4B + Phi-4-mini Reasoning, vibex-local-api.json, Room + SQLCipher). Unzip and run ./build_apk.sh to compile a compact ~18–24 MB arm64-v8a Vibex.apk.`
      );
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Failed to build ZIP bundle.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadApiManifest = () => {
    const manifestFile = files.find((f) => f.path === 'vibex-local-api.json');
    if (!manifestFile) return;
    const blob = new Blob([manifestFile.content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vibex-local-api.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setExportStatus(
      'Downloaded vibex-local-api.json — 100% free local model, QALR/VCAR/Quantum routing, and LiteRT-LM endpoint manifest.'
    );
  };

  return (
    <div
      data-testid="android-apk-view"
      className="vb-simple-black h-full overflow-y-auto bg-[var(--vb-bg)] px-4 py-6 pb-14 text-[var(--vb-text)] transition-colors duration-200 lg:px-8"
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--vb-border-subtle)] pb-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/aistudio/vibex_grok_3d_redesigned_v_d3da4192.jpeg"
              alt="Vibex Android app icon"
              className="h-11 w-11 shrink-0 rounded-2xl border border-[var(--vb-border)] object-cover"
            />
            <div>
              <p className="font-mono text-xs text-[var(--vb-accent-text)]">
                100% Free Mobile AI · Gemma 4 E4B + Phi-4-mini Reasoning · Compact ~18–24 MB APK
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--vb-text)]">
                Android APK Project Studio
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="download-api-manifest-btn"
              onClick={handleDownloadApiManifest}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--vb-text)] transition-colors hover:border-[var(--vb-accent)] hover:bg-[var(--vb-elevated)]"
            >
              <FileJson className="h-4 w-4 text-[var(--vb-accent-text)]" />
              <span>Download API File (.json)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isExporting}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--vb-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{isExporting ? 'Bundling Project...' : 'Download APK Project (.zip)'}</span>
            </button>
          </div>
        </div>

        {exportStatus && (
          <div
            role="status"
            data-testid="apk-export-status"
            className="flex items-start gap-2.5 rounded-2xl border border-[var(--vb-accent)]/40 bg-[var(--vb-accent-soft)] px-4 py-3 text-xs text-[var(--vb-accent-text)]"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
            <span>{exportStatus}</span>
          </div>
        )}

        {/* 8 GB RAM Multi-Model & Encrypted RAG Strip */}
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4 md:grid-cols-3">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
            <div>
              <div className="text-xs font-semibold text-[var(--vb-text)]">
                Compact ~18–24 MB Mobile APK
              </div>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--vb-muted)]">
                R8 shrink + arm64-v8a · 1 resident model (~2.3 GB) · RAM guard ≥ {config.minFreeRamMb} MB
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
            <div>
              <div className="text-xs font-semibold text-[var(--vb-text)]">
                On-Device Encrypted RAG
              </div>
              <p className="mt-1 text-[11px] text-[var(--vb-muted)]">
                Room v2 + SQLCipher + AES-256-GCM chunks for QALR, VCAR &amp; Quantum top-{config.ragTopK}{' '}
                retrieval.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
            <div>
              <div className="text-xs font-semibold text-[var(--vb-text)]">
                100% Free Local API &amp; Weights
              </div>
              <p className="mt-1 text-[11px] text-[var(--vb-muted)]">
                Includes vibex-local-api.json, Gemma 4 E4B, Phi-4-mini Reasoning, BiometricPrompt &amp; FLAG_SECURE.
              </p>
            </div>
          </div>
        </div>

        {/* Config + Live Source Preview */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Build Configuration */}
          <section className="space-y-4 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4 lg:col-span-4">
            <h2 className="font-display text-sm font-semibold text-[var(--vb-text)]">
              APK Build Parameters
            </h2>

            <div className="space-y-3">
              <div>
                <label htmlFor="apk-package-name" className="mb-1 block text-xs text-[var(--vb-muted)]">
                  Application Package ID
                </label>
                <input
                  id="apk-package-name"
                  type="text"
                  value={config.packageName}
                  onChange={(e) => onUpdateConfig({ packageName: e.target.value })}
                  className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                />
              </div>

              <div>
                <label htmlFor="apk-model-file" className="mb-1 block text-xs text-[var(--vb-muted)]">
                  Default Model Filename (.litertlm)
                </label>
                <input
                  id="apk-model-file"
                  type="text"
                  value={config.targetModelFile}
                  onChange={(e) => onUpdateConfig({ targetModelFile: e.target.value })}
                  className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                />
              </div>

              <div>
                <label htmlFor="apk-watermark" className="mb-1 block text-xs text-[var(--vb-muted)]">
                  Bottom-Right Interface Watermark
                </label>
                <input
                  id="apk-watermark"
                  type="text"
                  value={config.watermarkText}
                  onChange={(e) => onUpdateConfig({ watermarkText: e.target.value })}
                  className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                />
              </div>

              <div>
                <label htmlFor="apk-sha256" className="mb-1 block text-xs text-[var(--vb-muted)]">
                  Pinned Model SHA-256 (Optional)
                </label>
                <input
                  id="apk-sha256"
                  type="text"
                  value={config.expectedSha256}
                  onChange={(e) => onUpdateConfig({ expectedSha256: e.target.value })}
                  placeholder="Leave blank or pin from Library"
                  className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
                />
              </div>
            </div>

            {/* Multi-Model LiteRT-LM Router */}
            <div className="space-y-2.5 border-t border-[var(--vb-border-subtle)] pt-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--vb-text)]">
                  <Layers className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                  <span>Multi-Model LiteRT-LM Roster</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Enable Multi-Model Router"
                  checked={config.enableMultiModel}
                  onChange={(e) => onUpdateConfig({ enableMultiModel: e.target.checked })}
                  className="h-4 w-4 accent-[var(--vb-accent)]"
                />
              </div>

              <div className="space-y-1.5">
                {ANDROID_MODEL_CATALOG.map((model) => {
                  const checked = config.selectedModelIds.includes(model.id);
                  return (
                    <label
                      key={model.id}
                      className="flex cursor-pointer items-start justify-between gap-2 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-2 text-xs transition-colors hover:bg-[var(--vb-elevated)]/60"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-[var(--vb-text)]">
                          {model.label}
                        </div>
                        <div className="text-[10px] text-[var(--vb-muted)]">
                          {model.specialty} · {model.ramFootprintGb} GB
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleModel(model.id)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--vb-accent)]"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label htmlFor="apk-min-ram" className="mb-1 block text-[11px] text-[var(--vb-muted)]">
                    Min Free RAM (MB)
                  </label>
                  <input
                    id="apk-min-ram"
                    type="number"
                    min={1200}
                    max={6000}
                    step={100}
                    value={config.minFreeRamMb}
                    onChange={(e) =>
                      onUpdateConfig({ minFreeRamMb: Math.max(1200, Number(e.target.value) || 2800) })
                    }
                    className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-2.5 py-1.5 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="apk-rag-topk" className="mb-1 block text-[11px] text-[var(--vb-muted)]">
                    RAG Top-K Chunks
                  </label>
                  <input
                    id="apk-rag-topk"
                    type="number"
                    min={1}
                    max={8}
                    value={config.ragTopK}
                    onChange={(e) =>
                      onUpdateConfig({ ragTopK: Math.max(1, Math.min(8, Number(e.target.value) || 3)) })
                    }
                    className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-2.5 py-1.5 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[var(--vb-border-subtle)] pt-3">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[var(--vb-text)]/90">
                <span>Encrypted On-Device RAG (SQLCipher)</span>
                <input
                  type="checkbox"
                  checked={config.enableLocalRag}
                  onChange={(e) => onUpdateConfig({ enableLocalRag: e.target.checked })}
                  className="h-4 w-4 accent-[var(--vb-accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[var(--vb-text)]/90">
                <span>Air-Gapped (No INTERNET Permission)</span>
                <input
                  type="checkbox"
                  checked={config.airGapped}
                  onChange={(e) => onUpdateConfig({ airGapped: e.target.checked })}
                  className="h-4 w-4 accent-[var(--vb-accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[var(--vb-text)]/90">
                <span>BiometricPrompt Lock Gate</span>
                <input
                  type="checkbox"
                  checked={config.biometricLock}
                  onChange={(e) => onUpdateConfig({ biometricLock: e.target.checked })}
                  className="h-4 w-4 accent-[var(--vb-accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[var(--vb-text)]/90">
                <span>FLAG_SECURE Screen Protection</span>
                <input
                  type="checkbox"
                  checked={config.flagSecure}
                  onChange={(e) => onUpdateConfig({ flagSecure: e.target.checked })}
                  className="h-4 w-4 accent-[var(--vb-accent)]"
                />
              </label>
            </div>

            <div className="border-t border-[var(--vb-border-subtle)] pt-3">
              <div className="text-xs font-semibold text-[var(--vb-text)]">
                Project Files ({files.length})
              </div>
              <div className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1">
                {files.map((file) => {
                  const fileName = file.path.split('/').pop() || file.path;
                  const active = file.path === activeFile.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        active
                          ? 'bg-[var(--vb-accent-soft)] font-medium text-[var(--vb-accent-text)]'
                          : 'text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]'
                      }`}
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{fileName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Code Viewer */}
          <section className="flex min-h-[520px] flex-col overflow-hidden rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vb-border-subtle)] bg-[var(--vb-elevated)]/60 px-4 py-2.5">
              <div className="min-w-0">
                <div
                  data-testid="apk-active-filepath"
                  className="truncate font-mono text-xs font-semibold text-[var(--vb-text)]"
                >
                  {activeFile.path}
                </div>
                <div className="text-[11px] text-[var(--vb-muted)]">{activeFile.summary}</div>
              </div>

              <button
                type="button"
                onClick={handleCopyFile}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1 text-xs font-medium text-[var(--vb-text)] transition-colors hover:border-[var(--vb-accent)]"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                    <span className="text-[var(--vb-accent-text)]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy File</span>
                  </>
                )}
              </button>
            </div>

            <pre
              data-testid="apk-code-viewer"
              className="flex-1 overflow-auto bg-[var(--vb-code-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--vb-text)]"
            >
              {activeFile.content}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
};
