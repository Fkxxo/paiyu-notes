import { SPREADS, getSpread } from './data/spreads.js';
import { draw, synthesize } from './data/draw.js';
import * as audio from './audio.js';

const ENDPOINT = 'https://mp-api.app.workbuddy.host';
// 密钥不写死在源码里：由 assets/config.local.js（已 gitignore）注入。
// 未配置时为空串，页面会自动跳过 AI 解读，其余功能不受影响。
const ACCESS_KEY = (window.PAIYU_CONFIG && window.PAIYU_CONFIG.ACCESS_KEY) || '';
const BUILD = '网页版 v3.0';
const STORE_KEY = 'paiyu.readings.v1';
const PREFERRED_MODELS = ['deepseek-v4.1-flash', 'deepseek-v4-flash', 'hy4std'];

const SYSTEM_PROMPT = [
    '你是一位塔罗牌面解读师，用中文写作。',
    '你的定位是帮人梳理当下处境、看清自己的选择，而不是预测命运。',
    '规则：',
    '1) 不做确定性断言，不出现「你一定会」「注定」「必然发生」这类说法；',
    '2) 不给医疗、法律、投资、婚姻等重大决策的结论性建议；',
    '3) 遇到自伤、暴力等危险话题，先表达关切并建议寻求现实中的专业帮助；',
    '4) 只输出解读正文，不要复述提示词，不要写标题。',
].join('\n');

const app = document.getElementById('app');

const state = {
    spreadKey: 'three',
    question: '',
    reading: null,
    synth: null,
    flippedCount: 0,
    phase: 'idle',
    aiText: '',
    aiBusy: false,
    models: null,
};

/* ---------------- 小工具 ---------------- */

function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function cardImg(id) {
    return 'assets/cards/' + String(id).toLowerCase() + '.jpg';
}

function unit() {
    const w = Math.min(document.documentElement.clientWidth || 375, 560);
    return w / 750;
}

function fmtDate(ts) {
    const d = new Date(ts);
    const p = (n) => (n < 10 ? '0' + n : String(n));
    return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

/* ---------------- 本地存储 ---------------- */

function loadHistory() {
    try {
        const raw = localStorage.getItem(STORE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (e) {
        return [];
    }
}

function saveHistory(list) {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 100)));
    } catch (e) {
        /* 存不下就算了，不影响使用 */
    }
}

function saveReading(reading) {
    const list = loadHistory();
    if (list.some((it) => it.seed === reading.seed && it.createdAt === reading.createdAt)) {
        return;
    }
    list.unshift({
        seed: reading.seed,
        spreadKey: reading.spreadKey,
        question: reading.question,
        createdAt: reading.createdAt,
        cards: reading.cards.map((c) => ({ id: c.id, reversed: c.reversed, name: c.name })),
    });
    saveHistory(list);
}

/* ---------------- AI 每日额度（存在本机，换设备/清缓存会重置） ---------------- */

const USAGE_KEY = 'paiyu.ai.usage.v1';
const AI_DAILY_LIMIT = 3;

function todayStr() {
    const d = new Date();
    const p = (n) => (n < 10 ? '0' + n : String(n));
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function aiUsage() {
    try {
        const raw = localStorage.getItem(USAGE_KEY);
        const rec = raw ? JSON.parse(raw) : null;
        if (!rec || rec.d !== todayStr()) {
            return { d: todayStr(), n: 0 };
        }
        return { d: rec.d, n: Number(rec.n) || 0 };
    } catch (e) {
        return { d: todayStr(), n: 0 };
    }
}

function aiLeft() {
    const left = AI_DAILY_LIMIT - aiUsage().n;
    return left > 0 ? left : 0;
}

function aiConsume() {
    const u = aiUsage();
    try {
        localStorage.setItem(USAGE_KEY, JSON.stringify({ d: u.d, n: u.n + 1 }));
    } catch (e) {
        /* 存不下就不记，不影响本次解读 */
    }
    return aiLeft();
}

function aiBtnLabel() {
    const left = aiLeft();
    return left > 0 ? 'AI 深度解读 · 今日剩 ' + left + ' 次' : '今日 ' + AI_DAILY_LIMIT + ' 次已用完';
}

/* ---------------- 首页 ---------------- */

function renderHome() {
    const dots = (n, idx) => {
        let out = '';
        for (let i = 0; i < 5; i += 1) {
            out += '<i style="' + (i < n ? '' : 'opacity:.18') + '"></i>';
        }
        return '<span class="si-dots">' + out + '</span>';
    };

    app.innerHTML = [
        '<div class="page fade-in">',
        '<header class="head">',
        '<h1 class="brand">牌语笔记</h1>',
        '<span class="brand-sub">Tarot Notes</span>',
        '<p class="tagline">牌是镜子，不是水晶球</p>',
        '</header>',

        '<section class="block">',
        '<div class="block-title">你想问什么</div>',
        '<div class="qbox">',
        '<textarea id="q" maxlength="80" placeholder="例如：这份工作还要继续做吗？（留空也可以，按当下最需要知道的处理）"></textarea>',
        '<div class="counter"><span id="cnt">0</span>/80</div>',
        '</div>',
        '</section>',

        '<section class="block">',
        '<div class="block-title">选牌阵</div>',
        '<div class="spread-list" id="spreads">',
        SPREADS.map((s) => [
            '<div class="spread-item' + (s.key === state.spreadKey ? ' on' : '') + '" data-key="' + s.key + '">',
            dots(s.count),
            '<span class="si-body"><span class="si-name">' + esc(s.name) + '</span>',
            '<span class="si-desc">' + esc(s.desc) + '</span></span>',
            '<span class="si-tag">' + esc(s.tag) + '</span>',
            '</div>',
        ].join('')).join(''),
        '</div>',
        '</section>',

        '<button class="btn-primary" id="start">开始抽牌</button>',

        '<div class="link-row">',
        '<a id="to-history">历史记录</a>',
        '<a id="share-site">分享给朋友</a>',
        '</div>',

        '<p class="footnote">牌面解读仅供娱乐与自我觉察，不替代医疗、法律、投资建议。<br>' + BUILD + '</p>',
        '</div>',
    ].join('');

    const ta = document.getElementById('q');
    const cnt = document.getElementById('cnt');
    ta.addEventListener('input', () => {
        state.question = ta.value;
        cnt.textContent = String(ta.value.length);
    });
    ta.value = state.question;
    cnt.textContent = String(state.question.length);

    document.getElementById('spreads').addEventListener('click', (e) => {
        const item = e.target.closest('.spread-item');
        if (!item) return;
        state.spreadKey = item.dataset.key;
        document.querySelectorAll('.spread-item').forEach((el) => {
            el.classList.toggle('on', el.dataset.key === state.spreadKey);
        });
        audio.tap();
    });

    document.getElementById('start').addEventListener('click', () => {
        audio.unlock();
        audio.tap();
        audio.startBgm();
        goReading(state.spreadKey, (state.question || '').trim(), null);
    });

    document.getElementById('to-history').addEventListener('click', renderHistory);
    document.getElementById('share-site').addEventListener('click', shareSite);
}

/* ---------------- 抽牌页 ---------------- */

function goReading(spreadKey, question, seed) {
    const spread = getSpread(spreadKey);
    const reading = draw(spreadKey, question, seed == null ? undefined : seed);
    const synth = synthesize(reading);

    state.reading = reading;
    state.synth = synth;
    state.spreadKey = spreadKey;
    state.flippedCount = 0;
    state.phase = 'shuffle';
    state.aiText = '';
    state.aiBusy = false;

    audio.shuffle();

    const u = unit();
    const cardW = spread.cardW * u;
    const cardH = spread.cardH * u;
    const boardH = spread.boardH * u;

    const slots = reading.cards.map((c, i) => {
        const pos = spread.positions[i];
        const style = [
            'left:' + pos.x + '%',
            'top:' + pos.y + '%',
            'width:' + cardW.toFixed(1) + 'px',
            'height:' + cardH.toFixed(1) + 'px',
            'transform:translate(-50%,-50%) rotate(' + (pos.rot || 0) + 'deg)',
            'animation-delay:' + i * 70 + 'ms',
        ].join(';');

        const plateFs = Math.max(9, Math.round(cardW / 17));
        return [
            '<div class="slot" data-index="' + i + '" style="' + style + '">',
            '<div class="inner">',
            '<div class="face back"><span class="back-star">✧</span></div>',
            '<div class="face front">',
            '<img class="' + (c.reversed ? 'upside' : '') + '" src="' + cardImg(c.id) + '" alt="' + esc(c.name) + '" loading="lazy">',
            '<div class="plate" style="font-size:' + plateFs + 'px">' + esc(c.name),
            '<span class="o' + (c.reversed ? ' rev' : '') + '">' + esc(c.orient) + '</span></div>',
            '</div>',
            '</div>',
            pos.noLabel ? '' : '<div class="pos-label" style="font-size:' + Math.max(9, Math.round(cardW / 14)) + 'px">' + esc(c.position) + '</div>',
            '</div>',
        ].join('');
    }).join('');

    app.innerHTML = [
        '<div class="page">',
        '<div class="bar">',
        '<button class="bar-back" id="back">‹ 返回</button>',
        '<span style="font-size:11px;color:#4f4862;letter-spacing:1px">' + esc(spread.name) + ' · ' + reading.cards.length + ' 张</span>',
        '</div>',
        '<div class="page-head">',
        '<span class="spread-title">' + esc(spread.name) + '</span>',
        '<span class="question-text">' + esc(reading.question || '未提问 · 按当下最需要知道的处理') + '</span>',
        '</div>',
        '<div class="board-wrap">',
        '<div class="board" id="board" style="height:' + boardH.toFixed(1) + 'px">' + slots + '</div>',
        '<div class="shuffle-mask" id="mask">',
        '<div class="ring r1"></div><div class="ring r2"></div>',
        '<span class="shuffling">洗牌中</span>',
        '</div>',
        '</div>',
        '<div class="hint" id="hint" style="display:none">',
        '<span>轻触牌面翻开 · 还剩 <b id="left">' + reading.cards.length + '</b> 张</span>',
        '<button class="hint-btn" id="flip-all">全部翻开</button>',
        '</div>',
        '<div id="reveal"></div>',
        '</div>',
    ].join('');

    document.getElementById('back').addEventListener('click', () => {
        renderHome();
        window.scrollTo({ top: 0 });
    });

    const board = document.getElementById('board');
    board.addEventListener('click', (e) => {
        const slot = e.target.closest('.slot');
        if (!slot || state.phase !== 'pick') return;
        audio.unlock();
        audio.startBgm();
        flipSlot(slot);
    });

    document.getElementById('flip-all').addEventListener('click', () => {
        audio.unlock();
        audio.startBgm();
        flipAll();
    });

    setTimeout(() => {
        if (state.phase !== 'shuffle') return;
        const mask = document.getElementById('mask');
        if (mask) mask.remove();
        const hint = document.getElementById('hint');
        if (hint) hint.style.display = 'flex';
        state.phase = 'pick';
    }, 1300);
}

function flipSlot(slot) {
    if (slot.classList.contains('flipped')) return;
    slot.classList.add('flipped');
    audio.flip();
    state.flippedCount += 1;
    const left = state.reading.cards.length - state.flippedCount;
    const leftEl = document.getElementById('left');
    if (leftEl) leftEl.textContent = String(Math.max(0, left));
    if (left <= 0) {
        state.phase = 'done';
        const hint = document.getElementById('hint');
        if (hint) hint.style.display = 'none';
        setTimeout(renderReveal, 380);
    }
}

function flipAll() {
    if (state.phase !== 'pick') return;
    const leftEl = document.getElementById('left');
    document.querySelectorAll('.slot:not(.flipped)').forEach((slot, i) => {
        setTimeout(() => {
            slot.classList.add('flipped');
            audio.flip();
            state.flippedCount += 1;
            if (leftEl) {
                leftEl.textContent = String(Math.max(0, state.reading.cards.length - state.flippedCount));
            }
            if (state.flippedCount >= state.reading.cards.length && state.phase !== 'done') {
                state.phase = 'done';
                const hint = document.getElementById('hint');
                if (hint) hint.style.display = 'none';
                setTimeout(renderReveal, 420);
            }
        }, i * 90);
    });
}

function renderReveal() {
    const { synth, reading } = state;
    const cards = reading.cards;

    const html = [
        '<div class="reveal fade-in" id="reveal-inner">',

        '<div class="card-block">',
        '<div class="block-title">整体能量</div>',
        '<span class="summary">' + esc(synth.summary) + '</span>',
        synth.weakText ? '<span class="summary sub">' + esc(synth.weakText) + '</span>' : '',
        '<div class="bars">',
        synth.elBars.map((b) => [
            '<div class="bar-row"><span class="bar-el">' + esc(b.el) + '</span>',
            '<span class="bar-track"><span class="bar-fill el-' + esc(b.cls) + '" style="width:' + b.pct + '%"></span></span>',
            '<span class="bar-num">' + b.count + '</span></div>',
        ].join('')).join(''),
        '</div>',
        '<div class="meta">大阿卡纳 ' + synth.majorCount + '/' + cards.length + ' · 逆位 ' + synth.revCount + '</div>',
        '</div>',

        '<div class="card-block">',
        '<div class="block-title">综合解读</div>',
        synth.sections.map((s) => [
            '<div class="seg"><span class="seg-title">' + esc(s.title) + '</span>',
            '<span class="seg-body">' + esc(s.body) + '</span></div>',
        ].join('')).join(''),
        '</div>',

        '<div class="card-block">',
        '<div class="block-title">可以做的</div>',
        synth.actions.map((a, i) => [
            '<div class="action"><span class="action-idx">' + (i + 1) + '</span>',
            '<span class="action-text">' + esc(a) + '</span></div>',
        ].join('')).join(''),
        '</div>',

        '<div class="card-block">',
        '<div class="block-title">逐牌</div>',
        cards.map((c) => [
            '<div class="one-card">',
            '<div class="oc-head">',
            '<img class="oc-thumb' + (c.reversed ? ' upside' : '') + '" src="' + cardImg(c.id) + '" alt="' + esc(c.name) + '">',
            '<span class="oc-pos">' + esc(c.position) + '</span>',
            '<span class="oc-name">' + esc(c.name) + '</span>',
            '<span class="oc-orient' + (c.reversed ? ' rev' : '') + '">' + esc(c.orient) + '</span>',
            '</div>',
            '<span class="oc-key">' + esc(c.key) + '</span>',
            '<span class="oc-meaning">' + esc(c.meaning) + '</span>',
            '</div>',
        ].join('')).join(''),
        '</div>',

        '<div class="closing">' + esc(synth.closing) + '</div>',

        '<div style="margin-top:22px">',
        '<button class="btn-ghost" id="ai-btn"' + (aiLeft() > 0 ? '' : ' disabled') + '>' + aiBtnLabel() + '</button>',
        '<div id="ai-box"></div>',
        '<div class="mini-row">',
        '<button class="btn-ghost" id="again">再抽一次</button>',
        '<button class="btn-ghost" id="home">换个问题</button>',
        '</div>',
        '<div class="mini-row"><button class="btn-ghost" id="share-card">分享这副牌</button></div>',
        '</div>',

        '<div class="seed">seed ' + reading.seed + ' · ' + BUILD + '</div>',
        '</div>',
    ].join('');

    document.getElementById('reveal').innerHTML = html;
    saveReading(reading);

    const revealEl = document.getElementById('reveal-inner');
    setTimeout(() => revealEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);

    document.getElementById('ai-btn').addEventListener('click', onDeepRead);
    document.getElementById('again').addEventListener('click', () => {
        goReading(state.reading.spreadKey, state.reading.question, null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('home').addEventListener('click', () => {
        renderHome();
        window.scrollTo({ top: 0 });
    });
    document.getElementById('share-card').addEventListener('click', shareReading);
}

/* ---------------- AI 解读 ---------------- */

function buildPrompt(reading, synth, spread) {
    const lines = reading.cards.map((c, i) => (i + 1) + '. 位置「' + c.position + '」：'
        + c.name + '（' + c.orient + '）——关键词：' + c.key + '；牌义：' + c.meaning);

    return '用户的问题：' + (reading.question || '未指定，按"当下最需要知道的"处理') + '\n'
        + '牌阵：' + spread.name + '（共 ' + reading.cards.length + ' 张）\n'
        + lines.join('\n') + '\n'
        + '本地已给出的粗略分析：' + synth.summary + '\n\n'
        + '请写一段 300 字左右的解读：\n'
        + '1) 开头一句话点出整组牌的核心张力；\n'
        + '2) 把牌与牌之间的关系串起来讲，不要逐张复述牌义；\n'
        + '3) 结尾给 2 个具体到动作的建议（可以说时间点，别说吉凶）；\n'
        + '4) 语气平实，像朋友帮你梳理，不要玄学腔。';
}

async function pickModel() {
    if (state.models) return state.models;
    try {
        const res = await fetch(ENDPOINT + '/.cloud/llm/models', {
            headers: { 'x-wb-webapp-access-key': ACCESS_KEY },
        });
        if (!res.ok) throw new Error('models ' + res.status);
        const list = await res.json();
        const usable = (Array.isArray(list) ? list : list.models || []).filter((m) => m && m.disabled !== true && m.enabled !== false);
        let picked = null;
        for (const id of PREFERRED_MODELS) {
            picked = usable.find((m) => m.id === id);
            if (picked) break;
        }
        state.models = (picked || usable[0] || { id: 'deepseek-v4.1-flash' }).id;
        return state.models;
    } catch (e) {
        state.models = 'deepseek-v4.1-flash';
        return state.models;
    }
}

function setAiBox(html) {
    const box = document.getElementById('ai-box');
    if (box) box.innerHTML = html;
}

async function onDeepRead() {
    if (state.aiBusy) return;

    const btn = document.getElementById('ai-btn');
    if (aiLeft() <= 0) {
        setAiBox('<div class="ai-text">今天的 ' + AI_DAILY_LIMIT + ' 次 AI 解读已经用完了，明天零点恢复。<br><br>上面的牌义和综合解读仍然完整可用。</div>');
        return;
    }

    state.aiBusy = true;
    btn.disabled = true;
    btn.textContent = '解读中…';

    const spread = getSpread(state.reading.spreadKey);
    const prompt = buildPrompt(state.reading, state.synth, spread);
    const model = await pickModel();

    setAiBox('<div class="ai-text" id="ai-live"><span class="cursor"></span></div>');
    let acc = '';
    let lastPaint = 0;

    const paint = (force) => {
        const now = Date.now();
        if (!force && now - lastPaint < 100) return;
        lastPaint = now;
        const el = document.getElementById('ai-live');
        if (el) el.innerHTML = esc(acc) + '<span class="cursor"></span>';
    };

    try {
        const res = await fetch(ENDPOINT + '/.cloud/llm/chat/completions', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                accept: 'text/event-stream',
                'x-wb-webapp-access-key': ACCESS_KEY,
            },
            body: JSON.stringify({
                model,
                messages: [
                    { role: 'system', content: SYSTEM_PROMPT },
                    { role: 'user', content: prompt },
                ],
                stream: true,
                temperature: 0.8,
            }),
        });

        if (!res.ok) {
            let detail = '';
            try {
                const j = await res.json();
                detail = (j && (j.error && (j.error.code || j.error.message))) || '';
            } catch (e2) {
                detail = '';
            }
            throw new Error('HTTP ' + res.status + (detail ? ' · ' + detail : ''));
        }

        const reader = res.body.getReader();
        const dec = new TextDecoder('utf-8');
        let buf = '';
        aiConsume();

        while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            buf += dec.decode(chunk.value, { stream: true }).replace(/\r/g, '');
            let idx = buf.indexOf('\n\n');
            while (idx >= 0) {
                const block = buf.slice(0, idx);
                buf = buf.slice(idx + 2);
                block.split('\n').forEach((line) => {
                    if (!line.startsWith('data:')) return;
                    const data = line.slice(5).trim();
                    if (!data || data === '[DONE]') return;
                    try {
                        const j = JSON.parse(data);
                        const d = j.choices && j.choices[0] && j.choices[0].delta;
                        if (d && d.content) {
                            acc += d.content;
                            paint(false);
                        }
                    } catch (e3) {
                        /* 半包，等下一次 */
                    }
                });
                idx = buf.indexOf('\n\n');
            }
        }

        if (!acc) {
            throw new Error('EMPTY');
        }
        paint(true);
        const live = document.getElementById('ai-live');
        if (live) live.innerHTML = esc(acc);
        btn.textContent = aiBtnLabel();
    } catch (err) {
        const msg = String((err && err.message) || err);
        let friendly = '解读失败，稍后再试。';
        if (msg === 'EMPTY') friendly = '模型没有返回内容，再试一次。';
        else if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) friendly = '网络断了，或者手机在切换网络。检查一下再点。';
        else if (/access_denied|origin/i.test(msg)) friendly = '这次请求的来源没被云端放行（通常是访问密钥绑错了应用）。';
        else if (/HTTP 401|HTTP 403/.test(msg)) friendly = '云端不认这次的访问（应用绑定或额度问题）。';
        else if (/HTTP 5\d\d/.test(msg)) friendly = '模型服务临时不可用，稍后再试。';
        else if (/quota/i.test(msg)) friendly = '今天的解读额度用完了。';
        else if (/HTTP 429/.test(msg)) friendly = '请求太频繁，等一两分钟再试。';
        setAiBox('<div class="ai-text">' + esc(friendly) + '\n\n<span style="color:#5f5772;font-size:12px">技术信息：' + esc(msg) + '</span></div>');
        btn.textContent = aiLeft() > 0 ? '再试一次' : aiBtnLabel();
    } finally {
        state.aiBusy = false;
        btn.disabled = aiLeft() <= 0;
    }
}

/* ---------------- 历史 ---------------- */

function renderHistory() {
    const list = loadHistory();
    const body = list.length ? list.map((it, i) => {
        const thumbs = (it.cards || []).slice(0, 5).map((c) => (
            '<img class="' + (c.reversed ? 'upside' : '') + '" src="' + cardImg(c.id) + '" alt="">'
        )).join('');
        return [
            '<div class="hist-item" data-i="' + i + '">',
            '<div class="hist-thumbs">' + thumbs + '</div>',
            '<div class="hist-body">',
            '<div class="hist-q">' + esc(it.question || '未提问') + '</div>',
            '<div class="hist-meta">' + esc((getSpread(it.spreadKey) || {}).name || '') + ' · ' + fmtDate(it.createdAt) + '</div>',
            '</div>',
            '<button class="hist-del" data-del="' + i + '">删除</button>',
            '</div>',
        ].join('');
    }).join('') : '<div class="empty">还没有记录。<br>抽一次牌，这里会自动留下痕迹。</div>';

    app.innerHTML = [
        '<div class="page fade-in">',
        '<div class="bar"><button class="bar-back" id="back">‹ 返回</button>',
        '<span style="font-size:11px;color:#4f4862;letter-spacing:1px">共 ' + list.length + ' 条</span></div>',
        '<div class="page-head"><span class="spread-title">历史记录</span>',
        '<span class="question-text">只存在这台设备的浏览器里，不会上传</span></div>',
        body,
        list.length ? '<div style="margin-top:20px"><button class="btn-ghost" id="clear">清空全部</button></div>' : '',
        '</div>',
    ].join('');

    document.getElementById('back').addEventListener('click', () => {
        renderHome();
        window.scrollTo({ top: 0 });
    });

    app.querySelectorAll('.hist-del').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const arr = loadHistory();
            arr.splice(Number(btn.dataset.del), 1);
            saveHistory(arr);
            renderHistory();
        });
    });

    app.querySelectorAll('.hist-item').forEach((item) => {
        item.addEventListener('click', () => {
            const it = loadHistory()[Number(item.dataset.i)];
            if (it) goReading(it.spreadKey, it.question, it.seed);
        });
    });

    const clear = document.getElementById('clear');
    if (clear) {
        clear.addEventListener('click', () => {
            if (window.confirm('清空全部记录？删除后无法恢复。')) {
                saveHistory([]);
                renderHistory();
            }
        });
    }
}

/* ---------------- 分享 ---------------- */

async function shareSite() {
    const url = location.origin + location.pathname;
    await share(url, '牌语笔记 · 抽一副牌，看看当下');
}

async function shareReading() {
    const r = state.reading;
    const names = r.cards.slice(0, 3).map((c) => c.name).join('、');
    const url = location.origin + location.pathname + '?spread=' + encodeURIComponent(r.spreadKey)
        + '&q=' + encodeURIComponent(r.question || '')
        + '&s=' + r.seed;
    await share(url, '我抽到的牌是「' + names + '」，你来看看');
}

async function share(url, text) {
    if (navigator.share) {
        try {
            await navigator.share({ title: '牌语笔记', text, url });
            return;
        } catch (e) {
            /* 用户取消，落到复制 */
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        toast('链接已复制，粘贴给朋友就行');
    } catch (e) {
        window.prompt('复制这个链接发给朋友：', url);
    }
}

function toast(msg) {
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);background:rgba(30,24,48,.96);'
        + 'color:#e8e3f0;font-size:13px;padding:10px 18px;border-radius:20px;border:1px solid rgba(212,175,122,.3);'
        + 'z-index:99;box-shadow:0 8px 24px rgba(0,0,0,.4)';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
}

/* ---------------- 音乐开关 ---------------- */

function initMusicBtn() {
    const btn = document.getElementById('music');
    if (!btn) return;
    const paint = () => {
        btn.classList.toggle('off', audio.isMuted());
        btn.setAttribute('aria-pressed', audio.isMuted() ? 'false' : 'true');
    };
    paint();
    btn.addEventListener('click', () => {
        audio.unlock();
        const nowMuted = audio.setMuted(!audio.isMuted());
        paint();
        if (!nowMuted) {
            audio.tap();
            toast('背景音乐已开启');
        } else {
            toast('背景音乐已关闭');
        }
    });
}

/* ---------------- 启动 ---------------- */

function boot() {
    initMusicBtn();

    // 浏览器要求先有一次用户手势才允许发声：页面里随便点一下就把音乐放起来，
    // 不必非等到点「开始抽牌」。
    const armAudio = () => {
        document.removeEventListener('pointerdown', armAudio);
        document.removeEventListener('touchstart', armAudio);
        document.removeEventListener('keydown', armAudio);
        audio.unlock();
        audio.startBgm();
    };
    document.addEventListener('pointerdown', armAudio, { passive: true });
    document.addEventListener('touchstart', armAudio, { passive: true });
    document.addEventListener('keydown', armAudio);

    const params = new URLSearchParams(location.search);
    const spreadKey = params.get('spread');
    const q = params.get('q') || '';
    const s = Number(params.get('s'));

    if (spreadKey) {
        goReading(getSpread(spreadKey).key, q, isFinite(s) && s > 0 ? Math.floor(s) : null);
        return;
    }
    renderHome();
}

boot();
