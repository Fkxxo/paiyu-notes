# 牌语笔记

78 张韦特塔罗牌面 + 6 种牌阵的抽牌与解读工具。纯静态网页，原生 ES Module，**没有构建步骤**，克隆下来就能跑。

牌是镜子，不是水晶球——它帮人梳理当下的处境，不做命运预测。

## 功能

- **78 张完整牌面**：22 张大阿卡纳 + 56 张小阿卡纳，每张都有正位、逆位两套牌义
- **6 种牌阵**：单张指引、三牌阵、五牌阵、月亮牌阵、马蹄形、凯尔特十字
- **抽牌可复现**：牌局由 seed 决定，同一个 seed 抽出同一副牌，分享链接能还原别人的那一局
- **综合解读**：按牌阵位置和元素结构（火／水／风／土）生成一段结构化总结
- **AI 深度解读**：SSE 流式输出，逐字显示；每人每天 3 次
- **音效全部实时合成**：Web Audio API 现场生成，仓库里没有任何音频文件
- **无账号、无后端**：所有记录存 localStorage，刷新不丢
- 深色主题，手机 / 平板 / 桌面三档自适应

## 本地运行

ES Module 走 `file://` 会被浏览器拦，必须用 http 协议：

```bash
# 任选一种
python3 -m http.server 8000
npx serve .
```

然后打开 <http://localhost:8000>

## 目录结构

```
.
├── index.html            入口
├── assets
│   ├── app.js            主逻辑：抽牌、翻牌、解读、AI 流式解析、历史记录
│   ├── audio.js          Web Audio 实时合成：氛围垫音、钟声、翻牌音效
│   ├── style.css         全部样式（配色在文件顶部 CSS 变量里）
│   ├── cards/            78 张牌面图（c1.jpg ~ c78.jpg）
│   └── data
│       ├── cards.js      78 张牌的牌义数据
│       ├── spreads.js    6 种牌阵定义与坐标布局
│       └── draw.js       洗牌抽牌（seed 可复现）+ 综合解读合成
└── README.md
```

## 关于 AI 解读

密钥不写在源码里，而是放在 `assets/config.local.js`（该文件已被 `.gitignore` 排除，不会进仓库）：

```bash
cp assets/config.example.js assets/config.local.js
```

然后在里面填上自己的 key：

```js
window.PAIYU_CONFIG = {
    ACCESS_KEY: 'wbpk_...',
};
```

服务地址与模型优先级在 `assets/app.js` 开头：

```js
const ENDPOINT = 'https://mp-api.app.workbuddy.host';
const PREFERRED_MODELS = ['deepseek-v4.1-flash', 'deepseek-v4-flash', 'hy4std'];
```

几点必须知道的：

1. **这是客户端密钥（publishable key）**，打开页面就能看到。它只能调用模型对话，不能读写你的账号数据；但仓库公开意味着别人也能用这个额度，所以仓库里只留模板，真钥走 `config.local.js`。
2. **密钥绑定域名**。换成自己的部署域名后，请求会返回 `403 access_denied · the request origin is not allowed for this client`，需要为自己的应用重新申请一个 key 替换掉。
3. **不想要 AI**：不创建 `config.local.js`，或把 `ACCESS_KEY` 留空即可，页面会自动跳过 AI，只保留本地牌义和综合解读，其余功能不受影响。
4. **每日 3 次是本地限流**，计数存在 localStorage（键名 `paiyu.ai.usage.v1`），按本地日期归零。清缓存就重置了——它只是体验上的限制，不是服务端配额。

## 部署

纯静态站点，任何静态托管都能放：GitHub Pages、Vercel、Netlify、Cloudflare Pages、对象存储 + CDN。

以 GitHub Pages 为例：

```bash
git remote add origin git@github.com:<你的账号>/<仓库名>.git
git push -u origin main
```

然后在仓库 Settings → Pages 里选 `main` 分支、根目录发布即可。

注意两点：路径全部是相对路径，可以放在子目录下；上线后如果要启用 AI，记得处理上面第 2 条的域名绑定。

## 自定义

| 想改什么 | 改哪里 |
| --- | --- |
| 牌义文案 | `assets/data/cards.js` |
| 牌阵数量、位置、布局 | `assets/data/spreads.js` |
| 配色、字号、间距 | `assets/style.css` 顶部的 `:root` 变量 |
| 音色、节奏 | `assets/audio.js` |
| AI 提示词、每日次数 | `assets/app.js` 的 `SYSTEM_PROMPT`、`AI_DAILY_LIMIT` |

## 版权与免责

- **牌面图片**：78 张图来自公开塔罗素材，版权归原作者所有。个人使用没问题，商用或再分发请自行确认授权。
- **AI 内容**：仅供自我梳理参考，不构成医疗、法律、投资、婚姻等任何专业建议。
- **代码**：可自由阅读、修改、自用。如需以开源项目发布，请自行补充 LICENSE 文件。

塔罗不替你做决定。它只是把你说不出口的那部分，换一种方式放到你面前。
