// 风格样板的内容：AI 听完口播后，从这期的内容里挑几句填进来，让样板图看起来就像这期视频本身。
// tools/make-samples.mjs 会用这些内容，把每套候选风格各画 4 个画面 + 一段 4 秒带音效的小动图。
export const SAMPLE = {
  // 4 个画面：全屏口播 + 章节卡 / 三点小卡 / 截图窗口 / 清单
  chapter: {part: 'PART 01', title: '先声后画', sub: '第一个：[先声后画]'},
  cards3: {kicker: 'DEMO · 3 POINTS', title: '这期讲三件事', items: ['先声后画', '一句一画', '音效同帧'], sub: '这期讲[三件事]'},
  window: {title: '分镜表', lines: ['0.0 – 3.2  全屏口播', '3.2 – 6.6  三张小卡', '6.6 – 9.0  章节卡'], highlight: 1, pill: '时间轴先定，画面再跟上', sub: '先把口播剪紧，再排画面'},
  list: {title: '音效规则', items: ['和动作同帧', '压在人声下面', '同一动作同一声'], sub: '音效只用[真实录音]'},
  compare: {
    title: '剪一条口播的差距',
    left: {label: '手动剪辑', tone: 'bad', items: ['逐帧拉关键帧', '一条剪 4 小时']},
    right: {label: 'AI 流水线', tone: 'good', items: ['按句自动对齐', '15 分钟出片']},
    pill: '省下 90% 机械时间',
    sub: '同样一条口播，[效率]差了十倍',
  },
  chart: {
    title: '实测数据对比',
    kind: 'bar',
    unit: '%',
    data: [{label: '零请求', value: 97, highlight: true}, {label: '机器爬虫', value: 2.8}, {label: '人类访问', value: 0.2}],
    pill: '97% 根本没人抓',
    sub: '实测[97%]的文件根本没人看',
  },
  behind: {text: '97% 零请求', sub: '实测数据', subText: '实测[97%]根本没人抓'},
};
