import { defineLegalPage } from '@/core/content'

import { ACCESSIBILITY_UPDATED } from '../legal/accessibility'
import { emailLink, entity } from '../legal/shared'
import { site } from '../../site.config'

// 无障碍声明的中文版：改动时和 site/content/legal/accessibility.ts 一起改。
export const zhAccessibilityPage = defineLegalPage({
  path: '/accessibility',
  title: `无障碍声明 | ${entity.site}`,
  description: `${entity.site} 以 WCAG 2.1 AA 为目标持续改进无障碍体验：已知限制和问题反馈方式。`,
  h1: '无障碍声明',
  label: '无障碍声明',
  lastUpdated: ACCESSIBILITY_UPDATED,
  intro: [
    `${entity.site}（${site.brand.domain}）由 ${entity.company} 运营。`,
    `我们希望每个人都能使用 ${entity.site}，包括使用读屏软件、只用键盘、使用屏幕放大或其他辅助技术的用户。`,
  ],
  sections: [
    {
      id: 'standard',
      heading: '我们的目标标准',
      blocks: ['我们以《网页内容无障碍指南》（WCAG）2.1 的 AA 级为目标。目前还不是每个页面都已达到，我们正在持续改进。'],
    },
    {
      id: 'work',
      heading: '我们在做什么',
      blocks: [
        {
          list: [
            '用自动化无障碍工具检查页面，并修复发现的问题。',
            '登录后的页面（生成、我的、作品和购买积分）也在电脑和手机尺寸下做同样的检查，并用键盘走通生成和购买的步骤。',
            '上传出错和生成进度会通知读屏软件。',
            '让网站可以用键盘操作：焦点位置清晰可见，并提供「跳到正文」链接。',
            '为页面上的图片提供替代文字。',
            '当设备开启「减少动态效果」时，关闭装饰性动画。',
          ],
        },
      ],
    },
    {
      id: 'limitations',
      heading: '已知限制',
      blocks: [
        {
          list: [
            '付款页面由 Stripe 和 Waffo 提供，Google 登录页面由 Google 提供，这些页面的无障碍情况不由我们控制。',
            'AI 生成的图片（包括你自己的作品）不附带描述画面内容的文字。',
            '我们还没有用读屏软件完整测试过整个流程（上传照片、选择模板、生成、下载和付款）。',
            '许愿墙页面还没有纳入自动化检查。',
          ],
        },
        '如果这些问题让你无法完成某项操作，请联系我们，我们会尽量用其他方式帮你完成。',
      ],
    },
    {
      id: 'feedback',
      heading: '反馈问题',
      blocks: [
        ['请发邮件到 ', emailLink, '。已注册的用户也可以在「我的」页面使用「帮助与反馈」提交。'],
        '请尽量写明页面地址、你想完成的操作，以及使用的设备、浏览器和辅助技术。',
        '我们会在 2 个工作日内回复。',
      ],
    },
  ],
})
