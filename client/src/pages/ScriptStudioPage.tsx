import React, { useState, useEffect } from 'react';
import {
  Sparkles, Search, CheckCircle2, Volume2, Play, ShieldCheck,
  Copy, Download, RotateCcw, XCircle, Terminal, SlidersHorizontal,
  Plus, Trash2, ArrowRight, Film
} from 'lucide-react';
import { api } from '../api';

interface ScriptStudioPageProps {
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STEPS = [
  '1. Angles', '2. Research', '3. My Take', '4. Outline',
  '5. Storyboard', '6. Voice', '7. Render', '8. QC', '9. Packaging'
];

const PIPELINE_STAGES = [
  { key: 'autopilot_angle', label: 'Angle' },
  { key: 'autopilot_research', label: 'Research' },
  { key: 'autopilot_mytake', label: 'My Take' },
  { key: 'autopilot_outline', label: 'Outline' },
  { key: 'autopilot_script', label: 'Storyboard' },
  { key: 'voiceover', label: 'Voice + Whisper' },
  { key: 'audio_mastering', label: 'SFX + -14 LUFS' },
  { key: 'assets', label: 'Choreography' },
  { key: 'remotion_render', label: 'Stick Render' },
  { key: 'final_encode', label: '1080p Master' },
  { key: 'thumbnails', label: 'Thumbnails' },
  { key: 'qc_gate', label: 'Vision QC' }
];

const STARTER_TOPICS = [
  'Why Your Brain Sabotages You at 2 AM',
  'The Psychology of Discipline (How to Crave Hard Work)',
  'Why Trying to Impress People Always Backfires',
  'The Quiet Power of Not Caring What People Think'
];

export const ScriptStudioPage: React.FC<ScriptStudioPageProps> = ({ onToast }) => {
  const [projects, setProjects] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => {
    try { return localStorage.getItem('shortsforge_active_script_id'); } catch { return null; }
  });
  const [project, setProject] = useState<any | null>(null);
  const [step, setStep] = useState<number>(0);
  const [showWorkbench, setShowWorkbench] = useState<boolean>(false);
  const [busy, setBusy] = useState(false);
  const [workerOnline, setWorkerOnline] = useState<boolean | null>(null);

  // Studio Inputs
  const [topic, setTopic] = useState('');
  const [researchUrls, setResearchUrls] = useState('');
  const [researchNotes, setResearchNotes] = useState('');
  const [myTakes, setMyTakes] = useState<string[]>(['', '', '']);
  const [beats, setBeats] = useState<any[]>([]);
  const [voiceProvider, setVoiceProvider] = useState<'elevenlabs' | 'edge_tts'>('elevenlabs');
  const [voiceId, setVoiceId] = useState('en-US-AndrewMultilingualNeural');
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);

  // Learn loop
  const [lessons, setLessons] = useState<any[]>([]);
  const [dropSec, setDropSec] = useState('120');
  const [dropNotes, setDropNotes] = useState('');

  useEffect(() => {
    api.getScriptProjects().then((list) => {
      setProjects(list);
      if (list.length > 0) {
        const saved = (() => { try { return localStorage.getItem('shortsforge_active_script_id'); } catch { return null; } })();
        const valid = saved && list.some((p: any) => p.id === saved);
        setActiveId(valid ? saved : list[0].id);
      }
    }).catch(() => {});
    api.getLearnLessons().then(setLessons).catch(() => {});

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
        try {
          const mt = JSON.parse(p.my_takes_json || '[]');
          if (Array.isArray(mt) && mt.length >= 2) setMyTakes(mt);
        } catch {}
      }).catch(() => {});
    };
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [activeId]);

  const handleGenerateIdeas = async () => {
    if (!topic.trim()) return onToast('Enter a psychology topic first', 'error');
    setBusy(true);
    try {
      const res = await api.generateScriptIdeas(topic.trim());
      setProjects((prev) => [res.project, ...prev]);
      setActiveId(res.project.id);
      setProject(res.project);
      setStep(0);
      setShowWorkbench(true);
      onToast(`Generated ${res.candidates.length} angles`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleSelectAngle = async (q: string, stance: string) => {
    if (!activeId) return;
    setBusy(true);
    try {
      const updated = await api.selectScriptAngle(activeId, `${q} — ${stance}`);
      setProject(updated);
      setStep(1);
      onToast('Angle selected', 'success');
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
      onToast(`Extracted ${res.facts.length} facts`, 'success');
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
      onToast(`Extracted ${res.facts.length} facts`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleAutoMyTakes = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.autoGenerateMyTakes(activeId);
      setMyTakes(res.takes || ['', '', '']);
      setProject(res.project);
      onToast('Generated 3 personal takes', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleSaveMyTakes = async () => {
    if (!activeId) return;
    const clean = myTakes.map((t) => t.trim()).filter(Boolean);
    if (clean.length < 2) return onToast('Enter at least 2 personal takes', 'error');
    setBusy(true);
    try {
      const updated = await api.saveMyTakes(activeId, clean);
      setProject(updated);
      setStep(3);
      onToast('Takes saved', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleOutline = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.generateScriptOutline(activeId);
      setProject(res.project);
      onToast('Outline ready', 'success');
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
      onToast(`Storyboard written: ${res.wordCount} words`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleSaveBeats = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.saveScriptBeats(activeId, beats);
      onToast('Storyboard saved', 'success');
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
      onToast('Storyboard approved', 'success');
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
      onToast('Queued stick-figure 1080p render', 'success');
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
      onToast('Production pipeline started', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleCancelJob = async () => {
    if (!activeId) return;
    try {
      await api.cancelScriptJob(activeId);
      onToast('Job stopped', 'info');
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
      onToast('Project deleted', 'info');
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
      onToast('Cleared all active pipelines', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleFreeS3 = async () => {
    setBusy(true);
    try {
      await api.freeS3Space();
      onToast('Freed old S3 storage space', 'success');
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
    setShowWorkbench(false);
    onToast('Ready for a new animated film', 'info');
  };

  const handleRecordLesson = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.recordRetentionLesson(activeId, Number(dropSec) || 60, dropNotes);
      setLessons((prev) => [res, ...prev]);
      setDropNotes('');
      onToast(`Saved lesson: ${res.pattern}`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const copyText = (txt: string, label: string) => {
    navigator.clipboard.writeText(txt);
    onToast(`Copied ${label}`, 'success');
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
    <div className="max-w-5xl mx-auto space-y-10 pb-20 pt-2">
      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-neutral-900 ring-1 ring-white/10 text-[12px] text-neutral-300">
          <span className={`w-1.5 h-1.5 rounded-full ${workerOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span>{workerOnline === null ? 'Checking worker...' : workerOnline ? 'Render Worker Online' : 'Worker Starting'}</span>
          <span className="w-px h-3 bg-white/15" />
          <span className="text-neutral-400">Stick-Figure Psychology Engine</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleStartNew} className="t-surface-outline px-3 py-1.5 rounded-[10px] text-xs flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> New Film
          </button>
          <button onClick={handleCleanupAllActive} disabled={busy} className="t-surface-outline px-3 py-1.5 rounded-[10px] text-xs cursor-pointer">
            Stop Active
          </button>
          <button onClick={handleFreeS3} disabled={busy} className="t-surface-outline px-3 py-1.5 rounded-[10px] text-xs cursor-pointer">
            Free S3
          </button>
          {projects.length > 0 && (
            <select
              value={activeId || ''}
              onChange={(e) => { setActiveId(e.target.value || null); if (!e.target.value) setProject(null); }}
              className="bg-neutral-900 ring-1 ring-white/10 rounded-[10px] px-3 py-1.5 text-xs text-neutral-200 max-w-[240px] outline-none"
            >
              <option value="">Select film...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title || p.topic} ({p.status})</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Editorial Hero + Compound Creation Pill (Soloheads / Aceternity craft) */}
      <div className="space-y-6">
        <div className="space-y-3 max-w-3xl">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-neutral-50 text-balance leading-[1.15]">
            Turn psychology ideas into hand-inked{' '}
            <span className="px-2 py-0.5 rounded-lg bg-[#3074fe]/10 text-[#5b92ff] ring-1 ring-[#5b92ff]/25">
              animated films
            </span>
          </h1>
          <p className="text-sm text-neutral-400 leading-relaxed max-w-2xl">
            100% original stick-figure scenes, paper textures, foley sound effects, and word-synced narration. Zero reused clips, zero copyright claims.
          </p>
        </div>

        {/* Compound Input Bar */}
        <div className="bg-neutral-900 ring-1 ring-white/10 focus-within:ring-2 focus-within:ring-[#5b92ff]/40 rounded-2xl p-1.5 flex flex-wrap sm:flex-nowrap items-center gap-2 transition-all">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Enter a psychology or behavior topic (or leave blank to auto-pick)..."
            className="flex-1 min-w-[220px] bg-transparent px-3.5 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-500 outline-none"
          />
          <select
            value={voiceProvider}
            onChange={(e) => setVoiceProvider(e.target.value as any)}
            className="bg-neutral-950 ring-1 ring-white/[0.08] rounded-xl px-3 py-2 text-xs text-neutral-300 outline-none"
          >
            <option value="elevenlabs">ElevenLabs Pro</option>
            <option value="edge_tts">Edge TTS (Free)</option>
          </select>
          <button
            onClick={handleGenerateIdeas}
            disabled={busy}
            className="t-surface-outline px-4 py-2.5 rounded-xl text-xs cursor-pointer"
          >
            Angles
          </button>
          <button
            onClick={() => handleAutopilot()}
            disabled={busy}
            className="t-surface-primary px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer"
          >
            <span>{busy ? 'Creating...' : 'Create Animated Film'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quiet Curated Starter Prompts */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono text-neutral-500 uppercase tracking-wider mr-1">Try:</span>
          {STARTER_TOPICS.map((t) => (
            <button
              key={t}
              onClick={() => setTopic(t)}
              className="px-3 py-1 rounded-full bg-neutral-900 hover:bg-neutral-800 ring-1 ring-white/[0.07] text-xs text-neutral-300 transition-colors cursor-pointer"
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Live Pipeline Shell (Concentric rounded-[20px] p-1 -> rounded-2xl well) */}
      {(isJobRunning || isJobFailed) && (
        <div className="studio-card p-1">
          <div className="studio-well p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2 h-2 rounded-full ${isJobFailed ? 'bg-red-500' : 'bg-[#5b92ff] animate-pulse'}`} />
                  <h2 className="text-sm font-medium text-neutral-100">
                    {isJobFailed ? 'Production paused on an error' : (activeJob.stage_message || 'Producing stick-figure film...')}
                  </h2>
                </div>
                <p className="text-xs text-neutral-500 font-mono tabular-nums">
                  {project?.title || project?.topic} • {activeJob.status.toUpperCase()} • {activeJob.progress || 0}%
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isJobFailed && (
                  <button
                    onClick={() => handleAutopilot(project.id)}
                    disabled={busy}
                    className="t-surface-primary px-4 py-2 rounded-[10px] text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Retry Checkpoint
                  </button>
                )}
                {isJobRunning && (
                  <button onClick={handleCancelJob} className="t-surface-outline px-3 py-2 rounded-[10px] text-xs flex items-center gap-1.5 cursor-pointer">
                    <XCircle className="w-3.5 h-3.5" /> Stop
                  </button>
                )}
                <button
                  onClick={() => handleDeleteProject(project.id)}
                  className="t-surface-outline px-3 py-2 rounded-[10px] text-xs text-red-400 hover:text-red-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full bg-neutral-900 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${isJobFailed ? 'bg-red-500' : 'bg-[#3b82f6]'}`}
                style={{ width: `${Math.max(3, activeJob.progress || 3)}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {PIPELINE_STAGES.map((st, idx) => {
                const isDone = currentStageIdx > idx || activeJob.status === 'completed';
                const isCurr = currentStageIdx === idx && isJobRunning;
                return (
                  <div
                    key={st.key}
                    className={`px-2.5 py-2 rounded-[10px] text-[11px] font-medium flex items-center gap-2 ${
                      isDone
                        ? 'bg-neutral-900 text-neutral-200 ring-1 ring-white/10'
                        : isCurr
                        ? 'bg-[#3074fe]/15 text-[#93c5fd] ring-1 ring-[#5b92ff]/40'
                        : 'bg-black/40 text-neutral-600 ring-1 ring-white/[0.04]'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isDone ? 'bg-emerald-400' : isCurr ? 'bg-[#5b92ff] animate-pulse' : 'bg-neutral-700'}`} />
                    <span className="truncate">{st.label}</span>
                  </div>
                );
              })}
            </div>

            {activeJob.error && (
              <div className="text-xs text-red-300 bg-red-950/30 ring-1 ring-red-500/30 rounded-xl p-3 font-mono">
                {activeJob.error}
              </div>
            )}

            {jobLogs.length > 0 && (
              <div className="bg-black ring-1 ring-white/[0.06] rounded-xl p-3 space-y-1 max-h-40 overflow-y-auto font-mono text-[11px]">
                <div className="text-neutral-500 flex items-center gap-1.5 mb-1">
                  <Terminal className="w-3 h-3" /> Worker Log
                </div>
                {jobLogs.slice(-14).map((l, i) => (
                  <div key={i} className={l.level === 'error' ? 'text-red-400' : l.level === 'success' ? 'text-emerald-400' : 'text-neutral-400'}>
                    <span className="text-neutral-600 mr-2">[{l.timestamp}]</span>{l.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Screening Room (Completed Video + Thumbnails + Packaging) */}
      {project?.video_path && (
        <div className="studio-card p-1">
          <div className="studio-well p-5 sm:p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#5b92ff]" />
                  <h2 className="text-base font-semibold tracking-[-0.02em] text-neutral-50">
                    {project.title || project.topic}
                  </h2>
                </div>
                <p className="text-xs text-neutral-500">1080p Hand-Inked Stick-Figure Master • -14 LUFS + Foley SFX</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={api.getScriptVideoUrl(project.id)}
                  download={`${(project.title || 'stick_film').replace(/[^a-z0-9]/gi, '_')}.mp4`}
                  className="t-surface-primary px-4 py-2 rounded-[10px] text-xs flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Download 1080p MP4
                </a>
                <button
                  onClick={() => handleDeleteProject(project.id)}
                  className="t-surface-outline px-3 py-2 rounded-[10px] text-xs text-neutral-400 hover:text-red-300 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-2">
                {!String(project.video_path || '').startsWith('s3://') && (
                  <div className="p-3 rounded-xl bg-amber-950/30 ring-1 ring-amber-500/30 text-xs text-amber-200 flex items-center justify-between gap-2">
                    <span>S3 bucket was full during upload. Click <b>Free S3</b> above then <b>Retry</b> to stream.</span>
                    <button onClick={() => handleAutopilot(project.id)} disabled={busy} className="t-surface-outline px-3 py-1 rounded-lg text-xs cursor-pointer">
                      Re-upload
                    </button>
                  </div>
                )}
                <div className="rounded-xl overflow-hidden ring-1 ring-white/10 bg-black">
                  <video controls src={api.getScriptVideoUrl(project.id)} className="w-full aspect-video" />
                </div>
              </div>

              <div className="space-y-4">
                {qcReport && (
                  <div className="p-4 rounded-xl bg-neutral-900 ring-1 ring-white/[0.08] space-y-3">
                    <div className="text-xs font-medium text-neutral-200 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" /> Studio QC
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                      <div className="p-2.5 rounded-lg bg-neutral-950 ring-1 ring-white/[0.05]">
                        <div className="text-neutral-500">Original Takes</div>
                        <div className="text-neutral-100 font-semibold mt-0.5">{qcReport.checks.originality.myTakeCount} beats</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-neutral-950 ring-1 ring-white/[0.05]">
                        <div className="text-neutral-500">Loudness</div>
                        <div className="text-neutral-100 font-semibold mt-0.5">{qcReport.checks.audio.integratedLufs ?? '-14'} LUFS</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-neutral-950 ring-1 ring-white/[0.05]">
                        <div className="text-neutral-500">Max Shot</div>
                        <div className="text-neutral-100 font-semibold mt-0.5">{qcReport.checks.pacing.maxBeatSec}s</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-neutral-950 ring-1 ring-white/[0.05]">
                        <div className="text-neutral-500">Vision Check</div>
                        <div className={`font-semibold mt-0.5 ${qcReport.checks.visionFrames.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {qcReport.checks.visionFrames.passed ? 'PASS' : 'REVIEW'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {thumbs.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-neutral-300">Rendered Thumbnails (1280×720)</div>
                    <div className="grid grid-cols-3 gap-2">
                      {thumbs.map((t: any, i: number) => (
                        <a
                          key={i}
                          href={`/api/script-studio/${project.id}/thumbnail/${i}`}
                          download={`thumb_${i}.png`}
                          className="group block rounded-lg overflow-hidden bg-neutral-900 ring-1 ring-white/10 hover:ring-white/25 transition-all"
                          title={`Download: ${t.headline}`}
                        >
                          <img src={`/api/script-studio/${project.id}/thumbnail/${i}`} alt={t.headline} className="w-full aspect-video object-cover" />
                          <div className="p-1.5 text-[10px] font-medium text-neutral-300 truncate group-hover:text-white">{t.headline}</div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {project.description && (
              <div className="border-t border-white/[0.07] pt-5 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 flex-1 min-w-[260px]">
                  <div className="text-xs font-medium text-neutral-300">YouTube Upload Description & Timestamps</div>
                  <pre className="p-3.5 rounded-xl bg-black ring-1 ring-white/[0.06] text-[11px] text-neutral-400 whitespace-pre-wrap max-h-40 overflow-y-auto font-mono">
                    {project.description}
                  </pre>
                </div>
                <button
                  onClick={() => copyText(`${project.title}\n\n${project.description}`, 'title & description')}
                  className="t-surface-outline px-3.5 py-2 rounded-[10px] text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Upload Kit
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Workbench Toggle */}
      <div className="border-t border-white/[0.07] pt-6 space-y-5">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setShowWorkbench((v) => !v)}
            className="t-surface-outline px-4 py-2 rounded-[10px] text-xs flex items-center gap-2 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showWorkbench ? 'Hide Storyboard & Manual Steps' : 'Inspect Storyboard & Manual Steps'}
            {beats.length > 0 && <span className="text-neutral-500 font-mono tabular-nums">({beats.length} scenes)</span>}
          </button>
        </div>

        {showWorkbench && (
          <div className="studio-card p-1">
            <div className="studio-well p-5 space-y-5">
              <div className="flex flex-wrap gap-1.5 border-b border-white/[0.07] pb-4">
                {STEPS.map((label, idx) => (
                  <button
                    key={label}
                    onClick={() => setStep(idx)}
                    className={`px-3 py-1.5 rounded-[9px] text-xs font-medium transition-all cursor-pointer ${
                      step === idx
                        ? 'bg-neutral-800 text-white ring-1 ring-white/15'
                        : 'text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.03]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {step === 0 && (
                <div className="space-y-3">
                  {candidates.length === 0 ? (
                    <p className="text-xs text-neutral-500">Enter a topic above and click <b>Angles</b> to explore 10 search-first concepts, or click <b>Create Animated Film</b> for 1-click production.</p>
                  ) : (
                    <div className="divide-y divide-white/[0.06] rounded-xl ring-1 ring-white/[0.08] bg-neutral-900/50 overflow-hidden">
                      {candidates.map((c: any) => (
                        <button
                          key={c.id}
                          onClick={() => handleSelectAngle(c.question, c.stance)}
                          className="w-full p-4 hover:bg-white/[0.04] text-left flex items-center justify-between gap-4 transition-colors cursor-pointer"
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-medium text-neutral-100">{c.question}</div>
                            <div className="text-[11px] text-[#5b92ff]">{c.stance}</div>
                            <div className="text-[11px] text-neutral-500">{c.whyTinyChannelWins}</div>
                          </div>
                          <ArrowRight className="w-4 h-4 text-neutral-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <textarea
                    value={researchUrls}
                    onChange={(e) => setResearchUrls(e.target.value)}
                    placeholder="Optional article URLs or study links (1 per line)..."
                    className="w-full h-20 bg-black ring-1 ring-white/10 rounded-xl p-3 text-xs text-neutral-200 font-mono outline-none"
                  />
                  <textarea
                    value={researchNotes}
                    onChange={(e) => setResearchNotes(e.target.value)}
                    placeholder="Optional notes or psychological studies..."
                    className="w-full h-20 bg-black ring-1 ring-white/10 rounded-xl p-3 text-xs text-neutral-200 outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button onClick={handleAutoResearch} disabled={busy} className="t-surface-primary px-4 py-2 rounded-[10px] text-xs cursor-pointer">
                      {busy ? 'Researching...' : 'Auto-Find Studies & Facts'}
                    </button>
                    <button onClick={handleResearch} disabled={busy} className="t-surface-outline px-4 py-2 rounded-[10px] text-xs cursor-pointer">
                      Use My Links Only
                    </button>
                  </div>
                  {facts.length > 0 && (
                    <div className="divide-y divide-white/[0.06] max-h-52 overflow-y-auto rounded-xl ring-1 ring-white/[0.08] bg-black">
                      {facts.map((f: any) => (
                        <div key={f.id} className="p-3 text-xs text-neutral-300">
                          <span className="text-[#5b92ff] font-mono mr-2">[{f.id}]</span>{f.claim}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-3">
                  {myTakes.map((val, idx) => (
                    <input
                      key={idx}
                      value={val}
                      onChange={(e) => setMyTakes((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                      placeholder={`Personal insight #${idx + 1}...`}
                      className="w-full bg-black ring-1 ring-white/10 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100 outline-none"
                    />
                  ))}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button onClick={handleAutoMyTakes} disabled={busy} className="t-surface-primary px-4 py-2 rounded-[10px] text-xs cursor-pointer">
                      {busy ? 'Drafting...' : 'Auto-Draft Insights'}
                    </button>
                    <button onClick={handleSaveMyTakes} disabled={busy} className="t-surface-outline px-4 py-2 rounded-[10px] text-xs cursor-pointer">
                      Save & Continue
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-neutral-200">Story Arc Chapters</span>
                    <div className="flex gap-2">
                      <button onClick={handleOutline} disabled={busy} className="t-surface-outline px-3.5 py-2 rounded-[10px] text-xs cursor-pointer">
                        {busy ? 'Outlining...' : 'Generate Outline'}
                      </button>
                      {outline.chapters?.length > 0 && (
                        <button onClick={handleGenerateScript} disabled={busy} className="t-surface-primary px-4 py-2 rounded-[10px] text-xs cursor-pointer">
                          {busy ? 'Choreographing...' : 'Write Stick Storyboard'}
                        </button>
                      )}
                    </div>
                  </div>
                  {outline.chapters?.length > 0 && (
                    <div className="divide-y divide-white/[0.06] rounded-xl ring-1 ring-white/[0.08] bg-black">
                      {outline.chapters.map((ch: any) => (
                        <div key={ch.index} className="p-3.5 space-y-1">
                          <div className="text-xs font-medium text-neutral-100">Chapter {ch.index}: {ch.title}</div>
                          <div className="text-[11px] text-neutral-400">{ch.questionAnswered}</div>
                          <div className="text-[11px] text-[#5b92ff]">Hook forward: {ch.openLoopOut}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-medium text-neutral-200 flex items-center gap-2 tabular-nums">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      Storyboard ({wordCount} words • {beats.length} stick scenes • {myTakeCount} takes)
                    </div>
                    <div className="flex gap-2">
                      <button onClick={handleSaveBeats} disabled={busy} className="t-surface-outline px-3.5 py-2 rounded-[10px] text-xs cursor-pointer">Save Edits</button>
                      <button onClick={handleApproveScript} disabled={busy} className="t-surface-primary px-4 py-2 rounded-[10px] text-xs cursor-pointer">Approve & Continue</button>
                    </div>
                  </div>
                  <div className="divide-y divide-white/[0.06] max-h-[440px] overflow-y-auto rounded-xl ring-1 ring-white/[0.08] bg-black">
                    {beats.map((b, idx) => (
                      <div key={b.id || idx} className="p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-500">
                          <span>
                            Ch.{b.chapterIndex} • {b.visual?.scene?.backdrop || 'cream_paper'} • {b.visual?.scene?.framing || 'medium_scene'} • {b.visual?.scene?.pose || 'idle'} ({b.visual?.scene?.expression || 'neutral'})
                            {b.visual?.scene?.prop && b.visual.scene.prop !== 'none' ? ` • prop:${b.visual.scene.prop}` : ''}
                          </span>
                          <button
                            onClick={() => setBeats((prev) => prev.map((item, i) => (i === idx ? { ...item, myTakeUsed: !item.myTakeUsed } : item)))}
                            className={`text-[11px] cursor-pointer ${b.myTakeUsed ? 'text-emerald-400' : 'text-neutral-500 hover:text-neutral-200'}`}
                          >
                            {b.myTakeUsed ? '✓ My Take' : '+ Tag My Take'}
                          </button>
                        </div>
                        <textarea
                          value={b.text}
                          onChange={(e) => setBeats((prev) => prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)))}
                          className="w-full bg-neutral-950 rounded-lg p-2.5 text-xs text-neutral-100 ring-1 ring-white/[0.06] outline-none"
                          rows={2}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select value={voiceProvider} onChange={(e) => setVoiceProvider(e.target.value as any)} className="bg-black ring-1 ring-white/10 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100">
                      <option value="elevenlabs">ElevenLabs Pro</option>
                      <option value="edge_tts">Edge TTS (Free)</option>
                    </select>
                    <input value={voiceId} onChange={(e) => setVoiceId(e.target.value)} className="bg-black ring-1 ring-white/10 rounded-xl px-3.5 py-2.5 text-xs text-neutral-100" placeholder="Voice ID" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={handleVoicePreview} disabled={busy} className="t-surface-outline px-4 py-2 rounded-[10px] text-xs flex items-center gap-1.5 cursor-pointer">
                      <Volume2 className="w-3.5 h-3.5" /> {busy ? 'Synthesizing...' : 'Preview 25s Voice'}
                    </button>
                    <button onClick={handleStartRender} disabled={busy || !project?.approved_at} className="t-surface-primary px-5 py-2 rounded-[10px] text-xs flex items-center gap-1.5 cursor-pointer">
                      <Play className="w-3.5 h-3.5" /> Render 1080p Film
                    </button>
                  </div>
                  {previewAudioUrl && <audio controls src={previewAudioUrl} className="w-full" />}
                </div>
              )}

              {step === 6 && (
                <div className="text-xs text-neutral-400">
                  Render status: <span className="text-neutral-100 font-medium">{activeJob?.status || project?.status || 'idle'}</span> ({activeJob?.progress || 0}%)
                </div>
              )}

              {step === 7 && (
                <div className="text-xs text-neutral-400">
                  {qcReport ? `QC Passed: ${qcReport.passed ? 'Yes' : 'Review'} • ${qcReport.checks.visionFrames.checkedFrames} frames checked` : 'Render a film first to inspect QC metrics.'}
                </div>
              )}

              {step === 8 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <input value={dropSec} onChange={(e) => setDropSec(e.target.value)} placeholder="Drop sec" className="w-28 bg-black ring-1 ring-white/10 rounded-xl px-3 py-2 text-xs text-neutral-100" />
                    <input value={dropNotes} onChange={(e) => setDropNotes(e.target.value)} placeholder="Retention note from YouTube Studio..." className="flex-1 bg-black ring-1 ring-white/10 rounded-xl px-3 py-2 text-xs text-neutral-100" />
                    <button onClick={handleRecordLesson} disabled={busy} className="t-surface-primary px-4 py-2 rounded-[10px] text-xs cursor-pointer">Save Lesson</button>
                  </div>
                  {lessons.slice(0, 5).map((l) => (
                    <div key={l.id} className="text-xs text-neutral-300 bg-black ring-1 ring-white/[0.06] p-3 rounded-xl">
                      <span className="text-[#5b92ff] font-medium">{l.pattern}:</span> {l.lesson}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
