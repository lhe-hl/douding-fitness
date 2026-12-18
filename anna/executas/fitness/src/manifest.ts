export const PLUGIN_VERSION = '0.1.0'

/** describe 应答清单。工具 ID 由宿主侧配置（executa.json / package.json）固定，清单内不再自声明 name。 */
export const MANIFEST = {
  display_name: '豆丁健身 · 训练记录',
  version: PLUGIN_VERSION,
  description: '按日保存与读取训练记录。数据存于 APS tool 作用域，键为 workouts/v1/YYYY-MM-DD，同日覆盖。',
  // 声明存储作用域：tool（本工具在每位用户下的私有桶）。本地宿主 0.2.0a46 按此声明校验授权。
  storage: {
    scopes: { tool: 'rw' },
  },
  tools: [
    {
      name: 'saveDay',
      description: '保存单日训练记录，同日保存覆盖。',
      timeout: 30,
      parameters: [
        { name: 'date', type: 'string', description: '本地日历日期 YYYY-MM-DD', required: true },
        { name: 'bodyParts', type: 'array', items: { type: 'string' }, description: '训练部位，至少一项', required: true },
        { name: 'durationMinutes', type: 'integer', description: '训练时长，1-600 的整数分钟', required: true },
        { name: 'notes', type: 'string', description: '备注，可选，空白按无备注保存', required: false },
        { name: 'today', type: 'string', description: '用户端本地今天 YYYY-MM-DD，用于拒绝未来日期', required: false },
      ],
    },
    {
      name: 'getDay',
      description: '读取单日训练记录，无记录返回 null。',
      timeout: 30,
      parameters: [
        { name: 'date', type: 'string', description: '本地日历日期 YYYY-MM-DD', required: true },
      ],
    },
    {
      name: 'getHome',
      description:
        '首页汇总：返回今日记录、本周（周一至今天）训练摘要与最近 5 个历史训练日摘要。',
      timeout: 60,
      parameters: [
        {
          name: 'today',
          type: 'string',
          description: '用户端本地今天 YYYY-MM-DD，用于计算周区间与历史范围',
          required: true,
        },
      ],
    },
  ],
} as const
