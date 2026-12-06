import { Divination, detectFuFanYin } from './core/divination.js';
import { PALACE_ELEMENTS, BRANCH_ELEMENTS, BRANCH_CN, GANZHI_ELEMENT, CHONG_HE_GUA, tintGanZhi } from './data/constants.js';
import { Solar } from 'lunar-javascript';
import { Takashima } from './modules/takashima.js';
import { openXunKongCalendar } from './modules/xunkong-calendar.js';
import { openGanZhiPicker, closeGanZhiPicker, isGanZhiPickerOpen } from './modules/ganzhi-picker.js';
import { calcTrueSolarTime, calcTrueSolarTimeOffset, calcSunriseSunset, calcUnequalShichen, findShichen, calcHourGanZhi } from '@shared/true-solar-time';
import { CITIES } from '@shared/cities';

const castingBtn = document.getElementById('cast-btn');
const manualInputBtn = document.getElementById('manual-input-btn');
const manualInputPanel = document.getElementById('manual-input-panel');
const manualSubmitBtn = document.getElementById('manual-submit-btn');
const manualHint = document.getElementById('manual-hint');
const resetBtn = document.getElementById('reset-btn');
const statusMsg = document.getElementById('status-message');
const dateInfo = document.getElementById('date-info');
const hexBoard = document.getElementById('hex-board');
const boardLines = hexBoard.querySelector('.board-lines');
const boardTitlePrimary = hexBoard.querySelector('.board-title-primary');
const boardTitleVaried = hexBoard.querySelector('.board-title-varied');
const huHexContainer = document.getElementById('hu-hexagram');
const boardGanZhi = document.getElementById('board-ganzhi');
const aiAction = document.getElementById('ai-action');

const REL_CN = { "Parents": "父母", "Offspring": "子孙", "Official": "官鬼", "Wealth": "妻财", "Brothers": "兄弟" };
const BEAST_CN = {
    "Green Dragon": "青龙", "Vermilion Bird": "朱雀", "Hook Snake": "勾陈",
    "Flying Snake": "腾蛇", "White Tiger": "白虎", "Black Tortoise": "玄武"
};
const ELEMENT_CN = { "Metal": "金", "Wood": "木", "Water": "水", "Fire": "火", "Earth": "土" };
const PALACE_CN = {
    "Qian": "乾", "Dui": "兑", "Li": "离", "Zhen": "震", "Xun": "巽", "Kan": "坎", "Gen": "艮", "Kun": "坤"
};

const divination = new Divination();
const takashima = new Takashima();

// 铜钱图：正面「乾隆通寶」为阴，背面满文「宝泉」为阳（public/images 下两张透明底图片）
const COIN_IMG_FRONT = import.meta.env.BASE_URL + 'images/coin-front.webp';
const COIN_IMG_BACK = import.meta.env.BASE_URL + 'images/coin-back.webp';
[COIN_IMG_FRONT, COIN_IMG_BACK].forEach(src => { new Image().src = src; });   // 预载，翻面时不闪

// isYin=true 显示正面（乾隆通寶），false 显示背面（满文）
function setCoinFace(coin, isYin) {
    let img = coin.querySelector('img');
    if (!img) {
        img = document.createElement('img');
        img.className = 'coin-img';
        img.alt = '';
        img.draggable = false;
        coin.appendChild(img);
    }
    const src = isYin ? COIN_IMG_FRONT : COIN_IMG_BACK;
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
}

// Initialize Takashima data
takashima.init();

// True solar time state
let currentCity = { name: '北京', lng: 116.41, lat: 39.90, tz: 8 };
let useTrueSolarTime = true;

function initCitySelector() {
    const cityInput = document.getElementById('city-input');
    const cityDropdown = document.getElementById('city-dropdown');
    const cityNameEl = document.getElementById('city-name');
    const tstCheckbox = document.getElementById('tst-checkbox');

    tstCheckbox.addEventListener('change', () => {
        useTrueSolarTime = tstCheckbox.checked;
        refreshDate();
    });

    cityInput.addEventListener('input', () => {
        const q = cityInput.value.trim();
        if (!q) { cityDropdown.style.display = 'none'; return; }
        const qLower = q.toLowerCase();
        const matches = CITIES.filter(c => c.name.includes(q) || c.nameEn.toLowerCase().includes(qLower)).slice(0, 8);
        if (matches.length === 0) { cityDropdown.style.display = 'none'; return; }
        cityDropdown.innerHTML = matches.map(c =>
            `<li data-lng="${c.lng}" data-lat="${c.lat}" data-tz="${c.tz}" data-name="${c.name}">${c.name}<span class="city-extra">${c.province || ''}</span></li>`
        ).join('');
        cityDropdown.style.display = 'block';
    });

    cityInput.addEventListener('focus', () => {
        if (cityInput.value.trim()) cityInput.dispatchEvent(new Event('input'));
    });

    cityDropdown.addEventListener('mousedown', (e) => {
        const li = e.target.closest('li');
        if (!li) return;
        e.preventDefault();
        currentCity = {
            name: li.dataset.name,
            lng: parseFloat(li.dataset.lng),
            lat: parseFloat(li.dataset.lat),
            tz: parseFloat(li.dataset.tz)
        };
        cityNameEl.textContent = currentCity.name;
        cityInput.value = '';
        cityDropdown.style.display = 'none';
        refreshDate();
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.city-picker')) cityDropdown.style.display = 'none';
    });
}

function refreshDate() {
    const dateData = initDate();
    baseGanZhi = {
        monthGanZhi: dateData.monthGanZhi || "",
        monthBranch: dateData.monthBranch || "",
        dayGanZhi: dateData.dayGanZhi || "",
        dayBranch: dateData.dayBranch || "",
        dayStem: STEM_MAP[dateData.dayStem] || "Jia",
        xunKong: dateData.xunKong || "",
        dayDate: dateData.dayDate || ""
    };
    currentGanZhiText = dateData.ganZhiText || "";
    applyGanZhiOverride();
}

function initDate() {
    try {
        const now = new Date();
        const d = Solar.fromDate(now);
        const lunar = d.getLunar();
        const bazi = lunar.getEightChar();

        // 年、月柱以交节的精确时刻为准（bazi 层已按时刻切换，lunar.getMonthZhi() 则是
        // 交节当日零点就切，交节日会整段偏差）。交节是全球同一物理瞬间，与经度无关，
        // 因此真太阳时不参与年月柱。
        const ganZhiYear = bazi.getYear();
        const ganZhiMonth = bazi.getMonth();

        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

        // 日界取子时（晚子时归次日）。开真太阳时则以真太阳时的子时为界，
        // 否则以北京时间 23:00 为界。dayShift 是相对民用日的进位。
        let dayShift = 0;
        let hourBranch = '';
        let tstNote = '';

        if (useTrueSolarTime) {
            // 真太阳时相对民用时可达 ±3 小时（如新疆），本身就可能跨日
            const offsetMin = calcTrueSolarTimeOffset(dateStr, currentCity.lng, currentCity.tz);
            const civilMin = now.getHours() * 60 + now.getMinutes();
            dayShift = Math.floor((civilMin + offsetMin) / 1440);

            const tst = calcTrueSolarTime(dateStr, timeStr, currentCity.lng, currentCity.tz);
            const sunData = calcSunriseSunset(dateStr, currentCity.lat, currentCity.lng, currentCity.tz);
            if (sunData) {
                const shichenTable = calcUnequalShichen(sunData.sunrise, sunData.sunset);
                const sc = findShichen(tst.hours, tst.minutes, shichenTable);
                if (sc) {
                    if (sc.subBranch === '晚子') dayShift += 1;
                    hourBranch = sc.branch;
                    const tstTime = `${String(tst.hours).padStart(2,'0')}:${String(tst.minutes).padStart(2,'0')}`;
                    const scStart = `${String(sc.start.h).padStart(2,'0')}:${String(sc.start.m).padStart(2,'0')}`;
                    const scEnd = `${String(sc.end.h).padStart(2,'0')}:${String(sc.end.m).padStart(2,'0')}`;
                    tstNote = ` <span style="font-size:0.85em;color:var(--accent-gold);">(${tstTime}- ${sc.name}(${scStart}~${scEnd}))</span>`;
                }
            }
        } else if (now.getHours() >= 23) {
            dayShift = 1;
        }

        // 日柱、日支、旬空统一从进位后的同一个 Lunar 取，避免三者错位。
        // shiftedDay 同时是旬空日历的锚点日——它才是日柱真正所属的公历日
        const shiftedDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayShift, 12, 0, 0);
        const dayLunar = dayShift === 0 ? lunar : Solar.fromDate(shiftedDay).getLunar();
        const ganZhiDay = dayLunar.getDayInGanZhi();
        const dayStem = ganZhiDay.substring(0, 1);
        const xunKong = dayLunar.getDayXunKong();
        const dayBranch = dayLunar.getDayZhi();

        // 时柱：晚子时的日干进位已经体现在 ganZhiDay 里，故 isLateZi 一律传 false
        if (!hourBranch) {
            hourBranch = BRANCH_ORDER[Math.floor(((now.getHours() + 1) % 24) / 2)];
        }
        const ganZhiHour = calcHourGanZhi(dayStem, hourBranch, false);

        dateInfo.innerHTML = `
            ${d.getYear()}年${d.getMonth()}月${d.getDay()}日
            农历:${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}
            <br>
            ${ganZhiYear}年 ${ganZhiMonth}月 ${ganZhiDay}日
            <span class="shichen-highlight">${ganZhiHour}时</span>${tstNote}
            <br>
            <span class="xunkong-info">空亡: ${xunKong}</span>
        `;
        return {
            dayStem,
            xunKong,
            dayBranch,
            monthBranch: ganZhiMonth.substring(1),
            monthGanZhi: ganZhiMonth,
            dayGanZhi: ganZhiDay,
            dayDate: `${shiftedDay.getFullYear()}-${String(shiftedDay.getMonth() + 1).padStart(2, '0')}-${String(shiftedDay.getDate()).padStart(2, '0')}`,
            ganZhiText: `${ganZhiYear}年 ${ganZhiMonth}月 ${ganZhiDay}日 ${ganZhiHour}时`
        };

    } catch (e) {
        console.error(e);
        dateInfo.innerHTML = "错误: 日期库加载失败。";
        return { dayStem: "甲" };
    }
}

const STEM_MAP = {
    "甲": "Jia", "乙": "Yi", "丙": "Bing", "丁": "Ding", "戊": "Wu",
    "己": "Ji", "庚": "Geng", "辛": "Xin", "壬": "Ren", "癸": "Gui"
};

const CLASH_MAP = {
    "子": "午", "午": "子", "丑": "未", "未": "丑",
    "寅": "申", "申": "寅", "卯": "酉", "酉": "卯",
    "辰": "戌", "戌": "辰", "巳": "亥", "亥": "巳"
};

// ── 十二长生（五行长生：四长生寅申巳亥，水土同宫，一律顺行）──
// 默认不展示。点月建 / 日辰 / 本卦某爻 / 变卦的变爻，即以该项的地支（月支 / 日支 /
// 该爻纳甲地支）作参照位，再看其余各爻各自的五行落在这个地支上是什么状态。
// 主体是爻的五行、参照是被点中的那个地支，方向不可反：辰日子水爻是「墓」（水墓于辰），
// 反过来算成土在子上便成了「帝旺」。
const BRANCH_ORDER = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const TWELVE_STAGES = ["长生", "沐浴", "冠带", "临官", "帝旺", "衰", "病", "死", "墓", "绝", "胎", "养"];
const CHANG_SHENG_START = { "Wood": "亥", "Fire": "寅", "Earth": "申", "Metal": "巳", "Water": "申" };
const STAGE_CLASS = {
    "长生": "tag-cs-good", "冠带": "tag-cs-good", "临官": "tag-cs-good", "帝旺": "tag-cs-good",
    "病": "tag-cs-bad", "死": "tag-cs-bad", "墓": "tag-cs-bad", "绝": "tag-cs-bad"
};

// 日辰冲爻三态各自的角标配色
const DAY_CLASH_CLASS = { "冲散": "tag-chongsan", "暗动": "tag-andong", "日破": "tag-ripo" };
const FU_FAN_YIN_CLASS = { "伏吟": "tag-fuyin", "反吟": "tag-fanyin" };

// 取某五行落在某地支上的十二长生位
function getChangSheng(element, branch) {
    const start = CHANG_SHENG_START[element];
    if (!start || !branch) return "";
    const offset = (BRANCH_ORDER.indexOf(branch) - BRANCH_ORDER.indexOf(start) + 12) % 12;
    return TWELVE_STAGES[offset];
}

// 十二长生的参照位（锚点）。null＝谁也没选中，不展示长生角标。
// kind: 'month' | 'day' | 'primary' | 'varied'。爻锚点记下 index 与地支；
// 月建/日辰的地支不存进来，每次现取，免得换城市或过日子后读到旧值。
let csAnchor = null;
// 最近一次本卦/变卦爻表的渲染入参，切换主体时照原样重画一遍
let lastBoardArgs = null;

// 参照地支。月建、日辰取其地支（六爻以月支、日支论爻的旺衰）
function csAnchorBranch() {
    if (!csAnchor) return "";
    if (csAnchor.kind === 'month') return currentMonthBranch || "";
    if (csAnchor.kind === 'day') return currentDayBranch || "";
    return csAnchor.branch;
}

function isCsAnchor(kind, index) {
    return !!csAnchor && csAnchor.kind === kind && csAnchor.index === index;
}

// 单选。再点同一项即取消，回到默认不展示
function setCsAnchor(next) {
    if (next && isCsAnchor(next.kind, next.index)) next = null;
    csAnchor = next;
    renderBoardGanZhi();
    if (lastBoardArgs) renderBoard(hexBoard, lastBoardArgs);
}

function csAnchorFromEl(el) {
    const kind = el.dataset.csKind;
    if (kind === 'month' || kind === 'day') return { kind };
    return { kind, index: Number(el.dataset.csIndex), branch: el.dataset.csBranch };
}

// ── 月令旺衰（以月建五行为准）──
// 旺＝与月建同五行，相＝月建生我，休＝我生月建，囚＝我克月建，死＝月建克我
const ELEMENT_GENERATES = { "Wood": "Fire", "Fire": "Earth", "Earth": "Metal", "Metal": "Water", "Water": "Wood" };
const ELEMENT_OVERCOMES = { "Wood": "Earth", "Earth": "Water", "Water": "Fire", "Fire": "Metal", "Metal": "Wood" };

function getMonthWangShuai(element) {
    const monthEl = GANZHI_ELEMENT[currentMonthBranch];
    if (!element || !monthEl) return "";
    if (element === monthEl) return "旺";
    if (ELEMENT_GENERATES[monthEl] === element) return "相";
    if (ELEMENT_GENERATES[element] === monthEl) return "休";
    if (ELEMENT_OVERCOMES[element] === monthEl) return "囚";
    if (ELEMENT_OVERCOMES[monthEl] === element) return "死";
    return "";
}

let currentDayStem = "Jia";
let currentXunKong = "";
let currentDayBranch = "";
let currentMonthBranch = "";
let currentMonthGanZhi = "";
let currentDayGanZhi = "";
let currentGanZhiText = "";
// 日柱所属的公历日（YYYY-MM-DD），旬空日历用它定位当前格
let currentDayDate = "";

// ── 月建 / 日辰 自定义 ──
// 起卦默认取当下的干支，但按他人报的时辰补排、验旧卦都要能改。
// 只覆盖月建、日辰两项：顶部那栏公历/农历与四柱仍是真实的起卦时间，不受影响。
// baseGanZhi 是未覆盖前的原值（起卦时来自 initDate，看历史卦时来自记录），
// 覆盖项撤销后要能原样退回，故与 current* 分开存。
let ganZhiOverride = { month: null, day: null };
let baseGanZhi = {
    monthGanZhi: "", monthBranch: "", dayGanZhi: "", dayBranch: "",
    dayStem: "Jia", xunKong: "", dayDate: ""
};

const STEM_ORDER = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];

// 旬空由日干支直接推：日支比日干在六十甲子里多走的那两位地支即空亡。
// 甲子日 (0,0) → 戌亥，甲戌日 (0,10) → 申酉
function xunKongOf(dayGanZhi) {
    const g = STEM_ORDER.indexOf(dayGanZhi.charAt(0));
    const z = BRANCH_ORDER.indexOf(dayGanZhi.charAt(1));
    if (g < 0 || z < 0) return "";
    const first = (z - g + 10) % 12;
    return BRANCH_ORDER[first] + BRANCH_ORDER[(first + 1) % 12];
}

// 自定义日辰后旬空日历仍需一个真实公历日作锚点。日干支六十日一轮，
// 在原日期前后 30 天内必有且仅有一天与之相符，取最近的那个
function nearestDateOfDayGanZhi(baseDateStr, dayGanZhi) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseDateStr || '');
    const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
    const pad = n => String(n).padStart(2, '0');
    for (let off = 0; off <= 30; off++) {
        for (const delta of (off === 0 ? [0] : [off, -off])) {
            const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta, 12, 0, 0);
            if (Solar.fromDate(d).getLunar().getDayInGanZhi() === dayGanZhi) {
                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            }
        }
    }
    return '';
}

// 把 baseGanZhi 叠上自定义项写回 current*。日辰一改，日干（六兽）、旬空、
// 旬空日历的锚点日都得跟着换，缺一项盘面就会自相矛盾。
function applyGanZhiOverride() {
    currentMonthGanZhi = ganZhiOverride.month || baseGanZhi.monthGanZhi;
    currentMonthBranch = currentMonthGanZhi.substring(1) || baseGanZhi.monthBranch;

    if (ganZhiOverride.day) {
        currentDayGanZhi = ganZhiOverride.day;
        currentDayStem = STEM_MAP[currentDayGanZhi.charAt(0)] || "Jia";
        currentXunKong = xunKongOf(currentDayGanZhi);
        currentDayDate = nearestDateOfDayGanZhi(baseGanZhi.dayDate, currentDayGanZhi) || baseGanZhi.dayDate;
    } else {
        currentDayGanZhi = baseGanZhi.dayGanZhi;
        currentDayStem = baseGanZhi.dayStem;
        currentXunKong = baseGanZhi.xunKong;
        currentDayDate = baseGanZhi.dayDate;
    }
    currentDayBranch = currentDayGanZhi.substring(1) || baseGanZhi.dayBranch;

    renderBoardGanZhi();
    syncManualGanZhiRow();
}

// 改月建牵动月破与月令旺衰，改日辰还牵动六兽与日辰冲爻三态。
// 六兽是 divination.chart() 按日干起的，只重画爻表不够，须把整卦重排一遍。
function setGanZhiOverride(kind, value) {
    ganZhiOverride[kind] = value;
    applyGanZhiOverride();
    if (castingStep === 6 && divination.castResult && divination.castResult.length === 6) {
        renderResult._skipSave = true;
        renderResult(divination.castResult);
        renderResult._skipSave = false;
    }
}

// 对照条的「月建」「日辰」二字、手动排盘面板里的干支按钮，共用这个入口
function openGanZhiEditor(el) {
    const kind = el.dataset.gzKind;
    if (kind !== 'month' && kind !== 'day') return;
    openGanZhiPicker({
        anchorEl: el,
        label: kind === 'month' ? '月建' : '日辰',
        value: kind === 'month' ? currentMonthGanZhi : currentDayGanZhi,
        onPick: (gz) => setGanZhiOverride(kind, gz),
        onReset: () => setGanZhiOverride(kind, null)
    });
}

// 卦象上方的月建/日辰对照条。只填内容，显隐跟随卦盘。
// 旬空一项整体可点，开日历查换旬与出空填实之日；
// 月建、日辰两项分成两个点击区：「月建」「日辰」二字点开干支选择器换值，
// 后面的干支本身点中才是以其地支作十二长生的参照位。
function renderBoardGanZhi() {
    if (!boardGanZhi) return;
    const items = [
        ['月建', currentMonthGanZhi || currentMonthBranch, 'month'],
        ['日辰', currentDayGanZhi || currentDayBranch, 'day'],
        ['旬空', currentXunKong, null]
    ].filter(([, v]) => v);
    boardGanZhi.innerHTML = items
        .map(([k, v, csKind]) => {
            if (!csKind) {
                return `<span class="bgz-item bgz-clickable bgz-xunkong" role="button" tabindex="0"` +
                    ` title="查看旬空日历"><em>${k}</em>${tintGanZhi(v)}</span>`;
            }
            const csBranch = csKind === 'month' ? currentMonthBranch : currentDayBranch;
            const csTitle = `看各爻五行落在${k} ${csBranch}${ELEMENT_CN[GANZHI_ELEMENT[csBranch]] || ''} 上的十二长生`;
            const custom = !!ganZhiOverride[csKind];
            return `<span class="bgz-item${custom ? ' bgz-custom' : ''}">` +
                `<em class="bgz-edit" role="button" tabindex="0" data-gz-kind="${csKind}"` +
                ` title="点此更换${k}干支">${k}</em>` +
                `<span class="bgz-gz bgz-clickable cs-clickable${isCsAnchor(csKind) ? ' cs-anchor' : ''}"` +
                ` role="button" tabindex="0" data-cs-kind="${csKind}" title="${csTitle}">${tintGanZhi(v)}</span>` +
                (custom ? '<i class="bgz-custom-mark" title="已自定义，非当下干支">*</i>' : '') +
                '</span>';
        })
        .join('');
}

// 事件委托：对照条与爻表每次刷新都会重建，绑在容器上避免重复挂监听
const CLICKABLE_SELECTOR = '.bgz-edit, .bgz-clickable, .cs-clickable, .hex-name-clickable';

function activateClickable(el) {
    if (el.classList.contains('bgz-edit')) openGanZhiEditor(el);
    else if (el.classList.contains('bgz-xunkong')) openXunKongCalendar(currentDayDate);
    else if (el.classList.contains('hex-name-clickable')) showHexDetailModal(el.dataset.hexCode);
    else setCsAnchor(csAnchorFromEl(el));
}

[boardGanZhi, hexBoard, huHexContainer].filter(Boolean).forEach(container => {
    container.addEventListener('click', (e) => {
        const el = e.target.closest(CLICKABLE_SELECTOR);
        if (el && container.contains(el)) activateClickable(el);
    });
    container.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const el = e.target.closest(CLICKABLE_SELECTOR);
        if (!el || !container.contains(el)) return;
        e.preventDefault();
        activateClickable(el);
    });
});

// Esc 退出长生参照位。干支选择器与两个弹窗开着时先让给它们
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isGanZhiPickerOpen()) { closeGanZhiPicker(); return; }
    if (!csAnchor) return;
    const openModal = ['takashima-modal', 'xunkong-modal']
        .some(id => document.getElementById(id)?.style.display === 'block');
    if (!openModal) setCsAnchor(null);
});

document.addEventListener('DOMContentLoaded', () => {
    initCitySelector();
    refreshDate();

    renderHistoryList();

    // Initialize UI state
    window.startCasting();

    // Check for test mode
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('test')) {
        divination.cast();
        castingStep = 6;
        coinContainer.style.display = 'none';
        castingBtn.style.display = 'none';
        resetBtn.style.display = 'inline-block';
        resetBtn.innerText = "重新起卦";
        statusMsg.innerText = "测试模式：直接生成结果";

        renderResult(divination.castResult);
    }
});

const castingButtonText = [
    "开始起卦 (掷初爻)", "掷二爻", "掷三爻", "掷四爻", "掷五爻", "掷上爻"
];

let castingStep = 0;
const coinContainer = document.getElementById('coin-container');

// 手动排盘面板恢复初始态：六爻全部未选中
function resetManualPanel() {
    manualInputPanel.querySelectorAll('input[type="radio"]').forEach(r => { r.checked = false; });
    manualInputPanel.querySelectorAll('.manual-row-missing').forEach(row => row.classList.remove('manual-row-missing'));
    manualHint.style.display = 'none';
}

// 选中某爻后立即消掉该行的未选提示
manualInputPanel.addEventListener('change', (e) => {
    const row = e.target.closest('.manual-row');
    if (row) row.classList.remove('manual-row-missing');
    if (!manualInputPanel.querySelector('.manual-row-missing')) manualHint.style.display = 'none';
});

// 手动排盘面板里的月建/日辰按钮：默认是当下的干支，点开同一个选择器可改
manualInputPanel.addEventListener('click', (e) => {
    const btn = e.target.closest('.manual-gz-btn');
    if (btn) openGanZhiEditor(btn);
});

function syncManualGanZhiRow() {
    if (!manualInputPanel) return;
    manualInputPanel.querySelectorAll('.manual-gz-btn').forEach(btn => {
        const kind = btn.dataset.gzKind;
        const gz = kind === 'month' ? currentMonthGanZhi : currentDayGanZhi;
        btn.innerHTML = gz ? tintGanZhi(gz) : '——';
        btn.classList.toggle('is-custom', !!ganZhiOverride[kind]);
    });
}

window.startCasting = () => {
    castingStep = 0;
    csAnchor = null;
    lastBoardArgs = null;
    ganZhiOverride = { month: null, day: null };
    closeGanZhiPicker();
    refreshDate();
    divination.reset();
    resetManualPanel();
    boardGanZhi.style.display = 'none';
    hexBoard.style.display = 'none';
    hexBoard.classList.add('no-varied');
    hexBoard.classList.remove('has-hidden');
    boardLines.innerHTML = '';
    [boardTitlePrimary, boardTitleVaried].forEach(clearBoardTitle);
    aiAction.style.display = 'none';
    huHexContainer.style.display = 'none';
    huHexContainer.querySelector('.board-lines').innerHTML = '';
    clearBoardTitle(huHexContainer.querySelector('.board-title-primary'));

    castingBtn.innerText = castingButtonText[0];
    castingBtn.disabled = false;
    castingBtn.style.display = 'inline-block';
    manualInputBtn.style.display = 'inline-block';
    manualInputBtn.innerText = '手动排盘';
    manualInputPanel.style.display = 'none';
    resetBtn.style.display = 'none';
    statusMsg.innerText = "点击按钮开始抛掷铜钱...";
    coinContainer.style.display = 'none';
};

castingBtn.addEventListener('click', () => {
    if (castingStep < 6) {
        performToss();
    }
});

resetBtn.addEventListener('click', () => {
    window.startCasting();
});

manualInputBtn.addEventListener('click', () => {
    const isVisible = manualInputPanel.style.display !== 'none';
    if (isVisible) {
        manualInputPanel.style.display = 'none';
        manualInputBtn.innerText = '手动排盘';
    } else {
        manualInputPanel.style.display = 'block';
        manualInputBtn.innerText = '收起输入';
        coinContainer.style.display = 'none';
    }
});

manualSubmitBtn.addEventListener('click', () => {
    const raw = [];
    const missing = [];
    const LINE_NAMES = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
    for (let i = 0; i < 6; i++) {
        const selected = document.querySelector(`input[name="line${i}"]:checked`);
        if (!selected) {
            missing.push(i);
            continue;
        }
        raw.push(parseInt(selected.value));
    }

    // 六爻必须全部选定才能排盘
    if (missing.length > 0) {
        manualHint.textContent = `请先选择：${missing.map(i => LINE_NAMES[i]).join('、')}`;
        manualHint.style.display = 'block';
        missing.forEach(i => {
            const row = document.querySelector(`.manual-row[data-line="${i}"]`);
            if (!row) return;
            row.classList.remove('manual-row-missing');
            void row.offsetWidth; // 重启动画
            row.classList.add('manual-row-missing');
        });
        return;
    }
    manualHint.style.display = 'none';

    divination.castResult = raw;
    castingStep = 6;
    coinContainer.style.display = 'none';
    castingBtn.style.display = 'none';
    manualInputBtn.style.display = 'none';
    manualInputPanel.style.display = 'none';
    resetBtn.style.display = 'inline-block';
    resetBtn.innerText = '重新起卦';
    statusMsg.innerText = '手动排盘完成';

    renderResult(divination.castResult);
});

function performToss() {
    castingBtn.disabled = true;
    manualInputBtn.style.display = 'none';
    manualInputPanel.style.display = 'none';
    statusMsg.innerText = "掷铜钱中...";
    coinContainer.style.display = 'flex';

    // 1. Determine targets (Collision limit)
    const containerW = coinContainer.offsetWidth;
    const containerH = coinContainer.offsetHeight;
    const coinSize = coinContainer.querySelector('.coin').offsetWidth || 64;
    const targets = [];
    let attempts = 0;
    while (targets.length < 3 && attempts < 100) {
        const left = Math.random() * (containerW - coinSize);
        const top = Math.random() * (containerH - coinSize);

        let overlap = false;
        for (const t of targets) {
            const dx = t.left - left;
            const dy = t.top - top;
            if (Math.sqrt(dx * dx + dy * dy) < (coinSize + 10)) {
                overlap = true;
                break;
            }
        }
        if (!overlap) {
            targets.push({ left, top });
        }
        attempts++;
    }
    // Fallback if placement fails
    while (targets.length < 3) {
        targets.push({ left: Math.random() * (containerW - coinSize), top: Math.random() * (containerH - coinSize) });
    }

    // 2. Prepare coins
    const coins = coinContainer.querySelectorAll('.coin');
    const indices = [0, 1, 2];
    // Shuffle indices for stopping order
    for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
    }

    // 3. Start Motion
    indices.forEach((coinIdx, i) => {
        const c = coins[coinIdx];
        const target = targets[coinIdx];

        // Random start position (cluster near center for "toss" effect)
        c.style.transition = 'none';
        c.style.left = ((containerW - coinSize) / 2 + (Math.random() - 0.5) * 50) + 'px';
        c.style.top = ((containerH - coinSize) / 2 + (Math.random() - 0.5) * 50) + 'px';
        c.style.transform = `rotate(${Math.random() * 360}deg)`;

        // Trigger reflow
        c.offsetHeight;

        const stopDelay = 800 + (i * 600) + Math.random() * 300;

        // Reset class to start spin
        c.className = 'coin spinning';
        setCoinFace(c, false);

        // spin speed
        c.style.animationDuration = (0.5 + Math.random() * 0.3) + 's';

        // Smooth Roll: Transition to target over the duration of the delay
        c.style.transition = `left ${stopDelay}ms ease-out, top ${stopDelay}ms ease-out`;

        // Set Target Position
        c.style.left = target.left + 'px';
        c.style.top = target.top + 'px';

        // Store delay on the element for retrieval
        c.dataset.stopDelay = stopDelay;
    });

    // 4. Logic & Feedback
    const lineVal = divination.castLine();
    const coinValues = decomposeToCoins(lineVal);
    let completedCount = 0;

    setVibration(3);

    // Visual Flicker Interval (Texture swap only, NO movement - pure texture toggle)
    const flickerInterval = setInterval(() => {
        const spinningCoins = coinContainer.querySelectorAll('.coin.spinning');
        if (spinningCoins.length === 0) {
            clearInterval(flickerInterval);
            return;
        }
        spinningCoins.forEach(c => {
            const isYin = Math.random() > 0.5;
            // Preserve spinning class, just toggle yin/yang class for color
            c.classList.remove('yin', 'yang');
            c.classList.add(isYin ? 'yin' : 'yang');
            setCoinFace(c, isYin);
        });
    }, 80);

    // 5. Stopping Logic
    indices.forEach((coinIdx, i) => {
        const c = coins[coinIdx];
        const delay = parseFloat(c.dataset.stopDelay);

        setTimeout(() => {
            const val = coinValues[coinIdx];

            // Stop spinning
            c.className = 'coin';
            c.style.animationDuration = '';
            c.style.transition = ''; // Clear transition

            // Set Final Face
            if (val === 2) {
                c.classList.add('yin');
                setCoinFace(c, true);
            } else {
                c.classList.add('yang');
                setCoinFace(c, false);
            }

            // Final resting rotation (random angle on floor)
            c.style.transform = `rotate(${Math.random() * 360}deg)`;

            completedCount++;
            setVibration(3 - completedCount);

            if (completedCount === 3) {
                clearInterval(flickerInterval);
                finishToss(lineVal);
            }
        }, delay);
    });
}

function setVibration(level) {
    if (window.vibrationTimer) clearInterval(window.vibrationTimer);
    if (!navigator.vibrate) return;
    navigator.vibrate(0); // Stop current

    if (level <= 0) return;

    // Simulate intensity levels using pulse patterns
    const patterns = {
        3: { duration: 80, interval: 100 },
        2: { duration: 50, interval: 150 },
        1: { duration: 30, interval: 300 }
    };

    const p = patterns[level];
    const run = () => navigator.vibrate(p.duration);

    run(); // Start immediately
    window.vibrationTimer = setInterval(run, p.interval);
}

function finishToss(lineVal) {
    castingStep++;

    if (castingStep === 1) {
        boardGanZhi.style.display = 'flex';
        hexBoard.style.display = 'block';
    }

    const stepName = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"][castingStep - 1];
    statusMsg.innerText = `${stepName}掷得: ${getLineName(lineVal)}`;

    renderSingleLine(lineVal, castingStep - 1);

    castingBtn.disabled = false;

    if (castingStep < 6) {
        castingBtn.innerText = castingButtonText[castingStep];
    } else {
        statusMsg.innerText = "起卦完成";
        castingBtn.style.display = 'none';
        resetBtn.innerText = "重新起卦";
        resetBtn.style.display = 'inline-block';

        setTimeout(() => {
            const result = divination.castResult;
            renderResult(result);
        }, 500);
    }
}

function decomposeToCoins(sum) {
    let coins;
    if (sum === 6) coins = [2, 2, 2];
    else if (sum === 9) coins = [3, 3, 3];
    else if (sum === 7) coins = [2, 2, 3]; // 2+2+3=7 (Shao Yang) - 1 Yang, 2 Yins
    else if (sum === 8) coins = [2, 3, 3]; // 2+3+3=8 (Shao Yin) - 1 Yin, 2 Yangs
    else coins = [2, 3, 3];

    // Shuffle for visual effect
    for (let i = coins.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [coins[i], coins[j]] = [coins[j], coins[i]];
    }
    return coins;
}

function getLineName(val) {
    if (val === 6) return "老阴 (变)";
    if (val === 7) return "少阳 (静)";
    if (val === 8) return "少阴 (静)";
    if (val === 9) return "老阳 (变)";
    return "";
}

// 起卦过程中逐爻追加（此时尚未成卦，只有爻符与阴阳老少）
function renderSingleLine(val, index) {
    const isMoving = (val === 6 || val === 9);
    const symbol = getLineSymbol(val % 2 !== 0 ? 1 : 0, val);
    const row = document.createElement('div');
    row.className = 'cast-row';
    row.innerHTML =
        `<span class="cast-idx">${["初", "二", "三", "四", "五", "上"][index]}爻</span>` +
        `<span class="cast-sym${isMoving ? ' moving' : ''}${isDotSymbol(symbol) ? ' bc-sym-dot' : ''}">${symbol}</span>` +
        `<span class="cast-name">${getLineName(val)}</span>`;
    boardLines.appendChild(row);
}

function renderResult(castResult) {
    const hexs = divination.getHexagrams();
    const primaryChart = divination.chart(hexs.primary, currentDayStem);
    const primaryBinary = hexs.primary.join('');

    const variedChart = hexs.varied ? divination.chart(hexs.varied, currentDayStem, primaryChart.palace.palace) : null;   // 变卦六亲随本卦
    const variedName = variedChart ? variedChart.name : null;

    // 伏吟 / 反吟由本卦与变卦逐爻对比得出，爻表角标与变卦标题共用同一份结果
    const fuFanYin = detectFuFanYin(hexs.primary, hexs.varied, hexs.raw);

    // 本卦与变卦共用一张爻表，逐爻同行对齐
    lastBoardArgs = {
        primaryChart,
        primaryLines: hexs.primary,
        rawLines: hexs.raw,
        variedChart,
        variedLines: hexs.varied,
        fuFanYin
    };
    renderBoard(hexBoard, lastBoardArgs);
    setBoardTitle(boardTitlePrimary, primaryChart, primaryBinary);
    renderBoardGanZhi();
    boardGanZhi.style.display = 'flex';
    hexBoard.style.display = 'block';

    addAiButton(aiAction);
    aiAction.style.display = 'block';

    if (variedChart) {
        setBoardTitle(boardTitleVaried, variedChart, hexs.varied.join(''), fuFanYin.summary);

        // 互卦：有动爻时由本卦内四爻互联生成
        const huLines = divination.huGua(hexs.primary);
        const huChart = divination.chart(huLines, currentDayStem);
        huHexContainer.style.display = 'block';
        renderBoard(huHexContainer, { primaryChart: huChart, primaryLines: huLines, rawLines: null, interactive: false });
        setBoardTitle(huHexContainer.querySelector('.board-title-primary'), huChart, huLines.join(''));
    } else {
        // 无动爻：清掉上一卦可能残留的变卦标题
        clearBoardTitle(boardTitleVaried);
        huHexContainer.style.display = 'none';
    }

    // Save to history (skip when restoring)
    if (!renderResult._skipSave) {
        saveToHistory(hexs.raw, primaryChart.name, variedName);
    }
}

// 世位（几世／游魂／归魂）+ 六冲/六合。
// 六冲六合是卦自身的属性（见 CHONG_HE_GUA），跟世位无关：
// 八纯卦恰好既是六世又是六冲，但无妄、大壮是四世的六冲卦，旅、节、贲、豫等是一世的六合卦。
function generationText(generation, binaryCode) {
    const shiText = generation === "YouHun" ? "游魂" :
        (generation === "GuiHun" ? "归魂" : generation + "世");
    const chongHe = CHONG_HE_GUA[binaryCode];
    return chongHe ? `${shiText} · ${chongHe}` : shiText;
}

// 卦名 + 宫位世应，写入表头对应的一栏
// 卦名兼作卦辞入口：点开的弹框里就有卦辞、总注、总断与六爻爻辞全文
// extraTags：附加标注（目前是变卦的「内卦伏吟」「外卦反吟」），接在世位与六冲六合之后。
// 多项之间用顿号而非「·」连，让它们在窄屏上作为一段整体折行，不会有「·」落单在行首。
// 只有变卦栏会带标注，两栏因此可能不等高——见 .board-head 的 align-items。
function setBoardTitle(titleEl, chartData, binaryCode, extraTags = []) {
    const pName = PALACE_CN[chartData.palace.palace] || chartData.palace.palace;
    const genText = generationText(chartData.palace.generation, binaryCode);
    const nameEl = titleEl.querySelector('.hexagram-name');
    nameEl.textContent = chartData.name;
    nameEl.classList.add('hex-name-clickable');
    nameEl.setAttribute('role', 'button');
    nameEl.setAttribute('tabindex', '0');
    nameEl.title = `${chartData.name}卦辞全文`;
    nameEl.dataset.hexCode = binaryCode || '';
    // 标注段整体 nowrap：变卦栏窄，否则「内外卦反吟」会在词中间断行
    titleEl.querySelector('.hexagram-palace').innerHTML =
        `${pName}宫${ELEMENT_CN[PALACE_ELEMENTS[chartData.palace.palace]]} - ${genText}` +
        (extraTags.length ? ` · <span class="hex-ffy">${extraTags.join('、')}</span>` : '');
}

function clearBoardTitle(titleEl) {
    const nameEl = titleEl.querySelector('.hexagram-name');
    nameEl.textContent = '';
    nameEl.classList.remove('hex-name-clickable');
    nameEl.removeAttribute('role');
    nameEl.removeAttribute('tabindex');
    nameEl.removeAttribute('title');
    delete nameEl.dataset.hexCode;
    titleEl.querySelector('.hexagram-palace').textContent = '';
}

// 爻符：老阳 O、老阴 X（动爻），少阳 .、少阴 ..（静爻）
function getLineSymbol(binaryVal, rawVal) {
    if (rawVal === 9) return 'O';
    if (rawVal === 6) return 'X';
    return binaryVal === 1 ? '.' : '..';
}

// 点号落在基线上，需要单独抬到行的中线
function isDotSymbol(symbol) {
    return symbol === '.' || symbol === '..';
}

// 爻的旬空 / 日辰相冲 / 月破判定。卦盘角标与 AI 卦象文案共用，避免两处口径漂移。
// 日辰冲爻分三种：动爻或变爻被冲＝冲散；静爻月令旺相＝暗动；静爻月令休囚死＝日破。
// element 为英文五行键（Wood/Fire/…），isDynamic 表示该爻是动爻或变卦中变出的那一爻。
function judgeBranchState(branch, element, isDynamic) {
    const isClashed = !!(currentDayBranch && CLASH_MAP[branch] === currentDayBranch);
    let dayClash = "";
    if (isClashed) {
        if (isDynamic) {
            dayClash = "冲散";
        } else {
            const ws = getMonthWangShuai(element);
            dayClash = (ws === "旺" || ws === "相") ? "暗动" : "日破";
        }
    }
    return {
        isKong: !!(currentXunKong && branch && currentXunKong.includes(branch)),
        dayClash,
        isYuePo: !!(currentMonthBranch && CLASH_MAP[branch] === currentMonthBranch)
    };
}

// 同上判定的文本形式，供 AI 提示词使用
function branchStateText(branch, element, isDynamic) {
    const { isKong, dayClash, isYuePo } = judgeBranchState(branch, element, isDynamic);
    let text = isKong ? ' [旬空]' : '';
    // 日破与月破同时成立（日支＝月支）时合并成一个词，其余情况各自成标
    if (dayClash === '日破' && isYuePo) text += ' [日月破]';
    else {
        if (dayClash) text += ` [${dayClash}]`;
        if (isYuePo) text += ' [月破]';
    }
    return text;
}

// 纳甲三角标：上沿=十二长生（本爻五行落在参照地支上的状态，没选参照位时不出），
//             下沿=伏吟/反吟 + 旬空 / 日辰冲爻（冲散·暗动·日破）/ 月破
// fuFanYinKind：该爻的伏吟/反吟，只在变卦栏传入——它描述的是本爻变出之支与本爻的关系
function buildBranchTags(element, branchText, isDynamic, csKind, index, fuFanYinKind) {
    let html = '';

    // csKind 为空＝该盘不参与长生（互卦）；参照位自己那一格也不挂角标
    if (csAnchor && csKind && !isCsAnchor(csKind, index)) {
        const changSheng = getChangSheng(element, csAnchorBranch());
        if (changSheng) {
            html += `<span class="bb-tag bb-cs ${STAGE_CLASS[changSheng] || 'tag-cs-flat'}">${changSheng}</span>`;
        }
    }

    // 伏吟反吟、旬空与日/月破挂在下沿，同一条 flex 里横排，避免互相压盖
    let bottom = '';
    const { isKong, dayClash, isYuePo } = judgeBranchState(branchText, element, isDynamic);
    if (fuFanYinKind) {
        bottom += `<span class="bb-tag ${FU_FAN_YIN_CLASS[fuFanYinKind]}">${fuFanYinKind}</span>`;
    }
    if (isKong) {
        bottom += '<span class="bb-tag tag-kong">空</span>';
    }
    if (dayClash === '日破' && isYuePo) {
        bottom += '<span class="bb-tag tag-ripo">日月破</span>';
    } else {
        if (dayClash) {
            bottom += `<span class="bb-tag ${DAY_CLASH_CLASS[dayClash]}">${dayClash}</span>`;
        }
        if (isYuePo) {
            bottom += '<span class="bb-tag tag-yuepo">月破</span>';
        }
    }
    if (bottom) html += `<span class="bb-bottom">${bottom}</span>`;

    return html;
}

// 六亲 / 纳甲 / 爻符 (/ 世应) 一格，本卦与变卦共用。
// showTags：变卦只有动爻变出的那一爻参与生克，静爻位不挂角标。
// csKind：非空则该纳甲格可点选为十二长生的参照位（取其地支；互卦传 null，不参与）。
// fuFanYinKind：该爻的伏吟/反吟，只由变卦栏传入。
function buildGuaCell(chartData, index, symbol, isMoving, withShiYing, showTags, isDynamic, csKind, fuFanYinKind) {
    const relText = REL_CN[chartData.relations[index]] || '';
    const branchText = BRANCH_CN[chartData.branches[index]] || '';
    const elText = ELEMENT_CN[chartData.elements[index]] || '';
    const tags = showTags ? buildBranchTags(chartData.elements[index], branchText, isDynamic, csKind, index, fuFanYinKind) : '';
    const csCls = csKind ? ` cs-clickable${isCsAnchor(csKind, index) ? ' cs-anchor' : ''}` : '';
    const csAttrs = csKind
        ? ` role="button" tabindex="0" data-cs-kind="${csKind}" data-cs-index="${index}"` +
          ` data-cs-branch="${branchText}" title="看各爻五行落在本爻 ${branchText}${elText} 上的十二长生"`
        : '';

    let html = `<span class="bc-rel">${relText}</span>` +
        `<span class="bc-branch wx-${chartData.elements[index]}${csCls}"${csAttrs}>${branchText}${elText}${tags}</span>` +
        `<span class="bc-sym${isMoving ? ' moving' : ''}${isDotSymbol(symbol) ? ' bc-sym-dot' : ''}">${symbol}</span>`;

    if (withShiYing) {
        const shi = chartData.palace.shi === (index + 1) ? "世" : "";
        const ying = chartData.palace.ying === (index + 1) ? "应" : "";
        html += `<span class="bc-shi">${shi}${ying}</span>`;
    }
    return html;
}

// 渲染一张爻表。variedChart 为空时只有本卦一栏（起卦中 / 互卦 / 无动爻）
function renderBoard(boardEl, { primaryChart, primaryLines, rawLines, variedChart, variedLines, fuFanYin, interactive = true }) {
    const linesEl = boardEl.querySelector('.board-lines');
    linesEl.innerHTML = '';

    const hidden = primaryChart.hiddenSpirits || {};
    const hasHidden = Object.keys(hidden).length > 0;
    boardEl.classList.toggle('no-varied', !variedChart);
    boardEl.classList.toggle('has-hidden', hasHidden);

    primaryLines.forEach((val, index) => {
        const raw = rawLines ? rawLines[index] : null;
        const isMoving = raw === 6 || raw === 9;

        const row = document.createElement('div');
        row.className = 'bl-row';

        let html = '';

        if (hasHidden) {
            const hs = hidden[index];
            html += '<div class="bc bc-hidden" title="伏神">' + (hs
                ? `<span>${REL_CN[hs.relation]}</span><span class="wx-${hs.element}">${BRANCH_CN[hs.branch]}${ELEMENT_CN[hs.element]}</span>`
                : '') + '</div>';
        }

        html += `<div class="bc bc-gua bc-primary">` +
            buildGuaCell(primaryChart, index, getLineSymbol(val, raw), isMoving, true, true, isMoving,
                interactive ? 'primary' : null) +
            `</div>`;

        if (variedChart) {
            html += `<div class="bc bc-gua bc-varied">` +
                buildGuaCell(variedChart, index, getLineSymbol(variedLines[index], null), false, false, isMoving, true,
                    interactive && isMoving ? 'varied' : null, fuFanYin?.perLine[index]) +
                `</div>`;
        }

        // 六兽只随日干而定，本卦变卦相同，故只在末列出现一次
        const beast = primaryChart.sixBeasts ? primaryChart.sixBeasts[index] : "";
        html += `<div class="bc bc-beast">${BEAST_CN[beast] || ''}</div>`;

        row.innerHTML = html;
        linesEl.appendChild(row);
    });
}

// Takashima Modal Logic
const modal = document.getElementById("takashima-modal");
const modalTitle = document.getElementById("modal-title");
const modalBody = document.getElementById("modal-body");
const closeBtn = document.querySelector(".close-btn");

function closeModal() {
    modal.style.display = "none";
}

if (closeBtn) {
    closeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        closeModal();
    });
}

modal.addEventListener('click', function (event) {
    if (event.target === modal) {
        closeModal();
    }
});


let mainSectionIdCounter = 0;

function sectionHtml(title, original, modern, cssClass) {
    if (!original) return '';
    const sid = `main-sec-${mainSectionIdCounter++}`;
    const hasModern = !!modern;
    const toggleBtn = hasModern
        ? `<button class="section-toggle-btn modal-toggle-btn">译文</button>`
        : '';
    const modernBlock = hasModern
        ? `<div class="${cssClass} section-modern" hidden>${escapeHtml(modern)}</div>`
        : '';
    return `<div class="modal-section" id="${sid}" data-nav-title="${title}">` +
        `<div class="modal-section-title">${title}${toggleBtn}</div>` +
        `<div class="${cssClass} section-original">${escapeHtml(original)}</div>` +
        modernBlock +
        `</div>`;
}

function buildModalNav(bodyElement) {
    const sections = bodyElement.querySelectorAll('[data-nav-title]');
    if (sections.length < 3) return;

    const nav = document.createElement('div');
    nav.className = 'modal-nav';
    sections.forEach(sec => {
        const link = document.createElement('a');
        link.className = 'modal-nav-link';
        link.textContent = sec.dataset.navTitle;
        link.href = '#' + sec.id;
        link.addEventListener('click', (e) => {
            e.preventDefault();
            sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        nav.appendChild(link);
    });
    bodyElement.insertBefore(nav, bodyElement.firstChild);
}

// 原文 / 译文互切
function bindSectionToggles(bodyElement) {
    bodyElement.querySelectorAll('.section-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const sec = btn.closest('.modal-section');
            const origEl = sec.querySelector('.section-original');
            const modernEl = sec.querySelector('.section-modern');
            const showingModern = !modernEl.hidden;
            origEl.hidden = !showingModern;
            modernEl.hidden = showingModern;
            btn.textContent = showingModern ? '译文' : '原文';
            btn.classList.toggle('active', !showingModern);
        });
    });
}

// 八卦：二进制 → 卦名/卦象/取象
const TRIGRAM_INFO = {
    '111': { name: '乾', symbol: '☰', nature: '天' },
    '110': { name: '兑', symbol: '☱', nature: '泽' },
    '101': { name: '离', symbol: '☲', nature: '火' },
    '100': { name: '震', symbol: '☳', nature: '雷' },
    '011': { name: '巽', symbol: '☴', nature: '风' },
    '010': { name: '坎', symbol: '☵', nature: '水' },
    '001': { name: '艮', symbol: '☶', nature: '山' },
    '000': { name: '坤', symbol: '☷', nature: '地' },
};

function formatPinyin(raw) {
    if (!raw) return '';
    return raw.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// 「卦辞」按钮：整卦全文（卦辞 + 总注 + 总断 + 六爻爻辞）就地展开
async function showHexDetailModal(binaryCode) {
    modalTitle.innerText = '加载中...';
    modalBody.innerHTML = '正在获取卦象全文，请稍候...';
    modal.style.display = 'block';

    const hex = await takashima.getHexagram(binaryCode);
    if (!hex) {
        modalTitle.innerText = '加载失败';
        modalBody.innerHTML = '无法获取该卦象数据。';
        return;
    }

    renderHexDetail(hex);
}

function renderHexDetail(hex) {
    mainSectionIdCounter = 0;

    const pinyin = formatPinyin(hex.pinyin);
    modalTitle.innerHTML = escapeHtml(hex.name) +
        (pinyin ? `<span class="hex-title-pinyin">${pinyin}</span>` : '');

    let html = '';

    // 卦头：宫位 + 上下卦取象
    const code = hex.code || '';
    let trigramHtml = '';
    if (code.length === 6) {
        const lower = TRIGRAM_INFO[code.substring(0, 3)];
        const upper = TRIGRAM_INFO[code.substring(3, 6)];
        if (upper && lower) {
            trigramHtml = `<span class="hex-info-trigrams">` +
                `${upper.symbol} ${upper.name}（${upper.nature}）上 · ${lower.symbol} ${lower.name}（${lower.nature}）下` +
                `</span>`;
        }
    }
    if (trigramHtml || hex.palace) {
        html += `<div class="hex-detail-header">`;
        if (hex.palace) html += `<span class="hex-info-palace">${escapeHtml(hex.palace)}</span>`;
        html += trigramHtml;
        html += `</div>`;
    }

    html += sectionHtml('卦辞', hex.guaci, hex.modern_guaci, 'modal-classical-text');
    html += sectionHtml('总注', hex.general_text, hex.modern_general_text, 'modal-modern-text');
    html += sectionHtml('高岛易断（总断）', hex.takashima_general, hex.modern_takashima_general, 'modal-takashima-text');

    if (hex.lines) {
        const lineLabels = ['初', '二', '三', '四', '五', '上'];
        for (let i = 1; i <= 6; i++) {
            const line = hex.lines[String(i)];
            if (!line) continue;
            const label = lineLabels[i - 1];
            html += sectionHtml(`${label}爻 · 爻辞`, line.text, line.modern_text, 'modal-classical-text');
            html += sectionHtml(`${label}爻 · 高岛易断`, line.takashima_explanation, line.modern_takashima_explanation, 'modal-takashima-text');
        }

        // 用九（乾）/ 用六（坤）
        const extra = hex.lines['7'];
        if (extra) {
            html += sectionHtml('用九/用六 · 辞', extra.text, extra.modern_text, 'modal-classical-text');
            html += sectionHtml('用九/用六 · 卦辞', extra.guaci, extra.modern_guaci, 'modal-classical-text');
            html += sectionHtml('用九/用六 · 高岛易断', extra.takashima_explanation, extra.modern_takashima_explanation, 'modal-takashima-text');
        }
    }

    modalBody.innerHTML = html;

    buildModalNav(modalBody);
    bindSectionToggles(modalBody);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML.replace(/\n/g, '<br>');
}

// ── AI Interpret ──
const aiModal = document.getElementById('ai-modal');
const aiModalTitle = document.getElementById('ai-modal-title');
const aiInputArea = document.getElementById('ai-input-area');
const aiResultArea = document.getElementById('ai-result-area');
const aiQuestion = document.getElementById('ai-question');
const aiSubmitBtn = document.getElementById('ai-submit-btn');
const aiContent = document.getElementById('ai-content');
const aiError = document.getElementById('ai-error');
const aiRetryBtn = document.getElementById('ai-retry-btn');
const aiCloseBtn = document.querySelector('.ai-close-btn');

let currentHexagramInfo = '';

if (aiCloseBtn) {
    aiCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        aiModal.style.display = 'none';
    });
}

aiModal.addEventListener('click', (e) => {
    if (e.target === aiModal) aiModal.style.display = 'none';
});

function collectHexagramInfo() {
    const hexs = divination.getHexagrams();
    const primaryChart = divination.chart(hexs.primary, currentDayStem);

    const pName = PALACE_CN[primaryChart.palace.palace] || primaryChart.palace.palace;
    const palaceEl = ELEMENT_CN[PALACE_ELEMENTS[primaryChart.palace.palace]] || '';
    const genText = generationText(primaryChart.palace.generation, hexs.primary.join(''));

    let info = `本卦：${primaryChart.name}（${pName}宫${palaceEl} ${genText}）\n`;
    info += `世爻：第${primaryChart.palace.shi}爻  应爻：第${primaryChart.palace.ying}爻\n`;
    // 月建、日辰是判旺衰生克的基准，显式列出，不让模型从日期串里自行推断
    if (currentMonthGanZhi || currentDayGanZhi) {
        info += `月建：${currentMonthGanZhi || currentMonthBranch}  日辰：${currentDayGanZhi || currentDayBranch}` +
            `${currentXunKong ? `  旬空：${currentXunKong}` : ''}\n`;
    }
    info += `\n`;

    const lineNames = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
    info += `六爻详情（从初爻到上爻；方括号标注世应、动爻、旬空、月破，日辰冲爻的三态（冲散/暗动/日破），` +
        `以及本爻五行按五行长生（水土同宫长生在申，顺行）落在日支上的十二长生；伏吟/反吟标在下方变爻处）：\n`;
    info += `　　日辰冲爻取象：动爻或变爻被日辰冲＝冲散（其力涣散、事难聚合）；静爻得月令旺相而被日辰冲＝暗动（暗中发动、力仍在）；静爻月令休囚死而被日辰冲＝日破（真破，主落空）。\n`;

    for (let i = 0; i < 6; i++) {
        const rel = REL_CN[primaryChart.relations[i]] || primaryChart.relations[i];
        const branch = BRANCH_CN[primaryChart.branches[i]] || primaryChart.branches[i];
        const element = ELEMENT_CN[primaryChart.elements[i]] || primaryChart.elements[i];
        const beast = BEAST_CN[primaryChart.sixBeasts?.[i]] || '';
        const isMoving = hexs.raw[i] === 6 || hexs.raw[i] === 9;
        const movingText = isMoving ? (hexs.raw[i] === 9 ? "（动爻-老阳）" : "（动爻-老阴）") : "";
        const shiYing = primaryChart.palace.shi === (i + 1) ? " [世]" : (primaryChart.palace.ying === (i + 1) ? " [应]" : "");

        const stateTags = branchStateText(branch, primaryChart.elements[i], isMoving);
        const cs = getChangSheng(primaryChart.elements[i], currentDayBranch);
        const csTag = cs ? ` [日辰${cs}]` : '';

        info += `${lineNames[i]}：${beast} ${rel} ${branch}${element}${shiYing}${movingText}${stateTags}${csTag}\n`;
    }

    if (hexs.varied) {
        const variedChart = divination.chart(hexs.varied, currentDayStem, primaryChart.palace.palace);
        const variedChongHe = CHONG_HE_GUA[hexs.varied.join('')];
        const { perLine: ffyLines, summary: ffySummary } = detectFuFanYin(hexs.primary, hexs.varied, hexs.raw);
        info += `\n变卦：${variedChart.name}${variedChongHe ? `（${variedChongHe}）` : ''}` +
            `${ffySummary.length ? ` [${ffySummary.join('、')}]` : ''}\n`;
        if (ffySummary.length) {
            info += `　　伏吟＝相邻两动爻变出之支与本爻相同（内卦或外卦乾震互变），主事体停滞不前、忧思呻吟、` +
                `久拖难动；反吟＝相邻两动爻变出之支与本爻相冲（内卦或外卦坤巽互变），主反复颠倒、` +
                `成而复败、去而复来。内卦应己身近事，外卦应他人远事。\n`;
        }

        // 变爻（动爻变出的那一爻）才参与生克，逐条列出
        for (let i = 0; i < 6; i++) {
            if (hexs.raw[i] !== 6 && hexs.raw[i] !== 9) continue;
            const rel = REL_CN[variedChart.relations[i]] || '';
            const branch = BRANCH_CN[variedChart.branches[i]] || '';
            const element = ELEMENT_CN[variedChart.elements[i]] || '';
            const cs = getChangSheng(variedChart.elements[i], currentDayBranch);
            const ffy = ffyLines[i] ? ` [${ffyLines[i]}]` : '';
            info += `  ${lineNames[i]}变出：${rel} ${branch}${element}${branchStateText(branch, variedChart.elements[i], true)}${ffy}${cs ? ` [日辰${cs}]` : ''}\n`;
        }

        // 互卦：本卦下卦取 2、3、4 爻，上卦取 3、4、5 爻
        const huChart = divination.chart(divination.huGua(hexs.primary), currentDayStem);
        const huPName = PALACE_CN[huChart.palace.palace] || huChart.palace.palace;
        const huPalaceEl = ELEMENT_CN[PALACE_ELEMENTS[huChart.palace.palace]] || '';
        info += `互卦：${huChart.name}（${huPName}宫${huPalaceEl}，由本卦下卦取二三四爻、上卦取三四五爻互联而成）\n`;
    }

    info += `\n日期：${dateInfo.textContent.trim()}\n`;

    return info;
}

function addAiButton(container) {
    let btn = container.querySelector('.ai-btn');
    if (!btn) {
        btn = document.createElement('button');
        btn.className = 'ai-btn';
        btn.style.marginTop = '10px';
        container.appendChild(btn);
    }
    btn.innerText = 'AI 解卦';
    btn.onclick = () => {
        currentHexagramInfo = collectHexagramInfo();
        aiModal.style.display = 'block';
        // Preserve previous result if exists
        if (!aiContent.innerHTML.trim()) {
            aiInputArea.style.display = 'block';
            aiResultArea.style.display = 'none';
            aiQuestion.value = '';
            aiSubmitBtn.disabled = false;
            aiSubmitBtn.innerText = '开始解卦';
        }
    };
}

function simpleMarkdown(text) {
    let html = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    // Headers
    html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // Bold & italic
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // Unordered list items
    html = html.replace(/^[-*] (.+)$/gm, '<li>$1</li>');

    // Ordered list items
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // Wrap consecutive <li> in <ul>
    html = html.replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>');

    // Paragraphs: double newline
    html = html.replace(/\n\n+/g, '</p><p>');
    // Single newline to <br>
    html = html.replace(/\n/g, '<br>');

    html = '<p>' + html + '</p>';
    html = html.replace(/<p><\/p>/g, '');
    html = html.replace(/<p>(<h[1-4]>)/g, '$1');
    html = html.replace(/(<\/h[1-4]>)<\/p>/g, '$1');
    html = html.replace(/<p>(<ul>)/g, '$1');
    html = html.replace(/(<\/ul>)<\/p>/g, '$1');

    return html;
}

async function startAiInterpret(question) {
    aiInputArea.style.display = 'none';
    aiResultArea.style.display = 'block';
    aiContent.innerHTML = '<div class="ai-loading"><span class="ai-loading-dot"></span><span class="ai-loading-dot"></span><span class="ai-loading-dot"></span><span class="ai-loading-text">正在解卦中，请稍候...</span></div>';
    aiError.style.display = 'none';
    aiRetryBtn.style.display = 'none';

    let fullText = '';

    try {
        const response = await fetch('/api/ai-interpret', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question, hexagramInfo: currentHexagramInfo }),
        });

        if (!response.ok) {
            let errorMsg = '网络连接失败，请检查网络后重试';
            try {
                const errData = await response.json();
                if (errData.error) errorMsg = errData.error;
            } catch { }
            showAiError(errorMsg);
            return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                const data = line.slice(6).trim();
                if (data === '[DONE]') continue;

                try {
                    const parsed = JSON.parse(data);
                    if (parsed.error) {
                        fullText += '\n\n（传输中断，内容可能不完整）';
                        aiContent.innerHTML = simpleMarkdown(fullText);
                        showAiError(parsed.error);
                        return;
                    }
                    if (parsed.text) {
                        fullText += parsed.text;
                        aiContent.innerHTML = simpleMarkdown(fullText) + '<span class="ai-cursor"></span>';
                    }
                } catch { }
            }
        }

        // Render final
        aiContent.innerHTML = simpleMarkdown(fullText);

    } catch (err) {
        if (fullText) {
            fullText += '\n\n（传输中断，内容可能不完整）';
            aiContent.innerHTML = simpleMarkdown(fullText);
        }
        showAiError('网络连接失败，请检查网络后重试');
    }
}

function showAiError(msg) {
    aiError.textContent = msg;
    aiError.style.display = 'block';
    aiRetryBtn.style.display = 'block';
}

aiSubmitBtn.addEventListener('click', () => {
    const q = aiQuestion.value.trim();
    if (!q) return;
    startAiInterpret(q);
});

const aiCopyBtn = document.getElementById('ai-copy-btn');
aiCopyBtn.addEventListener('click', async () => {
    const q = aiQuestion.value.trim();
    let prompt = `你是一位精通六爻占卜的易学大师，请根据以下卦象信息进行专业解读。\n\n解卦顺序（务必按此顺序展开分析）：\n1. 世应分析：先从应爻、世爻入手，解析卦主（求占之人）与所占之事之间的关系与态势（世为己、应为他/事，看其旺衰、生克、动静、比和冲合）\n2. 用神剖判：再根据所占之事取用神（如问财取财爻、问官取官爻、问婚取应爻或官鬼/妻财等），结合日月生克、动变化出，解释求占之事当前的状态与吉凶\n3. 卦象背景与事态演进：回归卦象本身（卦名、卦辞、上下卦象意），并按"本卦→互卦→变卦"的三段时序串讲事情的来龙去脉：\n   - 本卦＝现状/起局：当前所处的态势与格局；\n   - 互卦＝过程/中段：如何从现状走向结局——发展路径、所经曲折阻力、可借助或须防范的因素、潜藏隐情（互卦由本卦内四爻互联而成，下卦取二三四爻、上卦取三四五爻，专主"过程"）；\n   - 变卦＝结局/终局：事情最终的走向与结果（变卦由动爻变出，专主"结果"）。\n   务必讲清三者的因果衔接：现状如何、要经历怎样的过程、最终落到什么结局。\n\n在以上主线之上，补充六兽参考、动爻与变爻（据动爻判定结局吉凶）、旬空与月破（月破多主事体落空难成），以及日辰冲爻的三态：动爻或变爻遇日冲为"冲散"（其力涣散、聚而复散、事多反复难成），静爻得月令旺相而遇日冲为"暗动"（暗中发动，虽静而有力，常主背后有人或事暗中推动），静爻月令休囚死而遇日冲为"日破"（真破，主落空无用）；若有互卦则重点回答"如何达到这个结局"（关键节点、助力与障碍、可操作建议），若无动爻（无互卦）则事态静定、不展开此项。最后给出综合判断与实际可行的建议。\n\n卦象信息：\n${currentHexagramInfo}`;
    if (q) prompt += `\n\n占卜事件：${q}`;
    try {
        await navigator.clipboard.writeText(prompt);
        aiCopyBtn.innerText = '已复制';
        setTimeout(() => { aiCopyBtn.innerText = '复制提问'; }, 2000);
    } catch {
        aiCopyBtn.innerText = '复制失败';
        setTimeout(() => { aiCopyBtn.innerText = '复制提问'; }, 2000);
    }
});

aiRetryBtn.addEventListener('click', () => {
    const q = aiQuestion.value.trim();
    if (!q) {
        // Show input area again
        aiInputArea.style.display = 'block';
        aiResultArea.style.display = 'none';
        return;
    }
    startAiInterpret(q);
});

// ── History (localStorage) ──
const HISTORY_KEY = 'hexagram_history';
const HISTORY_MAX = 50;

function getHistory() {
    try {
        return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
    } catch { return []; }
}

function saveToHistory(raw, primaryName, variedName) {
    const history = getHistory();
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const record = {
        id: Date.now(),
        date: dateStr,
        // 与页头干支保持同一套日界/月令规则，勿改回 bazi.getDay()/getTime()
        ganZhiDate: currentGanZhiText,
        raw: raw,
        primaryName: primaryName,
        variedName: variedName,
        dayStem: currentDayStem,
        dayBranch: currentDayBranch,
        monthBranch: currentMonthBranch,
        monthGanZhi: currentMonthGanZhi,
        dayGanZhi: currentDayGanZhi,
        dayDate: currentDayDate,
        xunKong: currentXunKong,
        // 起卦时若改过月建/日辰，把改动本身也存下：ganZhiDate 里仍是真实起卦时刻，
        // 回看时才能既标出「已自定义」，又能还原回当时真正的干支
        ganZhiOverride: { ...ganZhiOverride }
    };

    history.unshift(record);
    if (history.length > HISTORY_MAX) history.length = HISTORY_MAX;
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    renderHistoryList();
}

function renderHistoryList() {
    const section = document.getElementById('history-section');
    const list = document.getElementById('history-list');
    if (!section || !list) return;

    const history = getHistory();
    if (history.length === 0) {
        section.style.display = 'none';
        return;
    }

    section.style.display = 'block';
    list.innerHTML = '';

    history.forEach(record => {
        const item = document.createElement('div');
        item.className = 'history-item';
        const variedText = record.variedName ? ` → ${record.variedName}` : '';
        item.innerHTML = `
            <span class="history-date">${record.date}</span>
            <span class="history-name">${record.primaryName}${variedText}</span>
            <span class="history-delete" title="删除">&times;</span>
        `;
        item.querySelector('.history-name').addEventListener('click', () => restoreFromHistory(record));
        item.querySelector('.history-date').addEventListener('click', () => restoreFromHistory(record));
        item.querySelector('.history-delete').addEventListener('click', (e) => {
            e.stopPropagation();
            item.classList.add('fade-out');
            setTimeout(() => {
                deleteHistoryItem(record.id);
            }, 300);
        });
        list.appendChild(item);
    });

    // Clear all button
    let clearBtn = section.querySelector('.history-clear-btn');
    if (!clearBtn) {
        clearBtn = document.createElement('button');
        clearBtn.className = 'history-clear-btn';
        clearBtn.textContent = '清空全部';
        clearBtn.addEventListener('click', clearAllHistory);
        section.appendChild(clearBtn);
    }
}

function deleteHistoryItem(id) {
    const history = getHistory().filter(r => r.id !== id);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    renderHistoryList();
}

function clearAllHistory() {
    localStorage.removeItem(HISTORY_KEY);
    renderHistoryList();
}

// 旧历史记录没存 dayDate，只有起卦当时的民用日期。晚子时／真太阳时的进位最多一天，
// 所以拿 dayGanZhi 在民用日与次日之间对一下即可还原日柱所属的公历日
function resolveDayDate(civilDateStr, dayGanZhi) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(civilDateStr || '');
    if (!m) return '';
    const base = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const pad = n => String(n).padStart(2, '0');
    for (const offset of [0, 1]) {
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 12, 0, 0);
        const ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        if (!dayGanZhi || Solar.fromDate(d).getLunar().getDayInGanZhi() === dayGanZhi) return ymd;
    }
    return `${m[1]}-${m[2]}-${m[3]}`;
}

function restoreFromHistory(record) {
    // 干支串是唯一可信来源。旧记录的 monthBranch 存的是 lunar.getMonthZhi()（交节当日零点
    // 就切，会偏一个月），而 ganZhiDate 一直用按交节时刻的 bazi.getMonth()。对照带与日/月破
    // 必须同源，否则交节日的旧卦会出现"月建乙未、却按申画月破"的自相矛盾。
    const gz = record.ganZhiDate || '';
    // ganZhiDate 一直是真实起卦时刻，故它才是原值；record.monthGanZhi / dayGanZhi
    // 存的是当时最终生效的值（起卦时改过就是改后的），改动另由 ganZhiOverride 带回来。
    const realMonthGanZhi = (gz.match(/(\S{2})月/) || [])[1] || record.monthGanZhi || '';
    const realDayGanZhi = (gz.match(/(\S{2})日/) || [])[1] || record.dayGanZhi || '';

    closeGanZhiPicker();
    baseGanZhi = {
        monthGanZhi: realMonthGanZhi,
        monthBranch: realMonthGanZhi.substring(1) || record.monthBranch || '',
        dayGanZhi: realDayGanZhi,
        dayBranch: realDayGanZhi.substring(1) || record.dayBranch || '',
        dayStem: STEM_MAP[realDayGanZhi.charAt(0)] || record.dayStem || 'Jia',
        xunKong: realDayGanZhi ? xunKongOf(realDayGanZhi) : (record.xunKong || ''),
        dayDate: resolveDayDate(record.date, realDayGanZhi) || record.dayDate || ''
    };
    ganZhiOverride = {
        month: (record.ganZhiOverride && record.ganZhiOverride.month) || null,
        day: (record.ganZhiOverride && record.ganZhiOverride.day) || null
    };
    currentGanZhiText = gz;
    applyGanZhiOverride();

    // Update date display to history record time
    if (record.date && record.ganZhiDate) {
        // 顶部整行都是真实起卦时刻的口径，空亡须跟着 ganZhiDate 的日柱走；
        // record.xunKong 存的是生效值，改过日辰时会与同一行的日柱对不上
        const xkText = baseGanZhi.xunKong || record.xunKong || '';
        dateInfo.innerHTML = `${record.date}<br>${record.ganZhiDate}<br><span class="xunkong-info">空亡: ${xkText}</span>`;
    }

    divination.castResult = record.raw;
    castingStep = 6;
    coinContainer.style.display = 'none';
    castingBtn.style.display = 'none';
    resetBtn.style.display = 'inline-block';
    resetBtn.innerText = "重新起卦";
    statusMsg.innerText = `历史记录: ${record.primaryName}`;

    renderResult._skipSave = true;
    renderResult(record.raw);
    renderResult._skipSave = false;
}

