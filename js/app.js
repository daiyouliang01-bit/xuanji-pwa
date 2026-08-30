/* ============================================================
 * app.js — 玄机小程序前端逻辑（6 大模块增强版）
 * 依赖：data.js (window.DB)、bazi.js (window.Bazi)
 * 功能：算命(人生起伏图)/看相(自拍识别)/风水(布局问答)/取字/解梦(合八字)/消灾(问题诊断)
 * ========================================================== */
(function () {
  'use strict';
  const DB = window.DB, Bazi = window.Bazi;
  const $ = (s) => document.querySelector(s);
  const content = $('#content');
  const WX_COLOR = {木:'var(--wood)',火:'var(--fire)',土:'var(--earth)',金:'var(--metal)',水:'var(--water)'};
  const WX_ORDER = ['木','火','土','金','水'];

  // 跨模块共享：用户已保存的八字（localStorage 持久化，仅存本机，不上传）
  const App = { myBazi: null };
  const MZ_KEY = 'xuanxue.myBazi';
  try {
    const saved = JSON.parse(localStorage.getItem(MZ_KEY) || 'null');
    if (saved && saved.r && saved.r.dayPillar) App.myBazi = saved;
  } catch (e) { /* 本地数据损坏时忽略 */ }
  function saveMyBazi(data) {
    App.myBazi = data;
    try { localStorage.setItem(MZ_KEY, JSON.stringify(data)); } catch (e) { /* 隐私模式等场景忽略 */ }
  }
  function clearMyBazi() {
    App.myBazi = null;
    try { localStorage.removeItem(MZ_KEY); } catch (e) { /* 同上 */ }
  }

  // 初始化「象数理占」推理范式引擎
  if (window.Reasoner) Reasoner.init({ DB, Bazi, Mbti: window.Mbti });

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ===================== 推理结果弹窗 · 推算特效 =====================
   * 流程：点击求解 → 太极旋转"正在推演"特效 → 结论浮现 → 四阶推理链逐个滑入
   * ================================================================= */
  let _rm = null;
  function ensureModal() {
    if (_rm) return _rm;
    const root = document.getElementById('reason-modal-root');
    if (!root) return null;
    root.innerHTML = `
      <div class="rm-mask">
        <div class="rm-card" role="dialog" aria-modal="true">
          <div class="rm-head">
            <div class="rm-title"><span class="rm-ic">☯</span><span id="rm-title">象数理占 · 推理链</span></div>
            <button class="rm-x" data-close="1" aria-label="关闭">×</button>
          </div>
          <div class="rm-body" id="rm-body"></div>
          <div class="rm-foot"><button class="btn ghost" data-close="1">知道了</button></div>
        </div>
      </div>`;
    _rm = { root, mask: root.querySelector('.rm-mask'),
      title: root.querySelector('#rm-title'), body: root.querySelector('#rm-body'), timer: null };
    root.querySelectorAll('[data-close]').forEach((b) => { b.onclick = closeModal; });
    return _rm;
  }
  function closeModal() {
    const m = _rm;
    if (!m || !m.mask.classList.contains('show')) return;
    clearTimeout(m.timer);
    m.mask.classList.remove('show');
    m.mask.classList.add('closing');
    document.body.style.overflow = '';
    setTimeout(() => { m.mask.classList.remove('closing'); m.body.innerHTML = ''; }, 220);
  }
  document.addEventListener('click', (e) => { if (_rm && e.target === _rm.mask) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  // 构建弹窗内容：结论 + 参考度（多因子分项）+ 四阶推理链 + 溯源 + 化解方案
  const FACTOR_LABEL = { cov: '语料', chain: '推理链', cons: '一致性', spec: '特异性' };
  function buildReasonHTML(res) {
    let conf = Number(res.confidence) || 0;
    if (conf > 1) conf = conf / 100;
    const pct = Math.round(Math.max(0, Math.min(1, conf)) * 100);
    const factorChips = res.factors
      ? `<div class="rm-factors">${Object.keys(FACTOR_LABEL).map(k => `<span class="tag">${FACTOR_LABEL[k]} ${Math.round((res.factors[k] || 0) * 100)}%</span>`).join('')}</div>`
      : '';
    const stages = (res.trace || []).map((s) => `
      <div class="stage">
        <div class="stage-h"><span class="stage-ic">${esc(s.icon || '◇')}</span>${esc(s.stage)}</div>
        <div class="stage-steps">
          ${(s.steps || []).map((st) => `<div class="step"><span class="step-l">${esc(st.label)}</span><span class="step-d">${esc(st.detail)}</span></div>`).join('')}
        </div>
      </div>`).join('');
    const refs = (res.refs || []).map((r) => `<span class="ref-chip">${esc(r.title || r.source)}</span>`).join('');
    const plan = (res.plan && res.plan.length) ? `
      <div class="rm-plan">
        <div class="pt">化解 · 行动建议</div>
        <ul>${res.plan.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
      </div>` : '';
    return `
      ${res.conclusion ? `<div class="rm-concl">${esc(res.conclusion)}</div>` : ''}
      <div class="rm-conf">参考度（证据充分度，非预测准确率）
        <span class="cbar"><i style="--w:${pct}%"></i></span>
        <b style="color:var(--gold2)">${pct}%</b>
      </div>
      ${factorChips}
      <div class="trace">
        <div class="trace-h">🔮 象数理占 · 推理链</div>
        <div class="trace-body">${stages}</div>
        ${refs ? `<div class="trace-refs">📚 资料库溯源：${refs}</div>` : ''}
      </div>
      ${plan}`;
  }

  /* 八卦推演图形：先天八卦圆图（乾巽坎艮坤震离兑，顺时针排布）
   * 每卦三爻由内而外，阳爻为整段、阴爻中间断开为两段，共二十四爻绕圈依次点亮 */
  const BAGUA = [
    { n: '乾', y: [1, 1, 1] }, { n: '巽', y: [0, 1, 1] }, { n: '坎', y: [0, 1, 0] }, { n: '艮', y: [0, 0, 1] },
    { n: '坤', y: [0, 0, 0] }, { n: '震', y: [1, 0, 0] }, { n: '离', y: [1, 0, 1] }, { n: '兑', y: [1, 1, 0] }
  ];
  function baguaSVG() {
    const R = [27, 35, 43], A = 11, GAP = 3.5;   // 三爻半径 / 爻角半宽 / 阴爻断口
    const pt = (r, deg) => {
      const t = (deg - 90) * Math.PI / 180;
      return [(50 + r * Math.cos(t)).toFixed(2), (50 + r * Math.sin(t)).toFixed(2)];
    };
    const arc = (r, a0, a1) => {
      const p0 = pt(r, a0), p1 = pt(r, a1);
      return `M${p0[0]} ${p0[1]}A${r} ${r} 0 0 1 ${p1[0]} ${p1[1]}`;
    };
    let yaos = '', idx = 0;
    BAGUA.forEach((g, i) => {
      const base = i * 45;
      g.y.forEach((v, j) => {
        const r = R[j];
        const d = v ? arc(r, base - A, base + A)
          : arc(r, base - A, base - GAP) + ' ' + arc(r, base + GAP, base + A);
        yaos += `<path class="yao" style="--i:${idx}" d="${d}"/>`;
        idx++;
      });
    });
    return `<svg class="bg-svg" viewBox="0 0 100 100" aria-label="八卦推演">
      <g class="bg-ring">${yaos}</g>
      <g class="bg-taiji">
        <circle class="bg-out" cx="50" cy="50" r="19"/>
        <path class="bg-yang" d="M50,31 A19,19 0 0,1 50,69 A9.5,9.5 0 0,1 50,50 A9.5,9.5 0 0,0 50,31 Z"/>
        <circle class="bg-dot1" cx="50" cy="40.5" r="3.2"/>
        <circle class="bg-dot2" cx="50" cy="59.5" r="3.2"/>
      </g>
    </svg>`;
  }

  // 打开弹窗：先播推算特效，再逐阶揭晓
  function showReason(res, opts) {
    opts = opts || {};
    const m = ensureModal();
    if (!m || !res) return;
    m.title.textContent = opts.title || '象数理占 · 推理链';
    m.body.innerHTML = `
      <div class="rm-loading">
        <div class="rm-bagua">${baguaSVG()}</div>
        <div class="rm-loading-txt">正在推演<span class="dots">···</span></div>
        <div class="rm-loading-sub">取象 → 演数 → 明理 → 断占</div>
      </div>`;
    m.mask.classList.remove('closing');
    m.mask.classList.add('show');
    document.body.style.overflow = 'hidden';
    clearTimeout(m.timer);
    m.timer = setTimeout(() => {
      m.body.innerHTML = buildReasonHTML(res);
      const stages = m.body.querySelectorAll('.stage');
      stages.forEach((s, i) => { s.style.animationDelay = (i * 0.13) + 's'; s.classList.add('pop'); });
      const plan = m.body.querySelector('.rm-plan');
      if (plan) { plan.style.animationDelay = (stages.length * 0.13 + 0.08) + 's'; plan.classList.add('pop'); }
      m.body.scrollTop = 0;
    }, opts.delay == null ? 1250 : opts.delay);
  }

  // 在结果区挂一个「再看推理过程」入口
  function attachReopen(host, res, opts) {
    if (!host || host.querySelector('.rm-reopen')) return;
    const b = document.createElement('button');
    b.className = 'btn ghost rm-reopen';
    b.style.marginTop = '10px';
    b.textContent = '🔮 查看推理过程';
    b.onclick = () => showReason(res, Object.assign({}, opts, { delay: 420 }));
    host.appendChild(b);
  }

  // 统一入口：跑推理 → 弹窗展示。API 模式走服务端 /api/reason（资料库完整、结果与库一致），
  // 本地回退模式用前端引擎；任一失败自动降级，不影响主结果。
  function localReason(modal, inputs) {
    try { return Reasoner.run(modal, inputs); } catch (e) { console.warn('reason', modal, e); return null; }
  }
  function track(name, action) {
    if (window.__DB_SOURCE !== 'api') return;
    try {
      fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: name, action: action || 'run' }), keepalive: true }).catch(() => {});
    } catch (e) { /* 埋点失败静默 */ }
  }
  function present(res, o) {
    if (!res) return;
    showReason(res, o);
    if (o.host) attachReopen($(o.host), res, o);
  }
  function runReason(modal, inputs, opts) {
    const o = Object.assign({ delay: 1000 }, opts || {});
    track(modal);
    if (window.__DB_SOURCE === 'api') {
      fetch('/api/reason', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modal, inputs }) })
        .then((r) => r.json())
        .then((res) => present(res && res.modal ? res : localReason(modal, inputs), o))
        .catch(() => present(localReason(modal, inputs), o));
      return null;
    }
    const res = localReason(modal, inputs);
    present(res, o);
    return res;
  }

  function el(html){ const d=document.createElement('div'); d.innerHTML=html.trim(); return d.firstChild; }
  function bsTip(){ return '<div class="tip">提示：可在「算命」中保存八字，解梦/消灾将自动结合你的命局。</div>'; }

  // ===== 案例参考加载（含前端合规过滤） =====
  // 现当代政治人物的命造不在前端展示（数据保留在库中，仅作研习数据源）
  const PERSON_BLOCK = /(毛泽东|蒋介石|周恩来|邓小平|孙中山|袁世凯|李鸿章|曾国藩)/;
  function caseAllowed(c) { return !PERSON_BLOCK.test(c.title || ''); }
  function renderCases(host, list) {
    if (!host) return;
    const picks = (list || []).filter(caseAllowed).slice(0, 2);
    if (!picks.length) { host.style.display = 'none'; return; }
    host.innerHTML = '<h3>古籍案例参考</h3>' + picks.map(c =>
      `<div class="case">${esc(String(c.content || '').slice(0, 220))}…</div>`).join('');
    host.style.display = '';
  }
  function loadBaziCases(host) {
    if (!host) return;
    if (window.__DB_SOURCE === 'api') {
      fetch('/api/cases?type=bazi&limit=12')
        .then((r) => r.json()).then((d) => renderCases(host, d.cases || []))
        .catch(() => { host.style.display = 'none'; });
    } else if (window.ensureData) {
      // 静态 / PWA 模式：按需载入案例分片（10600 条）后本地筛选
      window.ensureData(['cases']).then(() => {
        renderCases(host, (DB.cases || []).filter((c) => c.type === 'bazi'));
      });
    }
  }

  function dtVal(sel) {
    const v = $(sel).value; if (!v) return null;
    const [d, t] = v.split('T');
    const [y, mo, d2] = d.split('-').map(Number);
    const [h, mi] = (t || '00:00').split(':').map(Number);
    return { y, mo, d: d2, h, mi };
  }

  /* ===================== 算命 ===================== */
  function renderSuanming() {
    content.innerHTML = `
      <div class="card">
        <h3>八字排盘 · 人生起伏</h3>
        <label>出生时间（公历，未知分钟填 0）</label>
        <input id="bz-time" type="datetime-local" value="1995-06-15T10:30" />
        <label>性别</label>
        <select id="bz-sex"><option value="男">男</option><option value="女">女</option></select>
        <button class="btn" id="bz-go">开始排盘</button>
        <div class="tip">引擎已校验：毛泽东(癸巳 甲子 丁酉 甲辰)、1949/2000 甲子日均吻合；大运/流年按节气顺逆推算。</div>
      </div>
      <div class="card"><h3>双人合盘 · 五行互补</h3>
        <label>甲造出生时间</label><input id="hp-a" type="datetime-local" value="1995-06-15T10:30" />
        <label>乙造出生时间</label><input id="hp-b" type="datetime-local" value="1996-03-08T14:00" />
        <button class="btn" id="hp-go">合盘</button>
        <div class="tip">取双方日主五行生克与八字互补（民俗参考）；关系长久重在坦诚经营。</div>
      </div>
      <div id="bz-result"></div>
      <div id="hp-result"></div>`;
    $('#bz-go').onclick = doBazi;
    $('#hp-go').onclick = doHepan;
  }
  function doHepan() {
    const a = dtVal('#hp-a'), b = dtVal('#hp-b');
    if (!a || !b) { alert('请填写双方出生时间'); return; }
    const ra = Bazi.calc(a.y, a.mo, a.d, a.h, a.mi);
    const rb = Bazi.calc(b.y, b.mo, b.d, b.h, b.mi);
    $('#hp-result').innerHTML = `<div class="card"><h3>合盘结果</h3>
      <div class="kv"><span class="k">甲造日主</span><span class="v w-${ra.dayMasterWX}">${ra.dayMaster}（${ra.dayMasterWX}）· ${ra.strength}</span></div>
      <div class="kv"><span class="k">乙造日主</span><span class="v w-${rb.dayMasterWX}">${rb.dayMaster}（${rb.dayMasterWX}）· ${rb.strength}</span></div>
      <div class="tip">五行生克与互补详见推理链。合盘属民俗参考，非科学论断。</div></div>`;
    runReason('hepan', { a, b }, { title: '双人合盘 · 推理链', host: '#hp-result' });
  }
  function doBazi() {
    const v = $('#bz-time').value;
    if (!v) { alert('请填写出生时间'); return; }
    const [date, time] = v.split('T');
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    const sex = $('#bz-sex').value;
    const r = Bazi.calc(y, mo, d, h, mi);
    const dy = Bazi.daYun(y, mo, d, h, sex);
    App.myBazi = { r, dy, y, mo, d, h, sex };
    const wx = r.wuxing;
    const max = Math.max(1, ...WX_ORDER.map(w => wx[w]));
    const bars = WX_ORDER.map(w => `
      <div class="bar"><span class="name w-${w}">${w}</span>
        <span class="track"><span class="fill fill-${w}" style="width:${wx[w]/max*100}%"></span></span>
        <span class="val">${wx[w]}</span></div>`).join('');
    const pillars = [['年柱',r.yearPillar,r.shishen.年柱],['月柱',r.monthPillar,r.shishen.月柱],
      ['日柱',r.dayPillar,'日主'],['时柱',r.hourPillar,r.shishen.时柱]];
    const pHTML = pillars.map(p => `<div class="pillar"><div class="lab">${p[0]}</div>
      <div class="gz">${p[1]}</div><div class="ss">${p[2]}</div></div>`).join('');
    const dayunHTML = dy.dayun.map(x => `<span class="tag" title="${x.startAge}-${x.endAge}岁">${x.ganzhi}<small>${x.startAge}</small></span>`).join('');
    // 案例参考：API 模式走 /api/cases 检索（快照不再携带 1 万条案例）；本地回退用 data.js
    const refHTML = `<div class="card" id="bz-cases" style="display:none"></div>`;

    $('#bz-result').innerHTML = `
      <div class="card">
        <h3>四柱八字</h3>
        <div class="pillars">${pHTML}</div>
        <div class="kv"><span class="k">日主</span><span class="v w-${r.dayMasterWX}">${r.dayMaster}（${r.dayMasterWX}）</span></div>
        <div class="kv"><span class="k">生肖</span><span class="v">${r.shengxiao}</span></div>
        <div class="kv"><span class="k">强弱</span><span class="v">${r.strength}</span></div>
        <div class="kv"><span class="k">用神方向</span><span class="v" style="font-weight:500;font-size:12px">${r.yong}</span></div>
        <button class="btn ghost" id="bz-save">保存为「我的八字」</button>
        <button class="btn ghost" id="bz-clear">清除已保存的八字</button>
      </div>
      <div class="card">
        <h3>五行分布</h3>
        <div class="bars">${bars}</div>
        <div class="tip">五行缺${WX_ORDER.filter(w=>wx[w]===0).join('、')||'无'}。喜用五行：${r.preferWX.join('、')}。</div>
      </div>
      <div class="card">
        <h3>人生起伏 · 大运与流年</h3>
        <div class="kv"><span class="k">起运</span><span class="v">${dy.startYears} 岁 ${dy.startMonths} 个月（${dy.forward?'顺排':'逆排'}）</span></div>
        <div class="tip">最佳大运：<b>${dy.summary.best}</b> ｜ 宜守之大运：<b>${dy.summary.worst}</b></div>
        <div class="dayun-row">${dayunHTML}</div>
        <canvas id="life-chart" height="160"></canvas>
        <div class="tip">曲线为「大运+流年」对日主喜用的综合评分（越高越顺）。民俗演示，仅供参考。</div>
        <button class="btn ghost" id="bz-share">生成分享卡片（PNG）</button>
      </div>
      ${refHTML}`;
    runReason('bazi', { y, mo, d, h, mi, sex }, { title: '八字命盘 · 推理链', host: '#bz-result' });
    $('#bz-save').onclick = () => {
      saveMyBazi({ r, dy, y, mo, d, h, sex });
      alert('已保存到本机浏览器（日主'+r.dayMaster+r.dayMasterWX+'，喜用'+r.preferWX.join('、')+'）。解梦/消灾将自动结合命局；数据仅存本机，不上传。');
    };
    $('#bz-clear').onclick = () => { clearMyBazi(); alert('已清除本机保存的八字。'); };
    $('#bz-share').onclick = () => drawShareCard(r, dy);
    loadBaziCases($('#bz-cases'));
    drawLifeChart(dy);
  }
  let _lifeChart = null, _lifeDy = null;
  function drawLifeChart(dy) {
    const cv = $('#life-chart');
    if (!cv || typeof Chart === 'undefined') return;
    _lifeDy = dy;
    if (_lifeChart) _lifeChart.destroy();
    const light = document.documentElement.dataset.theme === 'light';
    const tick = light ? '#7a7466' : '#9a8c70';
    const grid = light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    const labels = dy.liuNian.map(p => p.age);
    const data = dy.liuNian.map(p => p.score);
    _lifeChart = new Chart(cv, { type:'line',
      data:{ labels, datasets:[{ label:'人生运势评分', data, borderColor:'#c8a35a',
        backgroundColor:'rgba(200,163,90,0.15)', fill:true, tension:0.35, pointRadius:0, borderWidth:2 }]},
      options:{ plugins:{legend:{display:false}},
        scales:{ x:{title:{display:true,text:'年龄',color:tick},ticks:{color:tick,maxTicksLimit:12},grid:{color:grid}},
          y:{ min:-10,max:10, ticks:{color:tick}, grid:{color:grid} } } } });
  }

  /* ===================== 明暗主题（手动切换 + 跟随系统兜底） ===================== */
  const THEME_KEY = 'xuanxue.theme';
  function applyThemeIcon() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    const light = document.documentElement.dataset.theme === 'light';
    btn.textContent = light ? '月' : '日'; // 显示将要切换到的模式
    btn.setAttribute('aria-label', light ? '切换到夜间' : '切换到日间');
  }
  function setTheme(t, persist) {
    document.documentElement.dataset.theme = t;
    if (persist) { try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* 隐私模式 */ } }
    applyThemeIcon();
    if (_lifeDy) drawLifeChart(_lifeDy); // 曲线配色随主题刷新
  }
  (function initThemeUI() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    applyThemeIcon();
    btn.onclick = () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      setTheme(next, true);
      track('theme', next);
    };
    // 系统主题变化：仅在用户未手动选择时跟随
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', (e) => {
        let manual = null; try { manual = localStorage.getItem(THEME_KEY); } catch (err) { /* 同上 */ }
        if (!manual) setTheme(e.matches ? 'light' : 'dark', false);
      });
    }
  })();

  // 分享卡片：canvas 绘制命盘速览图，点击下载 PNG（可截图分享的留存钩子）
  function drawShareCard(r, dy) {
    const cv = document.createElement('canvas');
    cv.width = 750; cv.height = 1000;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 750, 1000);
    bg.addColorStop(0, '#141210'); bg.addColorStop(1, '#1d1a14');
    g.fillStyle = bg; g.fillRect(0, 0, 750, 1000);
    g.strokeStyle = 'rgba(212,175,106,.5)'; g.strokeRect(18, 18, 714, 964);
    g.textAlign = 'center';
    g.fillStyle = '#e9cf92'; g.font = '700 44px "PingFang SC",sans-serif';
    g.fillText('玄机 · 八字命盘', 375, 92);
    g.fillStyle = '#9aa1ad'; g.font = '24px sans-serif';
    g.fillText(`${r.input.y} 年 ${r.input.mo} 月 ${r.input.d} 日 ${r.input.h} 时 · ${r.shengxiao}`, 375, 136);
    const names = ['年柱', '月柱', '日柱', '时柱'];
    const pillars = [r.yearPillar, r.monthPillar, r.dayPillar, r.hourPillar];
    const ss = [r.shishen.年柱, r.shishen.月柱, '日主', r.shishen.时柱];
    pillars.forEach((p, i) => {
      const x = 45 + i * 172;
      g.strokeStyle = 'rgba(212,175,106,.4)'; g.strokeRect(x, 180, 150, 130);
      g.fillStyle = '#9aa1ad'; g.font = '20px sans-serif'; g.fillText(names[i], x + 75, 214);
      g.fillStyle = '#e9cf92'; g.font = '700 46px serif'; g.fillText(p, x + 75, 268);
      g.fillStyle = '#9aa1ad'; g.font = '18px sans-serif'; g.fillText(ss[i], x + 75, 296);
    });
    g.textAlign = 'left';
    g.fillStyle = '#f2f3f7'; g.font = '600 26px "PingFang SC",sans-serif';
    g.fillText(`日主 ${r.dayMaster}（${r.dayMasterWX}） · ${r.strength}`, 60, 380);
    g.fillText(`喜用五行：${r.preferWX.join('、')}`, 60, 424);
    const wx = r.wuxing; const max = Math.max(1, ...WX_ORDER.map(w => wx[w]));
    const wc = { 木: '#48b486', 火: '#ec6a55', 土: '#d4af6a', 金: '#d7dce4', 水: '#6b9bf0' };
    WX_ORDER.forEach((w, i) => {
      const y = 480 + i * 56;
      g.fillStyle = '#9aa1ad'; g.font = '22px sans-serif'; g.fillText(w, 60, y + 20);
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(110, y, 480, 26);
      g.fillStyle = wc[w]; g.fillRect(110, y, Math.max(4, 480 * (wx[w] / max)), 26);
      g.fillStyle = '#f2f3f7'; g.font = '20px sans-serif'; g.fillText(String(wx[w]), 615, y + 20);
    });
    g.fillStyle = '#9aa1ad'; g.font = '22px "PingFang SC",sans-serif';
    g.fillText(`起运 ${dy.startYears} 岁 ${dy.startMonths} 月（${dy.forward ? '顺排' : '逆排'}）｜ 最佳大运 ${dy.summary.best}`, 60, 800);
    g.fillStyle = 'rgba(154,161,173,.7)'; g.font = '18px "PingFang SC",sans-serif';
    g.fillText('※ 民俗文化演示 · 非科学论断', 60, 950);
    const a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = `玄机命盘_${r.input.y}${r.input.mo}${r.input.d}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ===================== 看相（自拍识别 + 知识库） ===================== */
  const FACE_MODELS = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';
  function renderKanxiang() {
    const parts = [...new Set(DB.face.map(f => f.part))];
    const chips = parts.map(p => `<button class="tag" data-p="${p}">${p}</button>`).join('');
    content.innerHTML = `
      <div class="card">
        <h3>面相 · 相由心生</h3>
        <div class="muted">相学以「形、神、骨、气、色」为要。以下特征出自《麻衣神相》《柳庄相法》《太清神鉴》等，仅供传统文化研习。</div>
        <label>① 自拍识别（可选）：上传清晰正脸照片，AI 检测面部轮廓</label>
        <input id="kx-file" type="file" accept="image/*" />
        <div id="kx-preview" style="margin:8px 0"></div>
        <div id="kx-ai" class="tip"></div>
        <hr style="border-color:rgba(255,255,255,0.08);margin:12px 0">
        <label>② 手动选相（兜底）</label>
        <div class="row">${chips}<button class="tag" data-p="__all">全部</button></div>
      </div>
      <div id="face-list"></div>`;
    const box = $('#face-list');
    const show = (p) => {
      const partsArr = (p === '__all') ? parts : [p];
      box.innerHTML = (p==='__all'? parts.map(listPart).join('') : listPart(p));
      // 「全部」为默认浏览，不弹窗；点选具体部位才弹出推理过程
      if (p !== '__all') runReason('kanxiang', { parts: partsArr }, { title: '面相 · 推理链', host: '#face-list' });
    };
    const listPart = (p) => DB.face.filter(f=>f.part===p)
      .map(f=>`<div class="feat"><div class="ft w-${f.wuxing}">${f.feature}</div><div class="fm">${f.meaning}</div><div class="fs">— ${f.source}</div></div>`).join('');
    show('__all');
    content.querySelectorAll('[data-p]').forEach(b => b.onclick = () => show(b.dataset.p));
    // 自拍
    $('#kx-file').onchange = onPhoto;
  }
  async function onPhoto(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    $('#kx-preview').innerHTML = `<img id="kx-img" src="${url}" style="max-width:100%;border-radius:10px" />`;
    const tip = $('#kx-ai');
    tip.textContent = '正在加载识别模型…';
    try {
      if (!window.faceapi) throw new Error('face-api 未加载（可能无网络），请用下方手动选相。');
      await faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODELS);
      await faceapi.nets.faceLandmark68Net.loadFromUri(FACE_MODELS);
      tip.textContent = '模型就绪，检测中…';
      const img = $('#kx-img');
      await new Promise(r => setTimeout(r, 300));
      const det = await faceapi.detectSingleFace(img, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks();
      if (!det) { tip.innerHTML = '未检测到清晰正脸，请换一张照片，或用下方手动选相。'; return; }
      const lm = det.landmarks;
      const pts = lm.positions;
      let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
      pts.forEach(p=>{minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);});
      const w = maxX-minX, h = maxY-minY, ratio = w/h;
      const le = lm.getLeftEye(), re = lm.getRightEye();
      const eyeDist = Math.hypot(le[0].x-re[3].x, le[0].y-re[3].y);
      const eyeRatio = eyeDist / w;
      let faceType = ratio>0.86?'圆脸（主福泽宽厚）': ratio>0.78?'鹅蛋脸（主中和端正）':'长脸（主思虑深远）';
      let eyeType = eyeRatio>0.42?'眼距偏宽（主开朗外向）': eyeRatio<0.30?'眼距偏窄（主精明专注）':'眼距适中（主平和）';
      const reading = `<div class="card"><h3>AI 面相识别（辅助）</h3>
        <div class="kv"><span class="k">脸型</span><span class="v">${faceType}</span></div>
        <div class="kv"><span class="k">眼相</span><span class="v">${eyeType}</span></div>
        <div class="muted" style="margin-top:8px">${DB.face.filter(f=>['额','眼','鼻','口','耳'].includes(f.part)).slice(0,5).map(f=>'· '+f.feature+'：'+f.meaning).join('<br>')}</div>
        <div class="tip">自拍识别为形态辅助，精准相法尚需结合气色、神态、骨法。相由心生，修心为上。</div></div>`;
      tip.innerHTML = '';
      $('#kx-preview').insertAdjacentHTML('afterend', reading);
    } catch (err) {
      tip.innerHTML = '（识别不可用：'+err.message+'）已为你保留「手动选相」入口。';
    }
  }

  /* ===================== 风水（命卦 + 布局问答） ===================== */
  function minggua(year, gender) {
    const lastTwo = ((year % 100) + 100) % 100;
    let num = gender === '男' ? (100 - lastTwo) % 9 : (lastTwo - 4) % 9;
    num = ((num % 9) + 9) % 9; if (num === 0) num = 9;
    if (num === 5) num = gender === '男' ? 8 : 2;
    const map = {1:'坎',2:'坤',3:'震',4:'巽',6:'乾',7:'兑',8:'艮',9:'离'};
    const gua = map[num];
    return { gua, east: ['坎','震','巽','离'].includes(gua) };
  }
  function renderFengshui() {
    const dirOpts = ['不知','坐北朝南','坐南朝北','坐东朝西','坐西朝东','坐东南朝西北','坐西北朝东南','坐西南朝东北','坐东北朝西南'];
    const dirSel = dirOpts.map(o=>`<option>${o}</option>`).join('');
    content.innerHTML = `
      <div class="card"><h3>八宅命卦</h3>
        <label>出生年份</label><input id="fs-year" type="number" value="1995" />
        <label>性别</label><select id="fs-sex"><option value="男">男</option><option value="女">女</option></select>
        <button class="btn" id="fs-go">测算命卦</button>
        <div id="fs-mg"></div>
      </div>
      <div class="card"><h3>布局问答 · 解风水</h3>
        <div class="muted">描述你家/办公室布局，系统结合古籍规则作答。</div>
        <label>房屋类型</label><select id="fs-type"><option>公寓</option><option>别墅/自建房</option><option>办公室</option><option>商铺</option></select>
        <label>大门朝向</label><select id="fs-dir">${dirSel}</select>
        <label>卧室位置</label><select id="fs-bed">${dirSel}</select>
        <label>厨房位置</label><select id="fs-kit">${dirSel}</select>
        <label>卫生间位置</label><select id="fs-toi">${dirSel}</select>
        <label>以下情形（可多选）</label>
        <div class="row">
          <button class="tag tg" data-k="横梁压顶">横梁压顶</button>
          <button class="tag tg" data-k="镜子对床/门">镜子对床/门</button>
          <button class="tag tg" data-k="缺角">户型缺角</button>
          <button class="tag tg" data-k="路冲/天斩煞">路冲/天斩煞</button>
        </div>
        <label>自由描述（如：门对电梯、床头靠窗、明财位摆啥）</label>
        <textarea id="fs-desc" rows="3" placeholder="例如：我家大门正对电梯，卧室床头有横梁"></textarea>
        <button class="btn" id="fs-analyze">分析布局</button>
        <div id="fs-ans"></div>
      </div>
      <div class="card"><h3>风水规则库（浏览）</h3><div id="fs-rules"></div></div>`;
    $('#fs-go').onclick = () => {
      const y=+$('#fs-year').value, g=$('#fs-sex').value, m=minggua(y,g);
      $('#fs-mg').innerHTML = `<div class="bigua">${m.gua}</div>
        <div class="kv"><span class="k">命卦</span><span class="v">${m.gua}卦</span></div>
        <div class="kv"><span class="k">命向</span><span class="v">${m.east?'东四命':'西四命'}</span></div>
        <div class="tip">${m.east?'宜居东四宅（坎·离·震·巽），床位、大门宜向东方四卦。':'宜居西四宅（乾·兑·艮·坤），床位、大门宜向西方四卦。'}</div>`;
    };
    if (App.myBazi) { $('#fs-year').value = App.myBazi.y; $('#fs-sex').value = App.myBazi.sex || '男'; }
    content.querySelectorAll('.tg').forEach(b=>b.onclick=()=>b.classList.toggle('on'));
    $('#fs-analyze').onclick = analyzeFeng;
    const cats=[...new Set(DB.fengshui.map(r=>r.category))];
    $('#fs-rules').innerHTML = cats.map(c=>`<div class="part-title">${c}</div>`+
      DB.fengshui.filter(r=>r.category===c).map(r=>`<div class="feat"><div class="ft">【${r.school}】${r.rule}</div>${r.fix?`<div class="fm">化解：${r.fix}</div>`:''}<div class="fs">— ${r.source}</div></div>`).join('')).join('');
  }
  function analyzeFeng() {
    const tags=[...content.querySelectorAll('.tg.on')].map(b=>b.dataset.k);
    const desc=$('#fs-desc').value.trim();
    const dirs={大门:$('#fs-dir').value,卧室:$('#fs-bed').value,厨房:$('#fs-kit').value,卫生间:$('#fs-toi').value};
    let hits=[];
    // 1) 情形标签匹配
    tags.forEach(t=>{ DB.fengshui.forEach(r=>{ if(r.rule.includes(t.replace('镜子对床/门','镜子'))||r.rule.includes('横梁')&&t.includes('横梁')||r.rule.includes('缺角')&&t.includes('缺角')||r.rule.includes('天斩')&&t.includes('天斩')||r.rule.includes('路冲')&&t.includes('路冲')) hits.push(r); }); });
    // 2) 自由描述关键词扫描
    const kw=['电梯','楼梯','横梁','镜子','缺角','天斩','路冲','厨房','厕所','卫生间','床','门','财位','中宫','窗','灶'];
    kw.forEach(k=>{ if(desc.includes(k)) DB.fengshui.forEach(r=>{ if(r.rule.includes(k)) hits.push(r); }); });
    // 3) 方位/类型规则
    DB.fengshui.forEach(r=>{ if((dirs.大门!=='不知'&&r.rule.includes('大门'))||(dirs.厨房!=='不知'&&r.rule.includes('厨房'))||(dirs.卫生间!=='不知'&&r.rule.includes('卫生间'))) hits.push(r); });
    // 去重
    const seen=new Set(); hits=hits.filter(r=>{ const k=r.rule; if(seen.has(k))return false; seen.add(k); return true; });
    let html;
    if(!hits.length){ html=`<div class="tip">未匹配到明确冲煞，整体布局尚可。建议：保持明堂开阔、藏风聚气、常净宅心。</div>`; }
    else {
      html=`<div class="part-title">诊断要点（${hits.length}）</div>`+hits.map(r=>`<div class="feat"><div class="ft">【${r.school}】${r.rule}</div>${r.fix?`<div class="fm w-土">化解：${r.fix}</div>`:''}<div class="fs">— ${r.source}</div></div>`).join('')+
        `<div class="tip">以上结合《阳宅十书》《八宅明镜》《沈氏玄空学》等。风水重在"藏风聚气、天人合一"，亦须科学居住、身心健康。</div>`;
    }
    $('#fs-ans').innerHTML = `<div class="card" style="margin-top:10px">${html}</div>`;
    const fsYear = $('#fs-year') ? +$('#fs-year').value : null;
    const fsSex = $('#fs-sex') ? $('#fs-sex').value : null;
    runReason('fengshui', { tags, desc, dirs, year: fsYear, sex: fsSex }, { title: '风水布局 · 推理链', host: '#fs-ans' });
  }

  /* ===================== 取字 ===================== */
  function renderQuzi() {
    content.innerHTML = `
      <div class="card"><h3>取名 · 取字</h3>
        <label>姓氏（可空）</label><input id="qz-surname" placeholder="如：林" />
        <label>性别</label><select id="qz-sex"><option value="0">通用</option><option value="1">男</option><option value="2">女</option></select>
        <label>出生时间（用于推算五行喜用）</label><input id="qz-time" type="datetime-local" value="2024-03-12T09:00" />
        <button class="btn" id="qz-go">生成名字</button>
        <div class="tip">取字出自《诗经》《楚辞》等，按八字日主喜用五行筛选，兼顾三才寓意。仅供起名灵感参考。</div>
      </div>
      <div id="qz-result"></div>`;
    $('#qz-go').onclick = doQuzi;
  }
  function doQuzi() {
    const surname=$('#qz-surname').value.trim(), sex=$('#qz-sex').value;
    const v=$('#qz-time').value, [date,time]=v.split('T');
    const [y,mo,d]=date.split('-').map(Number), [h,mi]=time.split(':').map(Number);
    const r=Bazi.calc(y,mo,d,h,mi);
    let pool=DB.name.filter(n=>r.preferWX.includes(n.wuxing)&&(n.gender==='0'||n.gender===sex));
    if(pool.length<4) pool=DB.name.filter(n=>(n.gender==='0'||n.gender===sex));
    const items=pool.slice(0,12).map(n=>`<div class="name-item">
        <div class="nm">${surname?surname+n.zi:n.zi} <span class="np w-${n.wuxing}">${n.wuxing} · ${n.pinyin}</span></div>
        <div class="np">出自《${n.source}》：「${n.phrase}」</div>
        <div class="nd">寓意：${n.meaning}</div></div>`).join('');
    const combos=[];
    for(let i=0;i<pool.length&&combos.length<4;i++)for(let j=i+1;j<pool.length&&combos.length<4;j++)combos.push(pool[i].zi+pool[j].zi);
    // 五格数理全案（康熙笔画）：姓氏笔画优先取内置常用表，未收录由用户手动填写修正
    const sStrokes = (window.Wuge && Wuge.SURNAME_STROKES[surname]) || 0;
    const wugeCard = (window.Wuge && surname) ? `
      <div class="card"><h3>五格数理全案（康熙笔画 · 民俗参考）</h3>
        <label>姓氏「${esc(surname)}」笔画（未收录可手动修正）</label>
        <input id="qz-strokes" type="number" min="1" max="30" value="${sStrokes || ''}" placeholder="如：林 8" />
        <div id="qz-wuge"></div>
        <div class="tip">81 数吉凶与笔画各流派略有差异，仅供文化研习参考。</div>
      </div>` : '';
    $('#qz-result').innerHTML=`<div class="card"><h3>五行喜用：${r.preferWX.join('、')}（日主 ${r.dayMaster} ${r.dayMasterWX}）</h3>
        <div class="muted">以下字取自《诗经》《楚辞》等经典，按喜用五行筛选：</div>${items}</div>
      ${combos.length?`<div class="card"><h3>双字名建议</h3><div class="row">${combos.map(c=>`<span class="tag">${esc(surname?surname+c:c)}</span>`).join('')}</div></div>`:''}
      ${wugeCard}`;
    const renderWuge = () => {
      if (!window.Wuge) return;
      const host = $('#qz-wuge'); if (!host) return;
      const s = +($('#qz-strokes') && $('#qz-strokes').value || 0);
      if (!s) { host.innerHTML = '<div class="muted">请先填写姓氏笔画。</div>'; return; }
      const chars = pool.slice(0, 4).filter(n => n.strokes > 0);
      host.innerHTML = chars.map(n => {
        const w = Wuge.calc(s, [n.strokes]);
        if (!w) return '';
        const lk = (label, k) => `<span class="tag">${label}数理${w[k]}：${w.luck[k]}</span>`;
        return `<div class="name-item"><div class="nm">${esc(surname + n.zi)} <span class="np w-${n.wuxing}">${n.wuxing} · ${n.pinyin}</span></div>
          <div class="np">三才配置：${w.sancai}（天·人·地）</div>
          <div class="nd">${lk('人格','renge')}${lk('地格','dige')}${lk('总格','zongge')}</div>
        </div>`;
      }).join('') || '<div class="muted">暂无可计算的候选字。</div>';
    };
    const strokesInput = $('#qz-strokes');
    if (strokesInput) strokesInput.oninput = renderWuge;
    renderWuge();
    runReason('quzi', { surname, sex, y, mo, d, h, mi }, { title: '取名取字 · 推理链', host: '#qz-result' });
  }

  /* ===================== 解梦（结合八字） ===================== */
  const DREAM_WX = {水:'水',火:'火',金银:'金',钱:'金',财:'金',木:'木',树:'木',花:'木',土:'土',地:'土',山:'土',龙:'土',蛇:'火',血:'火'};
  function dreamWx(kw){ for(const k in DREAM_WX) if(kw.includes(k)) return DREAM_WX[k]; return ''; }
  function renderJiemeng() {
    const my = App.myBazi ? `<div class="tip">已关联「我的八字」：日主 ${App.myBazi.r.dayMaster}${App.myBazi.r.dayMasterWX}，喜用 ${App.myBazi.r.preferWX.join('、')}。解梦将叠加命理维度。</div>` : bsTip();
    content.innerHTML = `
      <div class="card"><h3>周公解梦 · 合八字</h3>
        ${my}
        <label>描述你的梦（关键词，如：水、火、蛇、牙齿）</label>
        <input id="dm-kw" placeholder="例如：梦见大水" />
        <button class="btn" id="dm-go">解梦</button>
        <div class="tip">语料：《周公解梦》《梦林玄解》《敦煌本梦书》+《黄帝内经》五行释梦；叠加你的八字喜忌。</div>
      </div>
      <div id="dm-result"></div>
      <div class="card"><h3>热门梦境</h3><div id="dm-hot"></div></div>`;
    $('#dm-go').onclick = doDream;
    const hot=['水','火','蛇','牙齿','结婚','棺材','飞','血','钱','龙'];
    $('#dm-hot').innerHTML=`<div class="row">${hot.map(k=>`<button class="tag" data-k="${k}">${k}</button>`).join('')}</div>`;
    $('#dm-hot').querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{ $('#dm-kw').value=b.dataset.k; doDream(); });
  }
  function doDream() {
    const kw=$('#dm-kw').value.trim();
    if(!kw){ alert('请输入梦境关键词'); return; }
    if (window.__DB_SOURCE === 'api') {
      // API 模式：解梦大表不随快照下发，走检索接口；失败回退本地 data.js
      fetch('/api/dreams?q=' + encodeURIComponent(kw) + '&limit=20')
        .then((r) => r.json()).then((d) => renderDreamResult(kw, d.dreams || []))
        .catch(() => renderDreamResult(kw, (DB.dream || []).filter(x => x.keyword.includes(kw) || kw.includes(x.keyword))));
      return;
    }
    // 静态 / PWA 模式：按需载入解梦分片（4892 条）后再本地检索
    const localHit = () => renderDreamResult(kw, (DB.dream || []).filter(x => x.keyword.includes(kw) || kw.includes(x.keyword)));
    if (window.ensureData) window.ensureData(['dream']).then(localHit); else localHit();
  }
  function renderDreamResult(kw, hits) {
    const dwx=dreamWx(kw);
    let html, lifeNote='';
    if(App.myBazi && dwx){
      const pref=App.myBazi.r.preferWX;
      const good=pref.includes(dwx);
      lifeNote=`<div class="feat" style="margin-top:8px"><div class="ft w-${dwx}">命理维度：梦象属「${dwx}」${good?'，正合你日主之喜用，主吉上加吉':'，为你日主所忌，宜谨慎防患'}</div>
        <div class="fm">结合你的八字（日主 ${App.myBazi.r.dayMaster}${App.myBazi.r.dayMasterWX}），此梦可作身心提醒。</div></div>`;
    }
    if(hits.length){
      html=hits.map(x=>`<div class="dream-item"><div><span class="dk">${x.keyword}</span><span class="dj jx-${x.jixiong}">${x.jixiong}</span></div>
        <div class="di">${x.interpretation}</div><div class="fs">— ${x.source}</div></div>`).join('')+lifeNote;
    } else {
      html=`<div class="dream-item"><div class="dk">未收录此梦境</div>
        <div class="di">《黄帝内经》云：「阴气盛则梦涉大水而恐惧，阳气盛则梦大火而燔灼；肝气盛则梦怒，肺气盛则梦恐惧哭泣，心气盛则梦善笑，肾气盛则梦腰脊解。」梦多反映气血与脏腑之偏，可留意身心调养。</div></div>`+lifeNote;
    }
    $('#dm-result').innerHTML=`<div class="card"><h3>解梦结果</h3>${html}</div>`;
    const mb = App.myBazi ? { dayMaster: App.myBazi.r.dayMaster, dayMasterWX: App.myBazi.r.dayMasterWX, preferWX: App.myBazi.r.preferWX } : null;
    runReason('dream', { kw, myBazi: mb }, { title: '解梦 · 推理链', host: '#dm-result' });
  }

  /* ===================== 消灾（流年 + 问题诊断 + 奇异档案馆） ===================== */
  const STRANGE = [
    {t:'宋定伯捉鬼',c:'志怪',d:'南阳宋定伯夜行遇鬼，佯装同行，问得鬼畏唾、畏火，至市中负鬼化为羊，卖之得钱。出自《搜神记》。',e:'古人以「胆气胜邪」解异，喻心定则邪自退。'},
    {t:'南斗北斗',c:'星命',d:'管辂言「南斗注生，北斗注死」，人命修短系于星曹。出自《搜神记》。',e:'南怀瑾谓：「天命在人，修德可夺造化。」'},
    {t:'灰姑娘类叶限',c:'异闻',d:'唐《酉阳杂俎》载洞主女叶限，得神鱼骨，如愿以偿，近灰姑娘原型。',e:'民间以「善有善报」释奇遇。'},
    {t:'泰山石敢当',c:'镇煞',d:'宅犯冲煞，立「石敢当」于门外化解，源流甚古。',e:'风水以镇物化煞，亦含「安心」之意。'},
    {t:'狐影夜语',c:'灵异',d:'纪昀《阅微草堂笔记》多记狐鬼因果，谓「魅由心造，疑心生暗鬼」。',e:'心性说：奇异多源于心念与暗示。'},
    {t:'雷火焚庙',c:'异象',d:'《搜神记》载庙为雷火所焚，谓「淫祀不正，天谴之」。',e:'传统以「正气不伤，邪祟难侵」自省。'}
  ];
  const PROBLEM_MAP = {事业:['心性','风水'],财运:['风水','法器'],健康:['心性','法器'],感情:['心性','风水'],
    人际:['心性','仪式'],官非:['法器','仪式'],出行:['仪式','风水'],学业:['心性','风水']};
  function shengxiaoOf(year){ return DB.shengxiao[((year-4)%12+12)%12].sx; }
  function renderXiaoji() {
    content.innerHTML = `
      <div class="card"><h3>流年 · 犯太岁化解</h3>
        <label>出生年份</label><input id="xj-year" type="number" value="1990" />
        <button class="btn" id="xj-go">查看 2026 丙午年运势</button>
        <div id="xj-taisui"></div>
      </div>
      <div class="card"><h3>问题诊断 · 求化解</h3>
        <div class="muted">描述你遇到的问题，系统结合太岁、八字喜忌与化解方法作答。</div>
        <label>问题类型</label><select id="xj-type"><option>事业</option><option>财运</option><option>健康</option><option>感情</option><option>人际</option><option>官非</option><option>出行</option><option>学业</option></select>
        <label>出生年份（用于太岁冲犯，可空）</label><input id="xj-by" type="number" placeholder="如 1990" />
        <label>问题描述</label><textarea id="xj-desc" rows="3" placeholder="例如：今年总破财、小人多、身体欠佳"></textarea>
        <button class="btn" id="xj-solve">求解方案</button>
        <div id="xj-ans"></div>
      </div>
      <div class="card"><h3>奇异事件档案馆</h3><div id="xj-strange"></div></div>`;
    $('#xj-go').onclick = doTaisui;
    $('#xj-solve').onclick = solveProblem;
    $('#xj-strange').innerHTML = STRANGE.map(s=>`<div class="feat"><div class="ft">${s.t} <span class="tag">${s.c}</span></div><div class="fm">${s.d}</div><div class="fs">民俗解释：${s.e}</div></div>`).join('');
  }
  function doTaisui() {
    const year=+$('#xj-year').value, sx=shengxiaoOf(year);
    const flow=DB.taisui.find(t=>t.ganzhi==='丙午');
    const chong=(flow.chong||'').split(/[,、]/).map(s=>s.trim());
    const fan=chong.includes(sx);
    const typeMap={'鼠':'冲太岁','马':'值太岁','牛':'刑太岁','兔':'破太岁'};
    let html;
    if(fan){
      const tp=typeMap[sx]||'犯太岁';
      const cards=['法器','仪式','风水','心性'].map(t=>{
        const rs=DB.remedy.filter(r=>r.type===t);
        return `<div style="margin-bottom:8px"><div class="part-title">${t}类</div>
          <div class="remedy-grid">${rs.map(r=>`<div class="remedy"><div class="rt">${r.title}</div><div class="rd">${r.desc}</div></div>`).join('')}</div></div>`;
      }).join('');
      html=`<div class="kv"><span class="k">生肖</span><span class="v">${sx}</span></div>
        <div class="kv"><span class="k">2026 丙午（马）年</span><span class="v" style="color:var(--red)">${tp}</span></div>
        <div class="tip">犯太岁之年宜低调谨慎。以下为民俗做法介绍（非功效承诺，均属民俗文化展示）：</div>${cards}`;
    } else {
      html=`<div class="kv"><span class="k">生肖</span><span class="v">${sx}</span></div>
        <div class="kv"><span class="k">2026 丙午（马）年</span><span class="v" style="color:var(--green)">不犯太岁</span></div>
        <div class="tip">今年与太岁无冲犯，平顺之年仍宜：「积善、谨言、守常」。《太上感应篇》云：「祸福无门，惟人自召。」</div>
        <div class="remedy-grid">${DB.remedy.filter(r=>r.type==='心性').map(r=>`<div class="remedy"><div class="rt">${r.title}</div><div class="rd">${r.desc}</div></div>`).join('')}</div>`;
    }
    $('#xj-taisui').innerHTML=`<div class="card" style="margin-top:12px">${html}</div>`;
  }
  function solveProblem() {
    const type=$('#xj-type').value, by=$('#xj-by').value.trim(), desc=$('#xj-desc').value.trim();
    const cats=PROBLEM_MAP[type]||['心性'];
    let fanInfo='';
    if(by){
      const sx=shengxiaoOf(+by);
      const flow=DB.taisui.find(t=>t.ganzhi==='丙午');
      const chong=(flow.chong||'').split(/[,、]/).map(s=>s.trim());
      if(chong.includes(sx)) fanInfo=`<div class="tip" style="color:var(--red)">注意：你（生肖 ${sx}）2026 丙午年犯太岁，问题解法须叠加「安太岁」为宜。</div>`;
    }
    // 命理维度
    let lifeNote='';
    if(App.myBazi){ lifeNote=`<div class="tip">结合你的八字（日主 ${App.myBazi.r.dayMaster}${App.myBazi.r.dayMasterWX}，喜用 ${App.myBazi.r.preferWX.join('、')}）：${type==='健康'?'宜养足精气、调和作息':type==='财运'?'喜用'+App.myBazi.r.preferWX.join('、')+'，可多用对应五行之物':type==='事业'?'顺势而为，忌强出头':'修心积德为本'}。</div>`; }
    const cards=cats.map(t=>{
      const rs=DB.remedy.filter(r=>r.type===t);
      const tailored=rs.map(r=>`<div class="remedy"><div class="rt">${r.title}</div><div class="rd">${r.desc}${desc&&desc.includes(r.title)?'（与你的描述相呼应）':''}</div></div>`).join('');
      return `<div style="margin-bottom:8px"><div class="part-title">${t}类</div><div class="remedy-grid">${tailored}</div></div>`;
    }).join('');
    const sp=DB.content.find(c=>c.module==='taisui')||{speaker:'',text:''};
    $('#xj-ans').innerHTML=`<div class="card" style="margin-top:12px">
      <h3>「${type}」问题化解方案</h3>
      ${fanInfo}${lifeNote}${cards}
      <div class="muted">「${sp.text}」<br><span class="tag">${sp.speaker}</span></div>
      <div class="tip">以上为民俗文化参考，非科学论断；现实问题请优先寻求专业与科学帮助。</div></div>`;
    runReason('xiaoji', { type, desc, by }, { title: '求解方案 · 推理链', host: '#xj-ans' });
  }

  /* ===================== 占（六爻问卦 + 紫微速查） ===================== */
  const TRI_NAME = { '111': '乾', '110': '兑', '101': '离', '100': '震', '011': '巽', '010': '坎', '001': '艮', '000': '坤' };
  const triName = (bits) => TRI_NAME[bits] || '';
  const guaLookup = (lower, upper) => (DB.gua || []).find(g => g.lower === lower && g.upper === upper) || null;
  function tossLines() {
    // 三枚铜钱摇六次（自下而上）：一背=少阳、两背=少阴、三背=老阳（动）、零背=老阴（动）
    const lines = []; const moving = [];
    for (let i = 1; i <= 6; i++) {
      const backs = [0, 0, 0].map(() => (Math.random() < 0.5 ? 1 : 0)).reduce((a, b) => a + b, 0);
      lines.push(backs === 1 || backs === 3 ? 1 : 0);
      if (backs === 3 || backs === 0) moving.push(i);
    }
    return { lines, moving };
  }
  function renderZhanyi() {
    const zw = DB.ziwei || [];
    content.innerHTML = `
      <div class="card"><h3>六爻问卦（民俗演示）</h3>
        <label>所占何事（可空，仅作记录）</label>
        <input id="zy-q" placeholder="例如：近期求职是否顺利" />
        <button class="btn" id="zy-go">摇卦</button>
        <div class="tip">三枚铜钱摇六次自下而上成卦；三背为老阳、三字为老阴，皆为动爻。卦解属民俗文化，非科学论断。</div>
      </div>
      <div id="zy-result"></div>
      <div class="card"><h3>紫微星曜速查（知识库浏览）</h3>
        <div class="muted">星曜资料库共 ${zw.length} 颗；完整紫微排盘尚未收录，此处为星曜性质速查。</div>
        <div id="zy-zw"></div>
      </div>`;
    const cats = [...new Set(zw.map(s => s.nature || '中性'))];
    $('#zy-zw').innerHTML = cats.map(c => `<div class="part-title">${c}</div>` +
      zw.filter(s => (s.nature || '中性') === c)
        .map(s => `<div class="feat"><div class="ft">${esc(s.star)} <span class="tag">${esc(s.wuxing || '')}</span></div><div class="fm">${esc(s.meaning || '')}</div></div>`).join('')).join('');
    $('#zy-go').onclick = doLiuyao;
  }
  function doLiuyao() {
    const question = $('#zy-q').value.trim();
    const { lines, moving } = tossLines();
    const lower = triName(lines.slice(0, 3).join(''));
    const upper = triName(lines.slice(3).join(''));
    const ben = guaLookup(lower, upper);
    if (!ben) { $('#zy-result').innerHTML = '<div class="card"><div class="muted">卦象解析失败，请重摇。</div></div>'; return; }
    let changed = null;
    if (moving.length) {
      const flipped = lines.slice();
      moving.forEach(n => { flipped[n - 1] = flipped[n - 1] ? 0 : 1; });
      changed = guaLookup(triName(flipped.slice(0, 3).join('')), triName(flipped.slice(3).join('')));
    }
    // 纳甲排盘（京房八宫 + 占卦当日日干起六兽）
    const now = new Date();
    const dayGan = Bazi.calc(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), 0).dayPillar[0];
    const najia = window.Najia ? Najia.compute(lines, dayGan) : null;
    // 互/错/综卦
    const guaName = (ls) => { const g = guaLookup(triName(ls.slice(0, 3).join('')), triName(ls.slice(3).join(''))); return g ? g.name : '?'; };
    const huName = guaName([lines[1], lines[2], lines[3], lines[2], lines[3], lines[4]]);
    const cuoName = guaName(lines.map(v => (v ? 0 : 1)));
    const zongName = guaName(lines.slice().reverse());
    const lineHtml = lines.map((v, i) => {
      const isMoving = moving.includes(i + 1);
      return `<div class="yao-line ${v ? 'yang' : 'yin'}${isMoving ? ' moving' : ''}"></div>`;
    }).reverse().join('');
    const najiaRows = najia ? najia.rows.slice().reverse().map(r =>
      `<div class="kv"><span class="k">${r.liushou} · ${r.liuqin} · ${r.ganzhi}（${r.wuxing}）</span><span class="v">${r.shiYing || ''}</span></div>`).join('') : '';
    const yaoQuote = (seq, no) => { const y = (DB.guayao || []).find(x => x.gua_seq === seq && x.line_no === no); return y ? `${y.position}：${y.text}` : ''; };
    const duanYao = moving.length ? moving.map(no => yaoQuote(ben.seq, no)).filter(Boolean).map(t => `<div class="feat"><div class="ft">动爻爻辞</div><div class="fm">${esc(t)}</div></div>`).join('') : '';
    $('#zy-result').innerHTML = `<div class="card"><h3>卦象</h3>
      <div class="yao-stack">${lineHtml}</div>
      <div class="kv"><span class="k">本卦</span><span class="v">${ben.name}（上${ben.upper}下${ben.lower}·${ben.wuxing}）</span></div>
      ${changed ? `<div class="kv"><span class="k">变卦</span><span class="v">${changed.name}（上${changed.upper}下${changed.lower}·${changed.wuxing}）</span></div>` : '<div class="kv"><span class="k">动爻</span><span class="v">六爻安静</span></div>'}
      <div class="kv"><span class="k">互 · 错 · 综</span><span class="v">${huName} · ${cuoName} · ${zongName}</span></div>
      ${ben.guaci ? `<div class="tip">卦辞：${esc(ben.guaci)}</div>` : ''}
      ${duanYao}
      ${najia ? `<div class="part-title">纳甲排盘（${najia.palace}宫 · ${najia.role} · 世${najia.shi}应${najia.ying}）</div>${najiaRows}` : ''}
      <div class="tip">卦辞爻辞引自《周易》原文；纳甲世应六亲六兽属京房六爻体系，六兽按占卦当日日干起。民俗文化演示，非科学论断。</div></div>`;
    runReason('liuyao', { question, ben, changed, changingLines: moving, najia, dayGan }, { title: '六爻问卦 · 推理链', host: '#zy-result' });
  }

  /* ===================== 心（十六型气质测验） ===================== */
  let _quiz = null; // { i, answers[] }
  const MB_SCALE = ['非常不同意', '不同意', '一般', '同意', '非常同意'];
  function loadMbtiSaved() {
    try {
      const s = JSON.parse(localStorage.getItem('xuanxue.mbti') || 'null');
      if (s && s.code && window.Mbti && Mbti.TYPES[s.code]) return s;
    } catch (e) { /* 忽略 */ }
    return null;
  }
  function renderXin() {
    const saved = loadMbtiSaved();
    content.innerHTML = `
      <div class="card"><h3>十六型气质 · 荣格类型倾向</h3>
        <div class="muted">48 题 · 约 6 分钟 · 5 级量表。基于荣格类型学的<b>自编趣味量表</b>：结果描述偏好而非能力，重测可能变化，非科学诊断，不得用于选拔、招聘、婚配等评判用途。</div>
        ${saved ? `<div class="card" style="margin-top:10px"><h3>上次结果</h3>
          <div class="kv"><span class="k">类型</span><span class="v">${esc(saved.code)} · ${esc(saved.name)}</span></div>
          <button class="btn ghost" id="mb-redo">重新测验</button></div>` : ''}
        <button class="btn" id="mb-start">${saved ? '再次测验' : '开始测验'}</button>
      </div>
      <div id="mb-quiz"></div>
      <div id="mb-result"></div>`;
    $('#mb-start').onclick = startMbtiQuiz;
    if ($('#mb-redo')) $('#mb-redo').onclick = startMbtiQuiz;
  }
  function startMbtiQuiz() {
    _quiz = { i: 0, answers: new Array(Mbti.QUESTIONS.length).fill(0), form: Mbti.sampleForm() };
    renderQuizQ();
  }
  function renderQuizQ() {
    const q = _quiz.form.items[_quiz.i];
    const host = $('#mb-quiz');
    const dimName = q.dim === 'EI' ? '能量来向' : q.dim === 'SN' ? '信息取向' : q.dim === 'TF' ? '决策依据' : '生活安排';
    host.innerHTML = `<div class="card">
      <div class="mb-progress"><i style="width:${(_quiz.i / Mbti.QUESTIONS.length) * 100}%"></i></div>
      <div class="muted">第 ${_quiz.i + 1} / ${Mbti.QUESTIONS.length} 题 · ${dimName}</div>
      <div class="mb-q">${esc(q.text)}</div>
      <div id="mb-opts">${[1, 2, 3, 4, 5].map(v => `<button class="btn ghost mb-opt" data-v="${v}">${MB_SCALE[v - 1]}</button>`).join('')}</div>
      ${_quiz.i > 0 ? '<button class="btn ghost" id="mb-prev">← 上一题</button>' : ''}
    </div>`;
    host.querySelectorAll('.mb-opt').forEach(b => b.onclick = () => answerQuiz(+b.dataset.v));
    const prev = $('#mb-prev');
    if (prev) prev.onclick = () => { _quiz.i--; renderQuizQ(); };
  }
  function answerQuiz(v) {
    _quiz.answers[_quiz.i] = v;
    if (_quiz.i < Mbti.QUESTIONS.length - 1) { _quiz.i++; renderQuizQ(); return; }
    finishMbtiQuiz();
  }
  function finishMbtiQuiz() {
    const answers = _quiz.answers.slice();
    const s = Mbti.score(answers, _quiz.form);
    const t = s.type;
    try { localStorage.setItem('xuanxue.mbti', JSON.stringify({ code: s.code, name: t.name, at: Date.now() })); } catch (e) { /* 隐私模式 */ }
    track('mbti');
    $('#mb-quiz').innerHTML = '';
    const letters = s.code.split('').map((L, i) => `<div class="mb-letter" style="animation-delay:${i * 0.12}s">${L}</div>`).join('');
    const dimBars = Mbti.DIMS.map(d => {
      const p = Math.round(((s.dims[d].score + 1) / 2) * 100);
      const info = Mbti.DIM_INFO[d];
      return `<div class="mb-dim"><div class="mb-dim-h"><span>${esc(info.pos.split('（')[0])}</span><span>${esc(info.neg.split('（')[0])}</span></div>
        <div class="mb-dim-bar"><i style="width:${p}%"></i></div>
        <div class="mb-dim-s">α ${s.dims[d].alpha.toFixed(2)}</div></div>`;
    }).join('');
    const bz = App.myBazi;
    const baziCard = bz ? `<div class="card"><h3>八字对照（民俗视角 · 仅供玩味）</h3>
      <div class="row"><span class="tag">八字：日主 ${bz.r.dayMaster}（${bz.r.dayMasterWX}）· ${bz.r.strength} · 喜用 ${bz.r.preferWX.join('、')}</span></div>
      <div class="row"><span class="tag">气质：${s.code} · ${t.name} · 最强维 ${Mbti.DIMS.slice().sort((a, b) => s.dims[b].strength - s.dims[a].strength)[0]}</span></div>
      <div class="tip">两套体系各自独立、无换算关系，并列展示仅供对照玩味。</div></div>` : '';
    $('#mb-result').innerHTML = `
      <div class="card"><h3>你的气质类型</h3>
        <div class="mb-letters">${letters}</div>
        <div class="mb-type">${t.name} · ${esc(t.tag)}</div>
        ${s.clarity < 0.1 ? '<div class="tip" style="color:var(--cinnabar2)">你的作答倾向不明显（多选「一般」或方向摇摆），类型码仅供参考。</div>' : ''}
        <div class="muted" style="margin-top:8px">${esc(t.summary)}</div>
        <div style="margin-top:14px">${dimBars}</div>
        <div class="tip">α 为各维作答一致性（自编趣味量表，无常模）；类型描述偏好而非能力。</div>
        <div class="tip" style="color:var(--gold)">${esc(t.growth)}</div>
        <button class="btn ghost" id="mb-share">生成分享卡片（PNG）</button>
      </div>
      ${baziCard}`;
    $('#mb-share').onclick = () => drawMbtiCard(s, t);
    runReason('mbti', { answers, form: _quiz.form }, { title: '十六型气质 · 推理链', host: '#mb-result' });
    const host = $('#mb-result');
    if (host) host.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function drawMbtiCard(s, t) {
    const cv = document.createElement('canvas');
    cv.width = 750; cv.height = 1000;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 750, 1000);
    bg.addColorStop(0, '#141210'); bg.addColorStop(1, '#1d1a14');
    g.fillStyle = bg; g.fillRect(0, 0, 750, 1000);
    g.strokeStyle = 'rgba(212,175,106,.5)'; g.strokeRect(18, 18, 714, 964);
    g.textAlign = 'center';
    g.fillStyle = '#e9cf92'; g.font = '700 40px "Songti SC",serif';
    g.fillText('玄機 · 十六型氣質', 375, 96);
    s.code.split('').forEach((L, i) => {
      const x = 375 + (i - 1.5) * 120;
      g.strokeStyle = 'rgba(193,75,58,.55)'; g.strokeRect(x - 52, 150, 104, 120);
      g.fillStyle = '#f4efe4'; g.font = '800 64px "Songti SC",serif';
      g.fillText(L, x, 232);
    });
    g.fillStyle = '#e9cf92'; g.font = '700 44px "Songti SC",serif';
    g.fillText(t.name, 375, 340);
    g.fillStyle = '#a89d8a'; g.font = '26px "PingFang SC",sans-serif';
    g.fillText(t.tag, 375, 386);
    Mbti.DIMS.forEach((d, i) => {
      const p = (s.dims[d].score + 1) / 2, y = 470 + i * 90;
      const info = Mbti.DIM_INFO[d];
      g.textAlign = 'left';
      g.fillStyle = '#a89d8a'; g.font = '22px "PingFang SC",sans-serif';
      g.fillText(info.pos.split('（')[0], 60, y);
      g.textAlign = 'right';
      g.fillText(info.neg.split('（')[0], 690, y);
      g.fillStyle = 'rgba(236,217,168,.12)'; g.fillRect(60, y + 14, 630, 20);
      g.fillStyle = '#d4af6a'; g.fillRect(60, y + 14, Math.max(8, 630 * p), 20);
    });
    g.textAlign = 'center';
    g.fillStyle = 'rgba(168,157,138,.75)'; g.font = '18px "PingFang SC",sans-serif';
    g.fillText('※ 荣格类型倾向 · 趣味自我认知，非科学诊断', 375, 950);
    const a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = `玄机气质_${s.code}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ===================== 今日（每日动态 · 留存首页） ===================== */
  const WX_YI = {木:'规划、学习、晨行、布置',火:'社交、表达、晒背、行动',土:'整理、纳物、饮食有节',金:'决断、盘点、收纳、断舍离',水:'静思、阅读、近水、休养'};
  const WX_JI = {木:'怒气用事、久拖不决',火:'急躁冒进、口舌之争',土:'久坐懒散、思虑过度',金:'悲忧纠结、固执己见',水:'熬夜贪凉、优柔寡断'};
  const WX_DIR = {木:'东',火:'南',土:'中宫',金:'西',水:'北'};
  const WX_COLORTXT = {木:'青绿',火:'赤红',土:'明黄',金:'素白',水:'黑蓝'};
  function renderToday() {
    const now = new Date();
    const c = Bazi.calc(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), 0);
    const dw = c.dayMasterWX;
    const my = App.myBazi;
    content.innerHTML = `
      <div class="card">
        <h3>今日 · ${now.getMonth() + 1} 月 ${now.getDate()} 日</h3>
        <div class="pillars"><div class="pillar" style="max-width:50%;margin:0 auto"><div class="lab">今日日柱</div><div class="gz">${c.dayPillar}</div><div class="ss">日主五行 · ${dw}</div></div></div>
        <div class="kv"><span class="k">宜（民俗）</span><span class="v">${WX_YI[dw]}</span></div>
        <div class="kv"><span class="k">慎（民俗）</span><span class="v">${WX_JI[dw]}</span></div>
        <div class="tip">「宜/慎」由当日干支五行按民俗习惯演绎，属传统文化演示，非择吉结论。</div>
      </div>
      ${my ? `
      <div class="card">
        <h3>我的今日（结合八字喜用）</h3>
        <div class="kv"><span class="k">日主</span><span class="v w-${my.r.dayMasterWX}">${my.r.dayMaster}（${my.r.dayMasterWX}）</span></div>
        <div class="kv"><span class="k">喜用五行</span><span class="v">${my.r.preferWX.map(w=>`${w}·${WX_COLORTXT[w]}`).join('、')}</span></div>
        <div class="kv"><span class="k">民俗吉方</span><span class="v">${my.r.preferWX.map(w=>WX_DIR[w]).join('、')} 方</span></div>
        <div class="kv"><span class="k">喜用色</span><span class="v">${my.r.preferWX.map(w=>WX_COLORTXT[w]).join('、')}</span></div>
        <div class="tip">以上为「八字喜用 × 民俗方位色彩」的联想展示，非科学论断；可在「算命」更新或清除。</div>
      </div>` : `
      <div class="card"><h3>我的今日</h3><div class="muted">尚未保存八字。到「算命」排盘并保存后，这里会展示结合你喜用五行的每日色彩与方位联想。</div>
        <button class="btn ghost" data-go="suanming">去排盘</button></div>`}
      <div class="card"><h3>模块速览</h3>
        <div class="row">
          <button class="tag" data-go="suanming">八字排盘</button>
          <button class="tag" data-go="jiemeng">解梦</button>
          <button class="tag" data-go="fengshui">风水问答</button>
          <button class="tag" data-go="quzi">取名取字</button>
          <button class="tag" data-go="xiaoji">消灾问答</button>
        </div>
      </div>`;
    content.querySelectorAll('[data-go]').forEach(b => b.onclick = () => switchMod(b.dataset.go));
  }

  /* ===================== 问事（对话式 · AI 分层） =====================
   * 确定性引擎是事实来源；意图解析/古籍检索/文案组装在服务端 /api/ask 分层完成，
   * 前端只做呈现（SSE 分步：理解问题 → 引擎推演 → 古籍依据 → 回答）。 */
  let _askPanel = null;
  function ensureAsk() {
    if (_askPanel) return _askPanel;
    const root = document.getElementById('ask-root');
    if (!root) return null;
    root.innerHTML = `
      <button class="ask-fab" id="ask-fab" aria-label="问事">问</button>
      <div class="ask-panel" id="ask-panel">
        <div class="ask-head"><span>问事 · 引擎推演 + 古籍依据</span><button class="rm-x" id="ask-x" aria-label="关闭">×</button></div>
        <div class="ask-body" id="ask-body">
          <div class="ask-msg bot">可问我：八字排盘（附出生时间）、梦见某物、取名、风水布局、犯太岁化解。
例：「1995年6月15日10点 男 帮我看看八字」。
（民俗文化演示，非科学论断）</div>
        </div>
        <div class="ask-input-row">
          <input id="ask-input" placeholder="例如：梦见大水" />
          <button class="btn" id="ask-go">问</button>
        </div>
      </div>`;
    _askPanel = { root, fab: root.querySelector('#ask-fab'), panel: root.querySelector('#ask-panel'),
      body: root.querySelector('#ask-body'), input: root.querySelector('#ask-input'), open: false };
    const toggle = () => {
      _askPanel.open = !_askPanel.open;
      _askPanel.panel.classList.toggle('show', _askPanel.open);
      if (_askPanel.open) _askPanel.input.focus();
    };
    _askPanel.fab.onclick = toggle;
    root.querySelector('#ask-x').onclick = toggle;
    root.querySelector('#ask-go').onclick = askSend;
    _askPanel.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') askSend(); });
    return _askPanel;
  }
  function askMsg(cls, html) {
    const p = ensureAsk(); if (!p) return null;
    const d = document.createElement('div');
    d.className = 'ask-msg ' + cls;
    d.innerHTML = html;
    p.body.appendChild(d);
    p.body.scrollTop = p.body.scrollHeight;
    return d;
  }
  function askSend() {
    const p = ensureAsk(); if (!p) return;
    const q = p.input.value.trim(); if (!q) return;
    p.input.value = '';
    track('ask');
    if (window.__DB_SOURCE !== 'api') {
      askMsg('bot', '对话问事需要后端 API 运行（当前为本地回退模式）。');
      return;
    }
    askMsg('user', esc(q));
    const prog = askMsg('bot', '<span class="ask-stage">理解问题…</span>');
    const stage = (t) => { if (prog) { prog.innerHTML = '<span class="ask-stage">' + esc(t) + '</span>'; p.body.scrollTop = p.body.scrollHeight; } };
    fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) })
      .then(async (resp) => {
        if (!resp.ok || !resp.body) throw new Error('HTTP ' + resp.status);
        const reader = resp.body.getReader();
        const dec = new TextDecoder();
        let buf = '', answer = null, result = null, evidence = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const frame = buf.slice(0, idx); buf = buf.slice(idx + 2);
            const m = /^event: (.+)\ndata: (.*)$/s.exec(frame);
            if (!m) continue;
            const ev = m[1]; let data = {};
            try { data = JSON.parse(m[2]); } catch (e) { continue; }
            if (ev === 'intent') stage(data.ok ? `识别为「${data.modal}」· 引擎推演中…` : '未能识别问题');
            else if (ev === 'engine') stage('引擎推演完成 · 检索古籍依据…');
            else if (ev === 'evidence') { evidence = data.evidence || []; stage(`命中古籍依据 ${evidence.length} 条 · 组织回答…`); }
            else if (ev === 'answer') { answer = data.answer; result = data.result; }
          }
        }
        if (prog) prog.remove();
        if (answer) {
          const refs = (result && result.refs || []);
          const msg = askMsg('bot',
            `<div class="ask-answer">${esc(answer)}</div>` +
            (result ? `<button class="btn ghost ask-trace">查看依据（象数理占 · ${refs.length} 条溯源）</button>` : ''));
          const btn = msg && msg.querySelector('.ask-trace');
          if (btn && result) btn.onclick = () => showReason(result, { title: '问事 · 推理链' });
        } else {
          askMsg('bot', '推演未完成，请重试。');
        }
      })
      .catch((e) => { if (prog) prog.innerHTML = '推演服务不可用：' + esc(String(e.message || e)); });
  }

  /* ===================== tab 控制 ===================== */
  // 顶部合规提示条（可关闭，状态存本机）
  try {
    const nb = document.getElementById('notice');
    if (nb && localStorage.getItem('xuanxue.noticeClosed') === '1') nb.style.display = 'none';
    const nx = document.getElementById('notice-x');
    if (nx) nx.onclick = () => { nb.style.display = 'none'; try { localStorage.setItem('xuanxue.noticeClosed', '1'); } catch (e) { /* 隐私模式 */ } };
  } catch (e) { /* localStorage 不可用 */ }
  const MODS = { today: renderToday, suanming: renderSuanming, kanxiang: renderKanxiang, fengshui: renderFengshui, quzi: renderQuzi, jiemeng: renderJiemeng, xiaoji: renderXiaoji, zhan: renderZhanyi, xin: renderXin };
  function switchMod(m){ document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.mod===m)); (MODS[m]||renderToday)(); content.scrollTop=0; content.style.animation='none'; void content.offsetWidth; content.style.animation=''; }
  document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>switchMod(t.dataset.mod));
  switchMod('today');
  ensureAsk();
})();
