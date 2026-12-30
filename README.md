# モンキーバランスシミュレーター

スマホ1台を回して遊ぶ、2〜4人用のバランスゲーム。葉っぱの台に順番に猿を置き、木を倒した人の負け。

- 仕様: [docs/SPEC.md](docs/SPEC.md)
- 手元で動かす: `npm start` のあと http://localhost:8000 を開く
- ルールのテスト: `npm test`（Node.js 22以降）

ビルドは不要。GitHub Pages では `main` ブランチのルート（`/`）を配信する。

`vendor/three.module.min.js` は Three.js 0.188.0（MIT）を次の手順で1ファイルに圧縮したもの。

```
npm i three@0.188.0 esbuild
echo "export * from 'three';" > entry.js
npx esbuild entry.js --bundle --minify --format=esm --outfile=three.module.min.js
```

BGM（`audio/`）はこのゲーム用のオリジナル曲。`python3 tools/make_bgm.py`（numpy と ffmpeg が必要）で作り直せる。
