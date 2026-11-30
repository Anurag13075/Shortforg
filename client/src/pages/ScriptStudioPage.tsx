import React, { useState, useEffect } from 'react';
import { Sparkles, Search, FileText, MessageSquare, ListTree, CheckCircle2, Volume2, Play, ShieldCheck, Package, TrendingDown, AlertTriangle } from 'lucide-react';
import { api } from '../api';

interface ScriptStudioPageProps {
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STEPS = [
  '1. Idea', '2. Research', '3. My Take', '4. Outline',
  '5. Script Gate', '6. Voice Preview', '7. Render', '8. QC Report', '9. Packaging & Learn'
];

export const ScriptStudioPage: React.FC<ScriptStudioPageProps> = ({ onToast }) => {
  const [projects, setProjects] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [project, setProject] = useState<any | null>(null);
  const [step, setStep] = useState<number>(0);
  const [busy, setBusy] = useState(false);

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

  // Learn loop
  const [lessons, setLessons] = useState<any[]>([]);
  const [dropSec, setDropSec] = useState('120');
  const [dropNotes, setDropNotes] = useState('');

  useEffect(() => {
    api.getScriptProjects().then(setProjects).catch(() => {});
    api.getLearnLessons().then(setLessons).catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeId) return;
    const load = () => {
      api.getScriptProject(activeId).then((p) => {
        setProject(p);
        try { setBeats(JSON.parse(p.beats_json || '[]')); } catch {}
      }).catch(() => {});
    };
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [activeId]);

  const handleGenerateIdeas = async () => {
    if (!topic.trim()) return onToast('Enter a GTA 6 topic first', 'error');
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
      onToast(`Extracted ${res.facts.length} paraphrased facts (no foreign video files kept)!`, 'success');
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
      onToast('Generated 3 sharp My Take opinions! Edit or save to continue.', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleAutopilot = async () => {
    setBusy(true);
    try {
      const urls = researchUrls.split('\n').map((u) => u.trim()).filter(Boolean);
      const res = await api.startScriptAutopilot({
        topic: topic.trim() || undefined,
        projectId: activeId || undefined,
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
      onToast('Auto-Pilot started! Generating research, script, voice, B-roll, 1080p render & QC automatically.', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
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
      if (res.similarityWarning) onToast(res.similarityWarning, 'info');
      onToast(`Script generated: ${res.wordCount} words (${res.myTakeCount} My Take uses)`, 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleApprove = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.saveScriptBeats(activeId, beats);
      const updated = await api.approveScript(activeId);
      setProject(updated);
      setStep(5);
      onToast('Script approved! Rendering is now unlocked.', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleVoicePreview = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await api.previewScriptVoice(activeId, voiceProvider, voiceId);
      setPreviewAudioUrl(`${res.audioUrl}?t=${Date.now()}`);
      onToast(res.isDraftVoice ? '30s DRAFT VOICE (edge-tts) preview ready!' : '30s ElevenLabs preview ready!', 'success');
    } catch (e: any) { onToast(e.message, 'error'); } finally { setBusy(false); }
  };

  const handleStartRender = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.startScriptRender(activeId);
      setStep(6);
      onToast('Render job queued on worker!', 'success');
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

  const candidates = (() => { try { return JSON.parse(project?.candidates_json || '[]'); } catch { return []; } })();
  const facts = (() => { try { return JSON.parse(project?.facts_json || '[]'); } catch { return []; } })();
  const outline = (() => { try { return JSON.parse(project?.outline_json || '{}'); } catch { return {}; } })();
  const qcReport = (() => { try { return JSON.parse(project?.qc_report_json || 'null'); } catch { return null; } })();
  const thumbs = (() => { try { return JSON.parse(project?.thumbnail_variants_json || '[]'); } catch { return []; } })();
  const wordCount = beats.reduce((acc, b) => acc + String(b.text || '').split(/\s+/).filter(Boolean).length, 0);
  const myTakeCount = beats.filter((b) => b.myTakeUsed).length;

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-white">Script Studio (1080p Documentary + 9:16 Shorts)</h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              MONETIZATION SAFE
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Search-first angle → Paraphrased research → Your My Take → Approved Script → Remotion + Vision QC
          </p>
        </div>
        <div className="flex items-center gap-2">
          {projects.length > 0 && (
            <select
              value={activeId || ''}
              onChange={(e) => setActiveId(e.target.value || null)}
              className="bg-black/40 border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-white"
            >
              <option value="">+ New Script Project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title || p.topic} ({p.status})</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Stepper */}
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

      {/* Live Auto-Pilot / Render Job Banner */}
      {project?.latestJob && (project.latestJob.status === 'queued' || project.latestJob.status === 'running') && (
        <div className="studio-card p-4 border-purple-500/40 bg-purple-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-purple-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 animate-spin text-purple-400" />
              Auto-Pilot / Render Running: {project.latestJob.stage_message || project.latestJob.stage}
            </span>
            <span className="font-mono text-purple-300">{project.latestJob.progress || 0}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-black/50 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 transition-all duration-500" style={{ width: `${project.latestJob.progress || 5}%` }} />
          </div>
        </div>
      )}

      {/* Step 0: Idea */}
      {step === 0 && (
        <div className="studio-card p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Enter topic (or leave blank to auto-pick a trending GTA 6 topic)..."
              className="flex-1 min-w-[260px] bg-black/40 border border-white/[0.1] rounded-xl px-4 py-2.5 text-sm text-white"
            />
            <button onClick={handleAutopilot} disabled={busy} className="px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-purple-600 to-emerald-500 text-white hover:opacity-90 cursor-pointer">
              <Sparkles className="w-4 h-4" /> {busy ? 'Starting...' : '1-Click Auto-Create Video'}
            </button>
            <button onClick={handleGenerateIdeas} disabled={busy} className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
              <Search className="w-4 h-4" /> {busy ? 'Searching...' : 'Find 10 Search Angles'}
            </button>
          </div>
          <p className="text-[11px] text-zinc-400">
            Tip: Click <span className="text-emerald-300 font-semibold">1-Click Auto-Create Video</span> to let AI automatically pick the angle, discover web/Wikipedia/YouTube sources, write your takes & script, fetch Pexels B-roll, render 1080p + Shorts, and run Vision QC!
          </p>
          {candidates.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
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
            <FileText className="w-4 h-4 text-purple-400" /> Research Sources (Articles, YouTube Audio Transcripts Only, Notes)
          </div>
          <textarea
            value={researchUrls}
            onChange={(e) => setResearchUrls(e.target.value)}
            placeholder="Paste article URLs or YouTube links (1 per line — zero video files downloaded)"
            className="w-full h-24 bg-black/40 border border-white/[0.1] rounded-xl p-3 text-xs text-white font-mono"
          />
          <textarea
            value={researchNotes}
            onChange={(e) => setResearchNotes(e.target.value)}
            placeholder="Paste raw notes or Rockstar details..."
            className="w-full h-24 bg-black/40 border border-white/[0.1] rounded-xl p-3 text-xs text-white"
          />
          <div className="flex flex-wrap gap-2">
            <button onClick={handleAutoResearch} disabled={busy} className="px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-purple-600 to-emerald-500 text-white hover:opacity-90 cursor-pointer">
              <Sparkles className="w-4 h-4" /> {busy ? 'Auto-Discovering...' : 'Auto-Find Sources & Build Facts'}
            </button>
            <button onClick={handleResearch} disabled={busy} className="btn-primary px-5 py-2.5 rounded-xl text-xs font-bold">
              {busy ? 'Extracting facts.json...' : 'Build facts.json from My Links Only'}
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
            <MessageSquare className="w-4 h-4 text-emerald-400" /> Your Original Opinions (My Take — woven in first person, min 3 uses in script)
          </div>
          {myTakes.map((val, idx) => (
            <input
              key={idx}
              value={val}
              onChange={(e) => setMyTakes((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
              placeholder={`My Take #${idx + 1} (e.g. I think Rockstar's wanted system will punish players who...)`}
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
          {(outline.chapters || []).map((ch: any) => (
            <div key={ch.index} className="p-3 rounded-xl bg-black/30 border border-white/[0.08] space-y-1">
              <div className="text-xs font-bold text-white">Chapter {ch.index}: {ch.title}</div>
              <div className="text-[11px] text-zinc-400">Answers: {ch.questionAnswered}</div>
              <div className="text-[11px] text-purple-300">Open Loop: {ch.openLoopOut}</div>
            </div>
          ))}
        </div>
      )}

      {/* Step 4: Script Review Gate */}
      {step === 4 && (
        <div className="studio-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
            <div className="text-xs text-zinc-300 font-mono">
              Words: <strong className="text-white">{wordCount}</strong> • Est Runtime: <strong className="text-white">{Math.round(wordCount / 155)}m</strong> • My Take Beats: <strong className={myTakeCount >= 3 ? 'text-emerald-400' : 'text-amber-400'}>{myTakeCount}/3</strong>
            </div>
            <button onClick={handleApprove} disabled={busy} className="btn-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Approve Script (Unlock Render)
            </button>
          </div>
          <div className="space-y-2 max-h-[420px] overflow-y-auto">
            {beats.map((b, idx) => (
              <div key={b.id || idx} className="p-3 rounded-xl bg-black/40 border border-white/[0.08] space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                  <span>{b.chapterTitle} • [{b.visual?.type}] {b.visual?.onScreenText || ''}</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(b.myTakeUsed)}
                      onChange={(e) => setBeats((prev) => prev.map((x, i) => (i === idx ? { ...x, myTakeUsed: e.target.checked } : x)))}
                    />
                    My Take
                  </label>
                </div>
                <textarea
                  value={b.text}
                  onChange={(e) => setBeats((prev) => prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)))}
                  className="w-full bg-black/30 border border-white/[0.06] rounded-lg p-2 text-xs text-white resize-none h-14"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 5: Voice Preview */}
      {step === 5 && (
        <div className="studio-card p-5 space-y-4">
          <div className="text-xs font-bold text-white flex items-center gap-2"><Volume2 className="w-4 h-4 text-purple-400" /> Voiceover Selection & 30s Preview</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select value={voiceProvider} onChange={(e) => setVoiceProvider(e.target.value as any)} className="bg-black/40 border border-white/[0.1] rounded-xl p-2.5 text-xs text-white">
              <option value="edge_tts">edge-tts — DRAFT VOICE (Free)</option>
              <option value="elevenlabs">ElevenLabs (Commercial Paid Plan)</option>
            </select>
            <input value={voiceId} onChange={(e) => setVoiceId(e.target.value)} className="bg-black/40 border border-white/[0.1] rounded-xl p-2.5 text-xs text-white font-mono" />
          </div>
          <div className="flex gap-3">
            <button onClick={handleVoicePreview} disabled={busy} className="px-4 py-2 rounded-xl bg-white/[0.08] text-xs font-bold text-white">
              {busy ? 'Synthesizing 30s...' : 'Generate 30s Voice Preview'}
            </button>
            <button onClick={handleStartRender} disabled={busy} className="btn-primary px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
              <Play className="w-4 h-4" /> Start Full Remotion Render
            </button>
          </div>
          {previewAudioUrl && <audio controls src={previewAudioUrl} className="w-full" />}
        </div>
      )}

      {/* Step 6: Render */}
      {step === 6 && (
        <div className="studio-card p-5 space-y-3">
          <div className="text-xs font-bold text-white">Render Job Status: {project?.latestJob?.status || project?.status}</div>
          <div className="text-xs font-mono text-purple-300">{project?.latestJob?.stage_message || 'Waiting for worker...'} ({project?.latestJob?.progress || 0}%)</div>
          {project?.video_path && (
            <video controls src={api.getScriptVideoUrl(project.id)} className="w-full rounded-xl aspect-video bg-black" />
          )}
        </div>
      )}

      {/* Step 7: QC Report */}
      {step === 7 && (
        <div className="studio-card p-5 space-y-3">
          <div className="text-xs font-bold text-white flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> QC Gate Report</div>
          {qcReport ? (
            <pre className="text-[11px] font-mono text-zinc-300 bg-black/50 p-3 rounded-xl overflow-auto max-h-80">{JSON.stringify(qcReport, null, 2)}</pre>
          ) : (
            <div className="text-xs text-zinc-500">Run render to generate qc_report.json.</div>
          )}
        </div>
      )}

      {/* Step 8: Packaging & Learn Loop */}
      {step === 8 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="studio-card p-5 space-y-3">
            <div className="text-xs font-bold text-white flex items-center gap-2"><Package className="w-4 h-4 text-purple-400" /> Packaging & AI Disclosure</div>
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={aiDisclosure} onChange={(e) => setAiDisclosure(e.target.checked)} />
              Video contains realistic AI-generated people, scenes, or events (YouTube AI Disclosure)
            </label>
            <textarea readOnly value={project?.description || ''} className="w-full h-40 bg-black/40 border border-white/[0.1] rounded-xl p-2.5 text-[11px] font-mono text-zinc-300" />
            {thumbs.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {thumbs.map((t: any, i: number) => (
                  <div key={i} className="p-2 rounded-lg bg-black/40 border border-white/[0.08] text-[10px] text-white font-bold">
                    {t.headline}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="studio-card p-5 space-y-3">
            <div className="text-xs font-bold text-white flex items-center gap-2"><TrendingDown className="w-4 h-4 text-amber-400" /> Learn Loop (Retention Drop Analyzer)</div>
            <div className="flex gap-2">
              <input value={dropSec} onChange={(e) => setDropSec(e.target.value)} placeholder="Drop timestamp (sec)" className="w-32 bg-black/40 border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-white" />
              <input value={dropNotes} onChange={(e) => setDropNotes(e.target.value)} placeholder="What happened in Studio graph?" className="flex-1 bg-black/40 border border-white/[0.1] rounded-lg px-3 py-1.5 text-xs text-white" />
              <button onClick={handleRecordLesson} disabled={busy} className="btn-primary px-3 py-1.5 rounded-lg text-xs font-bold">Log Lesson</button>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {lessons.map((l, i) => (
                <div key={l.id || i} className="p-2 rounded-lg bg-black/30 border border-white/[0.06] text-[11px] text-zinc-300">
                  <strong className="text-amber-300">{l.pattern}:</strong> {l.lesson}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
        Reused content is judged channel-wide even with permission. Always use original research + My Take opinions.
      </div>
    </div>
  );
};
