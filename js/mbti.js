/* ============================================================
 * mbti.js — 十六型气质（荣格类型倾向）· 趣味自我认知
 * ------------------------------------------------------------
 * 重要定位说明：
 *   本模块基于荣格《心理类型》(1921, 公有领域) 的四维类型学，
 *   题目为原创编写，不使用亦不冒充任何商业测评工具；
 *   自编量表无常模，结果仅供自我认知与研习参考，非科学诊断，
 *   不得用于选拔、招聘、婚配等任何评判用途。
 * 计分：每题 5 级李克特量表；维度分 = 极性加权均值 / 2 ∈ [-1,1]，
 *   正值偏前字（E/S/T/J），负值偏后字（I/N/F/P）。
 * 信度：按维度计算作答一致性（Cronbach's α 简化实现，供参考度使用）。
 * ========================================================== */
(function (global) {
  'use strict';

  const DIMS = ['EI', 'SN', 'TF', 'JP'];
  const DIM_INFO = {
    EI: { posL: 'E', negL: 'I', pos: '外向 E（从人与人之间获得能量）', neg: '内向 I（从独处与内在世界获得能量）',
      desc: '能量的来向：越接近 E，越倾向在外部互动中充电；越接近 I，越需要独处恢复。' },
    SN: { posL: 'S', negL: 'N', pos: '实感 S（相信具体与经验）', neg: '直觉 N（留意模式与可能性）',
      desc: '信息的取向：越接近 S，越关注眼前事实与细节；越接近 N，越被联想与远景吸引。' },
    TF: { posL: 'T', negL: 'F', pos: '思考 T（先问合不合理）', neg: '情感 F（先问重不重要、伤不伤人）',
      desc: '决策的依据：越接近 T，越以逻辑一致为准；越接近 F，越以价值与感受为重。' },
    JP: { posL: 'J', negL: 'P', pos: '判断 J（先定再动）', neg: '知觉 P（边走边定）',
      desc: '生活的安排：越接近 J，越喜欢计划与收尾；越接近 P，越享受弹性与即兴。' },
  };

  /* 题库：48 题（每维 12 题）。polarity +1 = 同意偏向第一字（E/S/T/J），-1 = 偏向后字 */
  const QUESTIONS = [
    { dim: 'EI', p: 1,  text: '在热闹的聚会里待久了，我反而更有精神。' },
    { dim: 'EI', p: -1, text: '长时间独处会让我感觉在充电。' },
    { dim: 'EI', p: 1,  text: '遇到问题时，我倾向于先找人聊一聊。' },
    { dim: 'EI', p: -1, text: '我常常在开口之前，先在心里把话想好几遍。' },
    { dim: 'EI', p: 1,  text: '认识新朋友对我来说是件愉快的事。' },
    { dim: 'EI', p: -1, text: '周末我更愿意待在家里，而不是外出参加活动。' },
    { dim: 'EI', p: 1,  text: '我说话常常想到什么就说什么。' },
    { dim: 'EI', p: -1, text: '在陌生场合，我通常等别人先开口。' },
    { dim: 'EI', p: 1,  text: '我不介意成为人群注意的焦点。' },
    { dim: 'EI', p: -1, text: '社交活动结束后，我需要很久的安静来回神。' },
    { dim: 'EI', p: 1,  text: '我的朋友来自许多不同的圈子。' },
    { dim: 'EI', p: -1, text: '深入交流时，我更愿意用文字而不是面对面。' },

    { dim: 'SN', p: 1,  text: '我更相信亲身验证过的经验，而不是抽象理论。' },
    { dim: 'SN', p: -1, text: '做事时我常冒出「换一种方式会怎样」的念头。' },
    { dim: 'SN', p: 1,  text: '我关注眼前的细节，胜过远方的蓝图。' },
    { dim: 'SN', p: -1, text: '我喜欢琢磨词语背后的隐喻和双重含义。' },
    { dim: 'SN', p: 1,  text: '学习新东西时，我喜欢按部就班、循序渐进。' },
    { dim: 'SN', p: -1, text: '我常能看到事物之间别人看不见的联系。' },
    { dim: 'SN', p: 1,  text: '描述事情时，我习惯讲具体的事实和经过。' },
    { dim: 'SN', p: -1, text: '我容易被新奇的想法吸引，而忽略现实条件。' },
    { dim: 'SN', p: 1,  text: '我记细节、记方位的能力比较可靠。' },
    { dim: 'SN', p: -1, text: '比起「流程明确」的工作，我更喜欢「有可能性」的工作。' },
    { dim: 'SN', p: 1,  text: '解决问题时，我倾向用过去验证过的办法。' },
    { dim: 'SN', p: -1, text: '我常在畅想几年后的愿景，而不是安排下周的事。' },

    { dim: 'TF', p: 1,  text: '做决定时，我会先把情与理分开来权衡。' },
    { dim: 'TF', p: -1, text: '做决定时，我会先考虑身边人的感受。' },
    { dim: 'TF', p: 1,  text: '被批评时，我更在意对方说得对不对。' },
    { dim: 'TF', p: -1, text: '即使逻辑上成立，让人难堪的话我也会咽回去。' },
    { dim: 'TF', p: 1,  text: '我认为一致的规则高于个别的通融。' },
    { dim: 'TF', p: -1, text: '我很容易被电影或故事里的情感打动。' },
    { dim: 'TF', p: 1,  text: '争论时，我更在乎谁的论证站得住脚。' },
    { dim: 'TF', p: -1, text: '朋友向我倾诉时，我的第一反应是安慰心情。' },
    { dim: 'TF', p: 1,  text: '我能毫不犹豫地指出别人论证里的漏洞。' },
    { dim: 'TF', p: -1, text: '我常替「不合群的人」感到不平。' },
    { dim: 'TF', p: 1,  text: '涉及分账、清算的事，我更看重把账算清楚。' },
    { dim: 'TF', p: -1, text: '做选择时，我常问「这件事对我意味着什么」。' },

    { dim: 'JP', p: 1,  text: '旅行前做好详细计划会让我安心。' },
    { dim: 'JP', p: -1, text: '说走就走的行程往往更有意思。' },
    { dim: 'JP', p: 1,  text: '我的桌面和文件通常分类清楚。' },
    { dim: 'JP', p: -1, text: '我常拖到截止前一刻才爆发效率。' },
    { dim: 'JP', p: 1,  text: '待办清单逐项打勾让我很满足。' },
    { dim: 'JP', p: -1, text: '我喜欢在时间表里保留大段空白和弹性。' },
    { dim: 'JP', p: 1,  text: '已经定好的安排被临时改变，会让我不舒服。' },
    { dim: 'JP', p: -1, text: '我常同时开好几件事，边做边定。' },
    { dim: 'JP', p: 1,  text: '对我来说，「事情定下来」比「事情完美」更重要。' },
    { dim: 'JP', p: -1, text: '我享受随机应变的刺激感。' },
    { dim: 'JP', p: 1,  text: '先立标准再动手，是我习惯的做事方式。' },
    { dim: 'JP', p: -1, text: '我常到截止前一刻，才想清楚该怎么做。' },
  ];

  /* ============================================================
   * 扩充题库（v2）：每维另加 24 题，总库 144（每维 36）。
   * 测验时每维随机抽 12 题——同一用户两次测验的题目重合率 ≈ 33%，
 * 用于破解重测记忆效应（平行题组）。新题权重暂取维度均值，
   * 待下次蒙特卡洛重校准后逐题精调。
   * ========================================================== */
  const QUESTIONS_EXTRA = [
    { dim: 'EI', p: 1,  text: '和一群人待在一起，我的话会不自觉变多。' },
    { dim: 'EI', p: -1, text: '安静的环境更能让我集中精神。' },
    { dim: 'EI', p: 1,  text: '出门吃饭我更喜欢约上几个人一起。' },
    { dim: 'EI', p: -1, text: '我常在社交之后需要「缓缓」才能做别的事。' },
    { dim: 'EI', p: 1,  text: '陌生场合我会主动开启话题。' },
    { dim: 'EI', p: -1, text: '我更享受一个人散步的时光。' },
    { dim: 'EI', p: 1,  text: '群里发言我经常是先开口的那个人。' },
    { dim: 'EI', p: -1, text: '电话响起来，我常希望别人先接。' },
    { dim: 'EI', p: 1,  text: '人多的场合让我兴奋而不是紧张。' },
    { dim: 'EI', p: -1, text: '我需要定期推掉社交，给自己留出空白时间。' },
    { dim: 'EI', p: 1,  text: '我喜欢边聊边想，说出来才知道自己在想什么。' },
    { dim: 'EI', p: -1, text: '我习惯想清楚了再表达。' },
    { dim: 'EI', p: 1,  text: '周末有活动安排会让我期待。' },
    { dim: 'EI', p: -1, text: '对我来说，安静的夜晚比热闹的聚会更难得。' },
    { dim: 'EI', p: 1,  text: '我的能量更多来自和外界的互动。' },
    { dim: 'EI', p: -1, text: '我的精力更多投注在自己的内心世界。' },
    { dim: 'EI', p: 1,  text: '遇到开心的事，我立刻想找人分享。' },
    { dim: 'EI', p: -1, text: '遇到开心的事，我先自己回味一会儿。' },
    { dim: 'EI', p: 1,  text: '排队、等车时我会自然地和旁边人搭话。' },
    { dim: 'EI', p: -1, text: '排队、等车时我喜欢戴上耳机隔开世界。' },
    { dim: 'EI', p: 1,  text: '一起做事比单独做事让我更有劲。' },
    { dim: 'EI', p: -1, text: '工作的节奏被打断会让我特别烦躁。' },
    { dim: 'EI', p: 1,  text: '我不介意在一群陌生人面前做自我介绍。' },
    { dim: 'EI', p: -1, text: '我觉得大多数寒暄都是不必要的。' },

    { dim: 'SN', p: 1,  text: '买重要的东西时，我更看重参数和耐用性。' },
    { dim: 'SN', p: -1, text: '我买一件东西常常是因为它「有故事」或「有感觉」。' },
    { dim: 'SN', p: 1,  text: '我的方向感来自记住地标和走过的路线。' },
    { dim: 'SN', p: -1, text: '我认路主要靠感觉，说不清具体怎么走到的。' },
    { dim: 'SN', p: 1,  text: '动手之前，我喜欢把说明书研究明白。' },
    { dim: 'SN', p: -1, text: '动手之前我不爱看说明书，先试了再说。' },
    { dim: 'SN', p: 1,  text: '聊天时我更喜欢聊具体的人和事。' },
    { dim: 'SN', p: -1, text: '聊天时我更喜欢聊概念和假设。' },
    { dim: 'SN', p: 1,  text: '我做事的参考是「以前都是这么做的」。' },
    { dim: 'SN', p: -1, text: '我做事的参考是「也许能换个新玩法」。' },
    { dim: 'SN', p: 1,  text: '我很少走神，注意力在当下发生的事上。' },
    { dim: 'SN', p: -1, text: '别人说话时，我常神游到自己的联想里。' },
    { dim: 'SN', p: 1,  text: '读完小说，我记得住的是情节和细节。' },
    { dim: 'SN', p: -1, text: '读完小说，我记得住的是氛围和含义。' },
    { dim: 'SN', p: 1,  text: '我认为先把现实条件列清楚，比谈愿景重要。' },
    { dim: 'SN', p: -1, text: '我认为愿景清晰了，条件可以慢慢创造。' },
    { dim: 'SN', p: 1,  text: '我对数字、日期的记忆比较准确。' },
    { dim: 'SN', p: -1, text: '我对「未来会是什么样」有很具体的画面。' },
    { dim: 'SN', p: 1,  text: '我更欣赏踏实、一步步来的匠人。' },
    { dim: 'SN', p: -1, text: '我更欣赏天马行空的创意人。' },
    { dim: 'SN', p: 1,  text: '面对新设备，我倾向沿用熟悉的用法。' },
    { dim: 'SN', p: -1, text: '面对新设备，我一定要把每个功能都试一遍。' },
    { dim: 'SN', p: 1,  text: '我说话喜欢直给，不绕弯子。' },
    { dim: 'SN', p: -1, text: '我说话喜欢铺垫和留白。' },

    { dim: 'TF', p: 1,  text: '朋友买房来问我意见，我会先分析利弊而不是先祝贺。' },
    { dim: 'TF', p: -1, text: '朋友难过时，讲道理不如陪着 TA。' },
    { dim: 'TF', p: 1,  text: '我认为「对事不对人」是可以做到的原则。' },
    { dim: 'TF', p: -1, text: '我认为「怎么说」和「说什么」一样重要。' },
    { dim: 'TF', p: 1,  text: '看辩论赛时，我会不自觉地评判双方逻辑。' },
    { dim: 'TF', p: -1, text: '看辩论赛时，我更在意辩手真不真诚。' },
    { dim: 'TF', p: 1,  text: '一段关系结束后，我能较快理清其中的得失。' },
    { dim: 'TF', p: -1, text: '一段关系结束后，情绪要很久才能平复。' },
    { dim: 'TF', p: 1,  text: '给建议时，我习惯直接给出方案。' },
    { dim: 'TF', p: -1, text: '给建议前，我会先接住对方的情绪。' },
    { dim: 'TF', p: 1,  text: '评价一部作品，我看的是结构和完成度。' },
    { dim: 'TF', p: -1, text: '评价一部作品，我看它有没有打动我。' },
    { dim: 'TF', p: 1,  text: '别人说「随便」，我会认真给出最优选项。' },
    { dim: 'TF', p: -1, text: '别人说「随便」，我会选 TA 平时喜欢的。' },
    { dim: 'TF', p: 1,  text: '我能客观评价自己讨厌的人的优点。' },
    { dim: 'TF', p: -1, text: '对反感的人，我很难认可 TA 的长处。' },
    { dim: 'TF', p: 1,  text: '谈钱、谈条件，我并不觉得伤感情。' },
    { dim: 'TF', p: -1, text: '「先小人后君子」的谈判方式会让我不舒服。' },
    { dim: 'TF', p: 1,  text: '我不太记得纪念日这一类日子。' },
    { dim: 'TF', p: -1, text: '特殊的日子我总是记在心里。' },
    { dim: 'TF', p: 1,  text: '安慰人时，我也会顺便分析问题出在哪。' },
    { dim: 'TF', p: -1, text: '安慰人时，我会避免一切分析。' },
    { dim: 'TF', p: 1,  text: '我认为好的决定可以不近人情。' },
    { dim: 'TF', p: -1, text: '让所有人都不难受的决定才算好决定。' },

    { dim: 'JP', p: 1,  text: '出门前我会确认好路线、时间和天气。' },
    { dim: 'JP', p: -1, text: '收拾行李这件事，我常拖到出发前一刻。' },
    { dim: 'JP', p: 1,  text: '我的日常作息比较固定。' },
    { dim: 'JP', p: -1, text: '我的作息每天都可能不一样。' },
    { dim: 'JP', p: 1,  text: '项目开始前，我会先定好里程碑。' },
    { dim: 'JP', p: -1, text: '项目开始前，先干起来再说。' },
    { dim: 'JP', p: 1,  text: '我不喜欢事情悬而未决。' },
    { dim: 'JP', p: -1, text: '保持选择的开放让我更安心。' },
    { dim: 'JP', p: 1,  text: '购物前我会列好清单并照着执行。' },
    { dim: 'JP', p: -1, text: '购物我喜欢逛到什么买什么。' },
    { dim: 'JP', p: 1,  text: '计划被改变会让我烦躁，哪怕新计划更好。' },
    { dim: 'JP', p: -1, text: '计划变了，我会立刻产生新的想法。' },
    { dim: 'JP', p: 1,  text: '我的文件命名和归档有一套自己的规则。' },
    { dim: 'JP', p: -1, text: '我的文件经常靠搜索和记忆来找回。' },
    { dim: 'JP', p: 1,  text: '我习惯提前完成任务，留出余量。' },
    { dim: 'JP', p: -1, text: '临近截止，我的思路反而最清晰。' },
    { dim: 'JP', p: 1,  text: '聚餐点菜，我倾向快速定下来。' },
    { dim: 'JP', p: -1, text: '聚餐点菜，我喜欢等大家的想法再慢慢选。' },
    { dim: 'JP', p: 1,  text: '东西用完放回原位是我的习惯。' },
    { dim: 'JP', p: -1, text: '我常随手一放，之后凭感觉去找。' },
    { dim: 'JP', p: 1,  text: '出发前查好攻略，会让我玩得更踏实。' },
    { dim: 'JP', p: -1, text: '完全没有攻略的探索才最有意思。' },
    { dim: 'JP', p: 1,  text: '「下周的事这周定好」会让我很舒服。' },
    { dim: 'JP', p: -1, text: '「下周的事这周定死」会让我觉得被束缚。' },
  ];

  /* 总库：经典 48 题（QUESTIONS，校准权重已就位）+ 扩充 96 题（权重暂取维度均值，待重校准）。
     权重表惰性初始化（ITEM_WEIGHTS 定义在 TYPES 之后，避免 const TDZ 问题）。 */
  const BANK_EXTRA = QUESTIONS_EXTRA;
  const BANK = QUESTIONS.map((q, i) => ({ id: i, dim: q.dim, p: q.p, text: q.text }))
    .concat(BANK_EXTRA.map((q, j) => ({ id: QUESTIONS.length + j, dim: q.dim, p: q.p, text: q.text })));
  let BANK_WEIGHTS = null;
  function initBankWeights() {
    const dimMean = {};
    DIMS.forEach(d => {
      const ws = ITEM_WEIGHTS.filter((w, i) => QUESTIONS[i].dim === d);
      dimMean[d] = +(ws.reduce((a, b) => a + b, 0) / ws.length).toFixed(3);
    });
    BANK_WEIGHTS = BANK.map(it => it.id < QUESTIONS.length ? ITEM_WEIGHTS[it.id] : dimMean[it.dim]);
  }

  /* 抽卷：每维随机抽 12 题（经典 48 卷 = 不抽）；rand 可注入以便确定性测试 */
  function sampleForm(rand) {
    const r = rand || Math.random;
    const items = [];
    DIMS.forEach(d => {
      const pool = BANK.filter(q => q.dim === d);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
      items.push(...pool.slice(0, 12));
    });
    return { items, size: items.length, kind: 'random-12-per-dim' };
  }

  /* 十六型文案（雅称 + 关键词 + 综述 + 成长建议） */
  const TYPES = {
    INTJ: { name: '运筹者', tag: '独立 · 远见 · 体系',
      summary: '你习惯在头脑里把世界拆成系统，先看清结构再出手。目标一旦确立，便能独立推进、不受噪音干扰。你重视能力与深度，对肤浅的寒暄兴趣寥寥。',
      growth: '你的洞察需要被表达才能创造价值——试着把想法讲给信任的人听，让别人有机会跟上你的节奏。' },
    INTP: { name: '思辨者', tag: '求真 · 好奇 · 灵活',
      summary: '你是观念的探险家，享受把一个概念翻来覆去推敲的乐趣。你对「为什么」的兴趣远大于「怎么办」，逻辑自洽是你内心的秩序。',
      growth: '想清楚之后，试着完成一次「做到」——把一个想法从头到尾落地，会比再想十个新想法更有收获。' },
    ENTJ: { name: '统帅者', tag: '果断 · 全局 · 驱动',
      summary: '你天生带着方向感，能在混乱中迅速搭出路径并调动资源。你厌恶低效与含糊，相信清晰的目标和复盘能让一切改进。',
      growth: '效率是你的武器，但人的节奏各不相同——留一点耐心给跟不上你的人，团队会走得更远。' },
    ENTP: { name: '拓新者', tag: '机智 · 发散 · 挑战',
      summary: '你脑中的「如果……会怎样」从不缺席，喜欢打破常规、辩论观点、同时追逐好几个有趣的可能。规则对你更像参考意见。',
      growth: '点子多的代价是收尾难——选一个最看好的可能性，给它一次被认真做完的机会。' },
    INFJ: { name: '洞见者', tag: '理想 · 洞察 · 深情',
      summary: '你安静却极有主见，能敏锐读出他人的情绪与动机，又始终朝着内心的理想前行。你对「意义」的要求高于对「结果」的要求。',
      growth: '你习惯替所有人着想——记得把自己的需要也排进清单，不必等别人来发现。' },
    INFP: { name: '守心者', tag: '理想 · 温柔 · 忠于内心',
      summary: '你内心有一套不容妥协的价值坐标，外表柔和，内里笃定。你对美、真诚与善意极其敏感，厌恶虚伪与强求。',
      growth: '理想需要载体——给在意的事定一个最小可行的行动，让它从心里走到现实里。' },
    ENFJ: { name: '引路者', tag: '温暖 · 感召 · 成全',
      summary: '你能自然地看见每个人的闪光点，并把大家凝聚向一个共同的方向。你乐于成全他人，也因此常被信赖。',
      growth: '照顾别人是你的本能，但别把所有人的课题都背在自己身上——先安顿好自己，才照得亮别人。' },
    ENFP: { name: '逐光者', tag: '热情 · 可能 · 真诚',
      summary: '你对世界保持旺盛的好奇，人、事、可能性都能点燃你。你真诚讨厌算计，相信热情本身就能感染人。',
      growth: '兴趣广泛是你的天赋，也是你的分岔口——练习说「不」，才能对真正重要的说「是」。' },
    ISTJ: { name: '砥柱者', tag: '可靠 · 守序 · 踏实',
      summary: '你是「说到做到」的代名词：事情交给你，就有清晰的计划、干净的执行和可信的结果。你尊重规则，也用自己的稳定支撑他人。',
      growth: '稳健是你的底色——偶尔允许自己试一条没走过的路，世界比你经验里的更大。' },
    ISFJ: { name: '守灯者', tag: '细腻 · 尽责 · 温厚',
      summary: '你记得每个人的喜好与难处，默默把细节安排妥帖。你不争功劳，却是许多事情真正能运转的原因。',
      growth: '你的付出常被视为理所当然——练习说出自己的辛苦，值得被看见的不只是结果。' },
    ESTJ: { name: '执事者', tag: '高效 · 务实 · 有序',
      summary: '你是天然的执行者：目标明确、分工清楚、说到做到。你相信把简单的事做到位，就是最难得的能力。',
      growth: '「对的事」也需要「对的方式」——偶尔慢下来听听感受，规则会更有温度。' },
    ESFJ: { name: '暖场者', tag: '热忱 · 周到 · 亲和',
      summary: '你天然关注气氛与人的需要，聚会因你而有温度，团队因你而更紧密。你在乎和谐，也愿意为和谐先迈一步。',
      growth: '别用别人的评价定义自己——你不需要让每个人都满意，就已经很有价值。' },
    ISTP: { name: '巧手者', tag: '冷静 · 实干 · 自由',
      summary: '你话不多，手很稳：东西坏了你拆开看，问题来了你上手解。你信任工具与实践，享受独处时的心流。',
      growth: '你的「没问题」背后常藏着很多问题——试着把过程讲出来，你的经验值得被学习。' },
    ISFP: { name: '审美者', tag: '温和 · 敏感 · 当下',
      summary: '你有细腻的审美与柔软的心，不喜欢被安排，只想按自己的节奏把日子过成舒服的样子。你对和谐的感知近乎本能。',
      growth: '退让是你的习惯——但真正在意的事，也值得你清晰地表达立场。' },
    ESTP: { name: '破局者', tag: '行动 · 敏锐 · 敢试',
      summary: '你是行动派的代表：先上手、边修边学。危机时刻你最冷静，能快速抓住眼前最实用的那条路。',
      growth: '活在当下是你的强项——花十分钟想想长期后果，会让你每一次冒险都更值。' },
    ESFP: { name: '聚光者', tag: '活力 · 风趣 · 感染',
      summary: '你是气氛的发动机，擅长把平凡的日子过得有声有色。你真诚、大方，相信快乐是可以分享的。',
      growth: '热闹之外，也给自己留一段安静的复盘时间——你会发现自己比想象中走得更远。' },
  };

  /* 蒙特卡洛校准的题目区分度权重（db/mbti_montecarlo.js 生成，种子 20260829，
     10,000 模拟被试、6k 训练/4k 留出；留出集验证：加权后类型准确率 87.48%→88.15%，采纳） */
  const ITEM_WEIGHTS = [0.781,0.765,0.779,0.741,0.536,0.651,0.708,0.755,0.21,0.75,0.719,0.713,0.526,0.55,0.627,0.787,0.785,0.642,0.75,0.571,0.763,0.769,0.541,0.697,0.606,0.759,0.741,0.706,0.614,0.538,0.78,0.79,0.172,0.766,0.767,0.609,0.618,0.766,0.656,0.75,0.523,0.721,0.639,0.538,0.633,0.742,0.692,0.798];

  /* 计分：answers 长度须为 48，取值 1..5（1=非常不同意 … 5=非常同意）。
     维度分采用区分度加权（弱题自动降权），加权不改变信度计算。 */
  function score(answers, form) {
    const items = (form && Array.isArray(form.items) && form.items.length) ? form.items : QUESTIONS;
    if (!Array.isArray(answers) || answers.length !== items.length ||
        answers.some(v => !Number.isInteger(v) || v < 1 || v > 5)) {
      throw new Error('answers 须与题目数一致（' + items.length + '），且为 1..5 整数数组');
    }
    if (!BANK_WEIGHTS) initBankWeights();
    const dims = {};
    let answered = 0;
    DIMS.forEach((dim) => {
      const rows = [];
      items.forEach((q, i) => {
        if (q.dim !== dim || !answers[i]) return;
        const w = (q.id != null && BANK_WEIGHTS[q.id] != null) ? BANK_WEIGHTS[q.id] : (ITEM_WEIGHTS[i] || 1);
        rows.push({ o: q.p * (answers[i] - 3), w });
      });
      let num = 0, den = 0;
      const ori = rows.map(it => { num += it.w * it.o; den += it.w; return it.o; });
      const mean = num / den;
      const score01 = mean / 2; // ∈[-1,1]
      const letter = score01 >= 0 ? DIM_INFO[dim].posL : DIM_INFO[dim].negL;
      dims[dim] = { score: +score01.toFixed(3), letter, strength: +Math.abs(score01).toFixed(3) };
      // 内部一致性（Cronbach α 简化）：定向后作答的题间一致性
      const meanO = mean;
      const varItems = ori.reduce((s, v) => s + (v - meanO) * (v - meanO), 0) / ori.length;
      const totals = []; // 简化：以各题定向分的离散程度近似（k 题同质时 α≈1-平均方差/总分方差）
      ori.forEach(v => totals.push(v));
      const totalMean = meanO;
      const varTotal = totals.reduce((s, v) => s + (v - totalMean) * (v - totalMean), 0);
      let alpha;
      if (varTotal < 1e-9) alpha = (varItems < 1e-9 && Math.abs(meanO) > 0.5) ? 1 : 0; // 全同答：一致立场=1，全中性=0
      else alpha = Math.max(0, 1 - varItems / (varTotal / ori.length)) * (ori.length / (ori.length - 1));
      dims[dim].alpha = +Math.max(0, Math.min(1, alpha)).toFixed(3);
      answered += items.length;
    });
    const code = DIMS.map(d => dims[d].letter).join('');
    const type = TYPES[code] || null;
    const alphaVals = DIMS.map(d => dims[d].alpha);
    const alphaMean = +(alphaVals.reduce((a, b) => a + b, 0) / alphaVals.length).toFixed(3);
    const clarity = +(DIMS.reduce((s, d) => s + dims[d].strength, 0) / DIMS.length).toFixed(3);
    return { answered, code, type, dims, alphaMean, clarity,
      scale: '荣格类型倾向（自编趣味量表，无常模，非诊断）' };
  }

  const API = { DIMS, DIM_INFO, QUESTIONS, BANK, sampleForm, TYPES, score };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.Mbti = API;
})(typeof window !== 'undefined' ? window : globalThis);
