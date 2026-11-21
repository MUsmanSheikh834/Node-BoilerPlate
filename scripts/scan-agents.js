#!/usr/bin/env node
/* Scan every agent skill, sub-agent, command and agent instruction file with NVIDIA SkillSpector,
 * and fail on anything new.
 *
 *   node scripts/scan-agents.js            every target in the working tree
 *   node scripts/scan-agents.js --staged   only targets changed in the git index, scanned as staged
 *                                        (the pre-commit hook in .githooks/ runs this)
 *
 * Targets: each folder in .claude/skills/ holding a SKILL.md, each .md in .claude/agents/ and
 * .claude/commands/, and CLAUDE.md and AGENTS.md at the repository root.
 *
 * Static analysis only (--no-llm). A target fails when SkillSpector:
 *   - cannot run, or the scan does not finish,
 *   - reports a finding that its baseline in .skillspector/baselines/<target>.yaml does not suppress,
 *   - could not inspect part of the target, other than a reference to a file outside it
 *     (reference_missing), and .skillspector/accepted.json does not accept that gap with a reason.
 * Exit code 1 when any target fails. SkillSpector missing is a failure too: nothing passes unscanned.
 *
 * Install (the commit this gate was tested with):
 *   uv tool install --python 3.12 git+https://github.com/NVIDIA/SkillSpector.git@a09091e0ebf6c96ff327457529d7b0d372125884
 * Turn the hook on once per clone:
 *   git config core.hooksPath .githooks
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, execFile } = require('child_process');

const INSTALL = 'uv tool install --python 3.12 git+https://github.com/NVIDIA/SkillSpector.git@a09091e0ebf6c96ff327457529d7b0d372125884';
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const CONF = path.join(ROOT, '.skillspector');
const SELF = path.relative(ROOT, __filename).split(path.sep).join('/');
const staged = process.argv.includes('--staged');

function targetsIn(base) {
  const out = [];
  const skills = path.join(base, '.claude/skills');
  if (fs.existsSync(skills)) for (const d of fs.readdirSync(skills).sort())
    if (fs.existsSync(path.join(skills, d, 'SKILL.md'))) out.push({ id: `skill-${d}`, rel: `.claude/skills/${d}` });
  for (const kind of ['agents', 'commands']) {
    const dir = path.join(base, '.claude', kind);
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).sort())
      if (f.endsWith('.md')) out.push({ id: `${kind.slice(0, -1)}-${f.slice(0, -3)}`, rel: `.claude/${kind}/${f}` });
  }
  for (const f of ['CLAUDE.md', 'AGENTS.md'])
    if (fs.existsSync(path.join(base, f))) out.push({ id: `file-${f.slice(0, -3)}`, rel: f });
  return out;
}

// --staged: copy the index (what will be committed) into a temp folder and scan only what changed.
let base = ROOT, tmp = null, targets;
if (staged) {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const changed = git('diff', '--cached', '--name-only', '--diff-filter=ACMR');
  const touches = (rel) => changed.some((f) => f === rel || f.startsWith(rel + '/'));
  const all = changed.some((f) => f === SELF || f.startsWith('.skillspector/'));
  const files = git('ls-files', '--', '.claude', 'CLAUDE.md', 'AGENTS.md', '.skillspector');
  if (!files.length) process.exit(0);
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-agents-'));
  execFileSync('git', ['checkout-index', `--prefix=${tmp}/`, '--', ...files], { cwd: ROOT });
  base = tmp;
  targets = targetsIn(base).filter((t) => all || touches(t.rel));
  if (!targets.length) { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); }
} else targets = targetsIn(base);

try { execFileSync('skillspector', ['--version'], { stdio: 'ignore' }); } catch {
  console.error(`SkillSpector is not installed, so nothing can pass. Install it:\n  ${INSTALL}`);
  process.exit(1);
}

const acceptedFile = path.join(base, '.skillspector/accepted.json');
const accepted = fs.existsSync(acceptedFile) ? JSON.parse(fs.readFileSync(acceptedFile, 'utf8')).coverage || [] : [];

function scan(t) {
  return new Promise((resolve) => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scan-agents-r-')), 'r.json');
    const args = ['scan', path.join(base, t.rel), '--no-llm', '-f', 'json', '-o', out];
    const bl = path.join(base, '.skillspector/baselines', `${t.id}.yaml`);
    if (fs.existsSync(bl)) args.push('--baseline', bl);
    execFile('skillspector', args, { maxBuffer: 64 << 20 }, (err, stdout, stderr) => {
      const problems = [];
      let r = null;
      try { r = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* reported below */ }
      fs.rmSync(path.dirname(out), { recursive: true, force: true });
      if (!r || r.execution_successful === false) {
        problems.push(`scan did not finish: ${(stderr || String(err || '')).trim().split('\n').pop()}`);
        return resolve({ t, problems, suppressed: 0 });
      }
      for (const i of r.issues || [])
        problems.push(`${i.severity} ${i.id} ${i.location.file}:${i.location.start_line ?? ''} ${i.pattern} | ${String(i.finding ?? '').slice(0, 80)}`);
      for (const x of (r.analysis_completeness || {}).ledger_exceptions || []) {
        if (x.reason_code === 'reference_missing') continue;
        const ok = accepted.some((a) => a.target === t.id && a.reason_code === x.reason_code && (!a.path || a.path === x.path) && a.reason);
        if (!ok) problems.push(`not fully inspected: ${x.reason_code} ${x.path || ''}: ${x.message.split('.')[0]}`);
      }
      resolve({ t, problems, suppressed: r.suppressed_count || 0 });
    });
  });
}

(async () => {
  const results = [];
  const queue = [...targets];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) results.push(await scan(queue.shift()));
  }));
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  results.sort((a, b) => a.t.id.localeCompare(b.t.id));
  let failed = 0;
  for (const { t, problems, suppressed } of results) {
    const note = suppressed ? ` (${suppressed} reviewed finding${suppressed > 1 ? 's' : ''} suppressed by baseline)` : '';
    if (!problems.length) { console.log(`pass  ${t.rel}${note}`); continue; }
    failed++;
    console.log(`FAIL  ${t.rel}${note}`);
    for (const p of problems) console.log(`      ${p}`);
  }
  console.log(`\n${results.length} target(s) scanned${staged ? ' from the index' : ''}, ${failed} failed.`);
  if (failed) console.log('Fix the finding, or after a review add it to .skillspector/baselines/<target>.yaml with a reason.');
  process.exit(failed ? 1 : 0);
})();
