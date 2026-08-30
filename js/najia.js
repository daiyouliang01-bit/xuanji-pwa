/* ============================================================
 * najia.js — 六爻纳甲排盘计算（京房八宫体系）
 * ------------------------------------------------------------
 * 全部为确定性规则推导：
 *   八宫：由八个纯卦经「一至五世变爻 + 游魂（四爻复）+ 归魂（内卦复）」
 *         生成 64 卦归属，世爻位：本宫6/一至五世1-5/游魂4/归魂3，应=世隔三位；
 *   纳甲：八宫纳甲干支表（乾甲壬/坤乙癸/艮丙/兑丁/坎戊/离己/震庚/巽辛，
 *         地支按内外卦标准表）；
 *   六亲：以本宫五行为「我」，同我兄弟/我生子孙/我克妻财/克我官鬼/生我父母；
 *   六兽：按占卦当日的日干起（甲乙青龙、丙丁朱雀、戊勾陈、己腾蛇、庚辛白虎、壬癸玄武）。
 * ========================================================== */
(function (global) {
  'use strict';

  const TRI_BITS = { '111': '乾', '110': '兑', '101': '离', '100': '震', '011': '巽', '010': '坎', '001': '艮', '000': '坤' };
  const TRI_WX = { 乾: '金', 兑: '金', 离: '火', 震: '木', 巽: '木', 坎: '水', 艮: '土', 坤: '土' };
  const ZHI_WX = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };
  const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
  const KE = { 木: '土', 火: '金', 土: '水', 水: '火', 金: '木' };

  /* 纳甲表：内卦三支（自下而上）/ 外卦三支 / 内外卦天干 */
  const NAYIN = {
    乾: { inner: ['子', '寅', '辰'], outer: ['午', '申', '戌'], stemI: '甲', stemO: '壬' },
    兑: { inner: ['巳', '卯', '丑'], outer: ['亥', '酉', '未'], stemI: '丁', stemO: '丁' },
    离: { inner: ['卯', '丑', '亥'], outer: ['酉', '未', '巳'], stemI: '己', stemO: '己' },
    震: { inner: ['子', '寅', '辰'], outer: ['午', '申', '戌'], stemI: '庚', stemO: '庚' },
    巽: { inner: ['丑', '亥', '酉'], outer: ['未', '巳', '卯'], stemI: '辛', stemO: '辛' },
    坎: { inner: ['寅', '辰', '午'], outer: ['申', '戌', '子'], stemI: '戊', stemO: '戊' },
    艮: { inner: ['辰', '午', '申'], outer: ['戌', '子', '寅'], stemI: '丙', stemO: '丙' },
    坤: { inner: ['未', '巳', '卯'], outer: ['丑', '亥', '酉'], stemI: '乙', stemO: '癸' },
  };

  /* 八宫生成：纯卦 → 一至五世（依次变一至五爻）→ 游魂（四爻回复）→ 归魂（内卦复本宫） */
  function genPalace(headName) {
    const headBits = triBits6(headName, headName);
    const flip = (bits, k) => { const b = bits.slice(); b[k - 1] = b[k - 1] ? 0 : 1; return b; };
    const members = [];
    let cur = headBits.slice();
    members.push({ bits: cur.slice(), role: '本宫', shi: 6 });
    for (let k = 1; k <= 5; k++) { cur = flip(cur, k); members.push({ bits: cur.slice(), role: k + '世', shi: k }); }
    cur = flip(cur, 4); members.push({ bits: cur.slice(), role: '游魂', shi: 4 });
    cur = cur.slice(); for (let k = 1; k <= 3; k++) cur[k - 1] = headBits[k - 1];
    members.push({ bits: cur.slice(), role: '归魂', shi: 3 });
    return members;
  }
  function triBits6(inner, outer) { return bits3(inner).concat(bits3(outer)); }
  function bits3(name) { return Object.keys(TRI_BITS).find(k => TRI_BITS[k] === name).split('').map(Number); }

  /* 64 卦归属表：sig（自下而上 6 位二进制串）→ {palace, role, shi} */
  const PALACES = {};
  ['乾', '兑', '离', '震', '巽', '坎', '艮', '坤'].forEach(h => {
    genPalace(h).forEach(m => { PALACES[m.bits.join('')] = { palace: h, role: m.role, shi: m.shi }; });
  });

  /* 六兽：按占卦当日日干起于初爻 */
  const BEASTS = ['青龙', '朱雀', '勾陈', '腾蛇', '白虎', '玄武'];
  const BEAST_START = { 甲: 0, 乙: 0, 丙: 1, 丁: 1, 戊: 2, 己: 3, 庚: 4, 辛: 4, 壬: 5, 癸: 5 };

  /**
   * 排盘：bits6 = 六爻二进制（自下而上，1=阳）。
   * 返回 { palace, role, palaceWx, shi, ying, rows:[{line, liushou, liuqin, ganzhi, wuxing, shiYing}] }
   */
  function compute(bits6, dayGan) {
    const sig = bits6.join('');
    const info = PALACES[sig];
    if (!info) return null;
    const innerT = TRI_BITS[bits6.slice(0, 3).join('')];
    const outerT = TRI_BITS[bits6.slice(3).join('')];
    const NI = NAYIN[innerT], NO = NAYIN[outerT];
    const palaceWx = TRI_WX[info.palace];
    const shi = info.shi, ying = ((shi - 1 + 3) % 6) + 1;
    const start = BEAST_START[dayGan] != null ? BEAST_START[dayGan] : 0;
    const rows = [];
    for (let i = 1; i <= 6; i++) {
      const branch = i <= 3 ? NI.inner[i - 1] : NO.outer[i - 4];
      const stem = i <= 3 ? NI.stemI : NO.stemO;
      const wx = ZHI_WX[branch];
      let liuqin = '兄弟';
      if (SHENG[palaceWx] === wx) liuqin = '子孙';
      else if (KE[palaceWx] === wx) liuqin = '妻财';
      else if (KE[wx] === palaceWx) liuqin = '官鬼';
      else if (SHENG[wx] === palaceWx) liuqin = '父母';
      rows.push({
        line: i, liushou: BEASTS[(start + i - 1) % 6], liuqin,
        ganzhi: stem + branch, wuxing: wx,
        shiYing: i === shi ? '世' : i === ying ? '应' : '',
      });
    }
    return { palace: info.palace, role: info.role, palaceWx, shi, ying, rows };
  }

  const API = { compute, PALACES, NAYIN, BEASTS, TRI_BITS, ZHI_WX, SHENG, KE };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.Najia = API;
})(typeof window !== 'undefined' ? window : globalThis);
