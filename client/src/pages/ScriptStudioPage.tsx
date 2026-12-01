import React, { useState, useEffect } from 'react';
import {
  Sparkles, Search, FileText, MessageSquare, ListTree, CheckCircle2,
  Volume2, Play, ShieldCheck, Package, TrendingDown, AlertTriangle,
  Copy, Download, RotateCcw, XCircle, Terminal, Cpu, Film
} from 'lucide-react';
import { api } from '../api';

interface ScriptStudioPageProps {
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STEPS = [
  '1. Idea', '2. Research', '3. My Take', '4. Outline',
  '5. Script Gate', '6. Voice Preview', '7. Render', '8. QC Report', '9. Packaging & Learn'
];

const PIPELINE_STAGES = [
  { key: 'autopilot_angle', label: 'Angle' },
  { key: 'autopilot_research', label: 'Web & YT Research' },
  { key: 'autopilot_mytake', label: 'My Take' },
  { key: 'autopilot_outline', label: 'Outline' },
  { key: 'autopilot_script', label: 'Script' },
  { key: 'voiceover', label: 'Voiceover' },
  { key: 'audio_mastering', label: 'Audio -14 LUFS' },
  { key: 'assets', label: 'GTA 6 Media & B-Roll' },
  { key: 'remotion_render', label: '1080p Render' },
  { key: 'final_encode', label: 'H.264 Master' },
  { key: 'thumbnails', label: 'Thumbnails' },
  { key: 'qc_gate', label: 'Vision QC' }
];

export const ScriptStudioPage: React.FC<ScriptStudioPageProps> = ({ onToast }) => {
  const [projects, setProjects] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => {
    try { return localStorage.getItem('shortsforge_active_script_id'); } catch { return null; }
  });
  const [project, setProject] = useState<any | null>(null);
  const [step, setStep] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [workerOnline, setWorkerOnline] = useState<boolean | null>(null);

  // Form states
  const [topic, setTopic] = useState('');
  const [researchUrls, setResearchUrls] = useState('');
  const [researchNotes, setResearchNotes] = useState('');
  const [myTakes, setMyTakes] = useState<string[]>(['', '', '']);
  const [beats, setBeats] = useState<any[]>([]);
  const [voiceProvider, setVoiceProvider] = useState<'edge_tts' | 'elevenlabs'>('edge_tts');
  const [voiceId, setVoiceId] = useState('en-US-AndrewMultilingualNeural');
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [aiDisclosure, setAiDisclosure] = useState(false);

  // Learn loop & Footage Vault
  const [lessons, setLessons] = useState<any[]>([]);
  const [vaultClips, setVaultClips] = useState<any[]>([]);
  const [vaultUrl, setVaultUrl] = useState('');
  const [showVault, setShowVault] = useState(false);
  const [dropSec, setDropSec] = useState('120');
  const [dropNotes, setDropNotes] = useState('');

  useEffect(() => {
    api.getScriptProjects().then((list) => {
      setProjects(list);
      if (list.length > 0) {
        const saved = (() => { try { return localStorage.getItem('shortsforge_active_script_id'); } catch { return null; } })();
        const valid = saved && list.some((p: any) => p.id === saved);
        if (valid) {
          setActiveId(saved);
        } else {
          setActiveId(list[0].id);
        }
      }
    }).catch(() => {});
    api.getLearnLessons().then(setLessons).catch(() => {});
    api.getVaultClips().then(setVaultClips).catch(() => {});
    const checkHealth = () => {
      fetch('/api/health')
        .then((r) => r.json())
        .then((d) => setWorkerOnline(Boolean(d?.workerHeartbeat)))
        .catch(() => setWorkerOnline(false));
    };
    checkHealth();
    const t = setInterval(checkHealth, 10000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    try {
      if (activeId) localStorage.setItem('shortsforge_active_script_id', activeId);
      else localStorage.removeItem('shortsforge_active_script_id');
    } catch {}
    if (!activeId) return;
    const load = () => {
      api.getScriptProject(activeId).then((p) => {
        setProject(p);
        try { setBeats(JSON.parse(p.beats_json || '[]')); } catch {}
      }).catch(() => {});
    };
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [activeId]);

  const handleGenerateIdeas = async () => {
    if (!topic.trim()) return onToast('Enter a topic first', 'error');
    setBusy(true);
    try {
      const res = await api.generateScriptIdeas(topic.trim());
      setProjects((prev) => [res.project, ...prev]);
      setActiveId(res.project.id);
      setProject(res.project);
      setStep(0);
      onToast(`Generated ${res.candidates.length} search-first angles!`, 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally { setBusy(false); }
  };

  const handleSelectAngle = async (q: string, stance: string) => {
    if (!activeId) return;
    setBusy(true);
    try {
      const updated = await api.selectScriptAngle(activeId, `${q} — ${stance}`);
      setProject(updated);
      setStep(1);
      onToast('Angle locked!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleResearch = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const urls = researchUrls.split('\n').map((u) => u.trim()).filter(Boolean);
      const res = await api.runScriptResearch(activeId, urls, researchNotes);
      setProject(res.project);
      setStep(2);
      onToast(`Extracted ${res.facts.length} paraphrased facts!`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleAutoResearch = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const urls = researchUrls.split('\n').map((u) => u.trim()).filter(Boolean);
      const res = await api.autoScriptResearch(activeId, urls, researchNotes);
      setProject(res.project);
      setStep(2);
      onToast(`Auto-discovered ${res.discoveredUrls?.length || 0} sources & extracted ${res.facts.length} facts!`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleAutoMyTakes = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.autoGenerateMyTakes(activeId);
      setMyTakes(res.takes || ['', '', '']);
      setProject(res.project);
      onToast('Generated 3 sharp My Take opinions!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleAutopilot = async (reuseProjectId?: string) => {
    setBusy(true);
    try {
      const urls = researchUrls.split('\n').map((u) => u.trim()).filter(Boolean);
      const res = await api.startScriptAutopilot({
        topic: reuseProjectId ? undefined : (topic.trim() || undefined),
        projectId: reuseProjectId || undefined,
        urls,
        notes: researchNotes,
        voiceProvider,
        voiceId
      });
      if (res.project) {
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === res.project.id);
          return exists ? prev.map((p) => (p.id === res.project.id ? res.project : p)) : [res.project, ...prev];
        });
        setActiveId(res.project.id);
        setProject({ ...res.project, latestJob: res.job });
      }
      setStep(6);
      onToast('Auto-Pilot launched! Building research, script, GTA 6 visuals & 1080p master.', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleCancelJob = async () => {
    if (!activeId) return;
    try {
      await api.cancelScriptJob(activeId);
      onToast('Job stopped.', 'info');
      const p = await api.getScriptProject(activeId);
      setProject(p);
    } catch (e: any) { onToast(e.message, 'error'); }
  };

  const handleDeleteProject = async (idToDelete?: string) => {
    const targetId = idToDelete || activeId;
    if (!targetId) return;
    try {
      await api.deleteScriptProject(targetId);
      const remaining = projects.filter((p) => p.id !== targetId);
      setProjects(remaining);
      if (activeId === targetId) {
        setActiveId(remaining[0]?.id || null);
        if (!remaining[0]) setProject(null);
      }
      onToast('Pipeline stopped & deleted.', 'info');
    } catch (e: any) { onToast(e.message, 'error'); }
  };

  const handleCleanupAllActive = async () => {
    setBusy(true);
    try {
      await api.cleanupActiveScriptJobs();
      const list = await api.getScriptProjects();
      setProjects(list);
      if (activeId) {
        const p = await api.getScriptProject(activeId).catch(() => null);
        setProject(p);
      }
      onToast('All running/queued pipelines stopped & cleaned!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleFreeS3 = async () => {
    setBusy(true);
    try {
      await api.freeS3Space();
      onToast('Freed old S3 storage space! You can now retry or create a new video.', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleSeedVault = async () => {
    setBusy(true);
    try {
      onToast('Downloading & slicing official GTA 6 trailers into 4s muted B-roll clips...', 'info');
      const clips = await api.seedGta6Vault();
      const all = await api.getVaultClips();
      setVaultClips(all);
      onToast(`Added ${clips.length} real GTA 6 clips to Footage Vault!`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleAddVaultUrl = async () => {
    if (!vaultUrl.trim()) return onToast('Paste a YouTube gameplay/trailer URL first', 'error');
    setBusy(true);
    try {
      const clips = await api.addVaultFromUrl(vaultUrl.trim(), 'gta6 gameplay broll');
      const all = await api.getVaultClips();
      setVaultClips(all);
      setVaultUrl('');
      onToast(`Added ${clips.length} clips to Footage Vault!`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleStartNew = () => {
    setActiveId(null);
    setProject(null);
    setTopic('');
    setBeats([]);
    setResearchUrls('');
    setResearchNotes('');
    setMyTakes(['', '', '']);
    setStep(0);
    onToast('Ready to start a brand new video!', 'info');
  };

  const handleSaveMyTakes = async () => {
    if (!activeId) return;
    const clean = myTakes.map((t) => t.trim()).filter(Boolean);
    if (clean.length < 2) return onToast('Enter at least 2 personal My Take opinions', 'error');
    setBusy(true);
    try {
      const updated = await api.saveMyTakes(activeId, clean);
      setProject(updated);
      setStep(3);
      onToast('My Take opinions saved!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleOutline = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.generateScriptOutline(activeId);
      setProject(res.project);
      onToast('5-7 chapter open-loop outline ready!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleGenerateScript = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.generateScriptBeats(activeId);
      setProject(res.project);
      setBeats(res.beats);
      setStep(4);
      onToast(`Script generated: ${res.wordCount} words (${res.myTakeCount} My Take beats)`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleSaveBeats = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.saveScriptBeats(activeId, beats);
      onToast('Script edits saved!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleApproveScript = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.saveScriptBeats(activeId, beats);
      const updated = await api.approveScript(activeId);
      setProject(updated);
      setStep(5);
      onToast('Script approved! Ready for voice & render.', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleVoicePreview = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.previewScriptVoice(activeId, voiceProvider, voiceId);
      setPreviewAudioUrl(`${res.audioUrl}?t=${Date.now()}`);
      onToast(`Voice preview ready (${res.duration}s)`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleStartRender = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.startScriptRender(activeId);
      setStep(6);
      onToast('Queued Remotion 1080p render + Vision QC!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleRecordLesson = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.recordRetentionLesson(activeId, Number(dropSec) || 60, dropNotes);
      setLessons((prev) => [res, ...prev]);
      setDropNotes('');
      onToast(`Saved retention lesson: ${res.pattern}`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const copyText = (txt: string, label: string) => {
    navigator.clipboard.writeText(txt);
    onToast(`Copied ${label}!`, 'success');
  };

  const candidates = (() => { try { return JSON.parse(project?.candidates_json || '[]'); } catch { return []; } })();
  const facts = (() => { try { return JSON.parse(project?.facts_json || '[]'); } catch { return []; } })();
  const outline = (() => { try { return JSON.parse(project?.outline_json || '{}'); } catch { return {}; } })();
  const qcReport = (() => { try { return JSON.parse(project?.qc_report_json || 'null'); } catch { return null; } })();
  const thumbs = (() => { try { return JSON.parse(project?.thumbnail_variants_json || '[]'); } catch { return []; } })();
  const jobLogs: Array<{ timestamp: string; level: string; message: string }> = (() => {
    try { return JSON.parse(project?.latestJob?.logs || '[]'); } catch { return []; }
  })();
  const wordCount = beats.reduce((acc, b) => acc + String(b.text || '').split(/\s+/).filter(Boolean).length, 0);
  const myTakeCount = beats.filter((b) => b.myTakeUsed).length;

  const activeJob = project?.latestJob;
  const isJobRunning = activeJob && (activeJob.status === 'queued' || activeJob.status === 'running');
  const isJobFailed = activeJob && activeJob.status === 'failed';
  const currentStageIdx = PIPELINE_STAGES.findIndex((s) => s.key === activeJob?.stage);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold text-white">Script Studio</h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              MONETIZATION SAFE
            </span>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border flex items-center gap-1.5 ${
              workerOnline
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}>
              <Cpu className="w-3 h-3" />
              {workerOnline === null ? 'Checking Worker...' : workerOnline ? 'Render Worker Online' : 'Render Worker Starting / Offline'}
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            1-Click Auto-Create or Step-by-Step: Real GTA 6 Visuals + AI Scene Art + Pexels B-Roll + -14 LUFS Audio + Vision QC
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleStartNew}
            className="px-3 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-200 text-xs font-semibold cursor-pointer"
          >
            + Start New
          </button>
          <button
            onClick={handleCleanupAllActive}
            disabled={busy}
            className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold cursor-pointer"
            title="Stop all queued or running pipelines"
          >
            Stop All Active
          </button>
          <button
            onClick={handleFreeS3}
            disabled={busy}
            className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 text-xs font-semibold cursor-pointer"
            title="Clear old test clips/videos from the 2GB S3 bucket"
          >
            Free S3 Space
          </button>
          <button
            onClick={() => setShowVault((v) => !v)}
            className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs font-semibold cursor-pointer"
          >
            GTA Vault ({vaultClips.length})
          </button>
          {activeId && (
            <button
              onClick={() => handleDeleteProject(activeId)}
              className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-semibold cursor-pointer"
              title="Stop and delete this project"
            >
              Delete
            </button>
          )}
          {projects.length > 0 && (
            <select
              value={activeId || ''}
              onChange={(e) => { setActiveId(e.target.value || null); if (!e.target.value) setProject(null); }}
              className="bg-black/50 border border-white/[0.12] rounded-xl px-3 py-2 text-xs text-white max-w-[260px]"
            >
              <option value="">+ New Script Project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title || p.topic} ({p.status})</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* GTA 6 Footage Vault Drawer */}
      {showVault && (
        <div className="studio-card p-5 border-emerald-500/30 bg-emerald-950/15 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-white">GTA 6 Footage Vault ({vaultClips.length} muted 4s transformative clips)</div>
              <div className="text-[11px] text-zinc-400">Real GTA 6 trailers & gameplay clips used full-screen behind your commentary (no ugly banner slides).</div>
            </div>
            <button onClick={handleSeedVault} disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer">
              {busy ? 'Seeding...' : 'Auto-Seed Official GTA 6 Trailers'}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              value={vaultUrl}
              onChange={(e) => setVaultUrl(e.target.value)}
              placeholder="Paste any YouTube GTA gameplay/trailer URL to slice into 4s B-roll clips..."
              className="flex-1 bg-black/40 border border-white/[0.1] rounded-xl px-3.5 py-2 text-xs text-white"
            />
            <button onClick={handleAddVaultUrl} disabled={busy} className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-bold cursor-pointer">
              + Slice & Add
            </button>
          </div>
          {vaultClips.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
              {vaultClips.map((c) => (
                <span key={c.id} className="text-[10px] px-2 py-1 rounded-lg bg-black/40 border border-white/[0.08] text-zinc-300">
                  {c.title}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Hero 1-Click Auto-Create Bar (Always Accessible) */}
      <div className="studio-card p-5 border-purple-500/30 bg-gradient-to-br from-purple-950/30 via-black/60 to-emerald-950/20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" />
            Create a Complete 1080p Documentary + Shorts Automatically
          </div>
          <div className="flex items-center gap-2 text-[11px] text-zinc-400">
            <span>Voice:</span>
            <select
              value={voiceProvider}
              onChange={(e) => setVoiceProvider(e.target.value as any)}
              className="bg-black/50 border border-white/[0.1] rounded-lg px-2 py-1 text-xs text-white"
            >
              <option value="edge_tts">Edge TTS (Free)</option>
              <option value="elevenlabs">ElevenLabs Pro</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Enter a GTA 6 topic (or leave blank to auto-pick a viral topic)..."
            className="flex-1 min-w-[260px] bg-black/50 border border-white/[0.12] rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-purple-500 outline-none"
          />
          <button
            onClick={() => handleAutopilot()}
            disabled={busy}
            className="px-6 py-3 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-purple-600 to-emerald-500 text-white hover:opacity-90 shadow-lg shadow-purple-500/20 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> {busy ? 'Launching...' : '1-Click Auto-Create Video'}
          </button>
          <button
            onClick={handleGenerateIdeas}
            disabled={busy}
            className="px-4 py-3 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200 border border-white/[0.08] flex items-center gap-2 cursor-pointer"
          >
            <Search className="w-4 h-4" /> Custom Angles
          </button>
        </div>
      </div>

      {/* Live Mission Control Panel */}
      {(isJobRunning || isJobFailed) && (
        <div className={`studio-card p-5 space-y-4 ${isJobFailed ? 'border-red-500/40 bg-red-950/15' : 'border-purple-500/40 bg-purple-950/15'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                {isJobFailed ? (
                  <AlertTriangle className="w-4 h-4 text-red-400" />
                ) : (
                  <Sparkles className="w-4 h-4 animate-spin text-purple-400" />
                )}
                {isJobFailed ? 'Pipeline Paused / Failed' : (activeJob.stage_message || 'Running Auto-Pilot...')}
              </div>
              <div className="text-[11px] text-zinc-400 font-mono">
                {project?.title || project?.topic} • Status: {activeJob.status.toUpperCase()} ({activeJob.progress || 0}%)
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isJobFailed && (
                <button
                  onClick={() => handleAutopilot(project.id)}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry From Here
                </button>
              )}
              {isJobRunning && (
                <button
                  onClick={handleCancelJob}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-amber-500/20 text-zinc-300 hover:text-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" /> Stop
                </button>
              )}
              <button
                onClick={() => handleDeleteProject(project.id)}
                className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" /> Stop & Delete
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 rounded-full bg-black/60 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${isJobFailed ? 'bg-red-500' : 'bg-gradient-to-r from-purple-500 via-fuchsia-500 to-emerald-400'}`}
              style={{ width: `${Math.max(4, activeJob.progress || 4)}%` }}
            />
          </div>

          {!workerOnline && activeJob.status === 'queued' && (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
              Your Render Worker container on Zerops is currently starting up or offline, so this job is safely queued and will begin automatically as soon as the worker connects.
            </div>
          )}

          {/* Stage Checklist */}
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {PIPELINE_STAGES.map((st, idx) => {
              const isDone = currentStageIdx > idx || activeJob.status === 'completed';
              const isCurr = currentStageIdx === idx && isJobRunning;
              return (
                <div
                  key={st.key}
                  className={`px-2.5 py-2 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 ${
                    isDone
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : isCurr
                      ? 'bg-purple-500/20 border-purple-400/50 text-white animate-pulse'
                      : 'bg-black/30 border-white/[0.06] text-zinc-500'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${isDone ? 'bg-emerald-400' : isCurr ? 'bg-purple-400' : 'bg-zinc-600'}`} />
                  <span className="truncate">{st.label}</span>
                </div>
              );
            })}
          </div>

          {activeJob.error && (
            <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl p-3 font-mono">
              Error: {activeJob.error}
            </div>
          )}

          {/* Live Worker Logs */}
          {jobLogs.length > 0 && (
            <div className="bg-black/60 border border-white/[0.06] rounded-xl p-3 space-y-1 max-h-40 overflow-y-auto font-mono text-[11px]">
              <div className="text-zinc-500 flex items-center gap-1.5 mb-1">
                <Terminal className="w-3 h-3" /> Live Worker Logs
              </div>
              {jobLogs.slice(-15).map((l, i) => (
                <div key={i} className={l.level === 'error' ? 'text-red-400' : l.level === 'success' ? 'text-emerald-400' : 'text-zinc-300'}>
                  <span className="text-zinc-600 mr-2">[{l.timestamp}]</span>{l.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Completed Studio Showcase */}
      {project?.video_path && (
        <div className="studio-card p-5 border-emerald-500/30 bg-emerald-950/10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Film className="w-5 h-5 text-emerald-400" />
              <h2 className="text-base font-bold text-white">{project.title || project.topic}</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">READY</span>
            </div>
            <a
              href={api.getScriptVideoUrl(project.id)}
              download={`${(project.title || 'documentary').replace(/[^a-z0-9]/gi, '_')}.mp4`}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Download 1080p MP4
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-2">
              {!String(project.video_path || '').startsWith('s3://') && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>Video rendered on Worker, but your 2 GB S3 bucket was full! Click <b>Free S3 Space</b> then re-run to stream it here.</span>
                  <button onClick={() => handleAutopilot(project.id)} disabled={busy} className="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-bold text-xs cursor-pointer">
                    Re-upload / Retry
                  </button>
                </div>
              )}
              <video controls src={api.getScriptVideoUrl(project.id)} className="w-full rounded-xl border border-white/[0.1] bg-black aspect-video" />
            </div>
            <div className="space-y-3">
              {qcReport && (
                <div className="p-3.5 rounded-xl bg-black/50 border border-white/[0.08] space-y-2 text-xs">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" /> QC Scoreboard
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded bg-white/[0.03]">My Take: <span className="text-emerald-300 font-bold">{qcReport.checks.originality.myTakeCount}</span></div>
                    <div className="p-2 rounded bg-white/[0.03]">Audio: <span className="text-emerald-300 font-bold">{qcReport.checks.audio.integratedLufs ?? '-14'} LUFS</span></div>
                    <div className="p-2 rounded bg-white/[0.03]">Max Beat: <span className="text-white font-bold">{qcReport.checks.pacing.maxBeatSec}s</span></div>
                    <div className="p-2 rounded bg-white/[0.03]">Vision QC: <span className={qcReport.checks.visionFrames.passed ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>{qcReport.checks.visionFrames.passed ? 'PASS' : 'FLAGGED'}</span></div>
                  </div>
                </div>
              )}

              {thumbs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-300">Rendered Thumbnails (1280×720)</div>
                  <div className="grid grid-cols-3 gap-2">
                    {thumbs.map((t: any, i: number) => (
                      <a
                        key={i}
                        href={`/api/script-studio/${project.id}/thumbnail/${i}`}
                        download={`thumb_${i}.png`}
                        className="group block rounded-lg overflow-hidden bg-black/50 border border-white/[0.08] hover:border-purple-500/60"
                        title={`Download: ${t.headline}`}
                      >
                        <img src={`/api/script-studio/${project.id}/thumbnail/${i}`} alt={t.headline} className="w-full aspect-video object-cover" />
                        <div className="p-1.5 text-[10px] font-bold text-purple-300 truncate group-hover:text-white">{t.headline}</div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Step-by-Step Power Editor */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              onClick={() => setStep(idx)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                step === idx ? 'bg-purple-600 text-white' : 'bg-white/[0.04] text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Step 0: Idea */}
        {step === 0 && (
          <div className="studio-card p-5 space-y-4">
            {candidates.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Use <span className="text-emerald-300 font-semibold">1-Click Auto-Create Video</span> above for full hands-free creation, or click <span className="text-white font-semibold">Custom Angles</span> to pick from 10 search-first YouTube angles manually.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {candidates.map((c: any) => (
                  <button
                    key={c.id}
                    onClick={() => handleSelectAngle(c.question, c.stance)}
                    className="p-4 rounded-xl bg-black/40 border border-white/[0.08] hover:border-purple-500/60 text-left space-y-1.5 cursor-pointer"
                  >
                    <div className="text-xs font-bold text-white">{c.question}</div>
                    <div className="text-[11px] text-purple-300">{c.stance}</div>
                    <div className="text-[10px] text-zinc-500">{c.whyTinyChannelWins}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 1: Research */}
        {step === 1 && (
          <div className="studio-card p-5 space-y-4">
            <div className="text-xs font-bold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-400" /> Research Sources (Auto-Discovered or Custom Links)
            </div>
            <textarea
              value={researchUrls}
              onChange={(e) => setResearchUrls(e.target.value)}
              placeholder="Optional: Paste extra article URLs or YouTube links (1 per line)..."
              className="w-full h-20 bg-black/40 border border-white/[0.1] rounded-xl p-3 text-xs text-white font-mono"
            />
            <textarea
              value={researchNotes}
              onChange={(e) => setResearchNotes(e.target.value)}
              placeholder="Optional: Paste extra notes or Rockstar details..."
              className="w-full h-20 bg-black/40 border border-white/[0.1] rounded-xl p-3 text-xs text-white"
            />
            <div className="flex flex-wrap gap-2">
              <button onClick={handleAutoResearch} disabled={busy} className="px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-purple-600 to-emerald-500 text-white hover:opacity-90 cursor-pointer">
                <Sparkles className="w-4 h-4" /> {busy ? 'Auto-Discovering...' : 'Auto-Find Sources & Build Facts'}
              </button>
              <button onClick={handleResearch} disabled={busy} className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold">
                {busy ? 'Extracting...' : 'Build from My Links Only'}
              </button>
            </div>
            {facts.length > 0 && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pt-2">
                {facts.map((f: any) => (
                  <div key={f.id} className="text-[11px] text-zinc-300 bg-black/30 p-2 rounded-lg border border-white/[0.06]">
                    <span className="text-purple-400 font-mono mr-2">[{f.id}]</span>{f.claim}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 2: My Take */}
        {step === 2 && (
          <div className="studio-card p-5 space-y-3">
            <div className="text-xs font-bold text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-400" /> Your Original Opinions (My Take — min 3 uses in script)
            </div>
            {myTakes.map((val, idx) => (
              <input
                key={idx}
                value={val}
                onChange={(e) => setMyTakes((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                placeholder={`My Take #${idx + 1}...`}
                className="w-full bg-black/40 border border-white/[0.1] rounded-xl px-3.5 py-2 text-xs text-white"
              />
            ))}
            <div className="flex flex-wrap gap-2">
              <button onClick={handleAutoMyTakes} disabled={busy} className="px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-purple-600 to-emerald-500 text-white hover:opacity-90 cursor-pointer">
                <Sparkles className="w-4 h-4" /> {busy ? 'Generating...' : 'Auto-Generate My Takes'}
              </button>
              <button onClick={handleSaveMyTakes} disabled={busy} className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold">
                Save My Take & Continue
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Outline */}
        {step === 3 && (
          <div className="studio-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-white flex items-center gap-2"><ListTree className="w-4 h-4 text-purple-400" /> 5-7 Chapter Open-Loop Outline</div>
              <div className="flex gap-2">
                <button onClick={handleOutline} disabled={busy} className="px-4 py-2 rounded-xl bg-white/[0.08] text-xs font-bold text-white">
                  {busy ? 'Generating...' : 'Generate Outline'}
                </button>
                {outline.chapters?.length > 0 && (
                  <button onClick={handleGenerateScript} disabled={busy} className="btn-primary px-4 py-2 rounded-xl text-xs font-bold">
                    {busy ? 'Writing Chapters...' : 'Write Per-Chapter Beat Script'}
                  </button>
                )}
              </div>
            </div>
            {outline.chapters?.map((ch: any) => (
              <div key={ch.index} className="p-3 rounded-xl bg-black/40 border border-white/[0.06] space-y-1">
                <div className="text-xs font-bold text-white">Chapter {ch.index}: {ch.title}</div>
                <div className="text-[11px] text-zinc-400">Answers: {ch.questionAnswered}</div>
                <div className="text-[11px] text-purple-300">Open loop: {ch.openLoopOut}</div>
              </div>
            ))}
          </div>
        )}

        {/* Step 4: Script Gate */}
        {step === 4 && (
          <div className="studio-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Script Review Gate ({wordCount} words • {myTakeCount} My Take beats)
              </div>
              <div className="flex gap-2">
                <button onClick={handleSaveBeats} disabled={busy} className="px-4 py-2 rounded-xl bg-white/[0.08] text-xs font-bold text-white">Save Edits</button>
                <button onClick={handleApproveScript} disabled={busy} className="btn-primary px-4 py-2 rounded-xl text-xs font-bold">Approve Script</button>
              </div>
            </div>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {beats.map((b, idx) => (
                <div key={b.id || idx} className={`p-3 rounded-xl border ${b.flaggedUnverified ? 'bg-amber-500/10 border-amber-500/40' : 'bg-black/40 border-white/[0.06]'} space-y-1.5`}>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
                    <span>Ch.{b.chapterIndex} • {b.visual?.type} {b.myTakeUsed ? '• MY TAKE' : ''}</span>
                    <button
                      onClick={() => setBeats((prev) => prev.map((item, i) => (i === idx ? { ...item, myTakeUsed: !item.myTakeUsed } : item)))}
                      className="text-purple-300 hover:underline cursor-pointer"
                    >
                      Toggle My Take
                    </button>
                  </div>
                  <textarea
                    value={b.text}
                    onChange={(e) => setBeats((prev) => prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)))}
                    className="w-full bg-black/30 rounded-lg p-2 text-xs text-white border border-white/[0.05]"
                    rows={2}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Step 5: Voice Preview */}
        {step === 5 && (
          <div className="studio-card p-5 space-y-4">
            <div className="text-xs font-bold text-white flex items-center gap-2"><Volume2 className="w-4 h-4 text-purple-400" /> Voice Selection & Preview</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <select value={voiceProvider} onChange={(e) => setVoiceProvider(e.target.value as any)} className="bg-black/40 border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white">
                <option value="edge_tts">Edge TTS (Draft / Free Voice)</option>
                <option value="elevenlabs">ElevenLabs (Pro Voice — requires ELEVENLABS_API_KEY)</option>
              </select>
              <input value={voiceId} onChange={(e) => setVoiceId(e.target.value)} className="bg-black/40 border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white" placeholder="Voice ID" />
            </div>
            <div className="flex gap-2">
              <button onClick={handleVoicePreview} disabled={busy} className="px-4 py-2 rounded-xl bg-white/[0.08] text-xs font-bold text-white">
                {busy ? 'Synthesizing...' : 'Generate 25s Voice Preview'}
              </button>
              <button onClick={handleStartRender} disabled={busy || !project?.approved_at} className="btn-primary px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2">
                <Play className="w-4 h-4" /> Start 1080p Remotion Render
              </button>
            </div>
            {previewAudioUrl && <audio controls src={previewAudioUrl} className="w-full" />}
          </div>
        )}

        {/* Step 6: Render */}
        {step === 6 && (
          <div className="studio-card p-5 space-y-4">
            <div className="text-xs font-bold text-white">Render Status: {activeJob?.status || project?.status || 'idle'}</div>
            <div className="text-xs text-zinc-400">{activeJob?.stage_message || 'Ready to render.'} ({activeJob?.progress || 0}%)</div>
          </div>
        )}

        {/* Step 7: QC Report */}
        {step === 7 && (
          <div className="studio-card p-5 space-y-3">
            <div className="text-xs font-bold text-white flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Vision & Audio QC Gate</div>
            {!qcReport ? (
              <div className="text-xs text-zinc-500">Render the video first to generate qc_report.json.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-black/40 border border-white/[0.08]">Originality: {qcReport.checks.originality.passed ? 'PASS' : 'FAIL'} ({qcReport.checks.originality.myTakeCount} My Take beats)</div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/[0.08]">Audio Loudness: {qcReport.checks.audio.integratedLufs ?? '-14'} LUFS (Target -14)</div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/[0.08]">Pacing: Max beat {qcReport.checks.pacing.maxBeatSec}s • Motion {Math.round(qcReport.checks.pacing.motionRatio * 100)}%</div>
                <div className="p-3 rounded-xl bg-black/40 border border-white/[0.08]">Vision Frames: {qcReport.checks.visionFrames.checkedFrames} checked ({qcReport.checks.visionFrames.flaggedFrames.length} flagged)</div>
              </div>
            )}
          </div>
        )}

        {/* Step 8: Packaging & Learn */}
        {step === 8 && (
          <div className="space-y-4">
            <div className="studio-card p-5 space-y-4">
              <div className="text-xs font-bold text-white flex items-center gap-2"><Package className="w-4 h-4 text-purple-400" /> Upload Packaging</div>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={aiDisclosure} onChange={(e) => setAiDisclosure(e.target.checked)} />
                Check "Altered or synthetic content" in YouTube Studio if realistic AI visuals/voice are used
              </label>
              {project?.description && (
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-zinc-300">Title & Description (with Pexels + Music Credits)</span>
                    <button onClick={() => copyText(`${project.title}\n\n${project.description}`, 'title & description')} className="text-xs text-purple-300 flex items-center gap-1 cursor-pointer">
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white font-bold">{project.title}</div>
                  <pre className="p-3 rounded-xl bg-black/40 border border-white/[0.08] text-[11px] text-zinc-300 whitespace-pre-wrap">{project.description}</pre>
                </div>
              )}
            </div>

            <div className="studio-card p-5 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-2"><TrendingDown className="w-4 h-4 text-amber-400" /> Self-Improving Learn Loop</div>
              <div className="flex gap-2">
                <input value={dropSec} onChange={(e) => setDropSec(e.target.value)} placeholder="Drop timestamp (sec)" className="w-40 bg-black/40 border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white" />
                <input value={dropNotes} onChange={(e) => setDropNotes(e.target.value)} placeholder="Why did viewers drop?" className="flex-1 bg-black/40 border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white" />
                <button onClick={handleRecordLesson} disabled={busy} className="btn-primary px-4 py-2 rounded-xl text-xs font-bold">Record Lesson</button>
              </div>
              {lessons.slice(0, 5).map((l) => (
                <div key={l.id} className="text-[11px] text-zinc-300 bg-black/30 p-2.5 rounded-lg border border-white/[0.06]">
                  <span className="text-amber-300 font-semibold">{l.pattern}:</span> {l.lesson}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
