/* ============================================================
 * bazi.js — 八字排盘计算引擎（纯前端，无需后端）
 * 覆盖：年/月/日/时四柱、五行统计、十神、生肖、日主强弱、用神方向
 * 说明：本引擎用于民俗文化演示，结果非科学论断。
 * ========================================================== */
(function (global) {
  'use strict';

  const GAN = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
  const ZHI = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
  const SHENGXIAO = ['鼠','牛','虎','兔','龙','蛇','马','羊','猴','鸡','狗','猪'];

  const GAN_WX = {甲:'木',乙:'木',丙:'火',丁:'火',戊:'土',己:'土',庚:'金',辛:'金',壬:'水',癸:'水'};
  const ZHI_WX = {子:'水',丑:'土',寅:'木',卯:'木',辰:'土',巳:'火',午:'火',未:'土',申:'金',酉:'金',戌:'土',亥:'水'};
  const GAN_YIN = {甲:'阳',乙:'阴',丙:'阳',丁:'阴',戊:'阳',己:'阴',庚:'阳',辛:'阴',壬:'阳',癸:'阴'};
  const ZHI_HIDDEN = {子:['癸'],丑:['己','癸','辛'],寅:['甲','丙','戊'],卯:['乙'],辰:['戊','乙','癸'],
    巳:['丙','庚','戊'],午:['丁','己'],未:['己','丁','乙'],申:['庚','壬','戊'],酉:['辛'],
    戌:['戊','辛','丁'],亥:['壬','甲']};

  // 二十四节气（1..24）的月与 21/20 世纪 C 常数（寿星公式）
  const TERM_MONTH = [1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12];
  const C21 = [5.4055,20.12,3.87,18.73,5.63,20.646,4.81,20.1,5.52,21.04,5.678,21.37,
               7.108,22.83,7.5,23.13,7.646,23.042,8.318,23.438,7.438,22.36,7.18,21.94];
  const C20 = [6.11,20.84,4.6295,19.4599,6.3826,21.4155,5.59,20.888,6.318,21.86,6.5,22.2,
               7.928,23.65,8.35,23.95,8.44,23.822,9.098,24.218,8.218,23.08,7.9,22.6];

  function getTermDate(year, idx) {
    const i = idx - 1;
    const Yc = year % 100;
    let D;
    if (year >= 2000) D = Math.floor(Yc * 0.2422 + C21[i]) - Math.floor(Yc / 4);
    else D = Math.floor(Yc * 0.2422 + C20[i]) - Math.floor(Yc / 4) - 1;
    const m = TERM_MONTH[i];
    const day = Math.floor(D);
    return new Date(year, m - 1, day);
  }

  function getMonthZhi(date, year) {
    // 找到所属干支年 Yg：立春(Yg) <= date < 立春(Yg+1)
    function lichun(y){ return getTermDate(y, 3); }
    let Yg = year;
    if (date < lichun(year)) Yg = year - 1;
    const lichunYg = lichun(Yg);
    const jingzhe = getTermDate(Yg, 5);
    const qingming = getTermDate(Yg, 7);
    const lixia = getTermDate(Yg, 9);
    const mangzhong = getTermDate(Yg, 11);
    const xiaoshu = getTermDate(Yg, 13);
    const liqiu = getTermDate(Yg, 15);
    const bailu = getTermDate(Yg, 17);
    const hanlu = getTermDate(Yg, 19);
    const lidong = getTermDate(Yg, 21);
    const daxue = getTermDate(Yg, 23);
    const xiaohanNext = getTermDate(Yg + 1, 1);
    if (date >= lichunYg && date < jingzhe) return {Yg, zhi:'寅'};
    if (date >= jingzhe && date < qingming) return {Yg, zhi:'卯'};
    if (date >= qingming && date < lixia) return {Yg, zhi:'辰'};
    if (date >= lixia && date < mangzhong) return {Yg, zhi:'巳'};
    if (date >= mangzhong && date < xiaoshu) return {Yg, zhi:'午'};
    if (date >= xiaoshu && date < liqiu) return {Yg, zhi:'未'};
    if (date >= liqiu && date < bailu) return {Yg, zhi:'申'};
    if (date >= bailu && date < hanlu) return {Yg, zhi:'酉'};
    if (date >= hanlu && date < lidong) return {Yg, zhi:'戌'};
    if (date >= lidong && date < daxue) return {Yg, zhi:'亥'};
    if (date >= daxue && date < xiaohanNext) return {Yg, zhi:'子'};
    // 落在 小寒(Yg+1) 到 立春(Yg+1) 之间 → 丑月；干支年仍是 Yg（立春才换年）
    return {Yg, zhi:'丑'};
  }

  // 年柱：干支年 Yg 的干支
  function yearGanZhi(Yg) {
    const idx = ((Yg - 4) % 60 + 60) % 60;
    return GAN[idx % 10] + ZHI[idx % 12];
  }

  // 五虎遁求月干：WUHU 为各年「寅月」天干序号。月支相对寅的步数必须按 12 支环
  // 计数后再映射到 10 干环——直接用 (order-2) 会在子/丑月（支序回卷）算错步数。
  const WUHU = {甲:2,乙:4,丙:6,丁:8,戊:0,己:2,庚:4,辛:6,壬:8,癸:0};
  function monthGan(yearGan, monthZhi) {
    const steps = (ZHI.indexOf(monthZhi) - 2 + 12) % 12; // 子=10步 丑=11步 寅=0步…
    return GAN[(WUHU[yearGan] + steps) % 10];
  }

  // 日柱（JDN）
  function jdn(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    const A = Math.floor(y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }
  const DAY_OFFSET = 49; // 经验常数（已校验）
  function dayGanZhi(date) {
    const jd = jdn(date.getFullYear(), date.getMonth() + 1, date.getDate());
    const n = Math.floor(jd + 0.5);
    const idx = ((n + DAY_OFFSET) % 60 + 60) % 60;
    return GAN[idx % 10] + ZHI[idx % 12];
  }

  // 时辰 + 五鼠遁
  function hourZhi(hour) {
    // 子23-1 丑1-3 寅3-5 卯5-7 辰7-9 巳9-11 午11-13 未13-15 申15-17 酉17-19 戌19-21 亥21-23
    const h = ((hour + 1) % 24);
    return ZHI[Math.floor(h / 2)];
  }
  const WUSHU = {甲:0,乙:2,丙:4,丁:6,戊:8,己:0,庚:2,辛:4,壬:6,癸:8}; // 子时天干
  function hourGan(dayGan, hourZhi) {
    const base = WUSHU[dayGan];
    const order = ZHI.indexOf(hourZhi);
    return GAN[(base + order) % 10];
  }

  // 十神：由五行生克 + 阴阳同异直接推导（同我=比肩/劫财、我生=食神/伤官、
  // 我克=偏财/正财、克我=七杀/正官、生我=偏印/正印；同性取前、异性取后）。
  // 不再使用手写 20 键映射表（曾因 '水土' 错标、'水金' 缺失致水日主十神出错）
  const SHENG_ME_WX = {木:'水',火:'木',土:'火',金:'土',水:'金'}; // 生我
  const WO_SHENG_WX = {木:'火',火:'土',土:'金',金:'水',水:'木'}; // 我生
  const WO_KE_WX = {木:'土',火:'金',土:'水',水:'火',金:'木'};    // 我克
  const SHISHEN_TBL = {比和:['比肩','劫财'],我生:['食神','伤官'],我克:['偏财','正财'],
    克我:['七杀','正官'],生我:['偏印','正印']};
  function shiShen(gan, dayMaster) {
    const dmWx = GAN_WX[dayMaster], gWx = GAN_WX[gan];
    const sameYin = (GAN_YIN[dayMaster] === GAN_YIN[gan]);
    let rel;
    if (gWx === dmWx) rel = '比和';
    else if (WO_SHENG_WX[dmWx] === gWx) rel = '我生';
    else if (WO_KE_WX[dmWx] === gWx) rel = '我克';
    else if (WO_KE_WX[gWx] === dmWx) rel = '克我';
    else rel = '生我';
    return SHISHEN_TBL[rel][sameYin ? 0 : 1];
  }

  // 主计算
  function calc(y, mo, d, h, mi) {
    mi = mi || 0;
    let date = new Date(y, mo - 1, d, h, mi);
    // 晚子时：23 点起算次日日柱
    let dayDate = date;
    if (h === 23) dayDate = new Date(y, mo - 1, d + 1, h, mi);

    const mz = getMonthZhi(date, y);
    const Yg = mz.Yg;
    const ygz = yearGanZhi(Yg);
    const yearGan = ygz[0];
    const mgz = monthGan(yearGan, mz.zhi) + mz.zhi;
    const dgz = dayGanZhi(dayDate);
    const dayMaster = dgz[0];
    const hz = hourZhi(h);
    const hgz = hourGan(dayMaster, hz) + hz;

    const pillars = [ygz, mgz, dgz, hgz];
    // 五行统计（天干 + 地支本气）
    const wx = {木:0,火:0,土:0,金:0,水:0};
    pillars.forEach(p => {
      wx[GAN_WX[p[0]]]++;
      const hidden = ZHI_HIDDEN[p[1]];
      if (hidden) wx[GAN_WX[hidden[0]]]++;
    });
    // 十神
    const shishen = {年柱: shiShen(ygz[0], dayMaster), 月柱: shiShen(mgz[0], dayMaster),
      日柱: '日主', 时柱: shiShen(hgz[0], dayMaster)};
    // 生肖
    const sxIndex = ZHI.indexOf(ygz[1]);
    const shengxiao = SHENGXIAO[sxIndex];

    // 日主强弱（简化）
    const dmWx = GAN_WX[dayMaster];
    let support = wx[dmWx] + wx[_OBJECT_wuxing_sheng(dmWx)];
    let monthWx = ZHI_WX[mz.zhi];
    const deling = (monthWx === dmWx) || (monthWx === _OBJECT_wuxing_sheng(dmWx));
    let strength = '中和';
    if (support >= 5 && deling) strength = '偏强';
    else if (support <= 3) strength = '偏弱';
    else if (support >= 6) strength = '强';
    else if (support <= 2) strength = '弱';
    // 用神方向
    let yong = '';
    let preferWX = [];
    if (strength.includes('弱') || strength === '偏弱') {
      yong = '喜 ' + dmWx + '(同我) 与 ' + _OBJECT_wuxing_sheng(dmWx) + '(生我)，补足元气';
      preferWX = [dmWx, _OBJECT_wuxing_sheng(dmWx)];
    } else if (strength.includes('强')) {
      yong = '喜 ' + _OBJECT_wuxing_ke(dmWx) + '(克我)、' + GAN_WX_HE(dmWx) + '(我克)、' + GAN_WX_WO_SHENG(dmWx) + '(我生)，泄秀制衡';
      preferWX = [_OBJECT_wuxing_ke(dmWx), GAN_WX_HE(dmWx), GAN_WX_WO_SHENG(dmWx)];
    } else {
      yong = '中和，宜顺势调和，忌大起大落';
      preferWX = [dmWx];
    }

    return {
      input: {y, mo, d, h, mi},
      yearPillar: ygz, monthPillar: mgz, dayPillar: dgz, hourPillar: hgz,
      fourPillars: pillars, dayMaster, dayMasterWX: dmWx,
      wuxing: wx, shishen, shengxiao, strength, yong, preferWX,
      lichunYear: Yg
    };
  }
  function _OBJECT_wuxing_sheng(w){ const m={木:'水',火:'木',土:'火',金:'土',水:'金'}; return m[w]; }
  function _OBJECT_wuxing_ke(w){ const m={木:'金',火:'水',土:'木',金:'火',水:'土'}; return m[w]; }
  function GAN_WX_HE(w){ const m={木:'土',火:'金',土:'水',金:'木',水:'火'}; return m[w]; } // 我克
  function GAN_WX_WO_SHENG(w){ const m={木:'火',火:'土',土:'金',金:'水',水:'木'}; return m[w]; } // 我生

  // ============================================================
  // 大运 / 流年 / 人生起伏评分
  // ============================================================
  function gzOfYear(Y) { const idx = ((Y - 4) % 60 + 60) % 60; return GAN[idx % 10] + ZHI[idx % 12]; }
  function stepGZ(gz, n) {
    const gi = GAN.indexOf(gz[0]), zi = ZHI.indexOf(gz[1]);
    return GAN[((gi + n) % 10 + 10) % 10] + ZHI[((zi + n) % 12 + 12) % 12];
  }
  function allJieInYear(y) { const a = []; for (let i = 1; i <= 24; i++) a.push(getTermDate(y, i)); return a; }
  function prevJie(date) {
    let best = null;
    for (let y = date.getFullYear() - 1; y <= date.getFullYear() + 1; y++)
      for (const d of allJieInYear(y)) if (d <= date && (!best || d > best)) best = d;
    return best;
  }
  function nextJie(date) {
    let best = null;
    for (let y = date.getFullYear() - 1; y <= date.getFullYear() + 1; y++)
      for (const d of allJieInYear(y)) if (d >= date && (!best || d < best)) best = d;
    return best;
  }
  function scoreDaYun(dy, prefer) {
    let s = 0;
    [GAN_WX[dy.ganzhi[0]], dy.zhiWx].forEach(w => { s += prefer.includes(w) ? 3 : -2; });
    return s;
  }
  // 主函数：输入公历生日与性别，返回大运/流年/人生曲线
  function daYun(y, mo, d, h, gender) {
    const r = calc(y, mo, d, h, 0);
    const date = new Date(y, mo - 1, d, h);
    const yg = r.yearPillar, ygYin = GAN_YIN[yg[0]];
    const forward = (ygYin === '阳' && gender === '男') || (ygYin === '阴' && gender === '女');
    const target = forward ? nextJie(date) : prevJie(date);
    const days = Math.abs((target - date) / 86400000);
    const startYears = Math.floor(days / 3);
    const remDays = days - startYears * 3;
    const startMonths = Math.round(remDays * 4);
    const mgz = r.monthPillar;
    const dir = forward ? 1 : -1;
    const dayun = [];
    for (let i = 1; i <= 8; i++) {
      const gz = stepGZ(mgz, dir * i);
      const sa = startYears + (i - 1) * 10;
      dayun.push({ seq: i, startAge: sa, endAge: sa + 9, ganzhi: gz,
        ganWx: GAN_WX[gz[0]], zhiWx: ZHI_WX[gz[1]] });
    }
    const dmWx = r.dayMasterWX, prefer = r.preferWX;
    const maxAge = Math.min(90, startYears + 8 * 10 + 9);
    const liuNian = [];
    for (let age = Math.max(0, Math.floor(startYears)); age <= maxAge; age++) {
      const Y = y + age;
      const gz = gzOfYear(Y);
      const du = dayun.find(x => age >= x.startAge && age <= x.endAge) || dayun[dayun.length - 1];
      let score = 0;
      [GAN_WX[gz[0]], ZHI_WX[ZHI_HIDDEN[gz[1]][0]], GAN_WX[du.ganzhi[0]], du.zhiWx]
        .forEach(w => { score += prefer.includes(w) ? 3 : -2; });
      score = Math.max(-10, Math.min(10, score));
      liuNian.push({ age, year: Y, gz, score });
    }
    let best = dayun[0], worst = dayun[0];
    dayun.forEach(dy => { const s = scoreDaYun(dy, prefer);
      if (s > scoreDaYun(best, prefer)) best = dy;
      if (s < scoreDaYun(worst, prefer)) worst = dy; });
    return { startYears, startMonths, forward, dayun, liuNian, dmWx, prefer,
      summary: { best: best.ganzhi, worst: worst.ganzhi } };
  }

  const API = { calc, daYun, gzOfYear, GAN, ZHI, SHENGXIAO, GAN_WX, ZHI_WX, ZHI_HIDDEN, shiShen, getTermDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.Bazi = API;
})(typeof window !== 'undefined' ? window : globalThis);
