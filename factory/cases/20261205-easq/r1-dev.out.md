原因: topics 画面の見出し行（.pickRow）で、見出しが nowrap のまま幅を取り、狭い画面で「← もどる」「🔀 ほかのお題」ボタンが縮んで最後の1文字が折り返していた。
変更: public/index.html の CSS に、.pickRow 内のボタンを white-space:nowrap・flex-shrink:0 にする指定を追加。
さらに 380px 以下では行を折り返し、見出し「お題をえらぼう」を上の行に中央寄せで出すようにした（390/768px の見た目は変わらない。probe 320〜768 で不具合なし）。
