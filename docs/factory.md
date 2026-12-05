# おうち裁判の工場（Software Factory）

見た目の不具合を、**報告 → 再現 → 修正 → 再検証 → レビュー → リリース記録** の順に、エージェントが回して直す仕組みです。
人がするのは、最初に報告すること（または探査を走らせること）と、最後にできた PR を見ることだけです。

```
 報告 / 探査 ──► Scout ──► Quinn(再現) ──► Ada(修正) ──► Quinn(再検証) ──► Ren(レビュー) ──► Robin(リリース)
                                              ▲                │ 落ちた            │ 差し戻し
                                              └────────────────┴───────────────────┘  （最大3ラウンド）
```

| 係 | 担当 | 中身 |
| --- | --- | --- |
| Scout · 監視 | コード | 報告（文章・GitHub Issue・探査の結果）をケースにする |
| Quinn · QA | コード（Playwright） | 隔離した作業場（git worktree）で再現する。修正後は 320/360/390/768px で探査し直し、既存テストも全部回す |
| Ada · 開発 | LLM（`.claude/agents/ouchi-dev.md`） | 最小の変更で直す。`tests/`・`factory/`・`.claude/` は触れない（触ったら QA が差し戻す） |
| Ren · レビュー | LLM（`.claude/agents/ouchi-review.md`） | 開発係とは**別のセッション**で、差分・QA 結果・スクリーンショットだけを見て承認か差し戻しかを決める |
| Robin · リリース | コード（git / gh） | 承認された修正をコミットし、`--pr` なら PR まで作る |

QA とリリースをコードにしているのは、「通ったかどうか」を LLM の自己申告にしないためです。

## 探査（QA の目）

`factory/qa/probe.cjs` は `public/` をこの PC から配り、`/api/*` を止めたうえで（外へは何も出ません）、画面をいろいろな幅で開いて次を探します。

- `page-overflow` … ページ全体の横はみ出し
- `clipped` … 箱の中で文字が切れている
- `offscreen` … 文字の入った要素が画面の外に出ている
- `wrap-1char` … 最後の1文字だけが次の行に折り返される（「もど／る」型）
- `page-error` … JS のエラー

```bash
NODE_PATH=<playwright の node_modules> node factory/qa/probe.cjs --widths 320,360,390,768 --screen intro,topics --shots /tmp/shots
```

## 動かし方

```bash
# 1. 探査して、見つかった不具合で1ケース回す（Ada と Ren はローカルの Claude Code CLI）
NODE_PATH=... node factory/run.mjs --probe

# 2. 文章で報告する
node factory/run.mjs --report "360pxでお題画面の『もどる』が2行になる" --screen topics --widths 360

# 3. GitHub Issue から。承認されたら PR まで
node factory/run.mjs --issue 12 --pr

# ダッシュボード（http://localhost:4310）
node factory/serve.mjs
```

`--driver external` にすると、Ada と Ren のプロンプトを `factory/cases/<id>/r<n>-<role>.prompt.md` に書き出して、
別のエージェントが `r<n>-<role>.out.md` に答えを書くのを待ちます。Claude Code のサブエージェントや、ほかのツールに係を任せたいときに使います。

## 記録

1ケースごとに `factory/cases/<id>/` ができます。

- `events.jsonl` … 係ごとの引き継ぎの記録（ダッシュボードの1行1行）
- `before/`・`r<n>-after/` … 修正前後のスクリーンショット
- `r<n>.diff`・`r<n>-review.json` … 差分とレビュー結果
- `r<n>-*.prompt.md`・`*.out.md` … 各係に渡したものと返ってきたもの

## 最初のケース

`factory/cases/20261205-easq/` は、この工場で最初に直した本物の不具合です。
360px 幅のお題画面で、上の「← もどる」「🔀 ほかのお題」が「もど／る」「ほかのお／題」と最後の1文字だけ折り返されていました。
