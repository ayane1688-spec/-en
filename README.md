# NIJISANJI EN チェック（公開版）

NIJISANJI EN全28名＋公式2チャンネルの、ライブ中・待機枠・新着動画・
カバー/新曲・コラボとグッズをまとめて見られる非公式ファンページです。

GitHub Actionsが10分ごとに配信情報を取得し、GitHub Pagesへ自動デプロイします。
承認操作は不要です。

## 仕組み

- `channels.json` … 対象30チャンネルのIDリスト（事前に保持）
- `scripts/fetch.py` … APIキー不要で配信情報を取得し `data.json` を生成
  （YouTube Web版の非公式API + RSS。取得に失敗したチャンネルは前回データを残す）
- `scripts/refresh_goods.py` … 約20時間以上経っていたらグッズを簡易最新化
  （締切を過ぎた期間限定品の除外と画像URL更新。新商品の追加は手動）
- `index.html` / `style.css` / `app.js` … 素のHTML+CSS+JS（ビルド不要）
- `.github/workflows/update.yml` … 10分ごとのcronで取得→Pagesデプロイ

## セットアップ（push後に1回だけ）

1. このリポジトリをGitHubにpushする（ブランチ名は `main`）
2. リポジトリの **Settings → Pages** を開く
3. **Build and deployment → Source** で **「GitHub Actions」** を選ぶ
4. **Actions** タブでワークフローが有効になっているか確認し、
   「Update data and deploy to GitHub Pages」を **Run workflow** で1回手動実行する
5. 完了すると `https://<ユーザー名>.github.io/<リポジトリ名>/` で公開される
   （URLは Settings → Pages と、Actions実行結果の environment に表示される）

以降は10分ごとに自動で最新化されます（Actionsのcronは混雑時に数分遅れることがあります。
また、リポジトリに60日間活動がないとscheduleは自動停止します。その場合はActionsタブから再有効化してください）。

## ローカルで確認

```sh
python3 scripts/fetch.py          # data.json を生成
python3 -m http.server 8000       # http://localhost:8000 を開く
```

## グッズデータの更新

`goods.json` は現在の公開版から引き継いだ78件（公式74＋コラボ4）です。
新商品の追加・価格や在庫の変更は `goods.json` を直接編集してください。

- `status`: `upcoming`（販売予定）/ `onsale`（販売中）/ `soldout`（在庫なし）
- 期間限定で期間外のものは載せない（`deadline` を過ぎたものは自動で除外されます）
- 公式グッズは `urlJP`（shop.nijisanji.jp）と `urlGlobal`（nijisanji-store.com）の
  両方に同じ商品ページを入れる。価格 `priceJPY` は円表示
- コラボは `isCollab: true`、`urlJP` に販売元URL

## 注意

- 非公式ファンページです。配信・グッズ情報は各公式サイトでご確認ください。
- 取得にはYouTubeの非公式APIを使っているため、仕様変更で取得できなくなる
  可能性があります。その場合は `scripts/fetch.py` の修正が必要です。
- 個人データは含みません（推し登録は閲覧者のブラウザ内にのみ保存されます）。

公開リンク: https://ayane1688-spec.github.io/-en/

