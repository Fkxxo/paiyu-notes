/**
 * 抽牌引擎 + 综合解读
 * 真随机种子（时间 + Math.random + 问题文本），抽牌结果可复现。
 */

import { CARDS, CARD_MAP } from './cards.js';
import { getSpread, positionStyle } from './spreads.js';

const ELEMENT_ORDER = ['火', '水', '风', '土'];
const ELEMENT_CLS = { 火: 'fire', 水: 'water', 风: 'air', 土: 'earth' };
const ELEMENT_TRAIT = {
    火: {
        label: '行动与热情',
        high: '火占了主导：这段局面里你的行动力和意愿是主线，想做的事其实已经在动了。',
        low: '火几乎缺席：留意动力不足、提不起劲的状态，可能是方向还没真正对上你的心意。',
        action: '选一件你一直想做但拖着的事，今天先做十五分钟，不等状态好了才开始。',
    },
    水: {
        label: '情感与关系',
        high: '水占了主导：情感和关系是这件事的核心，情绪不是干扰项，而是信息本身。',
        low: '水偏少：你在用理性处理一件其实很需要感受的事，情绪被放在了一边。',
        action: '找一个人把此刻真实的感受说出来，不解释、不修饰，说完就好。',
    },
    风: {
        label: '思维与表达',
        high: '风占了主导：你想得很多，信息和判断都在飞速运转，但想法还没完全落地。',
        low: '风偏少：你缺一个把话说清楚的出口，或者一直在回避某次必要的对话。',
        action: '把这件事写成三句话：现状是什么、你担心什么、你决定怎么做。写完再读一遍。',
    },
    土: {
        label: '现实与物质',
        high: '土占了主导：钱、身体、时间和具体资源是真正的战场，抽象的答案帮不上忙。',
        low: '土偏少：这件事缺少落地的部分——没有具体的时间、钱或者人手，它就还只是想法。',
        action: '把下一步拆成一个有日期、有金额、有人名的具体动作，写进你的日程。',
    },
};

function makeSeed(question) {
    let h = 2166136261;
    const src = String(question || '') + '|' + Date.now() + '|' + Math.random() + '|' + Math.random();
    for (let i = 0; i < src.length; i += 1) {
        h ^= src.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
}

function makeRng(seed) {
    let a = seed >>> 0;
    return function next() {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 关键位置给大阿卡纳更高权重，让解读更有分量
function positionWeight(posName) {
    return posName === '建议' || posName === '结果' || posName === '核心' ? 1.9 : 1;
}

/**
 * @param {string} spreadKey 牌阵
 * @param {string} question 问题
 * @param {number} [seedOverride] 指定种子时复现同一副牌（分享给别人看同一局用）
 */
function draw(spreadKey, question, seedOverride) {
    const spread = getSpread(spreadKey);
    const seed = (typeof seedOverride === 'number' && isFinite(seedOverride))
        ? (seedOverride >>> 0)
        : makeSeed(question);
    const rng = makeRng(seed);
    const pool = CARDS.slice();
    const result = [];

    spread.positions.forEach((pos, idx) => {
        // 加权挑选
        const weights = pool.map((c) => (c.arcana === 'major' ? positionWeight(pos.name) : 1));
        const total = weights.reduce((a, b) => a + b, 0);
        let r = rng() * total;
        let picked = pool[pool.length - 1];
        for (let i = 0; i < pool.length; i += 1) {
            r -= weights[i];
            if (r <= 0) {
                picked = pool[i];
                break;
            }
        }
        pool.splice(pool.indexOf(picked), 1);

        const reversed = rng() < 0.32;
        result.push({
            index: idx,
            position: pos.name,
            id: picked.id,
            card: picked,
            name: picked.name,
            en: picked.en,
            num: picked.num,
            numLabel: picked.numLabel,
            suit: picked.suit,
            glyph: picked.glyph,
            arcana: picked.arcana,
            reversed,
            orient: reversed ? '逆位' : '正位',
            meaning: reversed ? picked.rev : picked.up,
            key: picked.key,
            style: positionStyle(spread, idx),
            flipped: false,
        });
    });

    return {
        seed,
        spreadKey: spread.key,
        spreadName: spread.name,
        question: question || '',
        createdAt: Date.now(),
        cards: result,
    };
}

function countBy(list, fn) {
    const out = {};
    list.forEach((it) => {
        const k = fn(it);
        out[k] = (out[k] || 0) + 1;
    });
    return out;
}

function joinNames(list, limit) {
    const names = list.map((c) => c.name + (c.reversed ? '（逆）' : ''));
    if (names.length <= limit) return names.join('、');
    return names.slice(0, limit).join('、') + ' 等';
}

/** 基于牌面的综合解读（本地规则，不联网） */
function synthesize(reading) {
    const cards = reading.cards;
    const n = cards.length;
    const majorCount = cards.filter((c) => c.arcana === 'major').length;
    const revCount = cards.filter((c) => c.reversed).length;
    const elCount = countBy(cards, (c) => c.card.el);

    const elBars = ELEMENT_ORDER.map((el) => ({
        el,
        cls: ELEMENT_CLS[el],
        count: elCount[el] || 0,
        pct: Math.round(((elCount[el] || 0) / n) * 100),
    }));

    let dominant = '';
    let max = 0;
    elBars.forEach((b) => {
        if (b.count > max) {
            max = b.count;
            dominant = b.el;
        }
    });
    if (max === 0 || max * 3 < n) dominant = '';

    const majorRatio = majorCount / n;
    let majorText;
    if (majorRatio >= 0.5) {
        majorText = '大阿卡纳占了 ' + majorCount + '/' + n + '：这是一段结构性变化的时期，很多事不完全由你控制，但方向是清楚的。';
    } else if (majorRatio >= 0.3) {
        majorText = '大阿卡纳 ' + majorCount + '/' + n + '：命运和选择各占一半，外部条件在推，但决定权仍在你手上。';
    } else {
        majorText = '大阿卡纳只有 ' + majorCount + '/' + n + '：这是日常选择在起作用的一局，没有宿命感，主动权几乎全在你这里。';
    }

    let revText;
    if (revCount === 0) {
        revText = '全正位：能量流得很顺，没有明显的阻塞，此刻的判断基本可信。';
    } else if (revCount <= Math.floor(n / 3)) {
        revText = '有 ' + revCount + ' 张逆位：局部有些东西卡着、或者被你自己按住了，位置见下方逐牌解读。';
    } else {
        revText = revCount + ' 张逆位，占了多数：很多能量被内化或延迟了。不是事情做不成，而是它现在还在你心里，没有真正开始。';
    }

    const sections = [];

    const first = cards[0];
    const last = cards[n - 1];
    sections.push({
        title: '起点',
        body: '牌面从「' + first.position + '」的' + first.name + (first.reversed ? '（逆）' : '') + '开始——' + first.meaning,
    });

    if (n > 1) {
        const revCards = cards.filter((c) => c.reversed);
        const priority = ['阻力', '交叉', '核心', '当前', '现在'];
        let tensionPick = null;
        for (let i = 0; i < priority.length; i += 1) {
            const hit = revCards.find((c) => c.position === priority[i]);
            if (hit) {
                tensionPick = hit;
                break;
            }
        }
        if (!tensionPick) {
            tensionPick = revCards[0] || cards[Math.min(1, n - 1)];
        }
        sections.push({
            title: '张力',
            body: '真正的卡点在「' + tensionPick.position + '」：' + tensionPick.name
                + (tensionPick.reversed ? '（逆）' : '') + '。' + tensionPick.meaning,
        });
    }

    if (n >= 4) {
        const mid = cards[Math.floor(n / 2)];
        sections.push({
            title: '转折',
            body: '走到「' + mid.position + '」，' + mid.name + (mid.reversed ? '（逆）' : '')
                + '提示了一个转向：' + mid.meaning,
        });
    }

    const spreadInfo = getSpread(reading.spreadKey);
    const adviceCard = cards.find((c) => c.position === spreadInfo.advice)
        || (n >= 3 ? cards[n - 2] : cards[n - 1]);

    if (n === 1) {
        sections.push({
            title: '出口',
            body: '这张牌给的方向是「' + adviceCard.key + '」。把它落到今天一个具体动作上——具体到时间、地点、对象，而不是停在一个态度上。',
        });
    } else {
        sections.push({
            title: '出口',
            body: '「' + adviceCard.position + '」给出的是' + adviceCard.name
                + (adviceCard.reversed ? '（逆）' : '') + '——' + adviceCard.key + '。' + adviceCard.meaning,
        });
    }

    if (n > 1) {
        sections.push({
            title: '回响',
            body: '走到「' + last.position + '」的' + last.name + (last.reversed ? '（逆）' : '') + '，'
                + last.meaning + ' 这是牌面给出的落点，不是判决。',
        });
    }

    const actions = [];
    if (dominant) {
        actions.push(ELEMENT_TRAIT[dominant].action);
    } else {
        actions.push('把这件事拆成两个方向各走一步：一件关于人，一件关于事，今天就都碰一下。');
    }
    if (revCount >= Math.ceil(n / 2)) {
        actions.push('挑一张逆位牌，写下"如果我允许它就这样，会怎样"——多数阻力其实是允许自己不动。');
    } else {
        actions.push('三天后再看一次这些牌，只问一个问题：哪张牌的颜色变了。');
    }
    actions.push('给这件事设一个具体的截止时间，写下来，别只放在脑子里。');

    const elementText = dominant
        ? ELEMENT_TRAIT[dominant].high
        : '四种元素分布比较均匀：这件事没有单一重心，几条线同时在走，别指望一个决定解决全部。';

    const weakEl = elBars.filter((b) => b.count === 0).map((b) => b.el);
    const weakText = weakEl.length
        ? '缺席的元素是' + weakEl.join('、') + '——' + weakEl.map((e) => ELEMENT_TRAIT[e].low).join('')
        : '';

    const summary = '这组牌的整体能量是「' + (dominant ? ELEMENT_TRAIT[dominant].label : '多线并行')
        + '」。' + elementText + majorText + revText;

    return {
        summary,
        weakText,
        majorText,
        revText,
        elementText,
        elBars,
        dominant,
        majorCount,
        revCount,
        sections,
        actions,
        closing: '牌显示的是当下的能量，不是固定的结局。你的选择随时可以改变走向。',
        keyNames: joinNames(cards, 4),
    };
}

export { draw, synthesize, ELEMENT_ORDER, CARD_MAP };
