export const PALACE_ELEMENTS = {
    "Qian": "Metal", "Dui": "Metal", "Li": "Fire", "Zhen": "Wood",
    "Xun": "Wood", "Kan": "Water", "Gen": "Earth", "Kun": "Earth"
};

export const BRANCH_ELEMENTS = {
    "Zi": "Water", "Chou": "Earth", "Yin": "Wood", "Mao": "Wood",
    "Chen": "Earth", "Si": "Fire", "Wu": "Fire", "Wei": "Earth",
    "Shen": "Metal", "You": "Metal", "Xu": "Earth", "Hai": "Water"
};

export const BRANCH_CN = {
    "Zi": "子", "Chou": "丑", "Yin": "寅", "Mao": "卯", "Chen": "辰", "Si": "巳",
    "Wu": "午", "Wei": "未", "Shen": "申", "You": "酉", "Xu": "戌", "Hai": "亥"
};

// 中文干支字 → 五行，供对照带与旬空日历逐字着色。地支部分从 BRANCH_ELEMENTS 派生，
// 保持这里是唯一真值源；天干五行只此一份
export const GANZHI_ELEMENT = {
    ...Object.fromEntries(Object.entries(BRANCH_CN).map(([en, cn]) => [cn, BRANCH_ELEMENTS[en]])),
    "甲": "Wood", "乙": "Wood", "丙": "Fire", "丁": "Fire", "戊": "Earth",
    "己": "Earth", "庚": "Metal", "辛": "Metal", "壬": "Water", "癸": "Water"
};

// 干支逐字按各自五行着色：天干与地支五行常不同（乙未＝木＋土），整体染会失真
export function tintGanZhi(text) {
    return [...text].map(ch => {
        const el = GANZHI_ELEMENT[ch];
        return el ? `<span class="wx-${el}">${ch}</span>` : ch;
    }).join('');
}

export const NA_JIA_TABLE = {
    "111": { inner: ["Zi", "Yin", "Chen"], outer: ["Wu", "Shen", "Xu"] }, // Qian
    "000": { inner: ["Wei", "Si", "Mao"], outer: ["Chou", "Hai", "You"] }, // Kun
    "100": { inner: ["Zi", "Yin", "Chen"], outer: ["Wu", "Shen", "Xu"] }, // Zhen
    "011": { inner: ["Chou", "Hai", "You"], outer: ["Wei", "Si", "Mao"] }, // Xun
    "010": { inner: ["Yin", "Chen", "Wu"], outer: ["Shen", "Xu", "Zi"] }, // Kan
    "101": { inner: ["Mao", "Chou", "Hai"], outer: ["You", "Wei", "Si"] }, // Li
    "001": { inner: ["Chen", "Wu", "Shen"], outer: ["Xu", "Zi", "Yin"] }, // Gen
    "110": { inner: ["Si", "Mao", "Chou"], outer: ["Hai", "You", "Wei"] }  // Dui
};

// 八卦纳干（十二长生按十干寄十二宫取，需要每爻的天干）。
// 乾坤内外异干（乾内甲外壬、坤内乙外癸），六子卦内外同干。
export const NA_GAN_TABLE = {
    "111": { inner: "甲", outer: "壬" }, // 乾
    "000": { inner: "乙", outer: "癸" }, // 坤
    "100": { inner: "庚", outer: "庚" }, // 震
    "011": { inner: "辛", outer: "辛" }, // 巽
    "010": { inner: "戊", outer: "戊" }, // 坎
    "101": { inner: "己", outer: "己" }, // 离
    "001": { inner: "丙", outer: "丙" }, // 艮
    "110": { inner: "丁", outer: "丁" }  // 兑
};

export const TRIGRAM_PALACE_MAP = {
    "111": "Qian", "110": "Dui", "101": "Li", "100": "Zhen",
    "011": "Xun", "010": "Kan", "001": "Gen", "000": "Kun"
};

// 64 Hexagrams Map (Binary Bottom->Top: NameCN)
export const HEXAGRAM_NAMES = {
    "111111": "乾为天", "000000": "坤为地", "100010": "水雷屯", "010001": "山水蒙",
    "111010": "水天需", "010111": "天水讼", "010000": "地水师", "000010": "水地比",
    "111011": "风天小畜", "110111": "天泽履", "111000": "地天泰", "000111": "天地否",
    "101111": "天火同人", "111101": "火天大有", "001000": "地山谦", "000100": "雷地豫",
    "100110": "泽雷随", "011001": "山风蛊", "110000": "地泽临", "000011": "风地观",
    "100101": "火雷噬嗑", "101001": "山火贲", "000001": "山地剥", "100000": "地雷复",
    "100111": "天雷无妄", "111001": "山天大畜", "100001": "山雷颐", "011110": "泽风大过",
    "010010": "坎为水", "101101": "离为火", "001110": "泽山咸", "011100": "雷风恒",
    "001111": "天山遁", "111100": "雷天大壮", "000101": "火地晋", "101000": "地火明夷",
    "101011": "风火家人", "110101": "火泽睽", "001010": "水山蹇", "010100": "雷水解",
    "110001": "山泽损", "100011": "风雷益", "111110": "泽天夬", "011111": "天风姤",
    "000110": "泽地萃", "011000": "地风升", "010110": "泽水困", "011010": "水风井",
    "101110": "泽火革", "011101": "火风鼎", "100100": "震为雷", "001001": "艮为山",
    "001011": "风山渐", "110100": "雷泽归妹", "101100": "雷火丰", "001101": "火山旅",
    "011011": "巽为风", "110110": "兑为泽", "010011": "风水涣", "110010": "水泽节",
    "110011": "风泽中孚", "001100": "雷山小过", "101010": "水火既济", "010101": "火水未济"
};
