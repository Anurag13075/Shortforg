import { initDatabase, isPostgresActive, registerHeartbeat, hasAnotherLiveInstance, CONTAINER_ID } from './db/index.js';
import { JobService } from './services/jobs.js';
import { ScriptStudioPipeline } from './services/scriptStudioPipeline.js';
import { LongformPipelineService } from './services/longformPipeline.js';
import { PipelineService } from './services/pipeline.js';

async function main() {
  console.log('========================================================');
  console.log(`🎬 ShortsForge Render Worker Starting (${CONTAINER_ID})...`);
  console.log(`   DB: ${isPostgresActive() ? 'PostgreSQL' : 'SQLite'}`);
  console.log('========================================================');

  await initDatabase();

  if (await hasAnotherLiveInstance('worker')) {
    console.warn('⚠️ Another live render worker container is already registered. Exiting to prevent duplicate processing.');
    process.exit(0);
  }

  await registerHeartbeat('worker');
  setInterval(() => { registerHeartbeat('worker').catch(() => {}); }, 15000);

  // Register job handlers
  JobService.registerHandler('script_render', async (job) => {
    const payload = JSON.parse(job.payload || '{}');
    await ScriptStudioPipeline.executeRenderJob(job.id, payload.scriptProjectId);
  });

  JobService.registerHandler('script_autopilot', async (job) => {
    const payload = JSON.parse(job.payload || '{}');
    await ScriptStudioPipeline.executeAutopilotJob(job.id, payload.scriptProjectId, payload.urls || [], payload.notes || '');
  });

  JobService.registerHandler('longform_legacy', async (job) => {
    const payload = JSON.parse(job.payload || '{}');
    await LongformPipelineService.runPipeline(payload.projectId);
  });

  JobService.registerHandler('shorts_project', async (job) => {
    const payload = JSON.parse(job.payload || '{}');
    await PipelineService.runProjectPipeline(payload.projectId);
  });

  await JobService.startWorkerLoop();
}

main().catch((err) => {
  console.error('Worker fatal error:', err);
  process.exit(1);
});
