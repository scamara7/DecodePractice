// Downloads source clips into a cache folder outside the project. Files already there are kept.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const HF = 'https://huggingface.co/datasets/codepawl/';
export const CACHE = process.env.MOTION_CACHE || path.join(os.tmpdir(), 'padlevel-motion');

// curl, because it honours the proxy settings of the machine it runs on.
const curl = (url, file) => new Promise((resolve, reject) => {
  execFile('curl', ['-sSfL', '--connect-timeout', '15', '--max-time', '90', '--retry', '3', '--retry-delay', '3', '-o', file, url], (e, _, err) => (e ? reject(new Error(`${url}: ${err || e.message}`)) : resolve()));
});

/** CMU ids carry a title ("09_01-run"); the index maps the short id to the full one. */
async function cmuIndex() {
  const file = path.join(CACHE, 'cmu-metadata.jsonl');
  if (!existsSync(file)) await curl(`${HF}cmu-mocap-glb/resolve/main/metadata.jsonl`, file);
  const map = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const { id } = JSON.parse(line);
    map.set(id.split('-')[0], id);
  }
  return map;
}

/** ids: 'cmu:33_01' or 'style:Neutral_FR'. Returns a map from id to the local file. */
export async function fetchClips(ids, { parallel = 2, log = () => {} } = {}) {
  mkdirSync(CACHE, { recursive: true });
  const out = new Map();
  const todo = [];
  let index = null;
  for (const id of new Set(ids)) {
    const [lib, name] = id.split(':');
    const file = path.join(CACHE, `${lib}-${name}.glb`);
    out.set(id, file);
    if (existsSync(file) && statSync(file).size > 1000) continue;
    let url;
    if (lib === 'cmu') {
      index ||= await cmuIndex();
      const full = index.get(name);
      if (!full) throw new Error(`no such clip ${id}`);
      url = `${HF}cmu-mocap-glb/resolve/main/skeleton/${full}/${full}_skeleton.glb`;
    } else url = `${HF}100style-glb/resolve/main/skeleton/${name}/${name}_skeleton.glb`;
    todo.push({ id, url, file });
  }
  const worker = async () => {
    for (let job = todo.shift(); job; job = todo.shift()) {
      await curl(job.url, `${job.file}.part`);
      renameSync(`${job.file}.part`, job.file);
      log(`fetched ${job.id}`);
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await fetchClips(process.argv.slice(2), { log: console.log });
}
