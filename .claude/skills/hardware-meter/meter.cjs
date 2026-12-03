#!/usr/bin/env node
// Hardware meter: samples processor, memory and browsers every 5 s into a CSV, and reports averages and peaks.
// node meter.cjs start | report | stop | sample   (no dependencies; Linux /proc only)
'use strict';
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const LOG = process.env.HW_METER_LOG || '/tmp/hardware-meter.csv';
const PID = LOG + '.pid';
const EVERY = 5000;

const cpuTimes = () => {
  const f = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
  const idle = f[3] + (f[4] || 0);
  return { idle, total: f.reduce((a, b) => a + b, 0) };
};
const cpuWait = () => {
  try { return Number(/some avg10=([\d.]+)/.exec(fs.readFileSync('/proc/pressure/cpu', 'utf8'))[1]); } catch { return NaN; }
};
const browsers = () => {
  let n = 0, rss = 0;
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const cmd = fs.readFileSync(`/proc/${d}/cmdline`, 'utf8');
      if (!/chrom/i.test(cmd)) continue;
      if (!/--type=/.test(cmd)) n++; // one top-level process per browser
      const m = /VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${d}/status`, 'utf8'));
      if (m) rss += Number(m[1]);
    } catch { /* process ended */ }
  }
  return { n, rssMB: Math.round(rss / 1024) };
};

function loop() {
  if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, 'time,cpu_pct,cpu_wait_pct,mem_used_mb,mem_total_mb,browsers,browser_mb\n');
  let prev = cpuTimes();
  setInterval(() => {
    const now = cpuTimes();
    const busy = 100 * (1 - (now.idle - prev.idle) / Math.max(1, now.total - prev.total));
    prev = now;
    const total = Math.round(os.totalmem() / 1048576);
    const mi = fs.readFileSync('/proc/meminfo', 'utf8');
    const avail = Number(/MemAvailable:\s+(\d+)/.exec(mi)[1]) / 1024;
    const b = browsers();
    fs.appendFileSync(LOG, [new Date().toISOString(), busy.toFixed(1), cpuWait(), Math.round(total - avail), total, b.n, b.rssMB].join(',') + '\n');
  }, EVERY);
}

function report() {
  if (!fs.existsSync(LOG)) { console.log('No samples yet: start the meter first.'); return; }
  const rows = fs.readFileSync(LOG, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
  if (!rows.length) { console.log('No samples yet.'); return; }
  const col = (i) => rows.map((r) => Number(r[i])).filter((v) => !Number.isNaN(v));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const max = (a) => Math.max(...a);
  const mins = (new Date(rows[rows.length - 1][0]) - new Date(rows[0][0])) / 60000;
  const total = Number(rows[0][4]);
  const mem = col(3), cpu = col(1), wait = col(2), br = col(5), bmb = col(6);
  const cloud = fs.existsSync('/root/.ccr');
  console.log(`Machine: ${cloud ? 'cloud container (none of your own computer)' : os.hostname()}, ${os.cpus().length} cores, ${(total / 1024).toFixed(1)} GB memory`);
  console.log(`Measured: ${mins.toFixed(0)} min, ${rows.length} samples, from ${rows[0][0]}`);
  console.log(`Processor in use: average ${avg(cpu).toFixed(0)}%, peak ${max(cpu).toFixed(0)}%`);
  if (wait.length) console.log(`Work waiting for the processor: average ${avg(wait).toFixed(0)}% of the time, peak ${max(wait).toFixed(0)}%`);
  console.log(`Memory in use: average ${(avg(mem) / 1024).toFixed(1)} GB, peak ${(max(mem) / 1024).toFixed(1)} GB (${(100 * max(mem) / total).toFixed(0)}% of total)`);
  console.log(`Browsers open at once: average ${avg(br).toFixed(1)}, peak ${max(br)}; their memory at peak ${(max(bmb) / 1024).toFixed(1)} GB`);
  const tips = [];
  if (max(mem) / total > 0.85) tips.push('memory peaked over 85%: use one fewer browser slot');
  else if (max(mem) / total < 0.5 && avg(wait) < 20) tips.push('room to spare: one more browser slot is safe');
  if (avg(wait) > 40) tips.push('the processor was the bottleneck: fewer builders at once');
  console.log('Advice: ' + (tips.join('; ') || 'limits are about right'));
}

const cmd = process.argv[2];
if (cmd === 'sample') loop();
else if (cmd === 'start') {
  if (fs.existsSync(PID)) { try { process.kill(Number(fs.readFileSync(PID, 'utf8')), 0); console.log('Already running.'); process.exit(0); } catch { /* stale */ } }
  const child = spawn(process.execPath, [__filename, 'sample'], { detached: true, stdio: 'ignore' });
  child.unref();
  fs.writeFileSync(PID, String(child.pid));
  console.log(`Meter started (every ${EVERY / 1000} s) -> ${LOG}`);
} else if (cmd === 'stop') {
  try { process.kill(Number(fs.readFileSync(PID, 'utf8'))); fs.unlinkSync(PID); console.log('Meter stopped.'); } catch { console.log('Meter was not running.'); }
} else if (cmd === 'report') report();
else console.log('Usage: node meter.cjs start | report | stop');
