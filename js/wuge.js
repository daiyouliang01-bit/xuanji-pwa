/* ============================================================
 * wuge.js — 姓名学五格数理（康熙笔画）· 民俗演示
 * 说明：81 数吉凶与汉字笔画各流派略有差异，结果仅供文化研习参考；
 *      姓氏笔画优先取内置常用表，未收录时由用户手动填写。
 * ========================================================== */
(function (global) {
  'use strict';

  // 常用姓氏康熙笔画（节选；未收录请手动填写，各流派或有出入）
  const SURNAME_STROKES = {王:4,李:7,张:11,刘:15,陈:16,杨:13,黄:12,吴:7,赵:14,周:8,徐:10,孙:10,马:10,朱:6,胡:9,郭:15,林:8,何:7,高:10,郑:19,梁:11,谢:17,宋:7,唐:10,许:11,韩:17,冯:12,邓:19,曹:11,彭:12,曾:12,田:5,董:15,袁:10,潘:16,于:3,蒋:17,蔡:17,余:7,杜:7,叶:15,程:12,苏:22,魏:15,吕:7,丁:2,任:6,沈:8,姚:9,姜:9,崔:11,钟:17,陆:11,汪:8,范:11,金:8,石:5,廖:14,贾:13,夏:10,方:4,白:5,孟:9,秦:10,江:7,尹:4,傅:12,侯:9,卢:16,邹:17,龙:16,万:15,段:9,雷:13,钱:16,严:20,毛:4,邱:12,史:5,陶:16,贺:12};

  // 81 数理（民俗通用表；G=吉 B=半吉 X=凶，各流派或有差异）——下标即「数理-1」
  const NUM81 = ['G','X','G','X','G','G','G','G','X','X',
    'G','X','G','X','G','G','B','B','X','X',
    'G','X','G','G','B','X','B','X','B','B',
    'G','G','G','X','G','X','G','B','B','B',
    'G','B','X','X','G','X','G','G','B','B',
    'B','G','X','X','B','X','B','B','X','X',
    'B','X','G','X','G','X','G','B','X','X',
    'B','B','B','X','B','X','B','B','X','X',
    'G'];
  const LUCK_TXT = { G: '吉', B: '半吉', X: '凶' };
  const WX_BY_DIGIT = (n) => ({1:'木',2:'木',3:'火',4:'火',5:'土',6:'土',7:'金',8:'金',9:'水',0:'水'}[((n % 10) + 10) % 10]);

  function luckOf(n) { const k = NUM81[((n - 1) % 81 + 81) % 81]; return LUCK_TXT[k] || ''; }
  function sancaiOf(n) { return WX_BY_DIGIT(n); }

  /** 单姓（1 字）+ 单/双字名 的五格数理；笔画非法返回 null */
  function calc(surnameStrokes, givenStrokes) {
    const s = Math.max(1, surnameStrokes | 0);
    const g = (givenStrokes || []).map((n) => Math.max(1, n | 0));
    const g1 = g[0] || 0, g2 = g[1] || 0;
    if (!g1) return null;
    const tiange = s + 1;                 // 天格：姓笔画 + 1
    const renge = s + g1;                 // 人格：姓 + 名首字
    const dige = g2 ? g1 + g2 : g1 + 1;   // 地格：双名相加；单名 +1
    const waige = g2 ? g2 + 1 : 2;        // 外格：双名 = 名末字 + 1；单名恒 2
    const zongge = s + g1 + g2;           // 总格：全名相加
    return {
      tiange, renge, dige, waige, zongge,
      sancai: [sancaiOf(tiange), sancaiOf(renge), sancaiOf(dige)].join(''),
      luck: { tiange: luckOf(tiange), renge: luckOf(renge), dige: luckOf(dige), waige: luckOf(waige), zongge: luckOf(zongge) },
    };
  }

  const API = { calc, luckOf, sancaiOf, SURNAME_STROKES, NUM81 };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.Wuge = API;
})(typeof window !== 'undefined' ? window : globalThis);
