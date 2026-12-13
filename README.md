# 可交互 3D 城市沙盘

从深圳湾的人才公园、上海的黄浦江、杭州的西湖与钱塘江，到广州的白云山与珠江新中轴，在浏览器里旋转、缩放和切换昼夜，沿水岸观察四座城市的建筑与灯光。项目包含深圳·南山、上海·浦东及外滩沿岸、浙江·杭州、广东·广州四个场景，以及 42 座可以单独编辑的地标。

> [!IMPORTANT]
> **普通玩家请勿点击右上角绿色 `<> Code → Download ZIP`！**（那是给开发者二次构建用的源码，无法直接双击打开）
>
> **直接点这里下载离线版，免配环境、解压双击 HTML 即可浏览器畅玩：**
> 👉 **[⬇️ 点击下载：三城离线游玩包 `three-city-sandbox-offline-v1.0.0.zip`（208 MB）](https://github.com/Kyrie11123/interactive-3d-city-sandbox/releases/download/v1.0.0/three-city-sandbox-offline-v1.0.0.zip)**
>
> 如需下载 Blender 3D 工程文件或校验码，请前往 [v1.0.0 Releases 下载页](https://github.com/Kyrie11123/interactive-3d-city-sandbox/releases/tag/v1.0.0)。

## 下载后怎么玩（3 步即开即玩）

1. 点击上方 **[三城离线游玩包](https://github.com/Kyrie11123/interactive-3d-city-sandbox/releases/download/v1.0.0/three-city-sandbox-offline-v1.0.0.zip)** 下载到本地。
2. 把 ZIP **完整解压**到本地文件夹，用电脑端支持 WebGL 2 的 Chrome 或 Edge 直接双击打开 `city-sandbox.html`（三城地图、精模与灯光秀均已内嵌，首次打开请稍等数秒加载）。
3. 默认从深圳开始。点击左上角的城市名称即可随时切换 **深圳 / 上海 / 杭州 / 广州**（`v1.0.0` 发行包为前三个城市，源码构建已包含全部四城），从地标索引快速定位建筑；鼠标拖动环看街区，滚轮缩放，右上角一键切换日景与夜景灯光秀。**全程无需安装 Node.js、Blender 或任何运行环境。**

| 深圳 · 南山 | 上海 · 浦东 | 浙江 · 杭州 | 广东 · 广州 |
| :---: | :---: | :---: | :---: |
| [![深圳湾夜景实机画面](docs/previews/shenzhen-night.jpg)](docs/previews/shenzhen-night.jpg) | [![黄浦江两岸夜景实机画面](docs/previews/shanghai-night.jpg)](docs/previews/shanghai-night.jpg) | [![杭州夜景实机画面](docs/previews/hangzhou-night.jpg)](docs/previews/hangzhou-night.jpg) | [![广州珠江新中轴夜景实机画面](docs/previews/guangzhou-night.jpg)](docs/previews/guangzhou-night.jpg) |

以上为桌面浏览器断网运行时的截图，点击可看大图。地图数据 © OpenStreetMap contributors，地表使用经处理的 Copernicus Sentinel 数据。[完整署名](THIRD_PARTY_NOTICES.md)

## 从源码构建

下载 [v1.0.0 源码](https://github.com/Kyrie11123/interactive-3d-city-sandbox/archive/refs/tags/v1.0.0.zip) 并解压，或克隆本仓库。在含有 `package.json` 的目录打开终端，使用 Node.js 20 或更高版本运行

```sh
npm ci
npm run build
```

用浏览器打开生成的 `dist/city-sandbox.html`（打开后点击左上角城市名即可随时切换四个城市）。如需固定起始城市，可以在文件地址末尾加上 `#shenzhen`、`#shanghai`、`#hangzhou` 或 `#guangzhou`。安装依赖时需要联网。

| 想修改的内容 | 从哪里开始 |
| --- | --- |
| 深圳的镜头、地标、灯光与水面 | `src/main.js`、`src/viewpoints.js`、`src/night-show.js`、`src/water-motion.js` |
| 上海的沿江场景与灯光秀 | `src/shanghai/scene.js`、`src/shanghai/bund-show.js` |
| 杭州的地形、植被与灯光秀 | `src/hangzhou/scene.js`、`src/hangzhou/city-show.js` |
| 广州的云山珠水与珠江灯光秀 | `src/guangzhou/scene.js`、`src/guangzhou/gz-lightshow.js` |
| 网页使用的地标模型 | `src/assets/landmarks/`、`src/shanghai/landmarks/`、`src/hangzhou/landmarks/`、`src/guangzhou/landmarks/` |
| 可在 Blender 里编辑的工程 | 下载页中的 `three-city-sandbox-blender-v1.0.0.zip`，按包内索引打开对应的 `.blend` |
| 将四个场景打成离线网页 | `scripts/build.cjs` |

## 许可与署名

Kyrie 的 AI 实验室以 **AGPL-3.0-only** 发布本项目的原创程序及自行创作的模型工程部分。你可以学习、修改、分发和商用。分发程序时须遵守相应源码义务。如果修改程序并通过网络提供服务，须向与该版本远程交互的用户显著提供免费取得对应源码的方式。完整条款见 [英文协议原文](LICENSE)。

地图包含 © OpenStreetMap contributors 的数据，适用 ODbL 1.0。卫星影像、地理数据、照片和软件依赖各有来源与许可。使用或再分发相应素材时，请保留[逐项来源与署名](THIRD_PARTY_NOTICES.md)。[OpenStreetMap 版权说明](https://www.openstreetmap.org/copyright)
