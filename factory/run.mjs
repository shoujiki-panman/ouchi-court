#!/usr/bin/env node
// おうち裁判の工場（Software Factory）
//
// 報告 → 再現 → 修正 → 再検証 → レビュー → リリース記録 を、1つの「ケース」として回す。
// 役割:
//   Scout  · 監視   … 報告を受けてケースにする（探査の結果からも作れる）            ［コード］
//   Quinn  · QA     … 隔離した作業場（git worktree）で再現し、修正後に確かめる      ［コード: Playwright］
//   Ada    · 開発   … 最小の変更で直す                                              ［LLM: .claude/agents/ouchi-dev.md］
//   Ren    · レビュー… 開発とは別のセッションで、差分と証拠だけを見て判定する        ［LLM: .claude/agents/ouchi-review.md］
//   Robin  · リリース… 承認された修正をコミットし、記録を残す（--pr で PR まで）      ［コード: git / gh］
//
// 使い方:
//   node factory/run.mjs --probe                         探査して、最初に見つかった不具合で1ケース回す
//   node factory/run.mjs --report "360pxでお題画面の『もどる』が2行になる" --screen topics --widths 360
//   node factory/run.mjs --issue 12                      GitHub の Issue を報告として使う（gh が必要）
// オプション:
//   --driver claude|external  LLM 役を誰が担うか。claude = ローカルの Claude Code CLI（既定）
//                             external = プロンプトをファイルに書き出し、別のエージェントが答えを書くのを待つ
//   --rounds 3                差し戻しの上限
//   --pr                      承認されたら push して PR を作る
//   --keep                    終わっても作業場（worktree）を消さない
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const DRIVER = opt("driver", "claude");
const ROUNDS = Number(opt("rounds", "3"));
const NODE_PATH = process.env.NODE_PATH || "";

const sh = (cmd, a, o = {}) => execFileSync(cmd, a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...o });
const now = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 記録 ───────────────────────────────────────────────
const CASES = path.join(ROOT, "factory", "cases");
fs.mkdirSync(CASES, { recursive: true });
let caseId, caseDir, logFile;
function log(role, action, status, summary, extra = {}) {
  const e = { t: now(), case: caseId, role, action, status, summary, ...extra };
  fs.appendFileSync(logFile, JSON.stringify(e) + "\n");
  const mark = { ok: "✔", fail: "✘", info: "·", wait: "…" }[status] ?? "·";
  console.log(`${mark} [${role}] ${action}: ${summary}`);
  return e;
}
function writeIndex() {
  const list = fs.readdirSync(CASES).filter((d) => fs.existsSync(path.join(CASES, d, "case.json")))
    .map((d) => JSON.parse(fs.readFileSync(path.join(CASES, d, "case.json"), "utf8")))
    .sort((a, b) => b.opened.localeCompare(a.opened));
  fs.writeFileSync(path.join(CASES, "index.json"), JSON.stringify(list, null, 2));
}
function saveCase(c) { fs.writeFileSync(path.join(caseDir, "case.json"), JSON.stringify(c, null, 2)); writeIndex(); }

// ── QA（Playwright の探査） ─────────────────────────────
function probe(cwd, { screen, widths, shots }) {
  const a = ["factory/qa/probe.cjs", "--json", "--root", cwd, "--screen", screen, "--widths", widths];
  if (shots) a.push("--shots", shots);
  const r = spawnSync("node", [path.join(ROOT, a[0]), ...a.slice(1)], { cwd, encoding: "utf8", env: { ...process.env, NODE_PATH } });
  try { return JSON.parse(r.stdout); } catch { throw new Error(`探査が動きませんでした: ${r.stderr.slice(0, 400)}`); }
}
const same = (f, g) => f.kind === g.kind && f.target === g.target && f.width === g.width && f.screen === g.screen;
function runTests(cwd) {
  const files = fs.readdirSync(path.join(cwd, "tests")).filter((f) => /\.(cjs|mjs)$/.test(f));
  const results = files.map((f) => {
    const r = spawnSync("node", [path.join("tests", f)], { cwd, encoding: "utf8", env: { ...process.env, NODE_PATH }, timeout: 120000 });
    return { file: f, ok: r.status === 0, tail: (r.stdout + r.stderr).trim().split("\n").slice(-2).join(" / ") };
  });
  return results;
}

// ── LLM 役（Ada・Ren） ─────────────────────────────────
function agentPrompt(name) {
  const md = fs.readFileSync(path.join(ROOT, ".claude", "agents", `${name}.md`), "utf8");
  return md.replace(/^---[\s\S]*?---\n/, "");
}
async function callAgent({ role, agent, prompt, cwd, round, tools }) {
  const base = path.join(caseDir, `r${round}-${role}`);
  fs.writeFileSync(`${base}.prompt.md`, prompt);
  if (DRIVER === "claude") {
    const r = spawnSync("claude", ["-p", prompt, "--append-system-prompt", agentPrompt(agent), "--allowedTools", tools,
      "--permission-mode", "acceptEdits", "--output-format", "json"], { cwd, encoding: "utf8", env: { ...process.env, NODE_PATH }, maxBuffer: 64 << 20, timeout: 20 * 60 * 1000 });
    let out;
    try { out = JSON.parse(r.stdout).result; } catch { out = null; }
    if (!out) throw new Error(`Claude Code CLI から答えが返りませんでした: ${(r.stderr || r.stdout).slice(0, 400)}`);
    fs.writeFileSync(`${base}.out.md`, out);
    return out;
  }
  // external: 別のエージェントが prompt を読み、作業場で作業し、out.md を書くのを待つ
  log(role, "引き継ぎ待ち", "wait", `${path.relative(ROOT, base)}.prompt.md を読んで、${path.relative(ROOT, base)}.out.md に答えを書いてください`);
  for (let i = 0; i < 360; i++) {
    if (fs.existsSync(`${base}.out.md`)) return fs.readFileSync(`${base}.out.md`, "utf8");
    await sleep(5000);
  }
  throw new Error(`${role} の答えが30分たっても来ませんでした`);
}

// ── 本体 ───────────────────────────────────────────────
async function main() {
  // Scout · 監視: 報告をケースにする
  let report, screen = opt("screen", "topics"), widths = opt("widths", "320,360,390,768"), target = null;
  if (flag("probe")) {
    const found = probe(ROOT, { screen: opt("screen", "intro,topics"), widths });
    if (!found.length) { console.log("✔ 探査で不具合は見つかりませんでした。工場は止まります。"); return; }
    target = found[0];
    screen = target.screen; widths = String(target.width);
    report = `[探査] ${target.width}px の ${target.screen} 画面で ${target.kind}: ${target.target} — ${target.detail}${target.text ? `「${target.text}」` : ""}`;
  } else if (opt("issue")) {
    const j = JSON.parse(sh("gh", ["issue", "view", opt("issue"), "--json", "number,title,body"], { cwd: ROOT }));
    report = `Issue #${j.number}: ${j.title}\n${j.body}`;
  } else if (opt("report")) {
    report = opt("report");
  } else {
    console.log("報告がありません。--probe か --report \"…\" か --issue N をつけてください。"); process.exit(2);
  }

  caseId = `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6)}`;
  caseDir = path.join(CASES, caseId);
  fs.mkdirSync(caseDir, { recursive: true });
  logFile = path.join(caseDir, "events.jsonl");
  const c = { id: caseId, opened: now(), report, screen, widths, target, status: "open", rounds: 0, driver: DRIVER, branch: `factory/${caseId}` };
  saveCase(c);
  log("Scout · 監視", "報告を受けた", "info", report.split("\n")[0]);

  // 隔離した作業場
  const wt = path.join(ROOT, ".factory-wt", caseId);
  fs.mkdirSync(path.dirname(wt), { recursive: true });
  sh("git", ["worktree", "add", "-q", "-b", c.branch, wt, "HEAD"], { cwd: ROOT });
  // 工場とエージェント定義は作業場にも同じものを置く（コミット前でも動くように）
  for (const p of ["factory/qa", ".claude/agents"]) fs.cpSync(path.join(ROOT, p), path.join(wt, p), { recursive: true });
  const base = sh("git", ["rev-parse", "HEAD"], { cwd: wt }).trim();
  log("Quinn · QA", "作業場を用意", "info", `git worktree ${path.relative(ROOT, wt)}（ブランチ ${c.branch}）`);

  // Quinn · QA: 再現
  const before = probe(wt, { screen, widths: opt("widths", "320,360,390,768"), shots: path.join(caseDir, "before") });
  if (!target) target = before[0];
  const reproduced = target && before.some((f) => same(f, target));
  if (!reproduced) {
    log("Quinn · QA", "再現", "fail", "報告の不具合を再現できませんでした。ケースを閉じます。", { findings: before });
    Object.assign(c, { status: "not-reproduced", closed: now() }); saveCase(c); cleanup(wt); return;
  }
  c.target = target; c.before = before; saveCase(c);
  log("Quinn · QA", "再現", "ok", `${before.length} 件の不具合を確認（対象: ${target.target} ${target.kind}）`, { findings: before, shots: "before/" });

  let feedback = "";
  for (let round = 1; round <= ROUNDS; round++) {
    c.rounds = round; saveCase(c);
    // Ada · 開発
    const devPrompt = [
      `# 不具合の記録（ケース ${caseId}）`, report, "",
      `- 画面: ${screen}`, `- 幅: ${target.width}px`, `- 種類: ${target.kind}`, `- 要素: ${target.target}`, `- 詳しく: ${target.detail}`,
      `- 修正前のスクリーンショット: ${path.relative(wt, path.join(caseDir, "before"))}/`,
      `- QA が見つけた不具合の全体: ${JSON.stringify(before.map(({ width, screen, kind, target, detail }) => ({ width, screen, kind, target, detail })))}`,
      feedback ? `\n# 前のラウンドで差し戻された理由\n${feedback}` : "",
      `\n確かめるとき: node factory/qa/probe.cjs --screen ${screen} --widths 320,360,390,768`,
    ].join("\n");
    log("Ada · 開発", `修正（ラウンド ${round}）`, "info", "開発係に引き継ぎ");
    const devOut = await callAgent({ role: "dev", agent: "ouchi-dev", prompt: devPrompt, cwd: wt, round, tools: "Read,Edit,Grep,Glob,Bash(node factory/qa/probe.cjs:*)" });
    const changed = sh("git", ["diff", "--name-only", base], { cwd: wt }).trim().split("\n").filter(Boolean)
      .concat(sh("git", ["ls-files", "--others", "--exclude-standard"], { cwd: wt }).trim().split("\n").filter(Boolean))
      .filter((f) => !f.startsWith("factory/") && !f.startsWith(".claude/"));
    const diff = sh("git", ["diff", base, "--", ...changed.filter((f) => !f.startsWith("factory/"))], { cwd: wt });
    fs.writeFileSync(path.join(caseDir, `r${round}.diff`), diff);
    log("Ada · 開発", `修正（ラウンド ${round}）`, changed.length ? "ok" : "fail", devOut.trim().split("\n").slice(0, 3).join(" "), { files: changed, diff: `r${round}.diff` });
    const forbidden = sh("git", ["diff", "--name-only", base], { cwd: wt }).trim().split("\n").filter((f) => /^(tests|factory|\.claude)\//.test(f));
    if (!changed.length || forbidden.length) {
      feedback = !changed.length ? "何も変更されていません。" : `変えてはいけないファイルを変えています: ${forbidden.join(", ")}`;
      log("Quinn · QA", "差分の確認", "fail", feedback); continue;
    }

    // Quinn · QA: 再検証（探査 + 既存のテスト）
    const after = probe(wt, { screen, widths: "320,360,390,768", shots: path.join(caseDir, `r${round}-after`) });
    const fixed = !after.some((f) => same(f, target));
    const added = after.filter((f) => !before.some((g) => same(f, g)));
    const tests = runTests(wt);
    const testsOk = tests.every((t) => t.ok);
    const qaOk = fixed && !added.length && testsOk;
    log("Quinn · QA", `再検証（ラウンド ${round}）`, qaOk ? "ok" : "fail",
      `${fixed ? "対象の不具合は消えた" : "対象の不具合が残っている"} / 新しい不具合 ${added.length} 件 / 既存テスト ${tests.filter((t) => t.ok).length}/${tests.length} 通過`,
      { findings: after, added, tests, shots: `r${round}-after/` });
    if (!qaOk) {
      feedback = [!fixed && `対象の不具合（${target.target} ${target.kind}）がまだ出ています。`, added.length && `新しい不具合が出ました: ${JSON.stringify(added)}`, !testsOk && `既存テストが落ちています: ${tests.filter((t) => !t.ok).map((t) => `${t.file}: ${t.tail}`).join(" | ")}`].filter(Boolean).join("\n");
      continue;
    }

    // Ren · レビュー（別セッション。開発係の会話は渡さない）
    const reviewPrompt = [
      `# レビュー依頼（ケース ${caseId}・ラウンド ${round}）`, `## 不具合`, report,
      `## 差分`, "```diff", diff, "```",
      `## QA の再検証`, `- 対象の不具合: 消えた`, `- 新しい不具合: なし（320/360/390/768px）`, `- 既存テスト: ${tests.map((t) => `${t.file} ✔`).join(", ")}`,
      `## スクリーンショット`, `- 修正前: ${path.relative(wt, path.join(caseDir, "before"))}/`, `- 修正後: ${path.relative(wt, path.join(caseDir, `r${round}-after`))}/`,
    ].join("\n");
    log("Ren · レビュー", `レビュー（ラウンド ${round}）`, "info", "レビュー係に引き継ぎ（開発係とは別のセッション）");
    const revOut = await callAgent({ role: "review", agent: "ouchi-review", prompt: reviewPrompt, cwd: wt, round, tools: "Read,Grep,Glob" });
    const m = revOut.match(/\{[\s\S]*"verdict"[\s\S]*\}/);
    let review; try { review = JSON.parse(m[0]); } catch { review = { verdict: "changes", reasons: ["レビュー結果を読めませんでした"] }; }
    fs.writeFileSync(path.join(caseDir, `r${round}-review.json`), JSON.stringify(review, null, 2));
    log("Ren · レビュー", `レビュー（ラウンド ${round}）`, review.verdict === "approve" ? "ok" : "fail", `${review.verdict === "approve" ? "承認" : "差し戻し"}: ${review.reasons.join(" / ")}`, { review });
    if (review.verdict !== "approve") { feedback = review.reasons.join("\n"); continue; }

    // Robin · リリース
    sh("git", ["add", "--", ...changed], { cwd: wt });
    sh("git", ["-c", "user.name=ouchi-factory", "-c", "user.email=factory@ouchi-court.local", "commit", "-q", "-m",
      `fix(${screen}): ${target.target} の ${target.kind} を直す [factory ${caseId}]\n\n${report}\n\nQA: 探査 320/360/390/768px で新しい不具合なし、既存テスト通過\nReview: ${review.reasons.join(" / ")}`], { cwd: wt });
    const commit = sh("git", ["rev-parse", "--short", "HEAD"], { cwd: wt }).trim();
    let pr = null;
    if (flag("pr")) {
      sh("git", ["push", "-u", "origin", c.branch], { cwd: wt });
      pr = sh("gh", ["pr", "create", "--head", c.branch, "--title", `factory ${caseId}: ${target.target} の ${target.kind}`, "--body", `工場が直した不具合です。記録: factory/cases/${caseId}/`], { cwd: wt }).trim();
    }
    Object.assign(c, { status: "released", closed: now(), commit, pr, files: changed }); saveCase(c);
    log("Robin · リリース", "リリース記録", "ok", pr ? `コミット ${commit} を PR にしました: ${pr}` : `ブランチ ${c.branch} にコミット ${commit}（--pr で PR まで作れます）`, { commit, pr });
    cleanup(wt); return;
  }
  Object.assign(c, { status: "gave-up", closed: now() }); saveCase(c);
  log("Robin · リリース", "打ち切り", "fail", `${ROUNDS} ラウンドで直りませんでした。人に引き継ぎます。`);
  cleanup(wt);
}
function cleanup(wt) {
  if (flag("keep")) return;
  try { sh("git", ["worktree", "remove", "--force", wt], { cwd: ROOT }); } catch {}
}
main().catch((e) => { if (logFile) log("工場", "エラー", "fail", e.message); else console.error(e); process.exit(1); });
