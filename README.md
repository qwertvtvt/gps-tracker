# GPS Tracker

Raspberry Pi上で動作する、小規模なGPSトラッキングサーバーです。位置情報をSQLiteに保存し、ブラウザーの地図で最新位置と移動履歴を表示します。

## 必要環境

- Node.js 18以上
- npm
- `better-sqlite3` のネイティブモジュールをビルドできる環境（Raspberry Pi OSでは必要に応じて `build-essential` と Python 3）

## セットアップと起動

```sh
npm install
cp .env.example .env
```

`.env` を編集して、`AUTH_USER` と `AUTH_PASSWORD` に推測されにくい認証情報を設定してください。データベースの保存先は `DATABASE_PATH` で変更できます（初期値: `./data/locations.db`）。位置情報の保持期間は `LOCATION_RETENTION_DAYS` で設定でき、初期値は30日です。`PORT` の初期値は `3000` です。

保持期間を過ぎた位置情報は、GPS取得時刻を基準に起動時と24時間ごとに自動削除されます。

```sh
npm start
```

ブラウザーで `http://<サーバーのアドレス>:3000/` を開き、`.env` に設定したBasic認証の認証情報を入力します。Web画面とAPIの両方に認証が必要です。外部から利用する場合は、Tailscale FunnelなどHTTPSを提供する仕組みを通してください。Basic認証をHTTPでインターネットに直接公開しないでください。

Tailscaleにログイン済みのサーバーでは、必要に応じて `tailscale funnel 3000` でHTTPS経由の公開を設定できます。

## API動作確認

以下は `localhost` で起動した場合の例です。`USER` と `PASSWORD` は `.env` に設定した値に置き換えてください。

位置情報を登録します（成功時 `201 Created`）。

```sh
curl -i -u 'USER:PASSWORD' \
  -H 'Content-Type: application/json' \
  -d '{"latitude":35.3912,"longitude":136.7222,"accuracy":5.0,"timestamp":1796540000}' \
  http://localhost:3000/api/location
```

```json
{"success":true,"id":1}
```

最新位置を取得します。

```sh
curl -i -u 'USER:PASSWORD' http://localhost:3000/api/location
```

履歴を取得します。`from` / `to` はUnix時刻（秒）、`limit` は正の整数です。各パラメーターは省略できます。

```sh
curl -i -u 'USER:PASSWORD' \
  'http://localhost:3000/api/history?from=1796530000&to=1796550000&limit=100'
```

すべての履歴を削除するには、ブラウザーの「全履歴を削除」ボタンを使うか、次のAPIを実行します。この操作は元に戻せません。

```sh
curl -i -u 'USER:PASSWORD' -X DELETE http://localhost:3000/api/history
```

成功時は削除件数を含むJSONが返ります。

```json
{"success":true,"deletedCount":42}
```

認証なし、または認証情報が誤っている場合は `401`、不正な位置情報やクエリの場合は `400` がJSONで返ります。データがまだない場合、`GET /api/location` は `null`、`GET /api/history` は空の `locations` 配列を返します。

## テスト

```sh
npm test
```
