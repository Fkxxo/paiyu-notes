/**
 * 6 种牌阵定义与牌面坐标布局
 * 坐标使用百分比（相对牌阵面板），卡片尺寸使用 rpx。
 */

const SPREADS = [
    {
        key: 'single',
        name: '单张指引',
        count: 1,
        tag: '今日',
        advice: '当前指引',
        desc: '一张牌，回答此刻最需要知道的事',
        boardH: 470,
        cardW: 210,
        cardH: 336,
        positions: [
            { name: '当前指引', x: 50, y: 50, rot: 0 },
        ],
    },
    {
        key: 'three',
        name: '三牌阵',
        count: 3,
        tag: '通用',
        advice: '现在',
        desc: '过去 · 现在 · 未来，看清一件事的走向',
        boardH: 430,
        cardW: 176,
        cardH: 282,
        positions: [
            { name: '过去', x: 18, y: 50, rot: 0 },
            { name: '现在', x: 50, y: 50, rot: 0 },
            { name: '未来', x: 82, y: 50, rot: 0 },
        ],
    },
    {
        key: 'diamond',
        name: '五牌阵',
        count: 5,
        tag: '决策',
        advice: '建议',
        desc: '卡住的选择，看清根源与可走的路',
        boardH: 660,
        cardW: 128,
        cardH: 205,
        positions: [
            { name: '核心', x: 50, y: 50, rot: 0 },
            { name: '根源', x: 50, y: 84, rot: 0 },
            { name: '阻力', x: 17, y: 50, rot: 0 },
            { name: '潜力', x: 83, y: 50, rot: 0 },
            { name: '建议', x: 50, y: 16, rot: 0 },
        ],
    },
    {
        key: 'moon',
        name: '月亮牌阵',
        count: 4,
        tag: '月度',
        advice: '下弦',
        desc: '一个月的周期：新月、上弦、满月、下弦',
        boardH: 430,
        cardW: 148,
        cardH: 237,
        positions: [
            { name: '新月', x: 14, y: 50, rot: 0 },
            { name: '上弦', x: 38, y: 50, rot: 0 },
            { name: '满月', x: 62, y: 50, rot: 0 },
            { name: '下弦', x: 86, y: 50, rot: 0 },
        ],
    },
    {
        key: 'horseshoe',
        name: '马蹄形',
        count: 7,
        tag: '时间线',
        advice: '建议',
        desc: '七个位置铺开一条来龙去脉',
        boardH: 580,
        cardW: 94,
        cardH: 150,
        positions: [
            { name: '远期过去', x: 9, y: 68, rot: 0 },
            { name: '近期过去', x: 22, y: 45, rot: 0 },
            { name: '当前', x: 36, y: 30, rot: 0 },
            { name: '近期未来', x: 50, y: 24, rot: 0 },
            { name: '外部影响', x: 64, y: 30, rot: 0 },
            { name: '建议', x: 78, y: 45, rot: 0 },
            { name: '结果', x: 91, y: 68, rot: 0 },
        ],
    },
    {
        key: 'celtic',
        name: '凯尔特十字',
        count: 10,
        tag: '深盘',
        advice: '意识目标',
        desc: '最完整的牌阵，把局面翻个底朝天',
        boardH: 780,
        cardW: 118,
        cardH: 189,
        positions: [
            { name: '核心', x: 33, y: 40, rot: 0 },
            { name: '交叉', x: 33, y: 40, rot: 90, noLabel: true },
            { name: '意识目标', x: 33, y: 14, rot: 0 },
            { name: '根基', x: 33, y: 66, rot: 0 },
            { name: '近期过去', x: 11, y: 40, rot: 0 },
            { name: '近期未来', x: 55, y: 40, rot: 0 },
            { name: '自我', x: 81, y: 14, rot: 0 },
            { name: '环境', x: 81, y: 31, rot: 0 },
            { name: '希望与恐惧', x: 81, y: 48, rot: 0 },
            { name: '结果', x: 81, y: 65, rot: 0 },
        ],
    },
];

const SPREAD_MAP = {};
SPREADS.forEach((s) => {
    SPREAD_MAP[s.key] = s;
});

function getSpread(key) {
    return SPREAD_MAP[key] || SPREAD_MAP.three;
}

/** 生成每张牌在面板上的内联样式 */
function positionStyle(spread, index) {
    const p = spread.positions[index];
    return 'left:' + p.x + '%;top:' + p.y + '%;width:' + spread.cardW + 'rpx;height:'
        + spread.cardH + 'rpx;transform:translate(-50%,-50%) rotate(' + p.rot + 'deg);';
}

export { SPREADS, getSpread, positionStyle };
