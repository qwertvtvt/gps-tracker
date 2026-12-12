# GPS Tracker 仕様書

**Version:** 0.2  
**Status:** Initial Development

## 1. 概要

Raspberry Pi Zero Wを利用した、小規模なGPSトラッキングシステムを開発する。

スマートフォンからGPS位置情報をRaspberry Piに送信し、Webブラウザから現在位置や移動履歴を地図上で確認できるようにする。

### 1.1 システム構成

- Raspberry Pi Zero Wをサーバーとして使用する。
- スマートフォンはテザリングによってRaspberry Piとローカルネットワークを構成する。
- スマートフォンからRaspberry Piへの位置情報送信はローカル通信で行う。
- WebブラウザからのアクセスにはTailscale Funnelを利用する。
- データベースにはSQLiteを使用する。

### 1.2 開発方針

- 小規模な個人利用を想定する。
- 必要以上に複雑な設計・抽象化を行わない。
- シンプルで保守しやすい実装を優先する。
- スマートフォン側の位置情報取得プログラムは本プロジェクトの対象外とする。
- スマートフォン側はHTTP APIに対応する任意のクライアントから位置情報を送信できるものとする。

## 2. 技術スタック

| 項目 | 技術 |
|---|---|
| Runtime | Node.js |
| Backend | Express |
| Database | SQLite |
| Frontend | HTML / CSS / JavaScript |
| Map | Leaflet |
| Map tiles | OpenStreetMap |
| Authentication | HTTP Basic Authentication |
| External access | Tailscale Funnel |

TypeScriptなどの追加技術は必須としない。

## 3. API仕様

すべてのAPIにHTTP Basic Authenticationを適用する。

### 3.1 POST /api/location

位置情報を新規登録する。

**Request Body**

```json
{
  "latitude": 35.3912,
  "longitude": 136.7222,
  "accuracy": 5.0,
  "timestamp": 1796540000
}
```

| Parameter | Type | Required | Description |
|---|---|---|---|
| latitude | number | Yes | 緯度 |
| longitude | number | Yes | 経度 |
| accuracy | number | No | GPS精度（m） |
| timestamp | integer | Yes | 位置情報の取得時刻（Unix Timestamp、秒） |

**処理**

1. リクエストボディを検証する。
2. SQLiteに位置情報を登録する。
3. 登録結果を返す。

**Response: 201 Created**

```json
{
  "success": true,
  "id": 1
}
```

### 3.2 GET /api/location

最新の位置情報を1件取得する。

**Response: 200 OK**

```json
{
  "latitude": 35.3912,
  "longitude": 136.7222,
  "accuracy": 5.0,
  "timestamp": 1796540000
}
```

位置情報が存在しない場合は、適切な空データを返す。

### 3.3 GET /api/history

位置情報の履歴を取得する。

**Query Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| from | integer | No | 取得開始時刻（Unix Timestamp、秒） |
| to | integer | No | 取得終了時刻（Unix Timestamp、秒） |
| limit | integer | No | 最大取得件数 |

**処理**

- timestampの昇順で位置情報を返す。
- fromとtoが指定された場合、その期間のデータを取得する。
- limitが指定された場合、最大取得件数を制限する。
- 不正なパラメータは400 Bad Requestとする。

**Response: 200 OK**

```json
{
  "locations": [
    {
      "latitude": 35.3912,
      "longitude": 136.7222,
      "accuracy": 5.0,
      "timestamp": 1796540000
    },
    {
      "latitude": 35.3920,
      "longitude": 136.7230,
      "accuracy": 4.0,
      "timestamp": 1796540005
    }
  ]
}
```

### 3.4 DELETE /api/history

保存されている位置情報をすべて削除する。Basic Authenticationを必須とする。

**Response: 200 OK**

```json
{
  "success": true,
  "deletedCount": 42
}
```

## 4. データベース仕様

SQLiteを使用する。

### 4.1 LOCATIONS

位置情報を保存するテーブル。

| Column | Type | Constraint | Description |
|---|---|---|---|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | レコードID |
| latitude | REAL | NOT NULL | 緯度 |
| longitude | REAL | NOT NULL | 経度 |
| accuracy | REAL | NULL | GPS精度（m） |
| timestamp | INTEGER | NOT NULL | Unix Timestamp（秒） |

### 4.2 Index

以下のインデックスを作成する。

- `LOCATIONS.timestamp`

履歴取得時の検索・ソートを効率化するために使用する。

### 4.3 自動削除

- 位置情報はGPS取得時刻である`LOCATIONS.timestamp`を基準に保持する。
- 保持期間の初期値は30日とする。環境変数`LOCATION_RETENTION_DAYS`で変更できる。
- 保持期間より古いデータ（`timestamp < 現在時刻 - 保持期間`）を削除する。
- サーバー起動時に一度削除し、その後24時間ごとに実行する。停止中に期限を迎えたデータは、次の起動時に削除する。
- 定期処理では削除件数のみをログに出し、位置情報そのものは記録しない。

## 5. Web画面仕様

Webブラウザからアクセスすると、地図を中心としたGPSトラッキング画面を表示する。

### 5.1 地図

Leafletを使用してOpenStreetMapの地図を表示する。

以下の情報を表示する。

- 現在位置：マーカー
- 移動履歴：Polyline（線）
- 最新位置に対応したマーカーを表示する。
- 移動履歴を取得して地図上に描画する。

最新位置が取得できた場合、必要に応じて地図の表示位置を更新する。

### 5.2 位置情報

地図の周辺に以下の情報を表示する。

- 緯度
- 経度
- GPS精度
- 最終取得時刻
- 移動速度

### 5.3 移動速度

最新の位置情報と、その直前の位置情報から移動速度を計算する。

- 2地点間の距離はHaversine公式などを使用して算出する。
- timestampの差から経過時間を算出する。
- 表示単位はkm/hとする。
- 経過時間が0以下の場合は計算しない。
- 位置情報が1件しかない場合は速度を表示しない。
- GPS精度が悪い場合など、信頼できない値は無効として扱う。

速度はあくまで2地点間の平均速度とする。

### 5.4 データ更新

- 定期的に最新位置情報を取得する。
- 定期的に移動履歴を取得する。
- 更新間隔は設定値として管理し、初期値は5秒程度とする。
- API通信に失敗しても画面全体が停止しないようにする。

### 5.5 UI

- 地図を画面の中心に配置する。
- 現在位置や移動速度などの情報を確認しやすくする。
- PCとスマートフォンの両方で利用できるレスポンシブデザインとする。
- 不必要に複雑なUIは作らない。
- 「全履歴を削除」ボタンを表示する。操作前に確認し、成功後は地図と位置情報表示をクリアする。
- 削除APIに失敗した場合はエラーを画面に表示し、履歴表示を成功時のようにクリアしない。

## 6. 認証・セキュリティ

- すべてのAPIにHTTP Basic Authenticationを適用する。
- 認証情報は環境変数で管理する。
- 認証失敗時は401 Unauthorizedを返す。
- 認証情報をソースコードに直接記述しない。
- 不正な緯度・経度などを受け付けない。
- SQLインジェクション対策としてプリペアドステートメントを使用する。
- 外部公開時はHTTPSを利用する。
- 位置情報は個人情報性が高いため、認証なしで公開しない。
- 全履歴削除APIもBasic Authenticationで保護し、ブラウザーでは実行前に確認を求める。

## 7. エラー処理

以下のエラーを適切に処理する。

| HTTP Status | 用途 |
|---|---|
| 200 | 正常取得 |
| 201 | 正常登録 |
| 400 | リクエスト不正 |
| 401 | 認証失敗 |
| 404 | 存在しないエンドポイント |
| 500 | サーバー内部エラー |

エラー時はJSON形式でレスポンスを返す。

```json
{
  "success": false,
  "error": "Invalid request"
}
```

## 8. ディレクトリ構成

以下を基本構成とする。必要に応じて合理的な変更を行ってよい。

```text
gps-tracker/
├── package.json
├── .env
├── .env.example
├── .gitignore
├── data/
│   └── locations.db
├── src/
│   ├── app.js
│   ├── database.js
│   ├── middleware/
│   │   └── auth.js
│   └── routes/
│       └── location.js
└── public/
    ├── index.html
    ├── css/
    │   └── style.css
    └── js/
        └── app.js
```

## 9. 実装対象外

以下は初期バージョンでは実装しない。

- スマートフォン側の位置情報取得プログラム
- ユーザー管理
- 複数ユーザー・複数端末の管理
- WebSocketによるリアルタイム通信
- 移動履歴の個別編集・個別削除機能
- 地図タイルの独自ホスティング
- 複雑な統計・分析機能

## 10. 完了条件

以下を満たした時点で初期バージョン完成とする。

1. Raspberry Pi上でExpressサーバーが起動する。
2. SQLiteに位置情報を保存できる。
3. Basic Authenticationが正常に動作する。
4. POST /api/locationで位置情報を登録できる。
5. GET /api/locationで最新位置情報を取得できる。
6. GET /api/historyで移動履歴を取得できる。
7. Web画面に現在位置を表示できる。
8. Web画面に移動経路をPolylineで表示できる。
9. 移動速度を計算して表示できる。
10. API通信の失敗によってWeb画面全体が停止しない。
11. 30日を超えた位置情報が定期的に削除される。
12. Web画面から確認操作後に全履歴を削除できる。

以上を初期バージョンの仕様とする。