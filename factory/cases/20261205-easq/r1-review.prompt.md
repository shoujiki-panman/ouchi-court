# レビュー依頼（ケース 20261205-easq・ラウンド 1）
## 不具合
[探査] 360px の topics 画面で wrap-1char: #topicBack — 最後の「る」だけが 2 行目に折り返し「← もどる」
## 差分
```diff
diff --git a/public/index.html b/public/index.html
index 70c05ef..c22df1f 100644
--- a/public/index.html
+++ b/public/index.html
@@ -305,6 +305,12 @@
   #topicCard summary b { font-size: 1rem; }
   #topics .pickRow { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
   #topics .pickRow .pick { margin: 0; }
+  #topics .pickRow .mini { white-space: nowrap; flex-shrink: 0; }
+  /* 狭い画面ではボタンが折り返さないよう、見出しを上の行に出す */
+  @media (max-width: 380px) {
+    #topics .pickRow { flex-wrap: wrap; row-gap: 4px; }
+    #topics .pickRow .pick { order: -1; flex-basis: 100%; text-align: center; }
+  }
   #result .rbtns { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 8px; }
   #shareX { background: #000; border: 2px solid #fff; }
   /* 異変ルーレット：画面が乱れる */

```
## QA の再検証
- 対象の不具合: 消えた
- 新しい不具合: なし（320/360/390/768px）
- 既存テスト: dom-escape.cjs ✔, names-voice.test.mjs ✔, rival-escape.test.mjs ✔, seat.cjs ✔
## スクリーンショット
- 修正前: ../../factory/cases/20261205-easq/before/
- 修正後: ../../factory/cases/20261205-easq/r1-after/