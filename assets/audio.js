// 全程序化合成：不加载任何音频文件，靠 Web Audio 现算。
// 好处是零体积、零版权，离线也能响；代价是音色比不了真录音。

const MUTE_KEY = 'paiyu.muted.v1';

let ctx = null;
let master = null;
let bgmGain = null;
let bgmRunning = false;
let noiseBuf = null;
let muted = false;

try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
} catch (e) {
    muted = false;
}

function ensure() {
    if (ctx) {
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
        ctx = new AC();
    } catch (e) {
        return null;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    bgmGain = ctx.createGain();
    bgmGain.gain.value = 0;

    // 整条 BGM 总线上切掉 110Hz 以下：低频能量一多，听感立刻变闷变沉
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 110;
    hp.Q.value = 0.6;

    bgmGain.connect(hp);
    hp.connect(master);
    return ctx;
}

function noise() {
    if (!noiseBuf) {
        const len = Math.floor(ctx.sampleRate * 0.7);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i += 1) {
            d[i] = Math.random() * 2 - 1;
        }
    }
    return noiseBuf;
}

/* ---------------- 音效 ---------------- */

// 翻牌：一记短促的纸面摩擦，带向上扫的带通，听起来像"唰"
export function flip() {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;

    const src = c.createBufferSource();
    src.buffer = noise();

    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(780, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.15);

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.3);

    // 落定的那一下轻响
    const tick = c.createOscillator();
    tick.type = 'sine';
    tick.frequency.setValueAtTime(320, t + 0.12);
    tick.frequency.exponentialRampToValueAtTime(180, t + 0.2);
    const tg = c.createGain();
    tg.gain.setValueAtTime(0.0001, t + 0.12);
    tg.gain.exponentialRampToValueAtTime(0.08, t + 0.135);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    tick.connect(tg);
    tg.connect(master);
    tick.start(t + 0.12);
    tick.stop(t + 0.3);
}

// 洗牌：1.2 秒的连续沙沙声，音量有轻微起伏
export function shuffle() {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;

    const src = c.createBufferSource();
    src.buffer = noise();
    src.loop = true;

    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.6;
    bp.frequency.setValueAtTime(1500, t);
    bp.frequency.linearRampToValueAtTime(2600, t + 0.5);
    bp.frequency.linearRampToValueAtTime(1200, t + 1.15);

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.55);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);

    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 1.25);
}

// 轻触：按钮反馈
export function tap() {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.1);
}

/* ---------------- 背景音乐（空灵氛围） ---------------- */

// D 大调五声音阶，整体架在高音区：没有小调的阴郁，也没有低频的压迫感。
// 587.33 = D5，一路走到 B6，像一串悬在空中的玻璃风铃。
const AIR_NOTES = [
    587.33, 659.25, 739.99, 880.0, 987.77,
    1174.66, 1318.51, 1479.98, 1760.0, 1975.53,
];

const droneNodes = [];
let bellBus = null;
let bellTimer = null;

// 两层错开的反馈延迟，做出开阔的空间；高频保留得多，散得开但不糊
function buildSpace() {
    const bus = ctx.createGain();
    bus.gain.value = 0.8;
    bus.connect(bgmGain);

    [0.85, 1.27].forEach((d, i) => {
        const delay = ctx.createDelay(3);
        delay.delayTime.value = d;

        const fb = ctx.createGain();
        fb.gain.value = i === 0 ? 0.34 : 0.22;

        // 每绕一圈就薄一点：模拟空气吸走高音之后留下的清透尾音
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 5400 - i * 1700;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 460;

        bus.connect(delay);
        delay.connect(lp);
        lp.connect(hp);
        hp.connect(fb);
        fb.connect(delay);

        const wet = ctx.createGain();
        wet.gain.value = i === 0 ? 0.5 : 0.3;
        hp.connect(wet);
        wet.connect(bgmGain);
    });

    return bus;
}

// 极轻的中音垫：只负责给高音一个落脚点。
// 音量压到几乎听不见，彻底去掉原来 73Hz 那种胸口发闷的低压。
function buildPad() {
    const t = ctx.currentTime;
    const voices = [
        { f: 146.83, g: 0.011, det: -6, lfo: 0.031 },
        { f: 220.0, g: 0.008, det: 5, lfo: 0.043 },
        { f: 293.66, g: 0.006, det: -4, lfo: 0.037 },
    ];

    voices.forEach((v) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = v.f;
        o.detune.value = v.det;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;

        const g = ctx.createGain();
        g.gain.value = v.g;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = v.lfo;
        const lg = ctx.createGain();
        lg.gain.value = v.g * 0.5;
        lfo.connect(lg);
        lg.connect(g.gain);

        o.connect(lp);
        lp.connect(g);
        g.connect(bgmGain);
        o.start(t);
        lfo.start(t);
        droneNodes.push(o, lfo);
    });
}

// 一层极轻的高频空气声，缓慢开合。
// 原来 320Hz 低通的风声很闷，改成 6kHz 附近的一线"呼吸"，是通透感的来源。
function buildAir() {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise();
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 6200;
    bp.Q.value = 0.7;

    const g = ctx.createGain();
    g.gain.value = 0.0055;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.033;
    const lg = ctx.createGain();
    lg.gain.value = 0.0045;
    lfo.connect(lg);
    lg.connect(g.gain);

    src.connect(bp);
    bp.connect(g);
    g.connect(bgmGain);
    src.start(t);
    lfo.start(t);
    droneNodes.push(src, lfo);
}

// 风铃：FM 合成。3.51 倍非整数调制让泛音彼此错开，
// 出的是玻璃/钟琴那种带亮边的"叮"，不是教堂钟的浑厚。
function bell(freq, level, when) {
    const t = when || ctx.currentTime;

    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.value = freq;

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = freq * 3.51;

    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * 1.1, t);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.02, t + 0.85);
    mod.connect(modGain);
    modGain.connect(car.frequency);

    // 高八度的一丝微光，让每颗音都有个亮点
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = freq * 2;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(level * 0.22, t + 0.01);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 400;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);

    car.connect(hp);
    hp.connect(g);
    g.connect(bellBus);

    const shp = ctx.createBiquadFilter();
    shp.type = 'highpass';
    shp.frequency.value = 1200;
    shimmer.connect(shp);
    shp.connect(sg);
    sg.connect(bellBus);

    car.start(t);
    mod.start(t);
    shimmer.start(t);
    car.stop(t + 2.9);
    mod.stop(t + 2.9);
    shimmer.stop(t + 1.2);
}

function scheduleAir() {
    if (!bgmRunning || muted) return;

    // 多数时候落一颗单音；约三成机会来一串上行三音，
    // 像一阵风忽然扫过整排风铃，气氛就从"空"变成"活"。
    const steps = Math.random() < 0.32 ? 3 : 1;
    const start = Math.floor(Math.random() * (AIR_NOTES.length - steps + 1));

    for (let i = 0; i < steps; i += 1) {
        const freq = AIR_NOTES[start + i];
        bell(freq, i === 0 ? 0.085 : 0.048, ctx.currentTime + i * 0.19);
    }

    const gap = 2100 + Math.random() * 2600;
    bellTimer = setTimeout(scheduleAir, gap);
}

export function startBgm() {
    const c = ensure();
    if (!c || muted || bgmRunning) return;
    bgmRunning = true;

    bellBus = buildSpace();
    buildPad();
    buildAir();

    bgmGain.gain.cancelScheduledValues(c.currentTime);
    bgmGain.gain.setValueAtTime(bgmGain.gain.value || 0.0001, c.currentTime);
    bgmGain.gain.linearRampToValueAtTime(0.62, c.currentTime + 4);

    scheduleAir();
}

export function stopBgm() {
    if (!ctx || !bgmRunning) return;
    bgmRunning = false;
    if (bellTimer) {
        clearTimeout(bellTimer);
        bellTimer = null;
    }
    const t = ctx.currentTime;
    bgmGain.gain.cancelScheduledValues(t);
    bgmGain.gain.setValueAtTime(bgmGain.gain.value, t);
    bgmGain.gain.linearRampToValueAtTime(0.0001, t + 1.4);
    droneNodes.forEach((n) => {
        try {
            n.stop(t + 1.6);
        } catch (e) {
            /* 已停 */
        }
    });
    droneNodes.length = 0;
    bellBus = null;
}

export function isMuted() {
    return muted;
}

export function setMuted(next) {
    muted = !!next;
    try {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch (e) {
        /* ignore */
    }
    if (master) {
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(muted ? 0.0001 : 0.9, t + 0.35);
    }
    if (muted) {
        stopBgm();
    } else {
        startBgm();
    }
    return muted;
}

// 浏览器要求先有一次用户手势才能发声；这里只做预热
export function unlock() {
    ensure();
}
