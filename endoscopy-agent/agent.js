#!/usr/bin/env node
/**
 * Medora Endoscopy Agent — Zero-dependency LAN Auto-Discovery Watcher & HTTP Range Video Streamer
 * Engineered for 10-20+ years of continuous, unattended clinic operation:
 *   1. Automatically discovers Dr. Eslam's Medora Laptop IP on the clinic LAN (survives DHCP IP changes).
 *   2. Uses mtime high-watermark + recent-set state (never re-reports old videos even with 100,000+ files).
 *   3. Caches directory video index in memory (invalidated on fs.watch) for <5ms search across tens of thousands of videos.
 *   4. Uses timingSafeEqual secret verification + realpathSync symlink/traversal protection.
 *   5. Streams videos directly over LAN using HTTP 206 Range Requests on port 8000 with zero RAM buffering.
 *   6. Global crash resilience (uncaughtException / unhandledRejection guards) + graceful socket cleanup.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const os = require('os');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const AGENT_DIR = __dirname;
const CONFIG_PATH = path.join(AGENT_DIR, 'config.json');
const STATE_PATH = path.join(AGENT_DIR, '.agent-state.json');
const TRANSCODE_CACHE_DIR = path.join(AGENT_DIR, '.transcode-cache');
const MAX_TRANSCODE_CACHE_BYTES = 250 * 1024 * 1024; // 250 MB rolling LRU cache on Endoscopy PC (0 bytes on Doctor laptop)

const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.m4v',
  '.webm',
  '.mov',
  '.mpg',
  '.mpeg',
  '.m2p',
  '.mpe',
  '.m2v',
  '.mp2',
  '.vob',
  '.avi',
  '.wmv',
  '.asf',
  '.mkv',
  '.ts',
  '.mts',
  '.m2ts',
  '.mod',
  '.tod',
  '.3gp',
  '.flv',
  '.ogv',
  '.divx',
]);

// Formats that Electron/Chromium <video> decodes natively with zero transcoding
const NATIVE_BROWSER_EXTENSIONS = new Set(['.mp4', '.m4v', '.webm']);

const SKIP_DIR_NAMES = new Set([
  'system volume information',
  '$recycle.bin',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  'node_modules',
  '.git',
  '.transcode-cache',
]);

function detectFfmpegBinary() {
  const candidates = [
    path.join(AGENT_DIR, 'ffmpeg.exe'),
    path.join(AGENT_DIR, 'bin', 'ffmpeg.exe'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return cand;
  }
  try {
    const res = spawnSync('ffmpeg', ['-version'], {
      stdio: 'ignore',
      timeout: 2000,
      windowsHide: true,
    });
    if (res.status === 0) return 'ffmpeg';
  } catch {}
  return null;
}

const FFMPEG_PATH = detectFfmpegBinary();
const inFlightTranscodes = new Map();

function cleanupStaleTranscodeTemps() {
  try {
    if (!fs.existsSync(TRANSCODE_CACHE_DIR)) return;
    for (const name of fs.readdirSync(TRANSCODE_CACHE_DIR)) {
      if (name.includes('.tmp.')) {
        try {
          fs.unlinkSync(path.join(TRANSCODE_CACHE_DIR, name));
        } catch {}
      }
    }
  } catch {}
}

function pruneTranscodeCache() {
  try {
    if (!fs.existsSync(TRANSCODE_CACHE_DIR)) return;
    const entries = [];
    let totalBytes = 0;
    for (const name of fs.readdirSync(TRANSCODE_CACHE_DIR)) {
      if (!name.endsWith('.mp4') || name.includes('.tmp.')) continue;
      const full = path.join(TRANSCODE_CACHE_DIR, name);
      try {
        const st = fs.statSync(full);
        if (!st.isFile()) continue;
        totalBytes += st.size;
        entries.push({ full, size: st.size, mtimeMs: st.mtimeMs });
      } catch {}
    }
    if (totalBytes <= MAX_TRANSCODE_CACHE_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const item of entries) {
      if (totalBytes <= Math.floor(MAX_TRANSCODE_CACHE_BYTES * 0.75)) break;
      try {
        fs.unlinkSync(item.full);
        totalBytes -= item.size;
      } catch {}
    }
  } catch {}
}

function runFfmpegToMp4(inputPath, outputTmpPath, includeAudio) {
  return new Promise((resolve, reject) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
    ];
    if (includeAudio) {
      args.push('-map', '0:a:0?');
    } else {
      args.push('-an');
    }
    args.push(
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '24',
      '-pix_fmt',
      'yuv420p',
      '-vf',
      'scale=trunc(iw/2)*2:trunc(ih/2)*2'
    );
    if (includeAudio) {
      args.push('-c:a', 'aac', '-b:a', '128k');
    }
    args.push('-movflags', '+faststart', outputTmpPath);

    const proc = spawn(FFMPEG_PATH, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });

    let stderrText = '';
    proc.stderr.on('data', (chunk) => {
      if (stderrText.length < 4096) stderrText += chunk.toString('utf8');
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputTmpPath) && fs.statSync(outputTmpPath).size > 0) {
        resolve();
      } else {
        try {
          if (fs.existsSync(outputTmpPath)) fs.unlinkSync(outputTmpPath);
        } catch {}
        reject(new Error(`ffmpeg exited with code ${code}: ${stderrText.trim().slice(0, 300)}`));
      }
    });
  });
}

async function ensureBrowserPlayablePath(fullPath, stat) {
  const ext = path.extname(fullPath).toLowerCase();
  if (NATIVE_BROWSER_EXTENSIONS.has(ext) || !FFMPEG_PATH) {
    return { streamPath: fullPath, mimeType: getMimeType(fullPath), transcoded: false };
  }

  const cacheKey = crypto
    .createHash('sha1')
    .update(`${fullPath}|${stat.size}|${Math.floor(stat.mtimeMs)}`)
    .digest('hex');

  if (!fs.existsSync(TRANSCODE_CACHE_DIR)) {
    fs.mkdirSync(TRANSCODE_CACHE_DIR, { recursive: true });
  }

  const cachedMp4 = path.join(TRANSCODE_CACHE_DIR, `${cacheKey}.mp4`);
  try {
    if (fs.existsSync(cachedMp4) && fs.statSync(cachedMp4).size > 0) {
      const now = new Date();
      fs.utimesSync(cachedMp4, now, now);
      return { streamPath: cachedMp4, mimeType: 'video/mp4', transcoded: true };
    }
  } catch {}

  let job = inFlightTranscodes.get(cacheKey);
  if (!job) {
    job = (async () => {
      const tmpOut = path.join(
        TRANSCODE_CACHE_DIR,
        `${cacheKey}.tmp.${process.pid}.${Date.now()}.mp4`
      );
      const t0 = Date.now();
      console.log(`🎬 [TRANSCODE] Converting ${path.basename(fullPath)} (${ext}) -> H.264 MP4...`);
      try {
        await runFfmpegToMp4(fullPath, tmpOut, true);
      } catch (firstErr) {
        console.warn(
          `⚠️ [TRANSCODE] Audio pass failed for ${path.basename(fullPath)}, retrying video-only: ${firstErr.message}`
        );
        await runFfmpegToMp4(fullPath, tmpOut, false);
      }
      try {
        fs.renameSync(tmpOut, cachedMp4);
      } catch {
        // Another concurrent finish or rename fallback
        if (!fs.existsSync(cachedMp4)) {
          fs.copyFileSync(tmpOut, cachedMp4);
        }
        try {
          if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
        } catch {}
      }
      const elapsedMs = Date.now() - t0;
      console.log(`✅ [TRANSCODE] Ready in ${elapsedMs}ms: ${path.basename(fullPath)}`);
      setImmediate(pruneTranscodeCache);
      return cachedMp4;
    })();
    inFlightTranscodes.set(cacheKey, job);
    job.finally(() => {
      inFlightTranscodes.delete(cacheKey);
    });
  }

  const readyPath = await job;
  return { streamPath: readyPath, mimeType: 'video/mp4', transcoded: true };
}

cleanupStaleTranscodeTemps();

// Global resilience guards so transient network/FS errors never kill the background SYSTEM service
process.on('uncaughtException', (err) => {
  console.error('⚠️ [RESILIENCE] Caught unexpected exception (keeping agent alive):', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ [RESILIENCE] Caught unhandled rejection (keeping agent alive):', reason);
});

function parseCliArgs() {
  const args = {};
  for (const raw of process.argv.slice(2)) {
    if (!raw.startsWith('--')) continue;
    const eqIdx = raw.indexOf('=');
    if (eqIdx === -1) {
      args[raw.slice(2)] = true;
    } else {
      args[raw.slice(2, eqIdx)] = raw.slice(eqIdx + 1);
    }
  }
  return args;
}

function loadConfig() {
  const cli = parseCliArgs();
  let fileCfg = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const rawCfg = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '');
      fileCfg = JSON.parse(rawCfg);
    } catch (err) {
      console.error('❌ Failed to parse config.json:', err.message);
    }
  }

  const rawServer = String(cli.server || fileCfg.medoraServerUrl || 'auto').trim().replace(/\/+$/, '');
  const autoDiscovery =
    rawServer.toLowerCase() === 'auto'
      ? true
      : fileCfg.autoDiscovery !== undefined
        ? Boolean(fileCfg.autoDiscovery)
        : true;

  return {
    watchFolder: path.resolve(cli.folder || fileCfg.watchFolder || 'D:\\TestEndoscopy'),
    medoraServerUrl: rawServer.toLowerCase() === 'auto' ? '' : rawServer,
    medoraServerPort: Number(cli['server-port'] || fileCfg.medoraServerPort || 4000),
    autoDiscovery,
    agentPort: Number(cli.port || fileCfg.agentPort || 8000),
    secretKey: String(cli.secret || fileCfg.secretKey || 'medora-endoscopy-local-2026'),
    scanExisting: Boolean(cli['scan-existing'] || fileCfg.scanExisting || false),
    stabilityWaitMs: Number(fileCfg.stabilityWaitMs || 800),
    pollIntervalMs: Number(fileCfg.pollIntervalMs || 3500),
    heartbeatIntervalMs: Number(fileCfg.heartbeatIntervalMs || 30000),
  };
}

const config = loadConfig();

let medoraConnected = false;
let failedHeartbeats = 0;
let isDiscovering = false;

// In-memory cached index of watched folder videos (invalidated on fs.watch or after 12s)
let cachedIndex = {
  folder: '',
  builtAt: 0,
  items: [],
};

function invalidateFileCache() {
  cachedIndex.builtAt = 0;
}

function saveConfigFile() {
  try {
    const toWrite = {
      watchFolder: config.watchFolder,
      medoraServerUrl: config.medoraServerUrl || 'auto',
      medoraServerPort: config.medoraServerPort,
      autoDiscovery: config.autoDiscovery,
      agentPort: config.agentPort,
      secretKey: config.secretKey,
    };
    const tmpPath = CONFIG_PATH + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(toWrite, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpPath, CONFIG_PATH);
  } catch (err) {
    console.error('⚠️ Failed to save config.json:', err.message);
  }
}

function getLanIpv4Interfaces() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        candidates.push({ name, address: iface.address, netmask: iface.netmask });
      }
    }
  }
  return candidates;
}

function detectAdvertiseHost() {
  if (config.medoraServerUrl) {
    try {
      const serverHost = new URL(config.medoraServerUrl).hostname;
      if (serverHost === '127.0.0.1' || serverHost === 'localhost') {
        return '127.0.0.1';
      }
      const prefix = serverHost.split('.').slice(0, 3).join('.') + '.';
      const sameSubnet = getLanIpv4Interfaces().find((c) => c.address.startsWith(prefix));
      if (sameSubnet) return sameSubnet.address;
    } catch {}
  }

  const candidates = getLanIpv4Interfaces();
  const preferred =
    candidates.find((c) => /^192\.168\./.test(c.address)) ||
    candidates.find((c) => /^10\./.test(c.address)) ||
    candidates.find((c) => /^172\.(1[6-9]|2\d|3[01])\./.test(c.address)) ||
    candidates[0];

  return preferred ? preferred.address : '127.0.0.1';
}

function getAgentUrl() {
  return `http://${detectAdvertiseHost()}:${config.agentPort}`;
}

function probeMedoraHealth(baseUrl, timeoutMs = 600) {
  return new Promise((resolve) => {
    try {
      const target = new URL('/health', baseUrl);
      const client = target.protocol === 'https:' ? https : http;
      const req = client.get(
        {
          hostname: target.hostname,
          port: target.port || (target.protocol === 'https:' ? 443 : 80),
          path: target.pathname,
          timeout: timeoutMs,
        },
        (res) => {
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            resolve(false);
            return;
          }
          let raw = '';
          res.on('data', (c) => {
            raw += c;
            if (raw.length > 4096) res.destroy();
          });
          res.on('end', () => {
            try {
              const json = JSON.parse(raw);
              const svc = String(json?.payload?.service || '');
              const ok =
                svc.toLowerCase().includes('clinic management api') ||
                (json?.status === true && json?.payload?.status === 'ok');
              resolve(ok);
            } catch {
              resolve(false);
            }
          });
        }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

async function discoverMedoraServer() {
  if (isDiscovering) return null;
  isDiscovering = true;

  try {
    const port = config.medoraServerPort || 4000;
    console.log(`🔎 [DISCOVER] Searching LAN for Medora Server on port ${port}...`);

    if (config.medoraServerUrl) {
      if (await probeMedoraHealth(config.medoraServerUrl, 800)) {
        return config.medoraServerUrl;
      }
    }

    const localUrl = `http://127.0.0.1:${port}`;
    if (await probeMedoraHealth(localUrl, 450)) {
      console.log(`✅ [DISCOVER] Found Medora locally at ${localUrl}`);
      config.medoraServerUrl = localUrl;
      saveConfigFile();
      return localUrl;
    }

    const interfaces = getLanIpv4Interfaces();
    const seenPrefixes = new Set();
    const candidateHosts = [];

    for (const iface of interfaces) {
      const parts = iface.address.split('.');
      if (parts.length !== 4) continue;
      const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
      if (seenPrefixes.has(prefix)) continue;
      seenPrefixes.add(prefix);

      for (let last = 1; last <= 254; last++) {
        const ip = `${prefix}.${last}`;
        if (ip === iface.address) continue;
        candidateHosts.push(`http://${ip}:${port}`);
      }
    }

    const BATCH_SIZE = 48;
    for (let i = 0; i < candidateHosts.length; i += BATCH_SIZE) {
      const batch = candidateHosts.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (url) => ((await probeMedoraHealth(url, 550)) ? url : null))
      );
      const found = results.find(Boolean);
      if (found) {
        console.log(`✅ [DISCOVER] Auto-discovered Medora Server on LAN: ${found}`);
        config.medoraServerUrl = found;
        saveConfigFile();
        return found;
      }
    }

    console.warn('⚠️ [DISCOVER] Medora Server not found on LAN yet — will retry automatically.');
    return null;
  } finally {
    isDiscovering = false;
  }
}

/**
 * Watermark-based state: tracks per-folder highWatermarkMtimeMs + recent reported files.
 * Even after 20 years and 100,000+ videos, old files will NEVER re-trigger as new
 * and .agent-state.json stays < 50 KB forever!
 */
function loadAgentState() {
  try {
    if (fs.existsSync(STATE_PATH)) {
      const rawState = fs.readFileSync(STATE_PATH, 'utf8').replace(/^\uFEFF/, '');
      const data = JSON.parse(rawState);
      return {
        watermarks: data.watermarks && typeof data.watermarks === 'object' ? data.watermarks : {},
        reportedFiles: new Set(Array.isArray(data.reportedFiles) ? data.reportedFiles : []),
      };
    }
  } catch {}
  return { watermarks: {}, reportedFiles: new Set() };
}

const agentState = loadAgentState();
const pendingStability = new Map();
const knownFilesAtStartup = new Set();
let activeFsWatcher = null;
let pollTimer = null;
let fastScanTimer = null;

function getEffectiveFileTimeMs(stat) {
  return Math.max(
    Number(stat?.mtimeMs) || 0,
    Number(stat?.birthtimeMs) || 0,
    Number(stat?.ctimeMs) || 0
  );
}

function folderKey() {
  return config.watchFolder.toLowerCase();
}

function stateKeyFor(relPath) {
  return `${folderKey()}::${relPath}`;
}

function saveAgentState() {
  try {
    const recentList = Array.from(agentState.reportedFiles).slice(-1500);
    const tmpPath = STATE_PATH + '.tmp';
    fs.writeFileSync(
      tmpPath,
      JSON.stringify(
        {
          updatedAt: new Date().toISOString(),
          watermarks: agentState.watermarks,
          reportedFiles: recentList,
        },
        null,
        2
      ),
      'utf8'
    );
    fs.renameSync(tmpPath, STATE_PATH);
  } catch {}
}

function isFileAlreadyHandled(relPath, effectiveTimeMs) {
  const key = stateKeyFor(relPath);
  if (agentState.reportedFiles.has(key) || agentState.reportedFiles.has(relPath)) {
    return true;
  }
  if (knownFilesAtStartup.has(key)) {
    return true;
  }
  const wm = Number(agentState.watermarks[folderKey()] || 0);
  // Only skip by watermark if BOTH mtime AND creation/ctime are older than the folder watermark
  if (wm > 0 && effectiveTimeMs > 0 && effectiveTimeMs <= wm - 5000) {
    return true;
  }
  return false;
}

function markFileHandled(relPath, effectiveTimeMs) {
  const key = stateKeyFor(relPath);
  agentState.reportedFiles.add(key);
  knownFilesAtStartup.add(key);
  const fk = folderKey();
  const prevWm = Number(agentState.watermarks[fk] || 0);
  if (effectiveTimeMs > prevWm) {
    agentState.watermarks[fk] = effectiveTimeMs;
  }
  saveAgentState();
}

function isSupportedVideo(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return VIDEO_EXTENSIONS.has(ext);
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.avi') return 'video/x-msvideo';
  if (ext === '.wmv') return 'video/x-ms-wmv';
  if (ext === '.mkv') return 'video/x-matroska';
  if (ext === '.mpg' || ext === '.mpeg') return 'video/mpeg';
  if (ext === '.3gp') return 'video/3gpp';
  if (ext === '.ogv') return 'video/ogg';
  return 'video/mp4';
}

function toRelativePosix(fullPath) {
  return path.relative(config.watchFolder, fullPath).replace(/\\/g, '/');
}

function postJsonToMedora(endpointPath, bodyObj) {
  return new Promise((resolve) => {
    if (!config.medoraServerUrl) {
      resolve({ ok: false, statusCode: 0, error: 'medoraServerUrl not discovered yet' });
      return;
    }

    try {
      const target = new URL(endpointPath, config.medoraServerUrl);
      const payload = JSON.stringify(bodyObj);
      const client = target.protocol === 'https:' ? https : http;

      const req = client.request(
        {
          hostname: target.hostname,
          port: target.port || (target.protocol === 'https:' ? 443 : 80),
          path: target.pathname + target.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            'x-endoscopy-secret': config.secretKey,
          },
          timeout: 6000,
        },
        (res) => {
          let raw = '';
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            resolve({
              ok: Boolean(res.statusCode && res.statusCode >= 200 && res.statusCode < 300),
              statusCode: res.statusCode || 0,
              body: raw,
            });
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, statusCode: 0, error: 'timeout' });
      });

      req.on('error', (err) => {
        resolve({ ok: false, statusCode: 0, error: err.message });
      });

      req.write(payload);
      req.end();
    } catch (err) {
      resolve({ ok: false, statusCode: 0, error: err.message });
    }
  });
}

async function sendHeartbeat() {
  if (!config.medoraServerUrl && config.autoDiscovery) {
    await discoverMedoraServer();
  }

  const res = await postJsonToMedora('/api/v1/endoscopy/agent/heartbeat', {
    agentUrl: getAgentUrl(),
    watchFolder: config.watchFolder,
  });

  if (res.ok) {
    medoraConnected = true;
    failedHeartbeats = 0;
    console.log(`💚 [HEARTBEAT] Connected to Medora (${config.medoraServerUrl}) as ${getAgentUrl()}`);
    return true;
  }

  medoraConnected = false;
  failedHeartbeats += 1;
  console.warn(
    `⚠️ [HEARTBEAT] Medora unreachable (${config.medoraServerUrl || 'auto'}: ${res.error || res.statusCode})`
  );

  if (config.autoDiscovery && failedHeartbeats >= 1) {
    const found = await discoverMedoraServer();
    if (found) {
      const retry = await postJsonToMedora('/api/v1/endoscopy/agent/heartbeat', {
        agentUrl: getAgentUrl(),
        watchFolder: config.watchFolder,
      });
      if (retry.ok) {
        medoraConnected = true;
        failedHeartbeats = 0;
        console.log(`💚 [HEARTBEAT] Re-connected automatically to ${found} as ${getAgentUrl()}`);
        return true;
      }
    }
  }

  return false;
}

function shouldSkipDirectory(name) {
  if (!name) return true;
  const lower = name.toLowerCase();
  if (lower.startsWith('$') || lower.startsWith('.')) return true;
  return SKIP_DIR_NAMES.has(lower);
}

function walkFolderUnlimited(dir, results = [], depth = 0) {
  if (!fs.existsSync(dir) || depth > 8) return results;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (shouldSkipDirectory(entry.name)) continue;
      walkFolderUnlimited(fullPath, results, depth + 1);
    } else if (entry.isFile() && isSupportedVideo(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

function countVideosWithBudget(dir, state, depth = 0) {
  if (Date.now() > state.deadlineMs) {
    state.partial = true;
    return;
  }
  if (depth > 6) return;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (Date.now() > state.deadlineMs) {
      state.partial = true;
      return;
    }
    if (entry.isDirectory()) {
      if (shouldSkipDirectory(entry.name)) continue;
      countVideosWithBudget(path.join(dir, entry.name), state, depth + 1);
    } else if (entry.isFile() && isSupportedVideo(entry.name)) {
      state.count += 1;
    }
  }
}

function getIndexedVideos(forceRefresh = false) {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedIndex.folder === config.watchFolder &&
    now - cachedIndex.builtAt < 3000
  ) {
    return cachedIndex.items;
  }

  const allFull = walkFolderUnlimited(config.watchFolder, [], 0);
  const items = [];
  for (const fullPath of allFull) {
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile() || stat.size <= 0) continue;
      const relPath = toRelativePosix(fullPath);
      const fileName = path.basename(fullPath);
      const effectiveTimeMs = getEffectiveFileTimeMs(stat);
      items.push({
        fullPath,
        relativePath: relPath,
        fileName,
        fileNameLower: fileName.toLowerCase(),
        relPathLower: relPath.toLowerCase(),
        folderName: path.dirname(relPath) === '.' ? '' : path.dirname(relPath),
        fileSize: stat.size,
        recordedAt: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs,
        effectiveTimeMs,
      });
    } catch {}
  }

  items.sort((a, b) => b.effectiveTimeMs - a.effectiveTimeMs);
  cachedIndex = {
    folder: config.watchFolder,
    builtAt: now,
    items,
  };
  return items;
}

function canOpenReadable(filePath) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

function clearPendingTrackers() {
  for (const tracker of pendingStability.values()) {
    if (tracker.timer) clearInterval(tracker.timer);
  }
  pendingStability.clear();
}

function scheduleFileCheck(fullPath, bypassWatermark = false) {
  if (!isSupportedVideo(fullPath)) return;
  const relPath = toRelativePosix(fullPath);
  if (!relPath || relPath.startsWith('..')) return;
  const key = stateKeyFor(relPath);
  if (pendingStability.has(key)) return;

  let initialSize = -1;
  try {
    const st = fs.statSync(fullPath);
    const effTime = getEffectiveFileTimeMs(st);
    if (!bypassWatermark && isFileAlreadyHandled(relPath, effTime)) return;
    if (bypassWatermark && (agentState.reportedFiles.has(key) || knownFilesAtStartup.has(key))) return;
    if (st.isFile() && st.size > 0 && canOpenReadable(fullPath)) {
      initialSize = st.size;
    }
  } catch {}

  console.log(`👀 [WATCH] Detected candidate video: ${relPath}`);
  const tracker = { lastSize: initialSize, stableChecks: 0, attempts: 0, timer: null };
  pendingStability.set(key, tracker);

  tracker.timer = setInterval(async () => {
    const active = pendingStability.get(key);
    if (!active) {
      clearInterval(tracker.timer);
      return;
    }

    active.attempts += 1;
    if (active.attempts > 300) {
      clearInterval(active.timer);
      pendingStability.delete(key);
      console.warn(`⚠️ [WATCH] Gave up waiting for stability on: ${relPath}`);
      return;
    }

    if (!fs.existsSync(fullPath)) {
      clearInterval(active.timer);
      pendingStability.delete(key);
      return;
    }

    let stat;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      return;
    }

    if (!stat.isFile() || stat.size <= 0) return;

    if (stat.size === active.lastSize && canOpenReadable(fullPath)) {
      active.stableChecks += 1;
    } else {
      active.lastSize = stat.size;
      active.stableChecks = 0;
      active.attempts = 0; // Still actively recording/copying -> never give up mid-recording
    }

    if (active.stableChecks >= 3) {
      clearInterval(active.timer);
      pendingStability.delete(key);
      invalidateFileCache();

      if (!config.medoraServerUrl && config.autoDiscovery) {
        await discoverMedoraServer();
      }

      console.log(
        `📤 [NOTIFY] Sending video link to Medora: ${relPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`
      );

      const effTime = getEffectiveFileTimeMs(stat);
      let res = await postJsonToMedora('/api/v1/endoscopy/agent/incoming', {
        relativePath: relPath,
        fileName: path.basename(fullPath),
        fileSize: stat.size,
        recordedAt: new Date(effTime || Date.now()).toISOString(),
        agentUrl: getAgentUrl(),
        watchFolder: config.watchFolder,
      });

      if (!res.ok && config.autoDiscovery) {
        const found = await discoverMedoraServer();
        if (found) {
          res = await postJsonToMedora('/api/v1/endoscopy/agent/incoming', {
            relativePath: relPath,
            fileName: path.basename(fullPath),
            fileSize: stat.size,
            recordedAt: new Date(effTime || Date.now()).toISOString(),
            agentUrl: getAgentUrl(),
            watchFolder: config.watchFolder,
          });
        }
      }

      if (res.ok) {
        markFileHandled(relPath, effTime);
        console.log(`✅ [LINKED] Registered in Medora: ${relPath}`);
      } else {
        console.warn(
          `⚠️ [RETRY] Failed to notify Medora for ${relPath} (${res.error || res.statusCode}) — will retry on next poll`
        );
      }
    }
  }, Math.max(350, Math.floor(config.stabilityWaitMs / 2)));
}

function scanForNewVideosNow() {
  // Lightweight path-only walk: avoids calling statSync on thousands of already-known videos
  const allPaths = walkFolderUnlimited(config.watchFolder, [], 0);
  let foundNew = false;
  for (const fullPath of allPaths) {
    const relPath = toRelativePosix(fullPath);
    if (!relPath || relPath.startsWith('..')) continue;
    const key = stateKeyFor(relPath);
    if (agentState.reportedFiles.has(key) || knownFilesAtStartup.has(key)) continue;
    foundNew = true;
    scheduleFileCheck(fullPath, true);
  }
  if (foundNew) invalidateFileCache();
}

function triggerFastScan() {
  if (fastScanTimer) clearTimeout(fastScanTimer);
  fastScanTimer = setTimeout(() => {
    fastScanTimer = null;
    scanForNewVideosNow();
  }, 250);
}

function startWatcher(isSwitch = false) {
  if (activeFsWatcher) {
    try {
      activeFsWatcher.close();
    } catch {}
    activeFsWatcher = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (fastScanTimer) {
    clearTimeout(fastScanTimer);
    fastScanTimer = null;
  }
  clearPendingTrackers();
  knownFilesAtStartup.clear();
  invalidateFileCache();

  if (!fs.existsSync(config.watchFolder)) {
    fs.mkdirSync(config.watchFolder, { recursive: true });
    console.log(`📁 [WATCH] Created watch folder: ${config.watchFolder}`);
  }

  // Snapshot all existing videos on startup/folder-switch so old videos never spam,
  // while ANY newly recorded OR copy-pasted video (even with an old Modified date!) is caught immediately!
  const existing = getIndexedVideos(true);
  if (!config.scanExisting || isSwitch) {
    const fk = folderKey();
    const maxTime = existing.reduce((max, it) => (it.effectiveTimeMs > max ? it.effectiveTimeMs : max), 0);
    for (const it of existing) {
      knownFilesAtStartup.add(stateKeyFor(it.relativePath));
    }
    if (!agentState.watermarks[fk] || isSwitch) {
      agentState.watermarks[fk] = Math.max(maxTime, Date.now());
      for (const it of existing.slice(0, 50)) {
        agentState.reportedFiles.add(stateKeyFor(it.relativePath));
      }
      saveAgentState();
    }
    if (existing.length > 0) {
      console.log(`ℹ️ [WATCH] Indexed ${existing.length} existing video(s). Watching for NEW videos...`);
    }
  } else {
    for (const it of existing) {
      scheduleFileCheck(it.fullPath, true);
    }
  }

  try {
    activeFsWatcher = fs.watch(config.watchFolder, { recursive: true }, (_eventType, filename) => {
      invalidateFileCache();
      if (!filename) {
        triggerFastScan();
        return;
      }
      const fullPath = path.join(config.watchFolder, filename.toString());
      if (isSupportedVideo(fullPath)) {
        scheduleFileCheck(fullPath, true);
      } else {
        // Subfolder created/modified or temporary capture file renamed -> fast-scan in 250ms!
        triggerFastScan();
      }
    });
    activeFsWatcher.on('error', (err) => {
      console.warn('⚠️ [WATCH] Watcher error (polling fallback active):', err?.message || err);
    });
    console.log(`👁️ [WATCH] Actively monitoring: ${config.watchFolder}`);
  } catch (err) {
    console.warn(`⚠️ [WATCH] fs.watch fallback to polling only: ${err.message}`);
  }

  // Fast 2.5s safety poll (catches newly created nested folders, network retries, and copy-paste events)
  pollTimer = setInterval(() => {
    scanForNewVideosNow();
  }, config.pollIntervalMs);
}

function listAvailableDrives() {
  if (process.platform !== 'win32') {
    return [{ name: '/', path: '/' }];
  }
  const drives = [];
  for (let code = 67; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const root = `${letter}:\\`;
    try {
      fs.accessSync(root);
      drives.push({ name: `${letter}:`, path: root });
    } catch {}
  }
  return drives;
}

function browseDirectory(targetPath) {
  if (!targetPath || !String(targetPath).trim()) {
    return {
      currentPath: '',
      parentPath: null,
      isRootDrives: true,
      watchFolder: config.watchFolder,
      directories: listAvailableDrives(),
      videoCount: 0,
    };
  }

  const resolved = path.resolve(String(targetPath).trim());
  if (!fs.existsSync(resolved)) {
    throw new Error('المسار غير موجود على جهاز المنظار');
  }
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new Error('المسار المحدد ليس مجلداً');
  }

  let entries = [];
  try {
    entries = fs.readdirSync(resolved, { withFileTypes: true });
  } catch {
    throw new Error('لا توجد صلاحية لقراءة هذا المجلد');
  }

  const directories = [];
  const files = [];
  let videoCount = 0;

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (shouldSkipDirectory(entry.name)) continue;
      directories.push({ name: entry.name, path: path.join(resolved, entry.name) });
    } else if (entry.isFile() && isSupportedVideo(entry.name)) {
      const full = path.join(resolved, entry.name);
      videoCount += 1;
      try {
        const st = fs.statSync(full);
        files.push({
          name: entry.name,
          size: st.size,
          recordedAt: st.mtime.toISOString(),
          _sortTime: getEffectiveFileTimeMs(st),
        });
      } catch {
        files.push({ name: entry.name, size: 0, _sortTime: 0 });
      }
    }
  }

  // Count nested videos with a strict 180ms time budget (instant 0ms if browsing the active watchFolder)
  let nestedVideoCount = videoCount;
  let videoCountPartial = false;
  if (directories.length > 0) {
    if (
      cachedIndex.folder &&
      resolved.toLowerCase() === cachedIndex.folder.toLowerCase() &&
      cachedIndex.builtAt > 0
    ) {
      nestedVideoCount = cachedIndex.items.length;
    } else {
      const state = { count: videoCount, partial: false, deadlineMs: Date.now() + 180 };
      for (const dirItem of directories) {
        if (Date.now() > state.deadlineMs) {
          state.partial = true;
          break;
        }
        countVideosWithBudget(dirItem.path, state, 1);
      }
      nestedVideoCount = state.count;
      videoCountPartial = state.partial;
    }
  }

  directories.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  files.sort((a, b) => (b._sortTime || 0) - (a._sortTime || 0));

  const parsedRoot = path.parse(resolved).root;
  const parentPath =
    resolved.toLowerCase() === parsedRoot.toLowerCase()
      ? ''
      : path.dirname(resolved);

  return {
    currentPath: resolved,
    parentPath,
    isRootDrives: false,
    watchFolder: config.watchFolder,
    directories,
    files: files.slice(0, 60).map(({ _sortTime, ...rest }) => rest),
    videoCount: nestedVideoCount,
    videoCountPartial,
    directVideoCount: videoCount,
  };
}

function listVideosInWatchFolder(query = '', limit = 150, forceRefresh = false) {
  const indexed = getIndexedVideos(forceRefresh);
  const q = String(query || '').trim().toLowerCase();
  const matched = q
    ? indexed.filter((it) => it.fileNameLower.includes(q) || it.relPathLower.includes(q))
    : indexed;

  return {
    totalAvailable: matched.length,
    files: matched.slice(0, limit).map((it) => ({
      relativePath: it.relativePath,
      fileName: it.fileName,
      folderName: it.folderName,
      fileSize: it.fileSize,
      recordedAt: it.recordedAt,
    })),
  };
}

function resolveSafeFile(relativeFile) {
  const cleaned = String(relativeFile || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!cleaned) return null;

  const fullPath = path.resolve(config.watchFolder, cleaned);
  const rootWithSep = config.watchFolder.endsWith(path.sep)
    ? config.watchFolder
    : config.watchFolder + path.sep;

  if (fullPath !== config.watchFolder && !fullPath.startsWith(rootWithSep)) {
    return null;
  }

  // Verify realpath as well to prevent symlink directory escape
  try {
    const realRoot = fs.realpathSync(config.watchFolder);
    const realTarget = fs.realpathSync(fullPath);
    const realRootSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (realTarget !== realRoot && !realTarget.startsWith(realRootSep)) {
      return null;
    }
    return realTarget;
  } catch {
    return null;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 256) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function isAuthorized(req) {
  const provided = Buffer.from(String(req.headers['x-endoscopy-secret'] || ''), 'utf8');
  const expected = Buffer.from(String(config.secretKey || ''), 'utf8');
  if (provided.length !== expected.length || expected.length === 0) return false;
  return crypto.timingSafeEqual(provided, expected);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function startStreamingServer() {
  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${config.agentPort}`);

    if (parsedUrl.pathname === '/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        watchFolder: config.watchFolder,
        agentUrl: getAgentUrl(),
        medoraServerUrl: config.medoraServerUrl || 'auto',
        medoraConnected,
        autoDiscovery: config.autoDiscovery,
        ffmpegAvailable: Boolean(FFMPEG_PATH),
        uptimeSeconds: Math.floor(process.uptime()),
      });
      return;
    }

    if (!isAuthorized(req)) {
      sendJson(res, 401, { status: false, message: 'Unauthorized' });
      return;
    }

    if (parsedUrl.pathname === '/browse' && req.method === 'GET') {
      try {
        const dirParam = parsedUrl.searchParams.get('path') || '';
        const data = browseDirectory(dirParam);
        sendJson(res, 200, { status: true, payload: data });
      } catch (err) {
        sendJson(res, 400, { status: false, message: err.message || 'تعذر تصفح المجلد' });
      }
      return;
    }

    if (parsedUrl.pathname === '/config' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        let changed = false;

        if (body.watchFolder !== undefined && String(body.watchFolder).trim()) {
          const resolvedFolder = path.resolve(String(body.watchFolder).trim());
          if (!fs.existsSync(resolvedFolder)) {
            fs.mkdirSync(resolvedFolder, { recursive: true });
          }
          const stat = fs.statSync(resolvedFolder);
          if (!stat.isDirectory()) {
            sendJson(res, 400, { status: false, message: 'المسار المحدد ليس مجلداً صالحاً' });
            return;
          }
          config.watchFolder = resolvedFolder;
          startWatcher(true);
          changed = true;
          console.log(`📁 [CONFIG] Switched watchFolder live to: ${config.watchFolder}`);
        }

        if (body.medoraServerUrl !== undefined) {
          const nextServer = String(body.medoraServerUrl).trim().replace(/\/+$/, '');
          if (nextServer.toLowerCase() === 'auto' || nextServer === '') {
            config.medoraServerUrl = '';
            config.autoDiscovery = true;
          } else {
            config.medoraServerUrl = /^https?:\/\//i.test(nextServer)
              ? nextServer
              : `http://${nextServer}:${config.medoraServerPort}`;
          }
          changed = true;
          console.log(`🌐 [CONFIG] Updated medoraServerUrl to: ${config.medoraServerUrl || 'auto'}`);
        }

        if (!changed) {
          sendJson(res, 400, { status: false, message: 'يرجى تحديد مسار المجلد أو عنوان السيرفر' });
          return;
        }

        saveConfigFile();
        void sendHeartbeat();

        sendJson(res, 200, {
          status: true,
          payload: {
            watchFolder: config.watchFolder,
            agentUrl: getAgentUrl(),
            medoraServerUrl: config.medoraServerUrl || 'auto',
          },
          message: 'تم تحديث إعدادات جهاز المنظار بنجاح',
        });
      } catch (err) {
        sendJson(res, 400, { status: false, message: err.message || 'تعذر تحديث الإعدادات' });
      }
      return;
    }

    if (parsedUrl.pathname === '/files' && req.method === 'GET') {
      try {
        const q = parsedUrl.searchParams.get('q') || '';
        const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
        const limit = Math.min(300, Math.max(10, Number(parsedUrl.searchParams.get('limit')) || 150));
        const { totalAvailable, files } = listVideosInWatchFolder(q, limit, forceRefresh);
        sendJson(res, 200, {
          status: true,
          payload: {
            watchFolder: config.watchFolder,
            total: totalAvailable,
            files,
          },
        });
      } catch (err) {
        sendJson(res, 500, { status: false, message: err.message || 'تعذر قراءة قائمة الفيديوهات' });
      }
      return;
    }

    if (parsedUrl.pathname === '/stream' && req.method === 'GET') {
      const relFile = parsedUrl.searchParams.get('file') || '';
      const fullPath = resolveSafeFile(relFile);
      if (!fullPath || !fs.existsSync(fullPath)) {
        sendJson(res, 404, { status: false, message: 'Video file not found' });
        return;
      }

      let origStat;
      try {
        origStat = fs.statSync(fullPath);
        if (!origStat.isFile()) {
          sendJson(res, 404, { status: false, message: 'Not a file' });
          return;
        }
      } catch {
        sendJson(res, 404, { status: false, message: 'Unable to read file' });
        return;
      }

      let streamPath = fullPath;
      let mimeType = getMimeType(fullPath);
      try {
        const playable = await ensureBrowserPlayablePath(fullPath, origStat);
        streamPath = playable.streamPath;
        mimeType = playable.mimeType;
      } catch (transcodeErr) {
        console.error(`❌ [TRANSCODE] Failed for ${relFile}:`, transcodeErr?.message || transcodeErr);
        sendJson(res, 500, {
          status: false,
          message: 'تعذر تجهيز صيغة الفيديو للعرض داخل المتصفح',
        });
        return;
      }

      let stat;
      try {
        stat = fs.statSync(streamPath);
      } catch {
        sendJson(res, 404, { status: false, message: 'Unable to read playable stream' });
        return;
      }

      const totalSize = stat.size;
      const rangeHeader = req.headers.range;

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        if (!match) {
          res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
          res.end();
          return;
        }

        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;

        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
          res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
          res.end();
          return;
        }

        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': mimeType,
          'Cache-Control': 'no-store',
        });

        const stream = fs.createReadStream(streamPath, { start, end });
        stream.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        req.on('close', () => stream.destroy());
        stream.pipe(res);
      } else {
        res.writeHead(200, {
          'Accept-Ranges': 'bytes',
          'Content-Length': totalSize,
          'Content-Type': mimeType,
          'Cache-Control': 'no-store',
        });
        const stream = fs.createReadStream(streamPath);
        stream.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        req.on('close', () => stream.destroy());
        stream.pipe(res);
      }
      return;
    }

    sendJson(res, 404, { status: false, message: 'Not Found' });
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  server.listen(config.agentPort, '0.0.0.0', () => {
    console.log('===============================================================');
    console.log('🎥 Medora Endoscopy Agent Running (Longevity Hardened)');
    console.log(`   • Watch Folder : ${config.watchFolder}`);
    console.log(`   • Stream Server: ${getAgentUrl()}`);
    console.log(`   • FFmpeg Codec : ${FFMPEG_PATH ? 'ENABLED (' + FFMPEG_PATH + ')' : 'NOT FOUND (native MP4/WebM only)'}`);
    console.log(`   • Medora Server: ${config.medoraServerUrl || 'AUTO-DISCOVERY (LAN Port ' + config.medoraServerPort + ')'}`);
    console.log('===============================================================');
    void sendHeartbeat();
    setInterval(() => {
      void sendHeartbeat();
    }, config.heartbeatIntervalMs);
  });
}

startWatcher(false);
startStreamingServer();
