import fs from 'fs';
import path from 'path';

/**
 * CLI utility: scans assets/music and assets/sfx and writes licenses.json
 * Usage: tsx src/scripts/scanAudioLibrary.ts
 */
function scanDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  const files = fs.readdirSync(dirPath).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f));
  const outPath = path.join(dirPath, 'licenses.json');
  let existing: any[] = [];
  if (fs.existsSync(outPath)) {
    try { existing = JSON.parse(fs.readFileSync(outPath, 'utf-8')); } catch {}
  }
  const byFile = new Map(existing.map((e: any) => [e.filename, e]));

  const entries = files.map((filename) => {
    const prev = byFile.get(filename);
    if (prev) return prev;
    const cleanTitle = path.basename(filename, path.extname(filename)).replace(/[_-]+/g, ' ').trim();
    return {
      filename,
      title: cleanTitle,
      artist: 'YouTube Audio Library',
      mood: 'cinematic',
      attributionRequired: false
    };
  });

  fs.writeFileSync(outPath, JSON.stringify(entries, null, 2), 'utf-8');
  console.log(`✅ Wrote ${entries.length} entries to ${outPath}`);
}

scanDir(path.resolve(process.env.MUSIC_DIR || 'assets/music'));
scanDir(path.resolve(process.env.SFX_DIR || 'assets/sfx'));
