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

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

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
    <div className="h-full overflow-y-auto bg-[#050507] px-4 py-6 pb-14 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1f1419] pb-4">
          <div>
            <p className="font-mono text-xs text-[#60a5fa]">
              100% Free Mobile AI · Gemma 4 E4B + Phi-4-mini Reasoning · Compact ~18–24 MB APK
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-white">
              Android APK Project Studio
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="download-api-manifest-btn"
              onClick={handleDownloadApiManifest}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2979ff]/60 bg-[#0a1a33] px-3.5 py-2.5 text-xs font-semibold text-[#60a5fa] transition-colors hover:bg-[#2979ff] hover:text-white"
            >
              <FileJson className="h-4 w-4" />
              <span>Download API File (.json)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isExporting}
              className="vibex-glow-red inline-flex items-center gap-2 rounded-lg bg-[#ff1744] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#ff335a] disabled:opacity-50"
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
            className="flex items-start gap-2.5 rounded-xl border border-[#2979ff]/45 bg-[#071224] px-4 py-3 text-xs text-[#93c5fd]"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
            <span>{exportStatus}</span>
          </div>
        )}

        {/* 8 GB RAM Multi-Model & Encrypted RAG Strip */}
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#1d2233] bg-[#0a0c13] p-4 md:grid-cols-3">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#ff1744]" />
            <div>
              <div className="text-xs font-semibold text-white">Compact ~18–24 MB Mobile APK</div>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-[#98a0b0]">
                R8 shrink + arm64-v8a · 1 resident model (~2.3 GB) · RAM guard ≥ {config.minFreeRamMb} MB
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
            <div>
              <div className="text-xs font-semibold text-white">On-Device Encrypted RAG</div>
              <p className="mt-1 text-[11px] text-[#98a0b0]">
                Room v2 + SQLCipher + AES-256-GCM chunks for QALR, VCAR &amp; Quantum top-{config.ragTopK}{' '}
                retrieval.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
            <div>
              <div className="text-xs font-semibold text-white">100% Free Local API &amp; Weights</div>
              <p className="mt-1 text-[11px] text-[#98a0b0]">
                Includes vibex-local-api.json, Gemma 4 E4B, Phi-4-mini Reasoning, BiometricPrompt &amp; FLAG_SECURE.
              </p>
            </div>
          </div>
        </div>

        {/* Config + Live Source Preview */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Build Configuration */}
          <section className="space-y-4 rounded-xl border border-[#22151a] bg-[#0b0b10] p-4 lg:col-span-4">
            <h2 className="font-display text-sm font-semibold text-white">APK Build Parameters</h2>

            <div className="space-y-3">
              <div>
                <label htmlFor="apk-package-name" className="mb-1 block text-xs text-[#98a0b0]">
                  Application Package ID
                </label>
                <input
                  id="apk-package-name"
                  type="text"
                  value={config.packageName}
                  onChange={(e) => onUpdateConfig({ packageName: e.target.value })}
                  className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#ff1744]"
                />
              </div>

              <div>
                <label htmlFor="apk-model-file" className="mb-1 block text-xs text-[#98a0b0]">
                  Default Model Filename (.litertlm)
                </label>
                <input
                  id="apk-model-file"
                  type="text"
                  value={config.targetModelFile}
                  onChange={(e) => onUpdateConfig({ targetModelFile: e.target.value })}
                  className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#ff1744]"
                />
              </div>

              <div>
                <label htmlFor="apk-watermark" className="mb-1 block text-xs text-[#98a0b0]">
                  Bottom-Right Interface Watermark
                </label>
                <input
                  id="apk-watermark"
                  type="text"
                  value={config.watermarkText}
                  onChange={(e) => onUpdateConfig({ watermarkText: e.target.value })}
                  className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#ff1744]"
                />
              </div>

              <div>
                <label htmlFor="apk-sha256" className="mb-1 block text-xs text-[#98a0b0]">
                  Pinned Model SHA-256 (Optional)
                </label>
                <input
                  id="apk-sha256"
                  type="text"
                  value={config.expectedSha256}
                  onChange={(e) => onUpdateConfig({ expectedSha256: e.target.value })}
                  placeholder="Leave blank or pin from Security Vault"
                  className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 font-mono text-xs text-white placeholder-[#666e80] outline-none focus:border-[#2979ff]"
                />
              </div>
            </div>

            {/* Multi-Model LiteRT-LM Router */}
            <div className="space-y-2.5 border-t border-[#1c1822] pt-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Layers className="h-3.5 w-3.5 text-[#ff1744]" />
                  <span>Multi-Model LiteRT-LM Roster</span>
                </div>
                <input
                  type="checkbox"
                  aria-label="Enable Multi-Model Router"
                  checked={config.enableMultiModel}
                  onChange={(e) => onUpdateConfig({ enableMultiModel: e.target.checked })}
                  className="h-4 w-4 accent-[#2979ff]"
                />
              </div>

              <div className="space-y-1.5">
                {ANDROID_MODEL_CATALOG.map((model) => {
                  const checked = config.selectedModelIds.includes(model.id);
                  return (
                    <label
                      key={model.id}
                      className="flex cursor-pointer items-start justify-between gap-2 rounded-lg border border-[#1f1822] bg-[#07070b] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-white">{model.label}</div>
                        <div className="text-[10px] text-[#8d96a8]">
                          {model.specialty} · {model.ramFootprintGb} GB
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleModel(model.id)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#ff1744]"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label htmlFor="apk-min-ram" className="mb-1 block text-[11px] text-[#98a0b0]">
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
                    className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-[#2979ff]"
                  />
                </div>
                <div>
                  <label htmlFor="apk-rag-topk" className="mb-1 block text-[11px] text-[#98a0b0]">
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
                    className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-[#2979ff]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#1c1822] pt-3">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#d4dae6]">
                <span>Encrypted On-Device RAG (SQLCipher)</span>
                <input
                  type="checkbox"
                  checked={config.enableLocalRag}
                  onChange={(e) => onUpdateConfig({ enableLocalRag: e.target.checked })}
                  className="h-4 w-4 accent-[#2979ff]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#d4dae6]">
                <span>Air-Gapped (No INTERNET Permission)</span>
                <input
                  type="checkbox"
                  checked={config.airGapped}
                  onChange={(e) => onUpdateConfig({ airGapped: e.target.checked })}
                  className="h-4 w-4 accent-[#2979ff]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#d4dae6]">
                <span>BiometricPrompt Lock Gate</span>
                <input
                  type="checkbox"
                  checked={config.biometricLock}
                  onChange={(e) => onUpdateConfig({ biometricLock: e.target.checked })}
                  className="h-4 w-4 accent-[#ff1744]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-[#d4dae6]">
                <span>FLAG_SECURE Screen Protection</span>
                <input
                  type="checkbox"
                  checked={config.flagSecure}
                  onChange={(e) => onUpdateConfig({ flagSecure: e.target.checked })}
                  className="h-4 w-4 accent-[#ff1744]"
                />
              </label>
            </div>

            <div className="border-t border-[#1c1822] pt-3">
              <div className="text-xs font-semibold text-white">Project Files ({files.length})</div>
              <div className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1">
                {files.map((file) => {
                  const fileName = file.path.split('/').pop() || file.path;
                  const active = file.path === activeFile.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        active
                          ? 'border border-[#ff1744]/50 bg-[#1a090e] text-[#ff6b81]'
                          : 'text-[#9aa2b3] hover:bg-[#13131b] hover:text-white'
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
          <section className="flex min-h-[520px] flex-col overflow-hidden rounded-xl border border-[#22151a] bg-[#0b0b10] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d151c] bg-[#0d0d14] px-4 py-2.5">
              <div className="min-w-0">
                <div
                  data-testid="apk-active-filepath"
                  className="truncate font-mono text-xs font-semibold text-white"
                >
                  {activeFile.path}
                </div>
                <div className="text-[11px] text-[#8d96a8]">{activeFile.summary}</div>
              </div>

              <button
                type="button"
                onClick={handleCopyFile}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#281b21] bg-[#08080c] px-2.5 py-1 text-xs font-medium text-[#d4dae6] transition-colors hover:border-[#ff1744] hover:text-white"
              >
                {copiedPath === activeFile.path ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#60a5fa]" />
                    <span className="text-[#60a5fa]">Copied</span>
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
              className="flex-1 overflow-auto bg-[#060609] p-4 font-mono text-xs leading-relaxed text-[#e5eaf4]"
            >
              {activeFile.content}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
};
