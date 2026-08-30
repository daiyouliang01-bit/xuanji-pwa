/* ============================================================
 * reasoning.js — 资料库「象数理占」四阶推理范式引擎
 * ------------------------------------------------------------
 * 设计理念（有特色的逻辑推理）：
 *   传统术数以「象·数·理·占」为四纲。本引擎把资料库的每一类
 *   问答都统一成一条可解释、可验证的推理链：
 *
 *     [取象] 把原始问题翻译为术数符号（梦象/煞象/四柱之象/名象…）
 *        ↓
 *     [演数] 把符号落为可计算的结构（八字四柱、五行计数、十神、
 *            卦数、命卦、大运流年评分）
 *        ↓
 *     [明理] 用「阴阳五行生克」之理做推断（旺衰、用神、喜忌、
 *            生克乘侮、冲合），这是推理的逻辑核心
 *        ↓
 *     [断占] 综合前三阶，给出结论 + 化解方案 + 资料库溯源（古籍/
 *            案例/解梦/化解）+ 置信度
 *
 *   每个 reasoner 都返回结构化结果：
 *     { modal, trace:[{stage,icon,steps:[{label,detail}]}],
 *       conclusion, confidence(0..1), refs:[{title,source}],
 *       plan:[...], meta }
 *
 *   引擎为纯函数（输入决定输出），可确定性复现、可单元测试。
 * ========================================================== */
(function (global) {
  'use strict';

  // ---------------- 五行基础公理（推理的「公理层」） ----------------
  const WX = ['木', '火', '土', '金', '水'];
  const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' }; // a 生 b
  const KE = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };     // a 克 b
  // 十神关系映射（我 == 日主五行）
  const SHEN = {
    '我生': { 同: '食神', 异: '伤官' },
    '我克': { 同: '偏财', 异: '正财' },
    '克我': { 同: '七杀', 异: '正官' },
    '生我': { 同: '偏印', 异: '正印' },
  };

  /** 五行生克关系：返回人类可读 + 机器可判定的结构 */
  function wuxingRelation(a, b) {
    if (!a || !b) return { kind: '无关', text: '无五行归属' };
    if (a === b) return { kind: '比和', text: `${a}与${a}比和（同气）` };
    if (SHENG[a] === b) return { kind: '生', dir: 'a→b', text: `${a}生${b}（我生，主泄秀）` };
    if (SHENG[b] === a) return { kind: '生', dir: 'b→a', text: `${b}生${a}（生我，主得助）` };
    if (KE[a] === b) return { kind: '克', dir: 'a→b', text: `${a}克${b}（我克，主制化）` };
    if (KE[b] === a) return { kind: '克', dir: 'b→a', text: `${b}克${a}（克我，主受制）` };
    return { kind: '无关', text: `${a}与${b}无直接生克` };
  }
  /** 该五行对日主是「喜」还是「忌」（基于喜用集合） */
  function wxLike(preferWX, w) {
    if (!w) return '中';
    if (preferWX.includes(w)) return '喜';
    return '忌';
  }

  // ---------------- 引擎状态 ----------------
  let DB = null, Bazi = null, Mbti = null;
  const API = {
    init(ctx) { if (ctx.DB) DB = ctx.DB; if (ctx.Bazi) Bazi = ctx.Bazi; if (ctx.Mbti) Mbti = ctx.Mbti; return API; },
    wuxingRelation, SHENG, KE, SHEN, WX,
  };

  // ---------------- 通用工具 ----------------
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function uniq(arr) { return [...new Set(arr)]; }
  function shengxiaoOf(year) {
    if (!DB || !DB.shengxiao) return '';
    const i = ((year - 4) % 12 + 12) % 12;
    return (DB.shengxiao[i] && DB.shengxiao[i].sx) || '';
  }
  /** 资料库溯源：把命中来源规整为 refs 去重 */
  function pushRef(refs, title, source) {
    if (!title && !source) return;
    const key = (title || '') + '|' + (source || '');
    if (refs._seen.has(key)) return;
    refs._seen.add(key);
    refs.push({ title: title || '', source: source || '' });
  }

  // ---------------- 文案语库（确定性挑选：按输入哈希取句，保证同输入同输出） ----------------
  function hashSeed(str) { let h = 0; for (let i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) | 0; } return Math.abs(h); }
  function pickPhrase(pool, seedStr) { return pool[hashSeed(String(seedStr || '')) % pool.length]; }
  const TONE_OPENING = {
    吉: ['古籍于此多有嘉勉之辞。', '此象于典籍中向为吉征。', '古法观之，此为顺遂之象。'],
    凶: ['古籍于此多作谨慎之训。', '此象于典籍中宜以审慎处之。', '古法观之，此为提醒之象。'],
    平: ['古籍于此语多平和。', '此象于典籍中归于常象。', '古法观之，此为平顺之象。'],
  };

  // ---------------- 置信度 · 多因子证据合成模型 ----------------
  // 四因子（各 ∈[0,1]）：cov 语料覆盖（独立证据单元饱和增长）、chain 推理链强度（公理完备度）、
  // cons 内部一致性（双法交叉验证）、spec 命中特异性（精确命中 > 宽匹配）。
  // 合成：加权平方均值（RMS，对强因子更敏感，多强证据共振推高总分）+ 短板惩罚；
  // 上限 0.95（民俗演示永不宣称确定）。展示为「参考度（证据充分度）」，非预测准确率。
  const sat = (n, k) => 1 - Math.exp(-(k || 0.25) * Math.max(0, n));
  function synthesize(f, opts) {
    const w = Object.assign({ cov: 0.35, chain: 0.30, cons: 0.20, spec: 0.15 }, (opts && opts.weights) || {});
    const sw = w.cov + w.chain + w.cons + w.spec;
    const g = (x) => { const v = Number(x); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; };
    const cov = g(f.cov), chain = g(f.chain), cons = g(f.cons), spec = g(f.spec);
    let conf = Math.sqrt((cov * cov * w.cov + chain * chain * w.chain + cons * cons * w.cons + spec * spec * w.spec) / sw);
    const cap = (cov < 0.2 || chain < 0.2) ? 0.65 : (spec < 0.25 ? 0.75 : (cons < 0.4 ? 0.85 : 0.95));
    return clamp(conf, 0.3, cap);
  }

  // ============================================================
  // ① 算命（八字）推理
  // ============================================================
  function reasonBazi(inputs) {
    const { y, mo, d, h, mi, sex } = inputs;
    const refs = [];
    const _seen = new Set(); refs._seen = _seen;
    const r = Bazi.calc(y, mo, d, h, mi);
    const dy = Bazi.daYun(y, mo, d, h, sex);

    // —— 取象 ——
    const xiang = [
      { label: '立四柱之象', detail: `年柱 ${r.yearPillar}、月柱 ${r.monthPillar}、日柱 ${r.dayPillar}（日主）、时柱 ${r.hourPillar}` },
      { label: '定日主之象', detail: `日干 ${r.dayMaster} 属 ${r.dayMasterWX}，生肖 ${r.shengxiao}` },
      { label: '布十神之象', detail: `年 ${r.shishen.年柱}、月 ${r.shishen.月柱}、日 日主、时 ${r.shishen.时柱}` },
    ];

    // —— 演数 ——
    const wx = r.wuxing;
    const wxPairs = WX.map(w => `${w}${wx[w]}`).join(' ');
    const shu = [
      { label: '五行计数', detail: wxPairs + `（缺${WX.filter(w => wx[w] === 0).join('、') || '无'}，旺${WX.reduce((a, b) => wx[a] >= wx[b] ? a : b)}）` },
      { label: '强弱之数', detail: `${r.strength}` },
      { label: '用神方向之数', detail: r.yong },
      { label: '大运起运之数', detail: `起运 ${dy.startYears} 岁 ${dy.startMonths} 个月，${dy.forward ? '顺排' : '逆排'}，共 ${dy.dayun.length} 运` },
    ];

    // —— 明理（五行生克推断）——
    const dmWx = r.dayMasterWX;
    const li = [];
    // 月令（从四柱取月支五行）
    const monthZhiWx = Bazi.ZHI_WX[r.monthPillar[1]];
    const monthRel = wuxingRelation(monthZhiWx, dmWx);
    li.push({ label: '月令论旺衰', detail: `月支 ${r.monthPillar[1]}（${monthZhiWx}）${monthRel.text}，日主得令与否为旺衰首义。` });
    // 日主与用神
    li.push({ label: '定用神·喜忌', detail: `日主 ${dmWx}${r.strength.includes('弱') ? '偏弱，需' : r.strength.includes('强') ? '偏强，需' : '中和，宜'} ${r.preferWX.join('、')} 为喜用。` });
    // 十神格局（取最强十神）
    const shishenArr = [r.shishen.年柱, r.shishen.月柱, r.shishen.时柱].filter(s => s && s !== '?');
    if (shishenArr.length) li.push({ label: '十神格局', detail: `四柱见 ${uniq(shishenArr).join('、')}，主性格与际遇之偏。` });
    // 大运流年生克
    const best = dy.summary.best, worst = dy.summary.worst;
    li.push({ label: '大运流年·生克评分', detail: `对日主喜用 ${r.preferWX.join('、')} 综合评分：最佳大运 ${best}，宜守之大运 ${worst}（曲线为「大运+流年」对喜用的生克损益）。` });
    // 地支冲合（公理）
    const zhis = [r.yearPillar[1], r.monthPillar[1], r.dayPillar[1], r.hourPillar[1]];
    const PAIRS_CHONG = ['子午', '丑未', '寅申', '卯酉', '辰戌', '巳亥'];
    const PAIRS_HE = ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未'];
    let chong = 0, he = 0;
    for (let i = 0; i < zhis.length; i++) for (let j = i + 1; j < zhis.length; j++) {
      const pair = [zhis[i], zhis[j]].sort().join('');
      if (PAIRS_CHONG.includes(pair)) chong++;
      if (PAIRS_HE.includes(pair)) he++;
    }
    if (chong || he) li.push({ label: '明地支冲合之理', detail: `四柱地支见${chong ? `六冲 ${chong} 组` : ''}${chong && he ? '、' : ''}${he ? `六合 ${he} 组` : ''}。冲主动荡，合主牵绊，参详岁运引动。` });
    // 三票旺衰（得令/得地/得势）与五行计数法交叉验证（不改既有强弱结论，供一致性与推理链用）
    const shengWo = Object.keys(SHENG).find(k => SHENG[k] === dmWx);
    const deLing = monthZhiWx === dmWx || monthZhiWx === shengWo;
    const dayHidden = (Bazi.ZHI_HIDDEN[r.dayPillar[1]] || []).map(g => Bazi.GAN_WX[g]);
    const deDi = dayHidden.includes(dmWx) || dayHidden.includes(shengWo);
    let tongDang = 0;
    [r.yearPillar[0], r.monthPillar[0], r.hourPillar[0]].forEach(g => { const w = Bazi.GAN_WX[g]; if (w === dmWx || w === shengWo) tongDang++; });
    zhis.forEach(z => (Bazi.ZHI_HIDDEN[z] || []).forEach(g => { const w = Bazi.GAN_WX[g]; if (w === dmWx || w === shengWo) tongDang++; }));
    const votes = (deLing ? 1 : 0) + (deDi ? 1 : 0) + (tongDang >= 4 ? 1 : 0);
    const methodA = votes >= 3 ? '强' : votes === 2 ? '中' : '弱';
    const methodB = r.strength.includes('强') ? '强' : r.strength.includes('弱') ? '弱' : '中';
    const NUMV = { 弱: 0, 中: 1, 强: 2 };
    const agreeLv = methodA === methodB ? 1 : Math.abs(NUMV[methodA] - NUMV[methodB]) === 1 ? 0.75 : 0.5;
    li.push({ label: '明旺衰双法之理', detail: `三票法（得令${deLing ? '✓' : '✗'}·得地${deDi ? '✓' : '✗'}·得势同党${tongDang}）判「${methodA}」，五行计数法判「${methodB}」——${agreeLv === 1 ? '两法互证，旺衰可信度增。' : agreeLv >= 0.75 ? '两法方向相近，旺衰以多证据合参。' : '两法有出入，旺衰取保守判断。'}` });

    // —— 断占 ——
    pushRef(refs, '《滴天髓》', '命理典籍');
    pushRef(refs, '《三命通会》', '命理典籍');
    const caseRef = (DB.cases || []).filter(c => c.type === 'bazi').slice(0, 4);
    caseRef.forEach(c => pushRef(refs, c.title || '古籍命造', c.source));
    const conclusion =
      `日主 ${r.dayMaster}（${dmWx}），命局 ${r.strength}。五行${wxPairs}。` +
      `喜用 ${r.preferWX.join('、')}。起运 ${dy.startYears} 岁，人生起伏最佳在 ${best} 大运，` +
      `宜顺势用喜、忌强出头。此为民俗文化演示，非科学论断。`;
    const plan = [
      `顺势：多用喜用五行之物（${r.preferWX.join('、')}）`,
      `知运：留意 ${best} 大运为发力期，${worst} 大运宜守`,
      `修心：命由天定，运在人为，《太上感应篇》云「祸福无门，惟人自召」`,
    ];

    const factors = {
      cov: sat(caseRef.length + 1, 0.3),
      chain: 0.5 + 0.15 * ((chong || he) ? 1 : 0) + 0.15 * (shishenArr.length >= 2 ? 1 : 0) + 0.2 * (agreeLv === 1 ? 1 : 0),
      cons: agreeLv,
      spec: 0.75,
    };
    return wrap('bazi', '算命 · 八字', xiang, shu, li, conclusion, factors, refs, plan, { bazi: r, daYun: dy });
  }

  // ============================================================
  // ② 看相（面相）推理
  // ============================================================
  function reasonKanxiang(inputs) {
    const { parts } = inputs; // parts: ['额','眼'] 等选中的部位，或单条 feature
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    const features = (DB.face || []).filter(f => !parts || parts.length === 0 || parts.includes(f.part));
    const picked = parts && parts.length ? features : features.slice(0, 6);

    const xiang = picked.map(f => ({ label: `取「${f.part}」之象`, detail: `${f.feature}（五行属 ${f.wuxing}）` }));
    const shu = picked.map(f => ({ label: `${f.part}·五行之数`, detail: `${f.wuxing} 入相学五位（形、神、骨、气、色）之一` }));
    const li = picked.map(f => {
      return {
        label: `明「${f.part}」之理`,
        detail: `相学以五行配五德：${f.wuxing}主${wxDeed(f.wuxing)}。${f.feature} → ${f.meaning}`,
      };
    });
    pushRef(refs, '《麻衣神相》', '相学典籍');
    pushRef(refs, '《柳庄相法》', '相学典籍');
    const conclusion = picked.length
      ? `所选面相特征：${picked.map(f => f.feature).join('；')}。相由心生，形神兼备者为上，修心可改气色。`
      : '未选取具体部位，已列出全部相学特征供研习。';
    const plan = ['相不独论：须结合形、神、骨、气、色综合判断', '相由心生：修心养性为上', '自拍识别为形态辅助，精准相法尚待气色神态'];
    const factors = { cov: sat(picked.length, 0.3), chain: picked.length >= 4 ? 0.8 : 0.5, cons: 0.6, spec: 0.7 };
    return wrap('kanxiang', '看相 · 面相', xiang, shu, li, conclusion, factors, refs, plan, { features: picked });
  }
  function wxDeed(w) {
    return { 木: '仁（主生长、温和）', 火: '礼（主礼仪、明察）', 土: '信（主诚信、厚重）', 金: '义（主刚决、肃杀）', 水: '智（主聪慧、流动）' }[w] || '';
  }

  // ============================================================
  // ③ 风水（布局问答）推理
  // ============================================================
  function reasonFengshui(inputs) {
    const { tags, desc, dirs, year, sex } = inputs;
    const refs = []; const _seen = new Set(); refs._seen = _seen;

    // —— 取象：把描述解析为煞象 ——
    const xiang = [];
    const shaList = [];
    const kw = ['电梯', '楼梯', '横梁', '镜子', '缺角', '天斩', '路冲', '厨房', '厕所', '卫生间', '床', '门', '财位', '中宫', '窗', '灶'];
    (tags || []).forEach(t => { xiang.push({ label: '取煞象', detail: `情形标签：${t}` }); shaList.push(t); });
    (desc || '').split(/[，。、；;]/).forEach(seg => {
      kw.forEach(k => { if (seg.includes(k)) { xiang.push({ label: '取煞象', detail: `描述「${seg.trim()}」含 ${k}` }); shaList.push(k); } });
    });
    Object.entries(dirs || {}).forEach(([k, v]) => { if (v && v !== '不知') { xiang.push({ label: '取方位之象', detail: `${k} 在 ${v}` }); shaList.push(k); } });
    shaList.length || xiang.push({ label: '取象', detail: '未见明显冲煞之象' });

    // —— 演数：命卦 + 方位 ——
    let mg = null;
    if (year && sex) { mg = minggua(year, sex); }
    const shu = [];
    let hits = matchFeng(shaList);
    shu.push({ label: '规则命中数', detail: `古籍风水规则命中 ${hits.length} 条（按关键词/方位/情形匹配）` });
    if (mg) {
      shu.push({ label: '命卦之数', detail: `${mg.gua}卦 → ${mg.east ? '东四命' : '西四命'}（八宅理气）` });
      // 命向与方位冲合
      const conflict = judgeDirection(mg, dirs);
      if (conflict) shu.push({ label: '命向冲合', detail: conflict });
    }

    // —— 明理：煞象 vs 命向/五行 ——
    const li = hits.map(h => ({
      label: `明「${h.rule}」之理`,
      detail: `【${h.school}】${h.rule}。五行上${h.wuxing ? `属 ${h.wuxing}，` : ''}宜以相生制化化解${h.fix ? '：' + h.fix : ''}。`,
    }));
    if (!li.length) li.push({ label: '明理气', detail: '未见明确冲煞，整体布局尚可；以「藏风聚气、天人合一」为常理。' });

    // —— 断占 ——
    pushRef(refs, '《阳宅十书》', '风水典籍');
    pushRef(refs, '《八宅明镜》', '风水典籍');
    pushRef(refs, '《沈氏玄空学》', '风水典籍');
    const conclusion = hits.length
      ? `据描述共识别 ${uniq(shaList).length} 类征象，命中 ${hits.length} 条古籍风水规则。核心问题：${hits.slice(0, 3).map(h => h.rule).join('；')}。`
      : '布局未见明显冲煞，整体平顺；仍宜保持明堂开阔、常净宅心。';
    const plan = hits.filter(h => h.fix).map(h => `【${h.rule}】化解：${h.fix}`);
    plan.push('风水重在「藏风聚气、天人合一」，亦须科学居住、身心健康');
    const factors = {
      cov: sat(hits.length + (mg ? 1 : 0), 0.25),
      chain: 0.4 + 0.3 * (hits.length ? 1 : 0) + 0.3 * (mg ? 1 : 0),
      cons: mg && hits.length ? 1 : 0.7,
      spec: Math.min(1, 0.5 + 0.1 * uniq(shaList).length),
    };
    return wrap('fengshui', '风水 · 布局', xiang, shu, li, conclusion, factors, refs, plan, { hits });
  }
  function matchFeng(shaList) {
    const hits = []; const seen = new Set();
    const list = shaList.map(s => s.replace('镜子对床/门', '镜子'));
    (DB.fengshui || []).forEach(r => {
      const hit = list.some(k => r.rule.includes(k));
      if (hit && !seen.has(r.rule)) { seen.add(r.rule); hits.push(r); }
    });
    return hits;
  }
  function minggua(year, gender) {
    const lastTwo = ((year % 100) + 100) % 100;
    let num = gender === '男' ? (100 - lastTwo) % 9 : (lastTwo - 4) % 9;
    num = ((num % 9) + 9) % 9; if (num === 0) num = 9;
    if (num === 5) num = gender === '男' ? 8 : 2;
    const map = { 1: '坎', 2: '坤', 3: '震', 4: '巽', 6: '乾', 7: '兑', 8: '艮', 9: '离' };
    return { gua: map[num], east: ['坎', '震', '巽', '离'].includes(map[num]) };
  }
  function judgeDirection(mg, dirs) {
    const eastDirs = ['坐北朝南', '坐南朝北', '坐东朝西', '坐西朝东'];
    const d = dirs && dirs['大门'];
    if (!d || d === '不知') return '';
    const isEastDir = eastDirs.includes(d);
    if (mg.east && isEastDir) return `${d} 属东四向，与东四命相合，吉。`;
    if (!mg.east && !isEastDir) return `${d} 属西四向，与西四命相合，吉。`;
    return `${d} 与 ${mg.east ? '东四' : '西四'}命向不合，宜调门向或加屏风化解。`;
  }

  // ============================================================
  // ④ 取字（取名）推理
  // ============================================================
  function reasonQuzi(inputs) {
    const { surname, sex, y, mo, d, h, mi } = inputs;
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    const r = Bazi.calc(y, mo, d, h, mi);
    const dmWx = r.dayMasterWX;

    const xiang = [
      { label: '取姓象', detail: `姓氏「${surname || '（空）'}」` },
      { label: '取命象', detail: `日主 ${r.dayMaster}（${dmWx}），${r.strength}` },
    ];
    const shu = [
      { label: '喜用五行之数', detail: `日主喜用：${r.preferWX.join('、')}` },
      { label: '候选字数', detail: `《诗经》《楚辞》等取字库 ${DB.name ? DB.name.length : 0} 字` },
    ];
    let pool = (DB.name || []).filter(n => r.preferWX.includes(n.wuxing) && (n.gender === '0' || n.gender === sex));
    if (pool.length < 4) pool = (DB.name || []).filter(n => (n.gender === '0' || n.gender === sex));
    const li = pool.slice(0, 6).map(n => ({
      label: `明「${n.zi}」之理`,
      detail: `${n.zi} 属 ${n.wuxing}，${wxLike(r.preferWX, n.wuxing) === '喜' ? '正合日主喜用' : '为日主所忌'}；出自《${n.source}》「${n.phrase}」，${n.meaning}`,
    }));
    pushRef(refs, '《诗经》', '取字典籍');
    pushRef(refs, '《楚辞》', '取字典籍');
    const items = pool.slice(0, 12).map(n => ({
      zi: surname ? surname + n.zi : n.zi, wuxing: n.wuxing, pinyin: n.pinyin,
      source: n.source, phrase: n.phrase, meaning: n.meaning,
    }));
    const conclusion = `据八字日主 ${r.dayMaster}（${dmWx}），喜用 ${r.preferWX.join('、')}，从经典筛得 ${items.length} 个契合之字，取字当兼顾三才寓意与音形。`;
    const plan = ['取字以喜用五行为纲，兼顾出处与寓意', '双名可参三才五格', '仅供起名灵感，正式命名请结合族谱与音律'];
    const srcN = new Set(pool.slice(0, 12).map(n => n.source)).size;
    const fitRatio = Math.min(1, pool.filter(n => r.preferWX.includes(n.wuxing)).length / Math.max(1, Math.min(pool.length, 12)));
    const factors = { cov: sat(items.length + srcN, 0.25), chain: 0.4 + 0.3 * (srcN ? 1 : 0) + 0.3 * (r.preferWX.length ? 1 : 0), cons: fitRatio >= 0.7 ? 1 : 0.6, spec: 0.5 + 0.5 * fitRatio };
    return wrap('quzi', '取字 · 取名', xiang, shu, li, conclusion, factors, refs, plan, { items, preferWX: r.preferWX });
  }

  // ============================================================
  // ⑤ 解梦（结合八字）推理
  // ============================================================
  function reasonDream(inputs) {
    const { kw, myBazi } = inputs; // myBazi: {dayMaster, dayMasterWX, preferWX}
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    const hits = (DB.dream || []).filter(x => x.keyword.includes(kw) || kw.includes(x.keyword));
    const dwx = dreamWx(kw);

    // —— 取象 ——
    const xiang = [{ label: '取梦象', detail: `梦境关键词「${kw}」→ 五行属 ${dwx || '（需合脏腑气化推断）'}` }];
    if (hits.length) xiang.push({ label: '取古籍断语之象', detail: `命中 ${hits.length} 条周公解梦条目` });
    else xiang.push({ label: '取气化之象', detail: '未入典，按《黄帝内经》五脏气化推断' });

    // —— 演数 ——
    const shu = [];
    if (myBazi) shu.push({ label: '命局喜忌之数', detail: `日主 ${myBazi.dayMaster}（${myBazi.dayMasterWX}），喜用 ${myBazi.preferWX.join('、')}` });
    if (dwx) shu.push({ label: '梦象五行之数', detail: `${dwx}（梦象五行计数）` });

    // —— 明理：梦象五行 vs 日主喜忌 生克推断 ——
    const li = [];
    if (dwx && myBazi) {
      const rel = wuxingRelation(dwx, myBazi.dayMasterWX);
      const like = wxLike(myBazi.preferWX, dwx);
      li.push({ label: '梦象·日主生克', detail: `梦象 ${dwx} 与日主 ${myBazi.dayMasterWX}：${rel.text}。梦象五行对日主为「${like}」。` });
      li.push({ label: '合参断语', detail: like === '喜'
        ? '梦象为喜神入梦，主吉上加吉，可作身心顺遂之兆。'
        : like === '忌'
          ? '梦象为忌神入梦，主宜谨慎防患，可作身心提醒。'
          : '梦象与日主无显著生克，平象，依典籍断语为主。' });
    }
    if (!hits.length) {
      li.push({ label: '气化之理', detail: '《黄帝内经》：阴气盛则梦大水恐惧，阳气盛则梦大火燔灼；肝盛梦怒、肺盛梦泣、心盛梦笑、肾盛梦腰脊解。梦多反映气血脏腑之偏。' });
    } else {
      hits.slice(0, 3).forEach(x => li.push({ label: `明「${x.keyword}」之理`, detail: `【${x.jixiong}】${x.interpretation.slice(0, 60)}…` }));
    }

    // —— 断占 ——
    pushRef(refs, '《周公解梦》', '解梦典籍');
    pushRef(refs, '《黄帝内经》', '中医典籍');
    if (hits.length) hits.slice(0, 3).forEach(x => pushRef(refs, x.keyword, x.source));
    let conclusion;
    const like0 = (dwx && myBazi) ? wxLike(myBazi.preferWX, dwx) : '';
    const tone0 = like0 === '喜' ? '吉' : like0 === '忌' ? '凶' : '平';
    const opening = pickPhrase(TONE_OPENING[tone0], kw);
    if (hits.length) {
      conclusion = opening + '\n' + hits.map(x => `【${x.keyword}·${x.jixiong}】${x.interpretation}`).join('\n');
      if (dwx && myBazi) conclusion += `\n（命理维度：梦象属「${dwx}」，于你日主为「${like0}」。）`;
    } else {
      conclusion = opening + '\n《黄帝内经》云：梦多反映气血与脏腑之偏。此梦境未入周公之典，可留意身心调养，结合日主喜忌自省。';
    }
    const plan = ['梦为身心之镜，重调节息养心', '结合日主喜忌作身心提醒，不妄断吉凶', '反复噩梦者宜就医排查'];
    const exactHits = hits.filter(x => x.keyword === kw).length;
    const srcN = new Set(hits.map(x => x.source).filter(Boolean)).size;
    const spec = !hits.length ? 0.25 : exactHits === hits.length ? 1 : exactHits > 0 ? 0.7 : 0.45;
    const factors = {
      cov: sat(hits.length + srcN + (myBazi ? 1 : 0) + (dwx ? 1 : 0), 0.22),
      chain: 0.4 + 0.3 * (hits.length ? 1 : 0) + 0.3 * (dwx ? 1 : 0),
      cons: hits.length && myBazi ? 1 : (hits.length || myBazi) ? 0.7 : 0.5,
      spec,
    };
    return wrap('dream', '解梦 · 合八字', xiang, shu, li, conclusion, factors, refs, plan, { hits, dwx });
  }
  const DREAM_WX = { 水: '水', 火: '火', 金银: '金', 钱: '金', 财: '金', 木: '木', 树: '木', 花: '木', 土: '土', 地: '土', 山: '土', 龙: '土', 蛇: '火', 血: '火' };
  function dreamWx(k) { for (const key in DREAM_WX) if (k.includes(key)) return DREAM_WX[key]; return ''; }

  // ============================================================
  // ⑥ 消灾（问题诊断 · 化太岁）推理
  // ============================================================
  const PROBLEM_MAP = { 事业: ['心性', '风水'], 财运: ['风水', '法器'], 健康: ['心性', '法器'], 感情: ['心性', '风水'], 人际: ['心性', '仪式'], 官非: ['法器', '仪式'], 出行: ['仪式', '风水'], 学业: ['心性', '风水'] };
  function reasonXiaoji(inputs) {
    const { type, desc, by } = inputs;
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    const sx = by ? shengxiaoOf(+by) : '';
    const flow = (DB.taisui || []).find(t => t.ganzhi === '丙午');
    const chong = flow ? (flow.chong || '').split(/[,、]/).map(s => s.trim()) : [];
    const fan = sx && chong.includes(sx);

    // —— 取象 ——
    const xiang = [{ label: '取问题之象', detail: `问题类型「${type}」：${desc || '（未描述）'}` }];
    if (by) xiang.push({ label: '取太岁之象', detail: `生肖 ${sx}，2026 丙午（马）年${fan ? '犯太岁' : '不犯太岁'}` });
    const cats = PROBLEM_MAP[type] || ['心性'];
    xiang.push({ label: '取化解类别之象', detail: `按「问题→化解」映射：${cats.join('、')} 类` });

    // —— 演数 ——
    const shu = [
      { label: '冲犯之数', detail: fan ? `生肖 ${sx} 与丙午太岁相冲（${chong.join('/')}）` : '无冲犯' },
      { label: '化解类别数', detail: `${cats.length} 类（${cats.join('、')}）` },
    ];

    // —— 明理 ——
    const li = [];
    cats.forEach(t => {
      const rs = (DB.remedy || []).filter(r => r.type === t);
      if (rs.length) li.push({ label: `明「${t}」之理`, detail: `${t}类化解法 ${rs.length} 种，如「${rs[0].title}」：${rs[0].desc.slice(0, 40)}…` });
    });
    if (fan) li.push({ label: '太岁叠加之理', detail: `犯太岁之年宜低调谨慎，解法须叠加「安太岁」为宜，以安岁君。` });

    // —— 断占 ——
    pushRef(refs, '《太上感应篇》', '劝善典籍');
    pushRef(refs, '《协纪辨方书》', '择吉典籍');
    const plan = [];
    cats.forEach(t => (DB.remedy || []).filter(r => r.type === t).forEach(r => plan.push(`【${t}】${r.title}：${r.desc}`)));
    if (fan) plan.unshift(`安太岁：生肖 ${sx} 2026 丙午年犯太岁，宜拜太岁、低调守成`);
    plan.push('以上为民俗文化参考，非科学论断；现实问题请优先寻求专业与科学帮助');
    const toneX = fan ? '凶' : '平';
    const conclusion = pickPhrase(TONE_OPENING[toneX], (type || '') + (desc || '')) +
      `针对「${type}」问题，从资料库推得 ${cats.length} 类化解方向${fan ? `，并叠加「安太岁」（生肖 ${sx} 犯丙午太岁）` : ''}。民俗以「积善、谨言、守常」为本。`;
    const remedyN = cats.reduce((s, t) => s + (DB.remedy || []).filter(r2 => r2.type === t).length, 0);
    const factors = { cov: sat(remedyN + (fan ? 1 : 0), 0.3), chain: 0.4 + 0.3 * (remedyN ? 1 : 0) + 0.3 * (fan ? 1 : 0.2), cons: by ? 1 : 0.7, spec: 0.8 };
    return wrap('xiaoji', '消灾 · 问题诊断', xiang, shu, li, conclusion, factors, refs, plan, { fan, sx, cats });
  }

  // ============================================================
  // ⑦ 合盘（双人八字五行互补）推理
  // ============================================================
  function reasonHepan(inputs) {
    const { a, b, labelA, labelB } = inputs; // a/b: {y,mo,d,h}
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    const la = labelA || '甲造', lb = labelB || '乙造';
    const ra = Bazi.calc(a.y, a.mo, a.d, a.h, 0);
    const rb = Bazi.calc(b.y, b.mo, b.d, b.h, 0);

    const xiang = [
      { label: '取两造之象', detail: `${la} 日柱 ${ra.dayPillar}（日主 ${ra.dayMaster}·${ra.dayMasterWX}）、${lb} 日柱 ${rb.dayPillar}（日主 ${rb.dayMaster}·${rb.dayMasterWX}）` },
      { label: '取强弱之象', detail: `${la} ${ra.strength}，${lb} ${rb.strength}` },
    ];
    const rel = wuxingRelation(ra.dayMasterWX, rb.dayMasterWX);
    const lackA = WX.filter(w => ra.wuxing[w] === 0);
    const lackB = WX.filter(w => rb.wuxing[w] === 0);
    const giveA = lackA.filter(w => rb.wuxing[w] > 0); // 乙造可补甲造所缺
    const giveB = lackB.filter(w => ra.wuxing[w] > 0);
    const shu = [
      { label: '日主生克之数', detail: rel.text },
      { label: '五行互补之数', detail: `${la}缺${lackA.join('、') || '无'}，${lb}可补：${giveA.join('、') || '无'}；${lb}缺${lackB.join('、') || '无'}，${la}可补：${giveB.join('、') || '无'}` },
      { label: '喜用之数', detail: `${la}喜用 ${ra.preferWX.join('、')}；${lb}喜用 ${rb.preferWX.join('、')}` },
    ];
    const li = [];
    li.push({ label: '明日主生克之理', detail:
      rel.kind === '生' ? '两造日主相生，气场相济，民俗谓主彼此滋养、相处顺遂。'
      : rel.kind === '克' ? '两造日主相克，气场相激，民俗谓主磨合中成长，须多沟通、少硬碰。'
      : '两造日主比和，同气相求，民俗谓主志趣相近，亦须防同好相争。' });
    li.push({ label: '明互补之理', detail: (giveA.length || giveB.length)
      ? `五行互补：${giveA.length ? `${lb}可补${la}之${giveA.join('、')}` : ''}${(giveA.length && giveB.length) ? '；' : ''}${giveB.length ? `${la}可补${lb}之${giveB.join('、')}` : ''}。所缺得补，取长补短。`
      : '两造五行均自足，无显著互补，宜以共同目标相维系。' });
    li.push({ label: '明知命之理', detail: '各人喜用各随其命，相处不以五行论高下，重在知命而不泥命。' });
    pushRef(refs, '《三命通会》', '命理典籍');
    pushRef(refs, '《滴天髓》', '命理典籍');
    const conclusion =
      `${la}（${ra.dayMaster}·${ra.dayMasterWX}，${ra.strength}）与${lb}（${rb.dayMaster}·${rb.dayMasterWX}，${rb.strength}）：` +
      `日主${rel.text}。${(giveA.length || giveB.length) ? '五行存在互补，可取长补短。' : '五行各自自足。'}` +
      `合盘属民俗文化参考，关系长久重在坦诚经营，非科学论断。`;
    const plan = [
      '相处：知彼之五行所偏，体谅其性情之短',
      '沟通：相克者多商量，相生者勿相赖',
      '共同：合盘仅供民俗参考，感情重在经营',
    ];
    const factors = { cov: sat(2 + giveA.length + giveB.length, 0.3), chain: 0.5 + 0.25 * (rel.kind !== '无关' ? 1 : 0) + 0.25 * ((giveA.length || giveB.length) ? 1 : 0), cons: 1, spec: 0.85 };
    return wrap('hepan', '合盘 · 五行互补', xiang, shu, li, conclusion, factors, refs, plan, { rel, giveA, giveB });
  }

  // ============================================================
  // ⑧ 六爻问卦（体用生克简化）推理
  // ============================================================
  function reasonLiuyao(inputs) {
    const { question, ben, changed, changingLines, najia } = inputs; // ben/changed: DB.gua 行；najia: js/najia.js 排盘
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    if (!ben || !ben.name) throw new Error('缺少本卦');
    const lines = Array.isArray(changingLines) ? changingLines : [];
    const guayaoOf = (seq, no) => (DB.guayao || []).find(y => y.gua_seq === seq && y.line_no === no) || null;
    const xiang = [
      { label: '取本卦之象', detail: `本卦 ${ben.name}（上${ben.upper}下${ben.lower}，五行属${ben.wuxing}）${lines.length ? `，动爻在第 ${lines.join('、')} 爻` : '，六爻安静'}` },
    ];
    if (changed && changed.name) xiang.push({ label: '取变卦之象', detail: `变卦 ${changed.name}（上${changed.upper}下${changed.lower}，五行属${changed.wuxing}）` });
    // 体用简化：动爻在上卦取上卦为用，在下卦取下卦为用；六爻安静取下卦（内卦主自身之事）
    const upperMoving = lines.some((n) => n >= 4);
    const yongWx = lines.length === 0 ? ben.lower : (upperMoving ? ben.upper : ben.lower);
    const rel = wuxingRelation(ben.wuxing, yongWx);
    const shu = [
      { label: '卦序之数', detail: `${ben.name}为第 ${ben.seq} 卦${changed && changed.name ? `，变卦 ${changed.name} 为第 ${changed.seq} 卦` : ''}` },
      { label: '体用五行之数', detail: `体（卦宫）属${ben.wuxing}，用（动）卦属${yongWx}，${rel.text}` },
      { label: '变爻之数', detail: `${lines.length} 个动爻` },
    ];
    const li = [
      { label: '明体用生克之理（梅花体用）', detail:
        rel.kind === '比和' ? '体用比和，事体相近，民俗谓谋为可成，然须防执一。'
        : rel.kind === '生' ? '体生用，气之外泄，民俗谓主费力费神，宜稳不宜急。'
        : rel.kind === '克' ? '体克用，事为我制，民俗谓主可为可成，宜乘势而不过。'
        : '用生体，气之来助，民俗谓主得外助，宜顺势而为。' },
      { label: '明卦德之理', detail: `${ben.name}卦：${ben.nature || '象义未详'}${changed && changed.name ? `。变为${changed.name}：${changed.nature || '象义未详'}。` : ''}` },
    ];
    // 朱熹变爻法则（《易学启蒙》）：按动爻数定占断依据，引用《周易》原文
    const n = lines.length;
    const yaoTxt = (seq, no) => { const y = guayaoOf(seq, no); return y ? `${y.position}：${y.text}` : ''; };
    let duanRule = '', duanText = '';
    if (n === 0) { duanRule = '六爻安静，以本卦卦辞占'; duanText = ben.guaci || ''; }
    else if (n === 1) { duanRule = `一爻变，以本卦动爻（第 ${lines[0]} 爻）爻辞占`; duanText = yaoTxt(ben.seq, lines[0]); }
    else if (n === 2) { duanRule = '两爻变，以本卦二动爻爻辞占，以上爻为主'; duanText = lines.slice().sort((a, b) => b - a).map(no => yaoTxt(ben.seq, no)).join(' ／ '); }
    else if (n === 3) { duanRule = '三爻变，以本卦及变卦卦辞合占，本卦为贞、变卦为悔'; duanText = `本卦：${ben.guaci || ''} ／ 变卦：${(changed && changed.guaci) || ''}`; }
    else if (n === 4 && changed) { const rest = [1,2,3,4,5,6].filter(no => !lines.includes(no)).sort((a, b) => a - b); duanRule = '四爻变，以变卦二不动爻爻辞占，以下爻为主'; duanText = rest.map(no => yaoTxt(changed.seq, no)).join(' ／ '); }
    else if (n === 5 && changed) { const rest = [1,2,3,4,5,6].filter(no => !lines.includes(no)); duanRule = '五爻变，以变卦不动爻爻辞占'; duanText = yaoTxt(changed.seq, rest[0]); }
    else { duanRule = '六爻皆变，' + ((ben.name === '乾' || ben.name === '坤') ? '乾坤占用九用六' : '以变卦卦辞占'); duanText = (ben.name === '乾' || ben.name === '坤') ? (yaoTxt(ben.seq, 7) || '') : ((changed && changed.guaci) || ''); }
    li.push({ label: '明占变之理（朱子变爻法则·易学启蒙）', detail: `${duanRule}。占断原文：${duanText || '（数据未收录）'}` });
    if (najia) {
      li.push({ label: '明纳甲世应之理（京房六爻）', detail: `本卦属${najia.palace}宫（${najia.palaceWx}），${najia.role}，世在第 ${najia.shi} 爻、应在第 ${najia.ying} 爻；六亲以本宫五行为「我」。` });
      pushRef(refs, '《增删卜易》', '六爻纳甲');
    }
    pushRef(refs, '《周易》', '卦辞爻辞原文');
    pushRef(refs, '《易学启蒙》', '朱子变爻法则');
    pushRef(refs, '《梅花易数》', '体用生克');
    const hasChanged = !!(changed && changed.name);
    const conclusion =
      `摇得${ben.name}卦${hasChanged ? `之${changed.name}` : '（六爻安静）'}。${duanRule}。` +
      `${duanText ? `占断原文：${duanText}。` : ''}` +
      `所问「${question || '（未述）'}」依卦辞爻辞与体用推之，属民俗文化参考；非科学论断。`;
    const plan = [
      '记录所占之事与卦象，事后再对照验证，是研习周易的正途',
      '卦为参考，行事仍以现实条件与专业意见为准',
    ];
    const factors = { cov: sat(1 + (hasChanged ? 1 : 0), 0.3), chain: 0.34 + 0.33 * (hasChanged ? 1 : 0) + 0.33 * (lines.length ? 1 : 0), cons: 0.6, spec: 0.8 };
    return wrap('liuyao', '六爻 · 问卦', xiang, shu, li, conclusion, factors, refs, plan, { ben, changed, lines, najia: najia || null });
  }

  // ============================================================
  // ⑨ 十六型气质（荣格类型倾向）推理
  // ============================================================
  function reasonMbti(inputs) {
    const { answers, form } = inputs;
    const refs = []; const _seen = new Set(); refs._seen = _seen;
    if (!Mbti) throw new Error('气质题库未加载（需 Reasoner.init 传入 Mbti）');
    if (form) {
      const okForm = Array.isArray(form.items) && form.items.length &&
        form.items.every(q => q && Mbti.DIMS.includes(q.dim) && (q.p === 1 || q.p === -1));
      if (!okForm) throw new Error('form 非法（items 须含 dim/p）');
    }
    const s = Mbti.score(answers || [], form);
    const t = s.type || { code: s.code, name: '未知型', tag: '', summary: '', growth: '' };
    const pctTxt = (d) => Math.round(((s.dims[d].score + 1) / 2) * 100) + '%';
    const unclear = s.clarity < 0.1; // 骑墙作答：极性近 0，类型码仅供参考
    const xiang = [
      { label: '取作答之象', detail: `完成 ${s.answered} 题（${form ? '随机平行卷' : '经典卷'}），四维倾向 ${s.code}，作答极性 ${Math.round(s.clarity * 100)}%` },
      { label: '取类型之象', detail: `${s.code} · ${t.name} —— ${t.tag}` },
    ];
    const shu = [
      { label: '四维得分之数', detail: `E/I ${pctTxt('EI')} · S/N ${pctTxt('SN')} · T/F ${pctTxt('TF')} · J/P ${pctTxt('JP')}（偏前字为 E/S/T/J，偏后字为 I/N/F/P）` },
      { label: '信度之数', detail: `四维作答一致性 α 均值 ${s.alphaMean.toFixed(2)}——此处参考度是真信度指标，非常模对照` },
    ];
    const li = [];
    Mbti.DIMS.slice().sort((a, b) => s.dims[b].strength - s.dims[a].strength).slice(0, 2).forEach(d => {
      const info = Mbti.DIM_INFO[d];
      const strong = s.dims[d].score >= 0 ? info.pos : info.neg;
      li.push({ label: `明「${d}」之理`, detail: `${info.desc}你的作答倾向：${strong}（强度 ${Math.round(s.dims[d].strength * 100)}%）。` });
    });
    li.push({ label: '明类型之理', detail: `${s.code}（${t.name}）＝${s.code.split('').join('·')}。类型描述的是偏好而非能力，每个人都是连续谱上的一点。` });
    pushRef(refs, '《心理类型》', '荣格（公有领域）');
    pushRef(refs, '自编趣味量表', '本站原创题库（无常模）');
    const conclusion =
      (unclear ? '你的作答倾向不明显，四个维度都比较中性——以下类型码仅供参考，建议过段时间换个状态再测一次。\n' : '') +
      `${s.code} · ${t.name}（${t.tag}）。${t.summary}\n（参考度为作答一致性与极性的合成，重测可能变化，非科学诊断。）`;
    const plan = [
      t.growth,
      '类型是偏好不是牢笼——用它描述自己，而不是定义自己',
      '仅供自我认知与研习参考，不得用于选拔、招聘、婚配等评判用途',
    ];
    const factors = {
      cov: s.answered / Mbti.QUESTIONS.length,
      chain: 0.95,
      cons: s.alphaMean,
      spec: Math.min(1, s.clarity * 1.25),
    };
    return wrap('mbti', '十六型气质 · 类型倾向', xiang, shu, li, conclusion, factors, refs, plan,
      { code: s.code, dims: s.dims, alphaMean: s.alphaMean, clarity: s.clarity });
  }

  // ============================================================
  // 包装：四阶 → 统一结果
  // ============================================================
  function wrap(modal, title, xiang, shu, li, conclusion, factors, refs, plan, meta) {
    const trace = [
      { stage: '取象', icon: '☯', steps: xiang },
      { stage: '演数', icon: '⚄', steps: shu },
      { stage: '明理', icon: '☲', steps: li },
      { stage: '断占', icon: '⚋', steps: [{ label: '综合结论', detail: conclusion }] },
    ];
    const outRefs = Array.isArray(refs) ? refs : [];
    const f = (factors && typeof factors === 'object' && 'cov' in factors)
      ? factors : { cov: 0.4, chain: 0.4, cons: 0.6, spec: 0.6 };
    const conf = synthesize(f);
    return {
      modal, title, trace, conclusion, confidence: +conf.toFixed(2), factors: f,
      refs: outRefs, plan: plan || [], meta: meta || {},
      verified: true,
    };
  }

  // ---------------- 分派 ----------------
  const REASONERS = { bazi: reasonBazi, kanxiang: reasonKanxiang, fengshui: reasonFengshui, quzi: reasonQuzi, dream: reasonDream, xiaoji: reasonXiaoji, hepan: reasonHepan, liuyao: reasonLiuyao, mbti: reasonMbti };
  API.synthesize = synthesize;
  API.run = function (modal, inputs) {
    const fn = REASONERS[modal];
    if (!fn) throw new Error('未知推理模块: ' + modal);
    if (!DB || !Bazi) throw new Error('推理引擎未初始化（请先 Reasoner.init({DB, Bazi})）');
    return fn(inputs || {});
  };
  API.REASONERS = REASONERS;

  // ---------------- 导出 ----------------
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.Reasoner = API;
})(typeof window !== 'undefined' ? window : globalThis);
