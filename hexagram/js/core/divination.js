import { PALACE_ELEMENTS, BRANCH_ELEMENTS, NA_JIA_TABLE, TRIGRAM_PALACE_MAP, HEXAGRAM_NAMES, hexBranches, isBranchChong } from '../data/constants.js';

// 伏吟 / 反吟：本卦与变卦逐爻对比，取相邻两动爻为一组——两爻的变出地支都与本爻相同为伏吟，
// 都与本爻相冲为反吟。按纳甲实算，这恰好等价于内卦或外卦发生 乾↔震（伏吟）、坤↔巽（反吟）：
// 111↔100 与 000↔011 差的正是二、三两位，落到爻上就是内卦的二三爻、外卦的五上爻，天然相邻。
// 逐位扫过 8×8×内外，没有「单爻同/冲而整卦不同/不冲」的情形，所以爻级与卦级判据结果一致。
// 注意坊间常说的「震变巽为反吟」按纳甲是子丑、寅亥、辰酉三对全合（六合），并非相冲，此处不取。
// 返回 { perLine: { 爻索引: '伏吟'|'反吟' }, summary: ['内卦伏吟', ...] }，无则 perLine 为空、summary 为空数组。
export function detectFuFanYin(primaryLines, variedLines, rawLines) {
    const perLine = {};
    const summary = [];
    if (!variedLines || !rawLines) return { perLine, summary };

    const pb = hexBranches(primaryLines.join(''));
    const vb = hexBranches(variedLines.join(''));
    const isMoving = i => rawLines[i] === 6 || rawLines[i] === 9;
    const kindOf = i => {
        if (!isMoving(i)) return null;
        if (pb[i] === vb[i]) return '伏吟';
        if (isBranchChong(pb[i], vb[i])) return '反吟';
        return null;
    };

    // 单个动爻不成局，必须相邻两爻同为一类
    for (let i = 0; i < 5; i++) {
        const a = kindOf(i);
        if (a && a === kindOf(i + 1)) {
            perLine[i] = a;
            perLine[i + 1] = a;
        }
    }

    // 内卦（初二三）、外卦（四五上）各自汇总。同半卦的两爻必然同类，故各至多一项；
    // 两者同类时合并成「内外卦反吟」，免得标题里挂两段长标注而折行。
    const inner = [0, 1, 2].map(i => perLine[i]).find(Boolean);
    const outer = [3, 4, 5].map(i => perLine[i]).find(Boolean);
    if (inner && inner === outer) summary.push('内外卦' + inner);
    else {
        if (inner) summary.push('内卦' + inner);
        if (outer) summary.push('外卦' + outer);
    }

    return { perLine, summary };
}

export class Divination {
    constructor() {
        this.castResult = []; // Array of 6 integers (6, 7, 8, 9)
    }

    // Cast a single line (3 coins)
    castLine() {
        // 3 coins: Front(Yang)=3, Back(Yin)=2
        let val = 0;
        for (let c = 0; c < 3; c++) {
            val += Math.random() < 0.5 ? 2 : 3;
        }
        this.castResult.push(val);
        return val;
    }

    // Reset casting state
    reset() {
        this.castResult = [];
    }

    // Cast full hexagram instantly (for testing or bulk)
    cast() {
        this.reset();
        for (let i = 0; i < 6; i++) {
            this.castLine();
        }
        return this.castResult;
    }

    getHexagrams() {
        const primaryLines = [];
        const variedLines = [];
        let hasMoving = false;

        this.castResult.forEach(val => {
            if (val === 6) { // Old Yin
                primaryLines.push(0);
                variedLines.push(1);
                hasMoving = true;
            } else if (val === 7) { // Young Yang
                primaryLines.push(1);
                variedLines.push(1);
            } else if (val === 8) { // Young Yin
                primaryLines.push(0);
                variedLines.push(0);
            } else if (val === 9) { // Old Yang
                primaryLines.push(1);
                variedLines.push(0);
                hasMoving = true;
            }
        });

        return {
            primary: primaryLines,
            varied: hasMoving ? variedLines : null,
            raw: this.castResult
        };
    }

    // 互卦：取本卦内四爻互联。下卦取 2、3、4 爻，上卦取 3、4、5 爻。
    // primaryLines 以初爻为索引 0（自下而上）。
    huGua(primaryLines) {
        return [
            primaryLines[1], primaryLines[2], primaryLines[3], // 下卦：2、3、4 爻
            primaryLines[2], primaryLines[3], primaryLines[4]  // 上卦：3、4、5 爻
        ];
    }

    identifyPalace(lines) {
        const lower = lines.slice(0, 3).join('');
        const upper = lines.slice(3, 6).join('');

        if (upper === lower) {
            return { palace: TRIGRAM_PALACE_MAP[upper], generation: 6, shi: 6, ying: 3 };
        }

        let curr = [...lines];

        // 1
        curr[0] = curr[0] === 0 ? 1 : 0;
        let l = curr.slice(0, 3).join('');
        let u = curr.slice(3, 6).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: 1, shi: 1, ying: 4 };

        // 2
        curr[1] = curr[1] === 0 ? 1 : 0;
        l = curr.slice(0, 3).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: 2, shi: 2, ying: 5 };

        // 3
        curr[2] = curr[2] === 0 ? 1 : 0;
        l = curr.slice(0, 3).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: 3, shi: 3, ying: 6 };

        // 4
        curr[3] = curr[3] === 0 ? 1 : 0;
        l = curr.slice(0, 3).join('');
        u = curr.slice(3, 6).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: 4, shi: 4, ying: 1 };

        // 5
        curr[4] = curr[4] === 0 ? 1 : 0;
        l = curr.slice(0, 3).join('');
        u = curr.slice(3, 6).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: 5, shi: 5, ying: 2 };

        // You Hun (4th change from 5th gen state)
        // Reset to original lines and follow path to 4th
        curr = [...lines];
        // Logic: 5th gen is changing 1,2,3,4,5. 
        // You Hun is changing 4 (so index 3). 
        // Wait, "You Hun is a variation of the 4th generation".
        // Let's implement simpler: The remaining ones are either You Hun or Gui Hun.
        // You Hun: Outer trigram matches Pure Hexagram of Palace? No.

        // Correct algorithm from standard:
        // Change 1,2,3,4,5.
        // Then change 4 (index 3).
        // Check match.
        curr = [...lines];
        for (let i = 0; i < 5; i++) curr[i] = curr[i] === 0 ? 1 : 0;
        curr[3] = curr[3] === 0 ? 1 : 0; // The 4th line
        l = curr.slice(0, 3).join('');
        u = curr.slice(3, 6).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: "YouHun", shi: 4, ying: 1 };

        // Gui Hun (3rd change from You Hun state)
        // From You Hun state, change 1,2,3 (indices 0,1,2).
        // Wait, You Hun state: 1-5 changed, then 4 changed back? 
        // Standard:
        // Pure -> 1 -> 2 -> 3 -> 4 -> 5 -> You Hun -> Gui Hun.
        // You Hun: Change 4th line of 5th Gen Hexagram. 
        // Gui Hun: Change lower 3 lines of You Hun Hexagram.

        // Current state `curr` is You Hun.
        // Change 0,1,2
        curr[0] = curr[0] === 0 ? 1 : 0;
        curr[1] = curr[1] === 0 ? 1 : 0;
        curr[2] = curr[2] === 0 ? 1 : 0;
        l = curr.slice(0, 3).join('');
        u = curr.slice(3, 6).join('');
        if (l === u) return { palace: TRIGRAM_PALACE_MAP[u], generation: "GuiHun", shi: 3, ying: 6 };

        return { error: "Unknown Palace", palace: "Qian" }; // Fallback
    }

    getSixBeasts(dayStem) {
        const beasts = ["Green Dragon", "Vermilion Bird", "Hook Snake", "Flying Snake", "White Tiger", "Black Tortoise"];
        const startMap = {
            "Jia": 0, "Yi": 0,
            "Bing": 1, "Ding": 1,
            "Wu": 2,
            "Ji": 3,
            "Geng": 4, "Xin": 4,
            "Ren": 5, "Gui": 5
        };
        let startIdx = startMap[dayStem] !== undefined ? startMap[dayStem] : 0;
        const result = [];
        for (let i = 0; i < 6; i++) {
            result.push(beasts[(startIdx + i) % 6]);
        }
        return result;
    }

    getRelation(me, other) {
        if (me === other) return "Brothers";
        const generating = { "Water": "Wood", "Wood": "Fire", "Fire": "Earth", "Earth": "Metal", "Metal": "Water" };
        if (generating[me] === other) return "Offspring";
        if (generating[other] === me) return "Parents";
        const controlling = { "Water": "Fire", "Fire": "Metal", "Metal": "Wood", "Wood": "Earth", "Earth": "Water" };
        if (controlling[me] === other) return "Wealth";
        if (controlling[other] === me) return "Official";
        return "Brothers"; // Fallback
    }

    // relPalace：六亲按哪一宫的五行论。排变卦时传本卦的宫（变卦六亲随本卦，不按变卦自己的宫）；不传就用本卦自己的宫
    chart(lines, dayStem, relPalace) {
        const palaceInfo = this.identifyPalace(lines);
        const palaceElement = PALACE_ELEMENTS[palaceInfo.palace];
        const relElement = relPalace ? PALACE_ELEMENTS[relPalace] : palaceElement;

        const lowerBin = lines.slice(0, 3).join('');
        const upperBin = lines.slice(3, 6).join('');

        const lowerStems = NA_JIA_TABLE[lowerBin].inner;
        const upperStems = NA_JIA_TABLE[upperBin].outer;

        const allBranches = [...lowerStems, ...upperStems];

        const sixRelations = allBranches.map(branch => {
            const branchEl = BRANCH_ELEMENTS[branch];
            return this.getRelation(relElement, branchEl);
        });

        const sixBeasts = this.getSixBeasts(dayStem);

        // Hidden Spirit
        const hiddenSpirits = {};
        const presentRelations = new Set(sixRelations);
        const allRelations = ["Parents", "Offspring", "Official", "Wealth", "Brothers"];
        const missingRelations = allRelations.filter(r => !presentRelations.has(r));

        if (missingRelations.length > 0 && !relPalace) {   // 伏神只看本卦
            let pureTrigramBin = Object.keys(TRIGRAM_PALACE_MAP).find(key => TRIGRAM_PALACE_MAP[key] === palaceInfo.palace);
            if (pureTrigramBin) {
                const pureLowerStems = NA_JIA_TABLE[pureTrigramBin].inner;
                const pureUpperStems = NA_JIA_TABLE[pureTrigramBin].outer;
                const pureBranches = [...pureLowerStems, ...pureUpperStems];

                missingRelations.forEach(missingRel => {
                    const foundIndex = pureBranches.findIndex(branch => {
                        const el = BRANCH_ELEMENTS[branch];
                        return this.getRelation(palaceElement, el) === missingRel;
                    });

                    if (foundIndex !== -1) {
                        hiddenSpirits[foundIndex] = {
                            branch: pureBranches[foundIndex],
                            element: BRANCH_ELEMENTS[pureBranches[foundIndex]],
                            relation: missingRel
                        };
                    }
                });
            }
        }

        const binaryStr = lines.join('');
        const hexName = HEXAGRAM_NAMES[binaryStr] || "未知卦";

        return {
            name: hexName,
            palace: palaceInfo,
            branches: allBranches,
            elements: allBranches.map(b => BRANCH_ELEMENTS[b]),
            relations: sixRelations,
            sixBeasts: sixBeasts,
            hiddenSpirits: hiddenSpirits
        };
    }
}
