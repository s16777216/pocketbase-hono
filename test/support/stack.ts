import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { serve, type ServerType } from '@hono/node-server';
import PocketBase from 'pocketbase';
import { createApp } from '../../src/app.js';
import { createServices } from '../../src/container.js';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to allocate port'));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
  });
}

function runPbCli(pbBin: string, args: string[], label: string): void {
  const res = spawnSync(pbBin, args, {
    encoding: 'utf-8',
    timeout: 15_000,
  });
  if (res.error) {
    throw new Error(`pocketbase ${label} error: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(
      `pocketbase ${label} failed (exit ${res.status}): ${res.stderr || res.stdout}`,
    );
  }
}

async function waitForHealth(
  url: string,
  pbProc: ChildProcess,
  getLogs: () => string,
  timeoutMs = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pbProc.exitCode !== null || pbProc.signalCode !== null) {
      const logs = getLogs().trim();
      throw new Error(
        `PocketBase exited early (code=${pbProc.exitCode}, signal=${pbProc.signalCode})${logs ? `\nPocketBase stderr:\n${logs}` : ''}`,
      );
    }

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1_000) });
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  const logs = getLogs().trim();
  throw new Error(
    `Timed out waiting for ${url}${logs ? `\nPocketBase stderr:\n${logs}` : ''}`,
  );
}

export interface TestStack {
  pbUrl: string;
  superuserPb: PocketBase;
  stop: () => Promise<void>;
}

export async function startStack(pbBin: string): Promise<TestStack> {
  const repoRoot = path.resolve(import.meta.dirname, '../..');
  const migrationsDir = path.join(repoRoot, 'pocketbase', 'pb_migrations');
  const hooksDir = path.join(repoRoot, 'pocketbase', 'pb_hooks');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-hono-e2e-'));

  let honoServer: ServerType | null = null;
  let pbProc: ChildProcess | null = null;
  const pbStderrChunks: string[] = [];

  const cleanup = async () => {
    if (honoServer) {
      const srv = honoServer;
      honoServer = null;
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    if (pbProc) {
      const proc = pbProc;
      pbProc = null;
      proc.kill();
      await new Promise<void>((resolve) => {
        if (proc.exitCode !== null) return resolve();
        proc.once('exit', () => resolve());
        setTimeout(() => resolve(), 2000);
      });
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  try {
    const [pbPort, honoPort] = await Promise.all([
      getFreePort(),
      getFreePort(),
    ]);
    const pbUrl = `http://127.0.0.1:${pbPort}`;
    const honoUrl = `http://127.0.0.1:${honoPort}`;
    const internalSecret = 'e2e-internal-secret';
    const superuserEmail = 'e2e-admin@example.com';
    const superuserPassword = 'e2e-password-1234';

    // 1. 套用 migration 與建立 Superuser（附帶 CLI timeout 與 error 檢查）
    runPbCli(
      pbBin,
      ['migrate', 'up', '--dir', tmpDir, '--migrationsDir', migrationsDir],
      'migrate up',
    );
    runPbCli(
      pbBin,
      [
        'superuser',
        'upsert',
        superuserEmail,
        superuserPassword,
        '--dir',
        tmpDir,
      ],
      'superuser upsert',
    );

    // 2. 啟動真實 Hono Server（指向這個暫存 PocketBase）
    process.env.PB_URL = pbUrl;
    process.env.PB_SUPERUSER_EMAIL = superuserEmail;
    process.env.PB_SUPERUSER_PASSWORD = superuserPassword;

    const services = createServices();
    const app = createApp(services, internalSecret);
    honoServer = serve({
      fetch: app.fetch,
      hostname: '127.0.0.1',
      port: honoPort,
    });

    // 3. 啟動真實 PocketBase（載入 pb_hooks 與 pb_migrations）
    pbProc = spawn(
      pbBin,
      [
        'serve',
        '--dir',
        tmpDir,
        '--migrationsDir',
        migrationsDir,
        '--hooksDir',
        hooksDir,
        '--automigrate=false',
        '--http',
        `127.0.0.1:${pbPort}`,
      ],
      {
        env: {
          ...process.env,
          INTERNAL_SECRET: internalSecret,
          HONO_INTERNAL_URL: honoUrl,
        },
        stdio: 'pipe',
      },
    );

    pbProc.stderr?.on('data', (chunk: Buffer) => {
      pbStderrChunks.push(chunk.toString('utf-8'));
    });

    await waitForHealth(
      `${pbUrl}/api/health`,
      pbProc,
      () => pbStderrChunks.join(''),
    );

    const superuserPb = new PocketBase(pbUrl);
    superuserPb.autoCancellation(false);
    await superuserPb
      .collection('_superusers')
      .authWithPassword(superuserEmail, superuserPassword);

    return { pbUrl, superuserPb, stop: cleanup };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
