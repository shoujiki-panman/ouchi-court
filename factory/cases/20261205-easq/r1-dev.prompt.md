# 不具合の記録（ケース 20261205-easq）
[探査] 360px の topics 画面で wrap-1char: #topicBack — 最後の「る」だけが 2 行目に折り返し「← もどる」

- 画面: topics
- 幅: 360px
- 種類: wrap-1char
- 要素: #topicBack
- 詳しく: 最後の「る」だけが 2 行目に折り返し
- 修正前のスクリーンショット: ../../factory/cases/20261205-easq/before/
- QA が見つけた不具合の全体: [{"width":360,"screen":"topics","kind":"wrap-1char","target":"#topicBack","detail":"最後の「る」だけが 2 行目に折り返し"},{"width":360,"screen":"topics","kind":"wrap-1char","target":"#shuffle","detail":"最後の「題」だけが 2 行目に折り返し"}]


確かめるとき: node factory/qa/probe.cjs --screen topics --widths 320,360,390,768