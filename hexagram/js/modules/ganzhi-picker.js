import { GANZHI_ELEMENT } from '../data/constants.js';

// 干支选择器：贴着触发元素弹出的小浮层，上排十天干、下排十二地支。
// 六十甲子只有阳干配阳支、阴干配阴支两种，故选定天干后阴阳不合的地支一律置灰。
// 每凑齐一组合法干支即回调一次（不关闭浮层），改完当场就能在盘面上看到效果。

const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

let popover = null;
let stemRow = null;
let branchRow = null;
let headEl = null;
let resetBtn = null;

let selStem = '';
let selBranch = '';
let onPickCb = null;
let onResetCb = null;

// 阴阳同parity才成对：甲丙戊庚壬（偶）配子寅辰午申戌（偶）
function isCompatible(stem, branch) {
    if (!stem || !branch) return false;
    return (STEMS.indexOf(stem) % 2) === (BRANCHES.indexOf(branch) % 2);
}

function cellHtml(ch, selected, disabled) {
    const el = GANZHI_ELEMENT[ch];
    return `<button type="button" class="gz-cell${selected ? ' gz-sel' : ''}${el ? ` wx-${el}` : ''}"` +
        `${disabled ? ' disabled' : ''} data-gz="${ch}">${ch}</button>`;
}

function renderCells() {
    stemRow.innerHTML = STEMS.map(s => cellHtml(s, s === selStem, false)).join('');
    branchRow.innerHTML = BRANCHES
        .map(b => cellHtml(b, b === selBranch, !!selStem && !isCompatible(selStem, b)))
        .join('');
}

function commitIfComplete() {
    if (isCompatible(selStem, selBranch) && onPickCb) onPickCb(selStem + selBranch);
}

function ensurePopover() {
    if (popover) return;

    popover = document.createElement('div');
    popover.className = 'gz-picker';
    popover.setAttribute('role', 'dialog');
    popover.innerHTML =
        '<div class="gz-picker-head"></div>' +
        '<div class="gz-row gz-row-stem"></div>' +
        '<div class="gz-row gz-row-branch"></div>' +
        '<div class="gz-picker-foot">' +
        '<button type="button" class="gz-foot-btn gz-reset" title="退回本卦原本的干支">还原</button>' +
        '<button type="button" class="gz-foot-btn gz-close">关闭</button>' +
        '</div>';
    document.body.appendChild(popover);

    headEl = popover.querySelector('.gz-picker-head');
    stemRow = popover.querySelector('.gz-row-stem');
    branchRow = popover.querySelector('.gz-row-branch');
    resetBtn = popover.querySelector('.gz-reset');

    popover.addEventListener('click', (e) => {
        const cell = e.target.closest('.gz-cell');
        if (cell) {
            const ch = cell.dataset.gz;
            if (STEMS.includes(ch)) {
                selStem = ch;
                // 换了天干后原地支若阴阳不合就作废，等用户重选
                if (!isCompatible(selStem, selBranch)) selBranch = '';
            } else {
                selBranch = ch;
            }
            renderCells();
            commitIfComplete();
            return;
        }
        if (e.target.closest('.gz-reset')) {
            const cb = onResetCb;
            closeGanZhiPicker();
            if (cb) cb();
            return;
        }
        if (e.target.closest('.gz-close')) closeGanZhiPicker();
    });

    // 点浮层外关闭。用 mousedown 而非 click，免得与触发元素自身的 click 打架
    document.addEventListener('mousedown', (e) => {
        if (!isGanZhiPickerOpen()) return;
        if (popover.contains(e.target)) return;
        closeGanZhiPicker();
    });

    window.addEventListener('resize', closeGanZhiPicker);
}

// 贴着触发元素下方居中，超出视口则贴边。浮层是 fixed 的，只在打开时定位一次——
// 盘面重算会把触发元素整个重建，届时再按旧节点量位置只会拿到错的坐标
function position(anchorEl) {
    popover.style.visibility = 'hidden';
    popover.style.display = 'block';
    const rect = anchorEl.getBoundingClientRect();
    const pw = popover.offsetWidth;
    const ph = popover.offsetHeight;
    const margin = 8;

    let left = rect.left + rect.width / 2 - pw / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));

    let top = rect.bottom + 6;
    if (top + ph > window.innerHeight - margin) {
        const above = rect.top - ph - 6;
        top = above >= margin ? above : Math.max(margin, window.innerHeight - ph - margin);
    }

    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
    popover.style.visibility = 'visible';
}

export function isGanZhiPickerOpen() {
    return !!popover && popover.style.display === 'block';
}

export function closeGanZhiPicker() {
    if (popover) popover.style.display = 'none';
    onPickCb = null;
    onResetCb = null;
}

// label：浮层标题（月建 / 日辰）；value：当前干支，用于回显高亮
// onPick(ganZhi)：每选出一组合法干支就回调；onReset()：点「还原」退回原值
export function openGanZhiPicker({ anchorEl, label = '', value = '', onPick, onReset }) {
    ensurePopover();

    selStem = value.charAt(0) || '';
    selBranch = value.charAt(1) || '';
    onPickCb = onPick || null;
    onResetCb = onReset || null;

    headEl.textContent = label;
    resetBtn.style.display = onReset ? '' : 'none';
    renderCells();
    position(anchorEl);
}
